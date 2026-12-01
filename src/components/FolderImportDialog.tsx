import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileText, Folder, FolderOpen, Loader2, Upload, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { useToast } from './Toast';
import { getErrorMessage } from '../utils';
import type { Module } from '../types';
import {
  buildImportTree,
  canChangeNodeKind,
  collectTitles,
  countImportNodes,
  runFolderImport,
  updateTreeTitles,
  type ImportKind,
  type ImportNode,
} from '../folderImport';
import '../styles/folder-import.css';

type Props = {
  target: Module;
  onClose: () => void;
};

export function FolderImportDialog({ target, onClose }: Props) {
  const { refresh, data } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [root, setRoot] = useState<ImportNode | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [stripPrefix, setStripPrefix] = useState(true);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    inputRef.current?.setAttribute('webkitdirectory', '');
    inputRef.current?.setAttribute('directory', '');
  }, []);

  useEffect(() => {
    if (!root) return;
    updateTreeTitles(root, stripPrefix);
    setRoot({ ...root });
  }, [stripPrefix]);

  const stats = useMemo(() => root ? countImportNodes(root) : { modules: 0, pages: 0 }, [root]);
  const duplicateTitles = useMemo(() => {
    if (!root) return [];
    const counts = collectTitles(root);
    return [...counts.entries()].filter(([, count]) => count > 1).map(([title]) => title);
  }, [root]);
  const existingTitles = useMemo(() => new Set(
    (data?.pages || []).map((page) => page.title.trim().toLowerCase()),
  ), [data?.pages]);

  async function chooseFiles(files: FileList | null) {
    if (!files?.length) return;
    setLoading(true);
    setError('');
    try {
      const result = await buildImportTree(Array.from(files), { stripPrefix });
      setRoot(result.root);
      setSkipped(result.skipped);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
      setRoot(null);
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function changeKind(node: ImportNode, kind: ImportKind) {
    const check = canChangeNodeKind(node, kind);
    if (!check.ok) {
      setError(check.message || '这个节点不能改成该类型。');
      return;
    }
    node.kind = kind;
    setError('');
    setRoot(root ? { ...root } : null);
  }

  async function startImport() {
    if (!root || importing) return;
    setImporting(true);
    setError('');
    try {
      const result = await runFolderImport(root, target, { stripPrefix });
      await refresh();
      const href = result.root.target?.kind === 'module'
        ? `/module/${result.root.target.id}`
        : `/page/${result.root.target?.id}`;
      toast(`导入完成：${result.modules} 个模块，${result.pages} 个页面。`, 'success');
      onClose();
      navigate(href);
    } catch (importError) {
      setError(getErrorMessage(importError));
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <button type="button" className="folder-import-scrim" onClick={onClose} aria-label="关闭导入" />
      <section className="folder-import-dialog" role="dialog" aria-modal="true" aria-label="导入 Markdown 文件夹">
        <header className="folder-import-head">
          <div>
            <span className="eyebrow"><Upload size={12} /> IMPORT / 文件夹导入</span>
            <h2>导入到「{target.title}」</h2>
            <p>根文件夹默认生成子模块；文件夹里的 md 默认是页面。导入前可以逐项调整类型。</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭" disabled={importing}>
            <X size={17} />
          </button>
        </header>

        <div className="folder-import-toolbar">
          <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()} disabled={loading || importing}>
            {loading ? <Loader2 size={15} className="spin" /> : <FolderOpen size={15} />}
            {root ? '重新选择文件夹' : '选择文件夹'}
          </button>
          <label className="folder-import-check">
            <input type="checkbox" checked={stripPrefix} onChange={(event) => setStripPrefix(event.target.checked)} disabled={importing} />
            去掉文件名前的数字前缀
          </label>
          {skipped ? <span className="folder-import-skip">已跳过 {skipped} 个非 md 文件</span> : null}
        </div>

        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".md,.markdown,text/markdown,text/plain"
          hidden
          onChange={(event) => { void chooseFiles(event.target.files); }}
        />

        {error ? <div className="folder-import-error"><AlertTriangle size={14} /> {error}</div> : null}

        {!root ? (
          <div className="folder-import-empty">
            <Folder size={30} />
            <strong>{loading ? '正在读取文件夹…' : '选择一个包含 Markdown 的文件夹'}</strong>
            <span>会在「{target.title}」下生成一个默认子模块，md 文件默认是页面。</span>
          </div>
        ) : (
          <>
            <div className="folder-import-stats">
              <span>目标模块：<strong>{target.title}</strong></span>
              <span>子模块 {stats.modules}</span>
              <span>页面 {stats.pages}</span>
            </div>
            {duplicateTitles.length ? (
              <div className="folder-import-warning">
                <AlertTriangle size={13} /> 标题重复：{duplicateTitles.join('、')}。导入后同名链接可能无法确定目标。
              </div>
            ) : null}
            <div className="folder-import-tree" role="tree">
              <ImportRow
                node={root}
                depth={0}
                existingTitles={existingTitles}
                onChangeKind={changeKind}
                disabled={importing}
              />
            </div>
          </>
        )}

        <footer className="folder-import-foot">
          <span>类型可改为「页面 / 子模块」；导入失败会回滚本次创建的内容。</span>
          <div>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={importing}>取消</button>
            <button type="button" className="btn btn-primary" onClick={() => { void startImport(); }} disabled={!root || importing || loading}>
              {importing ? <Loader2 size={15} className="spin" /> : <Upload size={15} />}
              {importing ? '导入中…' : '开始导入'}
            </button>
          </div>
        </footer>
      </section>
    </>
  );
}

function ImportRow({
  node,
  depth,
  existingTitles,
  onChangeKind,
  disabled,
}: {
  node: ImportNode;
  depth: number;
  existingTitles: Set<string>;
  onChangeKind: (node: ImportNode, kind: ImportKind) => void;
  disabled: boolean;
}) {
  const duplicate = existingTitles.has(node.title.trim().toLowerCase());
  return (
    <>
      <div className="folder-import-row" style={{ paddingLeft: 12 + depth * 18 }}>
        <span className="folder-import-icon">
          {node.isFolder ? <Folder size={15} /> : <FileText size={14} />}
        </span>
        <span className="folder-import-name">
          {node.title}
          {node.isFolder ? <em>{node.children.length} 项</em> : null}
          {duplicate ? <i>同名已存在</i> : null}
        </span>
        <select
          value={node.kind}
          onChange={(event) => onChangeKind(node, event.target.value as ImportKind)}
          disabled={disabled}
          aria-label={`${node.title} 类型`}
        >
          <option value="page">页面</option>
          <option value="module">子模块</option>
        </select>
      </div>
      {node.children.map((child) => (
        <ImportRow
          key={child.path}
          node={child}
          depth={depth + 1}
          existingTitles={existingTitles}
          onChangeKind={onChangeKind}
          disabled={disabled}
        />
      ))}
    </>
  );
}
