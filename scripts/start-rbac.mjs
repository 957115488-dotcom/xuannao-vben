import { spawn, spawnSync } from 'node:child_process';
import { databaseConfig } from '../apps/rbac-server/database-config.mjs';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, writeFileSync, openSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = resolve(root, '.rbac-runtime');
mkdirSync(runtime, { recursive: true });
const backendStdout = openSync(resolve(runtime, 'backend.stdout.log'), 'a');
const backendStderr = openSync(resolve(runtime, 'backend.stderr.log'), 'a');
const frontendStdout = openSync(resolve(runtime, 'frontend.stdout.log'), 'a');
const frontendStderr = openSync(resolve(runtime, 'frontend.stderr.log'), 'a');
if (!existsSync(resolve(root, 'node_modules/vite/bin/vite.js'))) {
  console.error('Dependencies missing. Run: pnpm install --no-frozen-lockfile'); process.exit(1);
}
async function available(port) {
  return new Promise(resolvePromise => {
    const listener = createServer();
    listener.once('error', () => resolvePromise(false));
    listener.listen(port, '127.0.0.1', () => listener.close(() => resolvePromise(true)));
  });
}
for (const port of [5777, 7133]) {
  if (!await available(port)) { console.error(`Port ${port} is already in use. If RBAC is running, open http://127.0.0.1:5777/rbac . Otherwise stop the conflicting service before restarting.`); process.exit(1); }
}
const children = [];
// Run only after both service ports are free. Never replace a running backend.
const database = databaseConfig();
if (database.storage === 'mysql' && database.mysql.layout === 'relational') {
  const migration = spawnSync(process.execPath, [resolve(root, 'scripts/research/upgrade-schema.mjs')], {cwd:root,stdio:'inherit',windowsHide:true});
  if (migration.error || migration.status !== 0) { console.error('Database upgrade failed; services were not started.'); process.exit(1); }
}
function launch(args, cwd, env = {}, stdout, stderr) {
  const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', stdout, stderr], windowsHide: true });
  child.unref();
  children.push(child);
}
launch([resolve(root, 'apps/rbac-server/server.mjs')], root, { RBAC_PORT: '7133' }, backendStdout, backendStderr);
launch([resolve(root, 'node_modules/vite/bin/vite.js'), '--mode', 'development', '--host', '127.0.0.1', '--port', '5777', '--strictPort'], resolve(root, 'apps/web-ele'), { npm_lifecycle_script: 'vite --mode development' }, frontendStdout, frontendStderr);
writeFileSync(resolve(runtime, 'processes.json'), JSON.stringify({ launcher: process.pid, children: children.map(c => c.pid) }));
console.log('RBAC console: http://127.0.0.1:5777/rbac\nHR OA: http://127.0.0.1:5777/oa/employees\n请使用现有账号和密码登录\nPress Ctrl+C to stop both services.');
