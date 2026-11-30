import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { createSnowflakeGenerator, isSnowflake, SNOWFLAKE_EPOCH } from '../snowflake.mjs';

test('Snowflake IDs survive sequence rollover and process restarts without precision loss', t => {
  const directory = mkdtempSync(join(tmpdir(), 'vben-snowflake-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const now = () => 1795900000000;
  const a = createSnowflakeGenerator({ nodeId: 7, directory, now });
  const values = Array.from({ length: 6000 }, a);
  const restarted = createSnowflakeGenerator({ nodeId: 7, directory, now });
  values.push(...Array.from({ length: 3000 }, restarted));
  assert.equal(new Set(values).size, values.length);
  assert(values.every(isSnowflake));
  assert(values.every(value => ((BigInt(value) >> 12n) & 1023n) === 7n));
  assert(BigInt(values[0]) > BigInt(Number.MAX_SAFE_INTEGER));
  assert.equal(Number(BigInt(values[0]) >> 22n) + Number(SNOWFLAKE_EPOCH), now());
  assert.deepEqual(JSON.parse(JSON.stringify(values)), values);
  const backwards = createSnowflakeGenerator({ directory, nodeId: 7, now: () => now() - 6000 });
  assert.throws(backwards, /backwards/);
});

test('concurrent processes sharing one node reserve disjoint Snowflake ranges', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'vben-snowflake-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const script = `import {createSnowflakeGenerator} from ${JSON.stringify(new URL('../snowflake.mjs', import.meta.url).href)}; const next=createSnowflakeGenerator({directory:process.env.TEST_SNOWFLAKE_DIR,nodeId:42}); console.log(JSON.stringify(Array.from({length:5000},next)));`;
  const results = await Promise.all(Array.from({ length: 4 }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TEST_SNOWFLAKE_DIR: directory }, windowsHide: true });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => stdout += data); child.stderr.on('data', data => stderr += data);
    child.on('error', reject); child.on('exit', code => code === 0 ? resolve(JSON.parse(stdout)) : reject(new Error(stderr)));
  })));
  assert.equal(new Set(results.flat()).size, 20000);
});
