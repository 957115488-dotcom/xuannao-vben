import { ElMessage } from 'element-plus';

export function fileBlob(file: { data?: string; mimeType?: string }): Blob {
  return new Blob(
    [Uint8Array.from(atob(file.data || ''), (c) => c.charCodeAt(0))],
    { type: file.mimeType || 'application/octet-stream' },
  );
}

// Transfer authorized file bytes only between same-origin tabs. No public file URL,
// access token in the address bar, persistent browser cache or external viewer.
export function openFilePreview(
  name: string,
  load: () => Blob | Promise<Blob>,
) {
  const id = crypto.randomUUID();
  const channel = new BroadcastChannel(`file-preview:${id}`);
  const url = new URL(
    `${import.meta.env.BASE_URL}file-preview`,
    location.origin,
  );
  url.hash = id;
  const tab = window.open(url.href, '_blank');
  if (!tab) {
    channel.close();
    ElMessage.warning('预览窗口被浏览器拦截，请允许打开新标签页后重试');
    return;
  }
  tab.opener = null;
  let result: Promise<Blob> | undefined;
  channel.onmessage = async ({ data }) => {
    if (data?.type !== 'ready') return;
    channel.postMessage({ type: 'loading', name });
    try {
      result ??= Promise.resolve().then(load);
      const blob = await result;
      if (!tab.closed) channel.postMessage({ type: 'file', name, blob });
    } catch {
      result = undefined;
      if (!tab.closed)
        channel.postMessage({
          type: 'error',
          message: '无法读取文件，请确认文件仍存在且有访问权限，然后重新预览。',
        });
    }
  };
  const started = Date.now();
  const timer = window.setInterval(() => {
    if (tab.closed || Date.now() - started > 30 * 60_000) {
      clearInterval(timer);
      channel.close();
      result = undefined;
    }
  }, 1000);
}
