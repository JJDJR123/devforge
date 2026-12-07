import { useEffect, useState } from 'react';
import { Check, Loader2, PencilLine, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { api } from '../api';
import { useApp } from '../state/AppContext';
import { useToast } from '../components/Toast';
import { getErrorMessage } from '../utils';
import { DEFAULT_PAGE_COPY, pageCopyKeyForPath, pageCopyOf } from '../pageCopy';
import type { PageCopy } from '../types';
import '../styles/page-copy.css';

export function PageCopyEditor() {
  const { data, refresh } = useApp();
  const { toast } = useToast();
  const location = useLocation();
  const key = pageCopyKeyForPath(location.pathname);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<PageCopy | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [modulesTitle, setModulesTitle] = useState('精选模块');

  useEffect(() => {
    setOpen(false);
    setSaved(false);
  }, [location.pathname]);

  if (!key || !data) return null;
  const current = pageCopyOf(data.site, key);
  const fallback = DEFAULT_PAGE_COPY[key];

  function openEditor() {
    setDraft(current);
    setModulesTitle(data!.site.home?.modulesTitle || '精选模块');
    setSaved(false);
    setOpen(true);
  }

  async function save() {
    const pageKey = key;
    if (!draft || busy || !pageKey) return;
    setBusy(true);
    try {
      await api.updateSite({
        name: data!.site.name,
        tagline: data!.site.tagline,
        logoUrl: data!.site.logoUrl,
        pageCopy: {
          ...(data!.site.pageCopy || {}),
          [pageKey]: { title: draft.title.trim() || fallback.title, description: draft.description.trim() || fallback.description },
        },
        home: { ...data!.site.home, modulesTitle: modulesTitle.trim() || '精选模块' },
      });
      await refresh();
      setSaved(true);
      toast('本页文案已保存。', 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="page-copy-trigger" onClick={openEditor} title="编辑本页文案">
        <PencilLine size={14} />
        <span>编辑本页文案</span>
      </button>

      {open && draft ? (
        <>
          <button type="button" className="page-copy-scrim" onClick={() => setOpen(false)} aria-label="关闭文案编辑" />
          <section className="page-copy-drawer" aria-label="编辑本页文案">
            <header className="page-copy-head">
              <div>
                <span className="eyebrow">PAGE COPY / 本页文案</span>
                <h2>{current.title}</h2>
                <p>改当前页面的标题、说明，以及首页精选模块标题；保存后立即生效。</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="关闭">
                <X size={17} />
              </button>
            </header>

            <div className="page-copy-fields">
              <label className="field">
                <span className="field-label">页面标题</span>
                <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={60} />
              </label>
              <label className="field">
                <span className="field-label">页面说明</span>
                <textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} maxLength={240} rows={3} />
              </label>
            </div>

            {key === 'dashboard' ? (
              <div className="page-copy-home-panel">
                <span>HOME / 首页专属</span>
                <label className="field page-copy-home-title">
                  <span className="field-label">精选模块标题</span>
                  <input value={modulesTitle} maxLength={20} placeholder="精选模块" onChange={(event) => setModulesTitle(event.target.value)} />
                </label>
                <p>这四个字会直接出现在首页蓝框区上方。卡片页面、模块选择、背景和速度仍在右上角「首页设置」。</p>
              </div>
            ) : null}

            <div className="page-copy-preview">
              <div className="page-copy-preview-bar"><i /><i /><i /><span>LIVE PREVIEW</span></div>
              <div className="page-copy-preview-body">
                <span className="page-copy-preview-kicker">大千 / {location.pathname}</span>
                <h3><Changed value={draft.title} previous={current.title} /></h3>
                <p><Changed value={draft.description} previous={current.description} /></p>
              </div>
            </div>

            <div className="page-copy-diff">
              <strong>改动预览</strong>
              <Diff label="标题" current={current.title} next={draft.title} />
              <Diff label="说明" current={current.description} next={draft.description} />
            </div>

            <footer className="page-copy-foot">
              {saved ? <span><Check size={13} /> 已保存，页面已更新</span> : <span>保存后会立即刷新当前页面</span>}
              <button type="button" className="btn btn-primary" onClick={() => { void save(); }} disabled={busy || !draft.title.trim()}>
                {busy ? <Loader2 size={15} className="spin" /> : <Check size={15} />} 保存本页文案
              </button>
            </footer>
          </section>
        </>
      ) : null}
    </>
  );
}

function Changed({ value, previous }: { value: string; previous: string }) {
  return value === previous ? <>{value}</> : <mark>{value || '（空）'}</mark>;
}

function Diff({ label, current, next }: { label: string; current: string; next: string }) {
  if (current === next) return null;
  return (
    <div className="page-copy-diff-row">
      <span>{label}</span>
      <em>{current}</em>
      <i>→</i>
      <b>{next || '（空）'}</b>
    </div>
  );
}
