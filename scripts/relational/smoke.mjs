import assert from 'node:assert/strict';
import modules from '../../apps/web-ele/src/views/business/modules.json' with { type: 'json' };
const base = process.argv[2] || 'http://127.0.0.1:7140';
const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'vben', password: 'Vben#2026!' }) });
assert.equal(login.status, 200);
const headers = { Authorization: 'Bearer ' + (await login.json()).data.accessToken };
const paths = ['/user/info', '/auth/codes', '/menu/all', '/rbac/context', '/rbac/resources', '/rbac/audit', '/oa/context', '/oa/employees', '/oa/attendance', '/oa/leaves', '/business-workbench', ...modules.map(m => `/business/${m.key}`), '/finance/accounts', '/finance/partners', '/finance/receivables', '/finance/reports?from=2026-01-01&to=2026-12-31'];
let passed = 0;
try {
  for (const path of paths) {
    const response = await fetch(base + '/api' + path, { headers });
    const result = await response.json();
    if (response.status !== 200) console.error(path, response.status, result.message);
    else passed++;
  }
  console.log({ endpoints: paths.length, passed });
  if (passed !== paths.length) process.exitCode = 1;
} finally { await fetch(base + '/api/auth/logout', { method: 'POST', headers }); }
