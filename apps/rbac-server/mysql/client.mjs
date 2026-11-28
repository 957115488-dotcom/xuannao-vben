// Local MySQL text-protocol connection for the existing synchronous store bridge.
// Restricted to loopback; values use hex literals, independent of SQL escaping modes.
import net from 'node:net';
import { createHash, constants, publicEncrypt } from 'node:crypto';

const MAX_PACKET = 0xffffff;
const hash = (algorithm, data) => createHash(algorithm).update(data).digest();
const xor = (a, b) => Buffer.from(a.map((v, i) => v ^ b[i % b.length]));

export function bind(sql, params) {
  let index = 0;
  const result = sql.replace(/\?/g, () => {
    if (index >= params.length) throw new Error('Missing SQL parameter');
    const value = params[index++];
    if (value === null) return 'NULL';
    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value)) throw new Error('Unsafe SQL number');
      return String(value);
    }
    if (typeof value !== 'string') throw new Error('Unsupported SQL parameter');
    return value === '' ? "''" : `CONVERT(0x${Buffer.from(value).toString('hex')} USING utf8mb4)`;
  });
  if (index !== params.length) throw new Error('Extra SQL parameters');
  return result;
}

function lengthEncoded(data, cursor) {
  const size = data[cursor.offset++];
  if (size < 251) return size;
  if (size === 251) return null;
  const bytes = { 252: 2, 253: 3, 254: 8 }[size];
  if (!bytes) throw new Error('Invalid MySQL length');
  const value = bytes === 8 ? Number(data.readBigUInt64LE(cursor.offset)) : data.readUIntLE(cursor.offset, bytes);
  cursor.offset += bytes;
  if (!Number.isSafeInteger(value)) throw new Error('MySQL value exceeds safe integer range');
  return value;
}
function field(data, cursor) {
  const size = lengthEncoded(data, cursor);
  if (size === null) return null;
  const value = data.subarray(cursor.offset, cursor.offset + size).toString();
  cursor.offset += size;
  return value;
}

