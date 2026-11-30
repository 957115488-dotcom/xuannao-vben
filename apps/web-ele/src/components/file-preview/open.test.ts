import { afterEach, expect, test, vi } from 'vitest';
import { openFilePreview } from './open';
vi.mock('element-plus', () => ({ ElMessage: { warning: vi.fn() } }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
test('opens a tab before loading authorized bytes, and reuses bytes on refresh', async () => {
  vi.useFakeTimers();
  const messages: unknown[] = [];
  let channel: {
    onmessage?: (e: { data: unknown }) => Promise<void>;
    close: () => void;
  };
  const closed = vi.fn();
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      onmessage?: (e: { data: unknown }) => Promise<void>;
      constructor() {
        channel = this;
      }
      postMessage(value: unknown) {
        messages.push(value);
      }
      close = closed;
    },
  );
  const tab = { closed: false, opener: {} };
  const open = vi
    .spyOn(window, 'open')
    .mockReturnValue(tab as unknown as Window);
  const blob = new Blob(['example']);
  const load = vi.fn(async () => blob);
  openFilePreview('说明.txt', load);
  expect(open).toHaveBeenCalledOnce();
  expect(load).not.toHaveBeenCalled();
  expect(tab.opener).toBeNull();
  expect(open.mock.calls[0]?.[0]).toContain('file-preview#');
  await channel!.onmessage!({ data: { type: 'ready' } });
  await channel!.onmessage!({ data: { type: 'ready' } });
  expect(load).toHaveBeenCalledOnce();
  expect(messages).toContainEqual({ type: 'file', name: '说明.txt', blob });
  tab.closed = true;
  await vi.advanceTimersByTimeAsync(1000);
  expect(closed).toHaveBeenCalledOnce();
});
test('blocked popups never request file bytes', () => {
  const close = vi.fn();
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      close = close;
    },
  );
  vi.spyOn(window, 'open').mockReturnValue(null);
  const load = vi.fn();
  openFilePreview('说明.txt', load);
  expect(load).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});
