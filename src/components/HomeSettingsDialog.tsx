import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../state/AppContext';
import { useToast } from './Toast';
import { resizeImageFile } from '../image';
import { getErrorMessage } from '../utils';
import type { HomeSettings, PageMeta, Module } from '../types';
import '../styles/home.css';

export function HomeSettingsDialog({ onClose }: { onClose: () => void }) {
  const { data, refresh } = useApp();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<HomeSettings>(() => ({
    ...data!.site.home,
    featurePageIds: [...data!.site.home.featurePageIds],
    featuredModuleIds: [...data!.site.home.featuredModuleIds],
    moduleCopy: { ...data!.site.home.moduleCopy },
    backgroundCrop: { ...data!.site.home.backgroundCrop },
  }));
  const pages = data?.pages || [];
  const modules = data?.modules || [];
  const selectedModules = draft.featuredModuleIds
    .map((id) => modules.find((module) => module.id === id))
    .filter((module): module is Module => Boolean(module));

  function togglePage(page: PageMeta) {
    const exists = draft.featurePageIds.includes(page.id);
    if (!exists && draft.featurePageIds.length >= 4) {
      setError('首页卡片最多选择 4 个页面。');
      return;
    }
    setError('');
    setDraft((current) => ({
      ...current,
      featurePageIds: exists ? current.featurePageIds.filter((id) => id !== page.id) : [...current.featurePageIds, page.id],
    }));
  }

  function toggleModule(module: Module) {
    const exists = draft.featuredModuleIds.includes(module.id);
    setDraft((current) => ({
      ...current,
      featuredModuleIds: exists ? current.featuredModuleIds.filter((id) => id !== module.id) : [...current.featuredModuleIds, module.id],
      moduleCopy: exists
        ? current.moduleCopy
        : { ...current.moduleCopy, [module.id]: { title: module.title, description: '', visible: true } },
    }));
  }

  async function uploadBackground(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const prepared = await resizeImageFile(file, 1800, 0.86);
      const result = await api.upload(prepared, 'note');
      setDraft((current) => ({ ...current, backgroundUrl: result.url }));
    } catch (uploadError) {
      setError(getErrorMessage(uploadError));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function save() {
    if (!data) return;
    setSaving(true);
    setError('');
    try {
      await api.updateSite({
        name: data.site.name,
        tagline: data.site.tagline,
        logoUrl: data.site.logoUrl,
        copy: data.site.copy,
        visibility: data.site.visibility,
        sections: data.site.sections,
        pageCopy: data.site.pageCopy,
        home: draft,
      });
      await refresh();
      toast('首页设置已保存。', 'success');
      onClose();
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  const crop = draft.backgroundCrop;

  return (
    <>
      <button type="button" className="home-settings-scrim" onClick={onClose} aria-label="关闭首页设置" />
      <section className="home-settings-dialog" role="dialog" aria-modal="true" aria-label="首页设置">
        <header className="home-settings-head">
          <div>
            <span className="home-settings-kicker">HOME / 首页设置</span>
            <h2>首页卡片与精选模块</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭"><X size={17} /></button>
        </header>
        {error ? <div className="home-settings-error">{error}</div> : null}
        <div className="home-settings-body">
          <section className="home-settings-block">
            <div className="home-settings-block-head"><div><h3>卡片页面</h3><p>按顺序选择最多 4 个页面，左卡会显示当前页和前后页。</p></div><span>{draft.featurePageIds.length}/4</span></div>
            <div className="home-settings-list">
              {pages.map((page) => (
                <label key={page.id} className="home-settings-check">
                  <input type="checkbox" checked={draft.featurePageIds.includes(page.id)} onChange={() => togglePage(page)} />
                  <span><strong>{page.title}</strong><small>{page.icon || '页面'} · {page.chars} 字</small></span>
                </label>
              ))}
            </div>
          </section>

          <section className="home-settings-block">
            <div className="home-settings-block-head"><div><h3>精选模块</h3><p>选择要出现在首页的模块，可修改标题和说明；少于 5 个时不会自动移动。</p></div><span>{draft.featuredModuleIds.length} 个</span></div>
            <label className="home-settings-title-field"><span>区块标题</span><input value={draft.modulesTitle || ''} maxLength={20} placeholder="精选模块" onChange={(event) => setDraft((current) => ({ ...current, modulesTitle: event.target.value }))} /></label>
            <div className="home-settings-list">
              {modules.map((module) => (
                <label key={module.id} className="home-settings-check">
                  <input type="checkbox" checked={draft.featuredModuleIds.includes(module.id)} onChange={() => toggleModule(module)} />
                  <span><strong>{module.title}</strong><small>{module.icon || '模块'} · {module.isPublic ? '公开' : '私密'}</small></span>
                </label>
              ))}
            </div>
            {selectedModules.length ? (
              <div className="home-settings-copy-list">
                {selectedModules.map((module) => {
                  const copy = draft.moduleCopy[module.id] || {};
                  return (
                    <div className="home-settings-copy" key={module.id}>
                      <strong>{module.title}</strong>
                      <input
                        value={copy.title || ''}
                        placeholder="显示标题"
                        onChange={(event) => setDraft((current) => ({
                          ...current,
                          moduleCopy: { ...current.moduleCopy, [module.id]: { ...copy, title: event.target.value } },
                        }))}
                      />
                      <input
                        value={copy.description || ''}
                        placeholder="一句话说明"
                        onChange={(event) => setDraft((current) => ({
                          ...current,
                          moduleCopy: { ...current.moduleCopy, [module.id]: { ...copy, description: event.target.value } },
                        }))}
                      />
                      <label className="home-settings-visible">
                        <input
                          type="checkbox"
                          checked={copy.visible !== false}
                          onChange={(event) => setDraft((current) => ({
                            ...current,
                            moduleCopy: { ...current.moduleCopy, [module.id]: { ...copy, visible: event.target.checked } },
                          }))}
                        />
                        显示
                      </label>
                    </div>
                  );
                })}
              </div>
            ) : null}
            <label className="home-settings-speed">移动速度
              <input type="range" min="8" max="120" step="1" value={draft.moduleSpeed || 42} onChange={(event) => setDraft((current) => ({ ...current, moduleSpeed: Number(event.target.value) }))} />
              <span>{draft.moduleSpeed || 42} 秒 / 轮</span>
            </label>
            <small className="home-settings-hint">数值越大越慢；少于 5 个模块时不会移动。</small>
          </section>

          <section className="home-settings-block">
            <div className="home-settings-block-head"><div><h3>卡片背景</h3><p>上传一张图，拖动焦点和缩放；原图不会被裁掉。</p></div></div>
            <div className="home-settings-background">
              <div className="home-settings-preview">
                {draft.backgroundUrl ? (
                  <>
                    <span className="home-settings-preview-image" style={{
                      backgroundImage: `url(${draft.backgroundUrl})`,
                      backgroundSize: `${crop.zoom * 100}%`,
                      backgroundPosition: `${crop.x}% ${crop.y}%`,
                      opacity: Math.max(0, Math.min(100, draft.backgroundOpacity ?? 100)) / 100,
                    }} />
                    {(draft.backgroundOverlay ?? 28) > 0 ? (
                      <span className="home-settings-preview-veil" style={{ backgroundColor: `rgba(24,18,12,${Math.max(0, Math.min(100, draft.backgroundOverlay ?? 28)) / 100})` }} />
                    ) : null}
                  </>
                ) : <><ImagePlus size={24} /><span>还没有背景图</span></>}
              </div>
              <div className="home-settings-controls">
                <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { void uploadBackground(event.target.files?.[0]); }} />
                <button type="button" className="btn btn-ghost" onClick={() => inputRef.current?.click()} disabled={uploading}>
                  {uploading ? <Loader2 size={13} className="spin" /> : <ImagePlus size={13} />}
                  {draft.backgroundUrl ? '更换背景' : '上传背景'}
                </button>
                <label>横向焦点 <input type="range" min="0" max="100" value={crop.x} onChange={(event) => setDraft((current) => ({ ...current, backgroundCrop: { ...current.backgroundCrop, x: Number(event.target.value) } }))} /></label>
                <label>纵向焦点 <input type="range" min="0" max="100" value={crop.y} onChange={(event) => setDraft((current) => ({ ...current, backgroundCrop: { ...current.backgroundCrop, y: Number(event.target.value) } }))} /></label>
                <label>缩放 <input type="range" min="1" max="3" step="0.05" value={crop.zoom} onChange={(event) => setDraft((current) => ({ ...current, backgroundCrop: { ...current.backgroundCrop, zoom: Number(event.target.value) } }))} /></label>
                <label>背景透明度 <input type="range" min="0" max="100" step="1" value={draft.backgroundOpacity ?? 100} onChange={(event) => setDraft((current) => ({ ...current, backgroundOpacity: Number(event.target.value) }))} /></label>
                <label>暗色遮罩 <input type="range" min="0" max="100" step="1" value={draft.backgroundOverlay ?? 28} onChange={(event) => setDraft((current) => ({ ...current, backgroundOverlay: Number(event.target.value) }))} /></label>
                {draft.backgroundUrl ? <button type="button" className="home-settings-remove" onClick={() => setDraft((current) => ({ ...current, backgroundUrl: '' }))}>移除背景</button> : null}
              </div>
            </div>
          </section>
        </div>
        <footer className="home-settings-foot">
          <span>卡片会使用页面第一张图片；没有图片时使用页面图标。</span>
          <div><button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>取消</button><button type="button" className="btn btn-primary" onClick={() => { void save(); }} disabled={saving}>{saving ? <Loader2 size={13} className="spin" /> : null}保存设置</button></div>
        </footer>
      </section>
    </>
  );
}
