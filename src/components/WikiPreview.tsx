import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, FileText, FolderTree, Globe2, Loader2, X } from 'lucide-react';
import { api } from '../api';
import type { Module, Page, PageMeta, Theme } from '../types';
import { PublicBlockEditor } from '../public/PublicBlockEditor';

type PreviewTarget =
  | { kind: 'page'; id: string }
  | { kind: 'module'; id: string }
  | { kind: 'external'; href: string }
  | null;

function parseTarget(href: string | null): PreviewTarget {
  if (!href) return null;
  if (/^https?:\/\//i.test(href)) return { kind: 'external', href };
  const page = href.match(/^\/page\/([^/?#]+)/);
  if (page) return { kind: 'page', id: page[1] };
  const module = href.match(/^\/module\/([^/?#]+)/);
  if (module) return { kind: 'module', id: module[1] };
  return null;
}

export function WikiPreview({
  href,
  mode,
  pages,
  modules,
  theme,
  onClose,
}: {
  href: string | null;
  mode: 'admin' | 'public';
  pages: PageMeta[];
  modules: Module[];
  theme: Theme;
  onClose: () => void;
}) {
  const target = parseTarget(href);
  const navigate = useNavigate();
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!target || target.kind !== 'page') {
      setPage(null);
      setError('');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    setPage(null);
    const request = mode === 'public'
      ? api.publicPage(target.id)
      : api.getPage(target.id);
    request
      .then((result) => { if (!cancelled) setPage(result.page); })
      .catch(() => { if (!cancelled) setError('这个页面不存在，或者没有公开。'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [href, mode]);

  useEffect(() => {
    if (!href) return;
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handle);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', handle);
    };
  }, [href, onClose]);

  if (!href || !target) return null;

  const module = target.kind === 'module' ? modules.find((item) => item.id === target.id) : null;
  const modulePages = target.kind === 'module'
    ? pages.filter((item) => item.moduleId === target.id)
    : [];
  const pageModule = page ? modules.find((item) => item.id === page.moduleId) : null;
  const externalUrl = target.kind === 'external' ? target.href : '';
  const externalHost = (() => {
    try { return new URL(externalUrl).hostname; } catch { return '外部链接'; }
  })();
  const title = target.kind === 'module'
    ? module?.title || '模块'
    : target.kind === 'external'
      ? externalHost
      : page?.title || '页面';
  const icon = target.kind === 'module' ? module?.icon || '📦' : target.kind === 'external' ? '🔗' : page?.icon || '📄';

  function goToTarget() {
    if (!target) return;
    if (target.kind === 'external') {
      // Use a real anchor so the public editor's window.open preview guard
      // cannot swallow the explicit "转到页面" action.
      const anchor = document.createElement('a');
      anchor.href = target.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.click();
      return;
    }
    if (target.kind === 'page') navigate(`/page/${target.id}`);
    else navigate(`/module/${target.id}`);
    onClose();
  }

  return (
    <div className="wiki-preview-backdrop" onMouseDown={onClose}>
      <section
        className="wiki-preview-window"
        role="dialog"
        aria-label={`快速预览：${title}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="wiki-preview-head">
          <div className="wiki-preview-heading">
            <span className="wiki-preview-icon">{icon}</span>
            <div>
              <span className="eyebrow">QUICK VIEW</span>
              <h2>{title}</h2>
              <p>
                {target.kind === 'module'
                  ? `模块 · ${modulePages.length} 个页面`
                  : target.kind === 'external'
                    ? '外部链接 · 确认后再打开'
                    : pageModule?.title || '页面'}
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭预览">
            <X size={17} />
          </button>
        </header>

        <div className="wiki-preview-body">
          {target.kind === 'external' ? (
            <div className="wiki-preview-module">
              <div className="wiki-preview-module-mark"><Globe2 size={22} /></div>
              <p>这是一个外部链接。小窗只做确认，不会在后台打开新标签。</p>
              <code className="wiki-preview-external-url">{externalUrl}</code>
            </div>
          ) : target.kind === 'module' ? (
            <div className="wiki-preview-module">
              <div className="wiki-preview-module-mark"><FolderTree size={22} /></div>
              <p>这是一个模块。这里列出它直接包含的页面；完整内容可以分别打开页面查看。</p>
              {modulePages.length ? (
                <div className="wiki-preview-page-list">
                  {modulePages.map((item) => (
                    <div key={item.id} className="wiki-preview-page-row">
                      <span>{item.icon}</span>
                      <strong>{item.title}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="wiki-preview-empty">这个模块还没有页面。</p>
              )}
            </div>
          ) : loading ? (
            <div className="wiki-preview-state"><Loader2 size={18} className="spin" /> 正在读取内容…</div>
          ) : error ? (
            <div className="wiki-preview-state"><FileText size={18} /> {error}</div>
          ) : page ? (
            page.blocks.length ? (
              <PublicBlockEditor
                blocks={page.blocks}
                pages={pages}
                modules={modules}
                theme={theme}
                onLinkClick={() => undefined}
              />
            ) : (
              <div className="wiki-preview-state"><FileText size={18} /> 这张页面还没有内容。</div>
            )
          ) : null}
        </div>

        <footer className="wiki-preview-foot">
          <span>快速预览 · 不离开当前页面</span>
          <span className="wiki-preview-foot-actions">
            <button type="button" className="wiki-preview-goto" onClick={goToTarget}>
              {target.kind === 'external' ? <ExternalLink size={11} /> : <FileText size={11} />}
              转到页面
            </button>
            <span><kbd>Esc</kbd> 关闭</span>
          </span>
        </footer>
      </section>
    </div>
  );
}
