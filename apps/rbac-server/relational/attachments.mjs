import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { MATERIAL_DIRECTORY as directory } from '../material-directory.mjs';

// Legacy inline files become immutable disk files. Content hashes make retries
// idempotent. No existing file is overwritten and no source database is changed.
export function normalizeAttachments(document, { write = true } = {}) {
  const tenantId = document.tenantId;
  function visit(value) {
    if (Array.isArray(value)) return value.map(visit);
    if (!value || typeof value !== 'object') return value;
    const result = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, visit(v)]));
    if (typeof result.data !== 'string' || typeof result.name !== 'string' || typeof result.size !== 'number') return result;
    const content = Buffer.from(result.data, 'base64');
    if (content.length !== result.size) throw new Error('Legacy attachment size mismatch');
    const hash = createHash('sha256').update(content).digest('hex');
    const key = createHash('sha256').update(JSON.stringify([tenantId, result.id, hash])).digest('hex');
    const fileId = `${key.slice(0, 8)}-${key.slice(8, 12)}-${key.slice(12, 16)}-${key.slice(16, 20)}-${key.slice(20, 32)}`;
    if (write) {
      mkdirSync(directory, { recursive: true });
      const binary = join(directory, fileId + '.bin');
      const metadata = join(directory, fileId + '.json');
      if (!existsSync(binary)) writeFileSync(binary, content, { flag: 'wx' });
      else if (createHash('sha256').update(readFileSync(binary)).digest('hex') !== hash) throw new Error('Attachment content hash mismatch');
      if (!existsSync(metadata)) writeFileSync(metadata, JSON.stringify({ id: fileId, tenantId, uploaderId: document.ownerId || 'legacy-migration', name: result.name, mimeType: result.mimeType || 'application/octet-stream', size: result.size }), { flag: 'wx' });
    }
    delete result.data;
    result.fileId = fileId;
    return result;
  }
  return visit(document);
}
