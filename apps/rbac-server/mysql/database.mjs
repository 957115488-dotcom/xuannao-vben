import { MessageChannel, receiveMessageOnPort, Worker } from 'node:worker_threads';

function translate(sql) {
  if (sql === 'BEGIN IMMEDIATE') return 'START TRANSACTION';
  if (sql === 'CREATE TABLE IF NOT EXISTS module_migrations (id TEXT PRIMARY KEY)')
    return 'CREATE TABLE IF NOT EXISTS module_migrations (id VARCHAR(255) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin';
  // Existing authentication code uses the SQLite upsert syntax.
  if (sql.startsWith('INSERT INTO login_attempts('))
    return 'INSERT INTO login_attempts(`key`,count,until) VALUES (?,1,?) ON DUPLICATE KEY UPDATE count=CASE WHEN until>? THEN count+1 ELSE 1 END, until=VALUES(until)';
  return sql.replace(/\bkey(?=\s*=)/g, '`key`');
}

export class MysqlDatabase {
  constructor(config) {
    const { port1, port2 } = new MessageChannel();
    this.port = port1;
    this.worker = new Worker(new URL('./worker.mjs', import.meta.url), {
      workerData: { port: port2, config }, transferList: [port2], execArgv: [],
    });
    this.worker.on('error', () => { this.failed = true; });
    try { this.query('SELECT 1'); } catch (error) { this.close(); throw error; }
  }
  query(sql, params = []) {
    if (this.failed || this.closed) throw new Error('MySQL connection unavailable; restart the backend');
    const signal = new SharedArrayBuffer(4), status = new Int32Array(signal);
    this.port.postMessage({ sql: translate(sql), params, signal });
    if (Atomics.wait(status, 0, 0, 15000) === 'timed-out') {
      this.failed = true; this.close();
      throw new Error('MySQL operation timed out; connection closed');
    }
    const response = receiveMessageOnPort(this.port)?.message;
    if (!response) throw new Error('Missing MySQL worker response');
    if (response.error) throw Object.assign(new Error(response.error.message), { code: response.error.code });
    return response.result;
  }
  prepare(sql) {
    return {
      all: (...params) => this.query(sql, params).rows,
      get: (...params) => this.query(sql, params).rows[0],
      run: (...params) => this.query(sql, params),
    };
  }
  exec(sql) { this.query(sql); }
  close() {
    if (this.closed) return;
    this.closed = true; this.port.close(); void this.worker.terminate();
  }
}