export class LocalMysqlClient {
  constructor(config) {
    if (!['127.0.0.1', 'localhost', '::1'].includes(config.host))
      throw new Error('This MySQL adapter supports loopback hosts only');
    this.config = config;
    this.buffer = Buffer.alloc(0);
    this.packets = [];
    this.socket = net.createConnection({ host: config.host, port: config.port });
    this.socket.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      while (this.buffer.length >= 4) {
        const size = this.buffer.readUIntLE(0, 3);
        if (this.buffer.length < size + 4) break;
        this.packets.push({ seq: this.buffer[3], data: this.buffer.subarray(4, size + 4) });
        this.buffer = this.buffer.subarray(size + 4);
      }
      this.wake();
    });
    this.socket.on('error', (error) => { this.failure = error; this.wake(); });
    this.socket.on('close', () => { this.failure ||= new Error('MySQL connection closed'); this.wake(); });
  }
  wake() { const wake = this.waiter; this.waiter = undefined; wake?.(); }
  async packet() {
    while (!this.packets.length) {
      if (this.failure) throw this.failure;
      await new Promise((resolve) => { this.waiter = resolve; });
    }
    return this.packets.shift();
  }
  async read() {
    let packet = await this.packet();
    const chunks = [packet.data];
    while (packet.data.length === MAX_PACKET) {
      packet = await this.packet(); chunks.push(packet.data);
    }
    const data = Buffer.concat(chunks);
    if (data[0] === 255) {
      // Do not include server error text, which can contain bound private values.
      throw Object.assign(new Error(`MySQL error ${data.readUInt16LE(1)}`), { code: data.readUInt16LE(1) });
    }
    return { seq: packet.seq, data };
  }
  send(data, seq) {
    let offset = 0;
    do {
      const chunk = data.subarray(offset, offset + MAX_PACKET);
      const header = Buffer.alloc(4);
      header.writeUIntLE(chunk.length, 0, 3); header[3] = seq++ % 256;
      this.socket.write(Buffer.concat([header, chunk])); offset += chunk.length;
      if (chunk.length < MAX_PACKET) break;
    } while (offset <= data.length);
  }
  token(plugin, salt) {
    if (!this.config.password) return Buffer.alloc(0);
    if (plugin === 'caching_sha2_password') {
      const first = hash('sha256', this.config.password);
      return xor(first, hash('sha256', Buffer.concat([hash('sha256', first), salt])));
    }
    if (plugin === 'mysql_native_password') {
      const first = hash('sha1', this.config.password);
      return xor(first, hash('sha1', Buffer.concat([salt, hash('sha1', first)])));
    }
    throw new Error('Unsupported MySQL authentication plugin');
  }
  async connect() {
    const greeting = (await this.read()).data;
    if (greeting[0] !== 10) throw new Error('Unsupported MySQL protocol');
    let offset = greeting.indexOf(0, 1) + 5;
    const salt1 = greeting.subarray(offset, offset + 8); offset += 9;
    const lower = greeting.readUInt16LE(offset); offset += 5;
    const upper = greeting.readUInt16LE(offset); offset += 2;
    const capabilities = (upper << 16) | lower;
    const length = greeting[offset++]; offset += 10;
    const salt2 = greeting.subarray(offset, offset + 12); offset += Math.max(13, length - 8);
    let plugin = greeting.subarray(offset).toString().replace(/\0.*$/s, '');
    let salt = Buffer.concat([salt1, salt2]);
    const auth = this.token(plugin, salt);
    const header = Buffer.alloc(32);
    header.writeUInt32LE(((1 | 512 | 8192 | 32768 | 524288) & capabilities) >>> 0, 0);
    header.writeUInt32LE(64 * 1024 * 1024, 4); header[8] = 45;
    this.send(Buffer.concat([header, Buffer.from(this.config.user + '\0'), Buffer.from([auth.length]), auth, Buffer.from(plugin + '\0')]), 1);
    let reply = await this.read();
    if (reply.data[0] === 254) {
      const end = reply.data.indexOf(0, 1);
      plugin = reply.data.subarray(1, end).toString(); salt = reply.data.subarray(end + 1, end + 21);
      this.send(this.token(plugin, salt), reply.seq + 1); reply = await this.read();
    }
    if (plugin === 'caching_sha2_password' && reply.data[0] === 1) {
      if (reply.data[1] === 4) {
        this.send(Buffer.from([2]), reply.seq + 1);
        const key = await this.read();
        const encrypted = publicEncrypt({ key: key.data.subarray(1).toString(), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' }, xor(Buffer.from(this.config.password + '\0'), salt));
        this.send(encrypted, key.seq + 1);
      } else if (reply.data[1] !== 3) throw new Error('Unsupported MySQL auth response');
      reply = await this.read();
    }
    if (reply.data[0] !== 0) throw new Error('MySQL authentication incomplete');
    if (!/^[a-zA-Z0-9_]+$/.test(this.config.database)) throw new Error('Invalid database name');
    await this.query(`USE \`${this.config.database}\``);
    await this.query('SET NAMES utf8mb4 COLLATE utf8mb4_0900_bin');
  }
  async query(sql, params = []) {
    this.send(Buffer.concat([Buffer.from([3]), Buffer.from(bind(sql, params))]), 0);
    const result = (await this.read()).data;
    if (result[0] === 0) {
      const cursor = { offset: 1 };
      return { rows: [], changes: lengthEncoded(result, cursor), lastInsertRowid: lengthEncoded(result, cursor) };
    }
    const count = lengthEncoded(result, { offset: 0 });
    const columns = [];
    for (let i = 0; i < count; i++) {
      const data = (await this.read()).data, cursor = { offset: 0 };
      const names = Array.from({ length: 6 }, () => field(data, cursor));
      lengthEncoded(data, cursor); cursor.offset += 6;
      columns.push({ name: names[4], type: data[cursor.offset] });
    }
    await this.read(); // EOF after column definitions (CLIENT_DEPRECATE_EOF is not enabled).
    const rows = [];
    while (true) {
      const data = (await this.read()).data;
      if (data[0] === 254 && data.length < 9) break;
      const cursor = { offset: 0 };
      rows.push(Object.fromEntries(columns.map(({ name, type }) => {
        let value = field(data, cursor);
        if (value !== null && [1, 2, 3, 8, 9, 13].includes(type)) {
          const number = Number(value);
          if (Number.isSafeInteger(number)) value = number;
        }
        return [name, value];
      })));
    }
    return { rows, changes: 0 };
  }
  close() { this.socket.destroy(); }
}
