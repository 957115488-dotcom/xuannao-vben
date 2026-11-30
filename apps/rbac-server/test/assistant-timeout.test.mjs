/* oxlint-disable vitest/no-import-node-test, unicorn/no-await-expression-member -- Node backend tests use inline HTTP assertions. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';

test('connection failures and response deadlines are distinct; summary requests are compact', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'assistant-timeout-'));
  const configFile = join(directory, 'ai.local');
  writeFileSync(
    configFile,
    JSON.stringify({
      enabled: true,
      baseUrl: 'https://example.test/v1',
      model: 'test',
      apiKey: 'SECRET_NEVER_LOG',
    }),
  );
  let mode = 'connection';
  const events = [],
    requests = [];
  const { server, store } = createApp({
    dbPath: ':memory:',
    assistantOptions: {
      configFile,
      modelTimeoutMs: 50,
      diagnostics: (event) => events.push(event),
      fetchImpl: async (_url, options) => {
        const payload = JSON.parse(options.body);
        requests.push(payload);
        if (mode === 'connection')
          throw Object.assign(new TypeError('SECRET_NEVER_LOG'), {
            cause: { code: 'UND_ERR_CONNECT_TIMEOUT' },
          });
        if (
          mode === 'timeout' ||
          (mode === 'summary-timeout' && payload.tool_choice === 'none')
        ) {
          await new Promise((_resolve, reject) =>
            options.signal.addEventListener(
              'abort',
              () => reject(options.signal.reason),
              { once: true },
            ),
          );
        }
        if (mode === 'slow-success')
          await new Promise((resolve) => setTimeout(resolve, 20));
        if (mode.startsWith('summary') && payload.tool_choice !== 'none')
          return Response.json({
            choices: [
              {
                message: {
                  tool_calls: [
                    {
                      function: {
                        name: 'read_platform_data',
                        arguments: JSON.stringify({
                          queries: [
                            {
                              dataset: 'workbench.pending',
                              keyword: '',
                              page: 1,
                              filters: [],
                            },
                          ],
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          });
        return Response.json({
          choices: [{ message: { content: '已完成回复。' } }],
        });
      },
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const auth = await (
    await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'vben', password: 'Vben#2026!' }),
    })
  ).json();
  const send = async () => {
    const response = await fetch(`${base}/assistant/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.data.accessToken}`,
      },
      body: JSON.stringify({ message: '请查询待办' }),
    });
    return { status: response.status, ...(await response.json()) };
  };
  let result = await send();
  assert.equal(result.status, 502);
  assert.match(result.message, /连接模型服务/);
  assert.equal(events.at(-1).category, 'connection_timeout');
  mode = 'timeout';
  result = await send();
  assert.equal(result.status, 504);
  assert.match(result.message, /等待模型回复超时/);
  assert.ok(!result.message.includes('检查后端网络'));
  assert.equal(events.at(-1).category, 'response_timeout');
  mode = 'slow-success';
  result = await send();
  assert.equal(
    result.status,
    200,
    'a timed out request must release the per-user slot',
  );
  mode = 'summary-timeout';
  result = await send();
  assert.equal(result.status, 504);
  assert.match(result.message, /整理结果超时/);
  assert.equal(events.at(-1).phase, 'summarize');
  mode = 'summary-success';
  result = await send();
  assert.equal(result.status, 200);
  assert.equal(result.data.action, 'data');
  const summary = requests.at(-1);
  assert.deepEqual(summary.tools, []);
  assert.ok(!JSON.stringify(summary).includes('当前账号上下文'));
  assert.ok(!JSON.stringify(summary).includes('read_platform_data'));
  assert.ok(!JSON.stringify(events).includes('SECRET_NEVER_LOG'));
  assert.ok(
    events.every((event) =>
      Object.keys(event).every((key) =>
        ['phase', 'elapsedMs', 'category'].includes(key),
      ),
    ),
  );
});
