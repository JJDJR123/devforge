import { api } from './api';
import { markdownToBlocks } from './markdown';
import type { BlockRecord, Module } from './types';
import { extractPlainText } from './utils';

export type ImportKind = 'module' | 'page';

export type ImportTarget = { kind: ImportKind; id: string; title: string };

export type ImportNode = {
  path: string;
  name: string;
  rawTitle: string;
  title: string;
  kind: ImportKind;
  isFolder: boolean;
  children: ImportNode[];
  aliases: string[];
  text: string;
  blocks: BlockRecord[];
  file?: File;
  target?: ImportTarget;
  overviewPageId?: string;
};

export type FolderImportOptions = {
  stripPrefix: boolean;
};

export type FolderImportResult = {
  root: ImportNode;
  modules: number;
  pages: number;
  unresolved: number;
};

type TargetRef = ImportTarget & { title: string; path: string };

const WIKI_LINK_RE = /\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]/g;

function stripNumberPrefix(value: string): string {
  return value.replace(/^\s*\d+\s*[-_.、]\s*/, '').trim() || value;
}

function displayTitle(raw: string, stripPrefix: boolean): string {
  return stripPrefix ? stripNumberPrefix(raw) : raw;
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'zh-CN', { numeric: true, sensitivity: 'base' });
}

