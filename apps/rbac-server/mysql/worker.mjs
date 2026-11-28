import { workerData } from 'node:worker_threads';
import { LocalMysqlClient } from './client.mjs';

const { port, config } = workerData;
const client = new LocalMysqlClient(config);
// Keep startup failures handled until the first synchronous request receives them.
const ready = client.connect().then(() => null, (error) => error);
port.on('message', async ({ sql, params, signal, close }) => {
  let response;
  try {
    const startupError = await ready;
    if (startupError) throw startupError;
    if (close) { client.close(); response = { result: null }; }
    else response = { result: await client.query(sql, params) };
  } catch (error) { response = { error: { message: error.message, code: error.code } }; }
  port.postMessage(response);
  const status = new Int32Array(signal);
  Atomics.store(status, 0, 1); Atomics.notify(status, 0);
});
