import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DATA_DIR } from './config.js';

export const GAMES_DIR = path.join(DATA_DIR, 'games');
fs.mkdirSync(GAMES_DIR, { recursive: true });

const MAX_FILES = 4000;
const MAX_UNCOMPRESSED = 320 * 1024 * 1024;

function safeEntry(name) {
  const clean = String(name || '').replaceAll('\\', '/').replace(/^\/+/, '');
  if (!clean || clean.endsWith('/') || clean.includes('\0')) return null;
  const parts = clean.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return null;
  if (parts[0] === '__MACOSX') return null;
  return parts.join('/');
}

function findEndOfCentralDirectory(buffer) {
  const min = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

export function extractZip(buffer, targetDir) {
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd < 0) throw new Error('不是有效的 ZIP 文件');
  const total = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (!total || !centralOffset || total > MAX_FILES) throw new Error('ZIP 条目过多或为空');

  fs.mkdirSync(targetDir, { recursive: true });
  let cursor = centralOffset;
  let written = 0;
  const files = [];

  for (let index = 0; index < total; index += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = safeEntry(buffer.toString('utf8', cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;

    if (!name) continue;
    if (written + uncompressedSize > MAX_UNCOMPRESSED) throw new Error('ZIP 解压后体积太大');
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('ZIP 本地头损坏');
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    let content;
    if (method === 0) content = compressed;
    else if (method === 8) content = zlib.inflateRawSync(compressed);
    else throw new Error(`不支持的 ZIP 压缩方式：${method}`);
    if (content.length > MAX_UNCOMPRESSED) throw new Error('ZIP 解压后体积太大');

    const output = path.join(targetDir, ...name.split('/'));
    if (!output.startsWith(targetDir + path.sep)) continue;
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, content);
    written += content.length;
    files.push(name);
  }
  return files;
}

function findEntry(dir, relative = '') {
  const entries = fs.readdirSync(path.join(dir, relative), { withFileTypes: true });
  const html = entries.find((entry) => entry.isFile() && entry.name.toLowerCase() === 'index.html');
  if (html) return relative ? `${relative}/index.html` : 'index.html';
  const anyHtml = entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.html'));
  if (anyHtml.length) {
    const preferred = anyHtml.find((entry) => entry.name.toLowerCase() === 'index.html') || anyHtml[0];
    return relative ? `${relative}/${preferred.name}` : preferred.name;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === '__MACOSX') continue;
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    const found = findEntry(dir, child);
    if (found) return found;
  }
  return '';
}

export function installGameArchive(id, buffer) {
  const target = path.join(GAMES_DIR, id);
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });
  try {
    extractZip(buffer, target);
    const entry = findEntry(target);
    if (!entry) throw new Error('ZIP 里没有 index.html 或 wawawa.html，Godot 导出请选择 Web 预设');
    return { entryUrl: `/games/${encodeURIComponent(id)}/${entry}`, entry };
  } catch (error) {
    fs.rmSync(target, { recursive: true, force: true });
    throw error;
  }
}

export function removeGameArchive(id) {
  fs.rmSync(path.join(GAMES_DIR, id), { recursive: true, force: true });
}

export function resolveGameFile(id, relative) {
  const root = path.join(GAMES_DIR, id);
  const clean = String(relative || '').replaceAll('\\', '/').replace(/^\/+/, '');
  const target = path.resolve(root, clean || 'index.html');
  if (!target.startsWith(path.resolve(root) + path.sep) && target !== path.resolve(root)) return null;
  return fs.existsSync(target) && fs.statSync(target).isFile() ? target : null;
}
