import { registerHooks } from 'node:module';
import { capture, saveProfile } from './profile.mjs';
import { relationalStore } from '../../apps/rbac-server/relational/store.mjs';
const dry = relationalStore({ exec() {}, prepare() { return { run() {} }; } }, { initialize: true });
globalThis.__relationalCapture = (table, value) => {
  capture(table, value);
  if (process.env.RELATIONAL_PREFLIGHT === '1') dry.put(table, value);
};
registerHooks({ load(url, context, nextLoad) {
  const result = nextLoad(url, context);
  if (url.endsWith('/apps/rbac-server/store.mjs')) {
    result.source = String(result.source).replace('const put = (table, value) => {', 'const put = (table, value) => { globalThis.__relationalCapture(table, value);');
  }
  return result;
} });
process.on('exit', () => saveProfile('test-' + process.pid));