function filePath(file: File): string {
  return ((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name)
    .replaceAll('\\', '/')
    .replace(/^\/+/, '');
}

function frontMatter(text: string): { title: string; aliases: string[] } {
  if (!text.startsWith('---')) return { title: '', aliases: [] };
  const end = text.indexOf('\n---', 3);
  if (end < 0) return { title: '', aliases: [] };
  const header = text.slice(3, end);
  const titleMatch = header.match(/^\s*title\s*:\s*(.+)$/im);
  const aliasMatch = header.match(/^\s*aliases?\s*:\s*(.+)$/im);
  const title = titleMatch ? titleMatch[1].replace(/^["']|["']$/g, '').trim() : '';
  const aliases = aliasMatch
    ? aliasMatch[1].replace(/^\[|\]$/g, '').split(',').map((item) => item.replace(/^["']|["']$/g, '').trim()).filter(Boolean)
    : [];
  return { title, aliases };
}

function fileTitle(text: string, path: string, fallbackTitle: string): { title: string; aliases: string[] } {
  const meta = frontMatter(text);
  const parsed = markdownToBlocks(text, fallbackTitle);
  const fromName = path.split('/').pop()?.replace(/\.(md|markdown)$/i, '') || fallbackTitle;
  return {
    title: meta.title || parsed.title || fromName || fallbackTitle,
    aliases: meta.aliases,
  };
}

function sortTree(node: ImportNode): void {
  node.children.sort((a, b) => naturalCompare(a.name, b.name));
  for (const child of node.children) sortTree(child);
}

function collectFolderHasFolder(node: ImportNode): boolean {
  if (node.isFolder && node.children.some((child) => child.isFolder)) return true;
  return node.children.some((child) => child.isFolder && collectFolderHasFolder(child));
}

export function canChangeNodeKind(node: ImportNode, next: ImportKind): { ok: boolean; message?: string } {
  if (node.kind === next) return { ok: true };
  if (next === 'page' && node.isFolder) {
    if (collectFolderHasFolder(node)) {
      return { ok: false, message: '这个文件夹里还有子文件夹，先把子文件夹改成页面，或保持子模块。' };
    }
    return { ok: true };
  }
  if (next === 'module' && !node.isFolder) {
    return { ok: true };
  }
  return { ok: true };
}

export function updateTreeTitles(node: ImportNode, stripPrefix: boolean): void {
  node.title = displayTitle(node.rawTitle, stripPrefix);
  for (const child of node.children) updateTreeTitles(child, stripPrefix);
}

export function countImportNodes(node: ImportNode): { modules: number; pages: number } {
  let modules = node.kind === 'module' ? 1 : 0;
  let pages = node.kind === 'page' ? 1 : 0;
  for (const child of node.children) {
    const next = countImportNodes(child);
    modules += next.modules;
    pages += next.pages;
  }
  return { modules, pages };
}

export function collectTitles(node: ImportNode, out: Map<string, number> = new Map()): Map<string, number> {
  out.set(node.title, (out.get(node.title) || 0) + 1);
  for (const child of node.children) collectTitles(child, out);
  return out;
}

export async function buildImportTree(files: File[], options: FolderImportOptions): Promise<{
  root: ImportNode;
  skipped: number;
}> {
  const markdownFiles = files.filter((file) => /\.(md|markdown)$/i.test(file.name));
  if (!markdownFiles.length) throw new Error('文件夹里没有 Markdown 文件。');
  if (markdownFiles.length > 200) throw new Error('文件太多，请控制在 200 个 Markdown 以内。');

  const paths = markdownFiles.map(filePath);
  const firstSegment = paths[0].split('/')[0];
  const commonRoot = paths.every((path) => path.split('/')[0] === firstSegment) && paths.every((path) => path.includes('/'));
  const rootTitle = commonRoot ? firstSegment : '导入文档';
  const root: ImportNode = {
    path: '',
    name: rootTitle,
    rawTitle: rootTitle,
    title: displayTitle(rootTitle, options.stripPrefix),
    kind: 'module',
    isFolder: true,
    children: [],
    aliases: [],
    text: '',
    blocks: [],
  };

  const folders = new Map<string, ImportNode>();
  folders.set('', root);

  function ensureFolder(parts: string[]): ImportNode {
    let path = '';
    let current = root;
    for (const part of parts) {
      path = path ? `${path}/${part}` : part;
      let next = folders.get(path);
      if (!next) {
        next = {
          path,
          name: part,
          rawTitle: part,
          title: displayTitle(part, options.stripPrefix),
          kind: 'module',
          isFolder: true,
          children: [],
          aliases: [],
          text: '',
          blocks: [],
        };
        folders.set(path, next);
        current.children.push(next);
      }
      current = next;
    }
    return current;
  }

  for (let index = 0; index < markdownFiles.length; index += 1) {
    const file = markdownFiles[index];
    const path = paths[index];
    const parts = path.split('/');
    const filename = parts.pop() || file.name;
    if (file.size > 2 * 1024 * 1024) throw new Error(`文件太大：${path}（上限 2MB）`);
    const parent = ensureFolder(commonRoot ? parts.slice(1) : parts);
    const text = await file.text();
    const fallback = filename.replace(/\.(md|markdown)$/i, '');
    const meta = fileTitle(text, path, fallback);
    const rawTitle = meta.title || fallback;
    parent.children.push({
      path,
      name: filename,
      rawTitle,
      title: displayTitle(rawTitle, options.stripPrefix),
      kind: 'page',
      isFolder: false,
      children: [],
      aliases: meta.aliases,
      text,
      blocks: markdownToBlocks(text, fallback).blocks,
      file,
    });
  }

  updateTreeTitles(root, options.stripPrefix);
  sortTree(root);
  return { root, skipped: files.length - markdownFiles.length };
}

function normalizePath(sourcePath: string, href: string): string {
  const clean = decodeURIComponent(href.split('#')[0].split('?')[0]).replaceAll('\\', '/');
  const base = clean.startsWith('/')
    ? []
    : sourcePath.split('/').slice(0, -1);
  const parts = [...base, ...clean.replace(/^\/+/, '').split('/')];
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

function addTarget(
  byTitle: Map<string, TargetRef[]>,
  byPath: Map<string, TargetRef>,
  byAlias: Map<string, TargetRef[]>,
  target: TargetRef,
): void {
  const title = target.title.trim().toLowerCase();
  if (!byTitle.has(title)) byTitle.set(title, []);
  byTitle.get(title)!.push(target);
  if (target.path) byPath.set(target.path, target);
  for (const alias of (target as TargetRef & { aliases?: string[] }).aliases || []) {
    const key = alias.trim().toLowerCase();
    if (!key) continue;
    if (!byAlias.has(key)) byAlias.set(key, []);
    byAlias.get(key)!.push(target);
  }
}

function chooseTarget(
  rawTitle: string,
  byTitle: Map<string, TargetRef[]>,
  byAlias: Map<string, TargetRef[]>,
): TargetRef | null {
  const value = rawTitle.trim();
  const modulePrefix = value.match(/^模块[:：]\s*(.+)$/);
  const key = (modulePrefix ? modulePrefix[1] : value).trim().toLowerCase();
  const candidates = (modulePrefix ? byTitle.get(key) : (byTitle.get(key) || byAlias.get(key))) || [];
  if (candidates.length === 1) return candidates[0];
  return null;
}

function convertInlineLinks(
  content: unknown,
  byTitle: Map<string, TargetRef[]>,
  byAlias: Map<string, TargetRef[]>,
  byPath: Map<string, TargetRef>,
  sourcePath: string,
): unknown {
  if (!Array.isArray(content)) return content;
  const result: unknown[] = [];
  for (const node of content) {
    if (!node || typeof node !== 'object') {
      result.push(node);
      continue;
    }
    const item = node as Record<string, unknown>;
    if (item.type === 'link' && typeof item.href === 'string') {
      const href = item.href;
      if (/^https?:\/\//i.test(href) || href.startsWith('#') || href.startsWith('mailto:')) {
        result.push(node);
        continue;
      }
      if (/\.(md|markdown)(?:[#?].*)?$/i.test(href)) {
        const target = byPath.get(normalizePath(sourcePath, href));
        if (target) {
          result.push({ ...item, href: target.kind === 'module' ? `/module/${target.id}` : `/page/${target.id}` });
          continue;
        }
      }
      result.push(node);
      continue;
    }
    if (item.type !== 'text' || typeof item.text !== 'string') {
      result.push(node);
      continue;
    }
    const text = item.text;
    if (!text.includes('[[')) {
      result.push(node);
      continue;
    }
    let cursor = 0;
    WIKI_LINK_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WIKI_LINK_RE.exec(text))) {
      if (match.index > cursor) result.push({ ...item, text: text.slice(cursor, match.index) });
      const target = chooseTarget(match[1], byTitle, byAlias);
      if (target) {
        result.push({
          type: 'link',
          href: target.kind === 'module' ? `/module/${target.id}` : `/page/${target.id}`,
          content: [{ type: 'text', text: match[2] || target.title, styles: item.styles || {} }],
        });
      } else {
        result.push({ ...item, text: match[0] });
      }
      cursor = match.index + match[0].length;
    }
    if (cursor < text.length) result.push({ ...item, text: text.slice(cursor) });
  }
  return result;
}

function resolveBlocks(
  blocks: BlockRecord[],
  byTitle: Map<string, TargetRef[]>,
  byAlias: Map<string, TargetRef[]>,
  byPath: Map<string, TargetRef>,
  sourcePath: string,
): { blocks: BlockRecord[]; unresolved: number } {
  let unresolved = 0;
  function visit(block: BlockRecord): BlockRecord {
    if (block.type === 'codeBlock') return block;
    const next: BlockRecord = { ...block };
    if (Array.isArray(block.content)) {
      const before = next.content;
      next.content = convertInlineLinks(before, byTitle, byAlias, byPath, sourcePath) as typeof next.content;
      unresolved += countUnresolved(before, next.content);
    } else if (block.content && typeof block.content === 'object') {
      const content = block.content as Record<string, unknown>;
      if (content.type === 'tableContent' && Array.isArray(content.rows)) {
        next.content = {
          ...content,
          rows: content.rows.map((row) => {
            const cells = (row as { cells?: unknown }).cells;
            if (!Array.isArray(cells)) return row;
            return {
              ...(row as Record<string, unknown>),
              cells: cells.map((cell) => Array.isArray(cell)
                ? convertInlineLinks(cell, byTitle, byAlias, byPath, sourcePath)
                : cell),
            };
          }),
        } as typeof next.content;
      }
    }
    if (Array.isArray(block.children)) {
      next.children = block.children.map(visit);
    }
    return next;
  }
  return { blocks: blocks.map(visit), unresolved };
}

function countUnresolved(before: unknown, after: unknown): number {
  const oldText = JSON.stringify(before);
  const newText = JSON.stringify(after);
  const oldCount = (oldText.match(/\[\[/g) || []).length;
  const newCount = (newText.match(/\[\[/g) || []).length;
  return Math.max(0, oldCount - newCount);
}

export async function runFolderImport(
  root: ImportNode,
  target: Module,
  options: FolderImportOptions,
): Promise<FolderImportResult> {
  updateTreeTitles(root, options.stripPrefix);
  const createdModules: string[] = [];
  const createdPages: string[] = [];
  const pagesToSave: Array<{ pageId: string; node: ImportNode; blocks: BlockRecord[] }> = [];
  const byTitle = new Map<string, TargetRef[]>();
  const byAlias = new Map<string, TargetRef[]>();
  const byPath = new Map<string, TargetRef>();
  let unresolved = 0;

  function register(node: ImportNode, ref: ImportTarget): void {
    node.target = ref;
    const targetRef: TargetRef & { aliases?: string[] } = {
      ...ref,
      title: node.title,
      path: node.path,
      aliases: node.aliases,
    };
    addTarget(byTitle, byPath, byAlias, targetRef);
  }

  function ensurePageChildrenKind(node: ImportNode): void {
    if (node.kind === 'page' && node.children.some((child) => child.kind === 'module')) {
      throw new Error(`「${node.title}」是页面，但下面还有子模块。`);
    }
  }

  async function createNode(node: ImportNode, parentModuleId: string, parentPageId: string | null): Promise<void> {
    ensurePageChildrenKind(node);

    if (node.kind === 'module') {
      const created = await api.createModule({
        title: node.title,
        icon: node.isFolder ? '📁' : '📄',
        accent: target.accent,
        isPublic: target.isPublic,
        parentId: parentModuleId,
      });
      createdModules.push(created.module.id);
      register(node, { kind: 'module', id: created.module.id, title: node.title });

      // Markdown 文件被手动改成子模块时，内容放进一个概述页。
      if (!node.isFolder) {
        const overview = await api.createPage({
          moduleId: created.module.id,
          parentId: null,
          title: `${node.title} · 概述`,
          icon: '📄',
        });
        createdPages.push(overview.page.id);
        node.overviewPageId = overview.page.id;
        pagesToSave.push({ pageId: overview.page.id, node, blocks: node.blocks });
      }

      for (const child of node.children) {
        await createNode(child, created.module.id, null);
      }
      return;
    }

    const created = await api.createPage({
      moduleId: parentModuleId,
      parentId: parentPageId,
      title: node.title,
      icon: '📄',
    });
    createdPages.push(created.page.id);
    register(node, { kind: 'page', id: created.page.id, title: node.title });
    pagesToSave.push({ pageId: created.page.id, node, blocks: node.blocks });

    for (const child of node.children) {
      await createNode(child, parentModuleId, created.page.id);
    }
  }

  try {
    if (root.kind === 'module') {
      await createNode(root, target.id, null);
    } else {
      await createNode(root, target.id, null);
    }

    // 第二遍：所有页面和模块 ID 已存在，解析链接后保存正文。
    for (const entry of pagesToSave) {
      const resolved = resolveBlocks(entry.blocks, byTitle, byAlias, byPath, entry.node.path);
      unresolved += resolved.unresolved;
      await api.saveContent(entry.pageId, resolved.blocks, extractPlainText(resolved.blocks));
    }

    return {
      root,
      modules: createdModules.length,
      pages: createdPages.length,
      unresolved,
    };
  } catch (error) {
    // 回滚：新页面保存后会自动上锁，先解锁再删。
    for (const pageId of [...createdPages].reverse()) {
      try {
        await api.setPageLock(pageId, false);
        await api.deletePage(pageId);
      } catch { /* best effort */ }
    }
    for (const moduleId of [...createdModules].reverse()) {
      try { await api.deleteModule(moduleId); } catch { /* best effort */ }
    }
    throw error;
  }
}
