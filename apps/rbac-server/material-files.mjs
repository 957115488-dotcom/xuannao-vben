import { randomUUID } from 'node:crypto';
import { createWriteStream, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const MAX_MATERIAL_SIZE = 50 * 1024 * 1024;
export const TRAINING_MATERIAL_TYPES = {
  pdf: 'application/pdf', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt:'text/plain',
};
import { MATERIAL_DIRECTORY as directory } from './material-directory.mjs';
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const types = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
function paths(id) {
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) fail(400, '资料上传标识无效');
  return { file: join(directory, `${id}.bin`), meta: join(directory, `${id}.json`) };
}
export function validMaterialSignature(buffer, mimeType) {
  const starts = (offset, bytes) => buffer.length >= offset + bytes.length && bytes.every((byte, i) => buffer[offset + i] === byte);
  if (mimeType === 'application/pdf') return starts(0, [37, 80, 68, 70, 45]);
  if (mimeType === 'image/jpeg') return starts(0, [255, 216, 255]);
  if (mimeType === 'image/png') return starts(0, [137, 80, 78, 71, 13, 10, 26, 10]);
  return mimeType === 'image/webp' && starts(0, [82, 73, 70, 70]) && starts(8, [87, 69, 66, 80]);
}
export async function receiveMaterial(req, actor, options = {}) {
  let name;
  try { name = decodeURIComponent(String(req.headers['x-file-name'] || '')); } catch { fail(400, '资料名称无效'); }
  const mimeType = String(req.headers['content-type'] || '').split(';')[0];
  if (!name || name.length > 200 || /[\\/\0]/.test(name)) fail(400, '资料名称无效');
  const businessTypes = new Set(['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/plain', 'text/csv']);
  if (options.training) {
    const expected = TRAINING_MATERIAL_TYPES[name.split('.').pop().toLowerCase()];
    if (!expected || expected !== mimeType) fail(400, '培训资料支持 PDF、PPTX、DOCX、XLSX、TXT 和 JPG/PNG/WEBP 图片');
    businessTypes.add(TRAINING_MATERIAL_TYPES.pptx);
  }
  if (!types.has(mimeType) && !((options.business || options.training) && businessTypes.has(mimeType))) fail(400, '资料格式不支持');
  if (Number(req.headers['content-length']) > MAX_MATERIAL_SIZE) fail(413, '单个文件不能超过 50MB');
  mkdirSync(directory, { recursive: true });
  const id = randomUUID(), target = paths(id);
  let size = 0, header = Buffer.alloc(0), tooLarge = false;
  const limit = new Transform({ transform(chunk, _encoding, callback) {
    size += chunk.length;
    if (header.length < 12) header = Buffer.concat([header, chunk.subarray(0, 12 - header.length)]);
    if (size > MAX_MATERIAL_SIZE) { tooLarge = true; callback(); }
    else callback(null, chunk);
  } });
  try {
    await pipeline(req, limit, createWriteStream(target.file, { flags: 'wx' }));
    if (tooLarge) fail(413, '单个文件不能超过 50MB');
    const businessSignature = (options.business || options.training) && businessTypes.has(mimeType) && (mimeType.startsWith('text/') ? !header.includes(0) : header[0] === 80 && header[1] === 75 && header[2] === 3 && header[3] === 4);
    if (!size || (!validMaterialSignature(header, mimeType) && !businessSignature)) fail(400, '资料内容与格式不匹配');
    writeFileSync(target.meta, JSON.stringify({ id, tenantId: actor.tenantId, uploaderId: actor.id, name, mimeType, size }), { flag: 'wx' });
    return { uploadId: id };
  } catch (error) {
    try { unlinkSync(target.file); } catch { /* No completed file. */ }
    throw error;
  }
}
export function uploadedMaterial(id, actor, existing = false) {
  const target = paths(id);
  let meta;
  try { meta = JSON.parse(readFileSync(target.meta, 'utf8')); } catch { fail(404, '已上传资料不存在，请重新选择文件'); }
  if (meta.tenantId !== actor?.tenantId || (!existing && meta.uploaderId !== actor?.id)) fail(403, '无权使用该上传资料');
  try { if (statSync(target.file).size !== meta.size) fail(400, '上传资料不完整'); }
  catch (error) { if (error.status) throw error; fail(404, '上传文件不存在'); }
  return { name: meta.name, mimeType: meta.mimeType, size: meta.size, fileId: id };
}

export function removeMaterialFile(id) {
  const target = paths(id);
  for (const path of [target.file, target.meta]) {
    try { unlinkSync(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

export function pruneMaterialFiles(attachments, maxAgeMs = 24 * 60 * 60 * 1000) {
  let entries;
  try { entries = readdirSync(directory, { withFileTypes: true }); } catch { return; }
  const referenced = new Set();
  const collect = value => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') { if (value.fileId) referenced.add(value.fileId); Object.values(value).forEach(collect); }
  };
  collect(attachments);
  for (const entry of entries) {
    const match = /^([a-f0-9-]{36})\.json$/.exec(entry.name);
    if (!entry.isFile() || !match || referenced.has(match[1])) continue;
    try {
      const target = paths(match[1]);
      if (Date.now() - statSync(target.meta).mtimeMs >= maxAgeMs) removeMaterialFile(match[1]);
    } catch { continue; }
  }
}

export function attachmentData(attachment) {
  if (!attachment.fileId) return attachment.data;
  try { return readFileSync(paths(attachment.fileId).file).toString('base64'); }
  catch (error) { if (error.status) throw error; fail(404, '资料文件不存在'); }
}
