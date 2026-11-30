import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseConfig } from './database-config.mjs';

export const SNOWFLAKE_EPOCH = 1577836800000n; // 2020-01-01 UTC
const DEFAULT_DIRECTORY = fileURLToPath(new URL('./data/snowflake/', import.meta.url));
const pause = new Int32Array(new SharedArrayBuffer(4));
const systemNow = Date.now.bind(Date);
export const isSnowflake = value => typeof value === 'string' && /^[1-9]\d{16,18}$/.test(value) && BigInt(value) < (1n << 63n);

// 41-bit milliseconds, 10-bit node, 12-bit sequence. Each process reserves a
// durable range before using it. A shared node-state directory prevents reuse
// across local processes/restarts; separate hosts must use distinct node IDs.
export function createSnowflakeGenerator({ nodeId = 1, directory = DEFAULT_DIRECTORY, now = systemNow, blockSize = 1024 } = {}) {
  if (!Number.isInteger(nodeId) || nodeId < 0 || nodeId > 1023) throw new Error('Snowflake node ID must be 0..1023');
  if (!Number.isInteger(blockSize) || blockSize < 1 || blockSize > 4096) throw new Error('Invalid Snowflake reservation size');
  const path = join(directory, `node-${nodeId}.json`), lock = path + '.lock';
  let current = 0n, end = -1n;
  function reserve() {
    mkdirSync(dirname(path), { recursive: true });
    const deadline = systemNow() + 5000;
    let fd;
    while (fd === undefined) {
      try { fd = openSync(lock, 'wx'); writeFileSync(fd, String(process.pid)); }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (systemNow() >= deadline) throw new Error('Snowflake allocator lock timed out');
        Atomics.wait(pause, 0, 0, 5);
      }
    }
    try {
      const timestamp = BigInt(now()) - SNOWFLAKE_EPOCH;
      if (timestamp < 0n || timestamp >= (1n << 41n)) throw new Error('Snowflake timestamp out of range');
      const last = existsSync(path) ? BigInt(JSON.parse(readFileSync(path, 'utf8')).reservedThrough) : -1n;
      if ((last >> 12n) - timestamp > 5000n) throw new Error('Clock moved backwards too far for Snowflake allocation');
      current = timestamp << 12n;
      if (current <= last) current = last + 1n;
      end = current + BigInt(blockSize - 1);
      if ((end >> 12n) >= (1n << 41n)) throw new Error('Snowflake timestamp range exhausted');
      const temp = path + '.' + process.pid + '.tmp';
      const state = openSync(temp, 'w');
      try { writeFileSync(state, JSON.stringify({ nodeId, reservedThrough: String(end) })); fsyncSync(state); } finally { closeSync(state); }
      renameSync(temp, path);
    } finally { closeSync(fd); unlinkSync(lock); }
  }
  return () => {
    if (current > end) reserve();
    const counter = current++;
    return (((counter >> 12n) << 22n) | (BigInt(nodeId) << 12n) | (counter & 4095n)).toString();
  };
}
let generator;
export function nextId() {
  generator ||= createSnowflakeGenerator({ nodeId: databaseConfig().mysql.snowflakeNodeId });
  return generator();
}
export const stableId = (store, key) => store.stableId ? store.stableId(key) : key;
