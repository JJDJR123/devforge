import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useToast } from '../components/Toast';
import { useApp } from '../state/AppContext';
import type {
  ResumeCatalogPage,
  ResumeCatalogPortfolio,
  ResumeCatalogProject,
  ResumeCustom,
  ResumePick,
  ResumeSettings,
} from '../types';
import { getErrorMessage } from '../utils';
import '../styles/resume.css';

type Catalog = {
  projects: ResumeCatalogProject[];
  pages: ResumeCatalogPage[];
  portfolio: ResumeCatalogPortfolio[];
};

type PickDraft = { enabled: boolean; order: number };

const EMPTY_SETTINGS: ResumeSettings = {
  published: false,
  name: '杨浩源',
  role: '战斗策划',
  tagline: '关注手感、节奏与可读性',
  bio: '用作品说话：横版小品、射击手感练习，以及战斗手感笔记。',
  picks: [],
  customs: [],
};

function pickKey(source: string, id: string) {
  return `${source}:${id}`;
}

function draftsFrom(settings: ResumeSettings, catalog: Catalog): Record<string, PickDraft> {
  const saved = new Map(settings.picks.map((pick) => [pickKey(pick.source, pick.id), pick]));
  const drafts: Record<string, PickDraft> = {};
  catalog.projects.forEach((item, index) => {
    const pick = saved.get(pickKey('project', item.id));
    drafts[pickKey('project', item.id)] = { enabled: Boolean(pick?.enabled), order: pick?.order ?? index + 1 };
  });
  catalog.pages.forEach((item, index) => {
    const pick = saved.get(pickKey('page', item.id));
    drafts[pickKey('page', item.id)] = { enabled: Boolean(pick?.enabled), order: pick?.order ?? index + 1 };
  });
  catalog.portfolio.forEach((item, index) => {
    const pick = saved.get(pickKey('portfolio', item.id));
    drafts[pickKey('portfolio', item.id)] = { enabled: Boolean(pick?.enabled), order: pick?.order ?? index + 1 };
  });
  return drafts;
}

function newCustom(order: number): ResumeCustom {
  return {
    id: crypto.randomUUID(),
    title: '',
    blurb: '',
    body: '',
    coverGlyph: '',
    coverUrl: '',
    roleLabel: '自定义',
    order,
    enabled: true,
  };
}

export function HiringView() {
  const { toast } = useToast();
  const { setResumePublished } = useApp();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<ResumeSettings>(EMPTY_SETTINGS);
  const [catalog, setCatalog] = useState<Catalog>({ projects: [], pages: [], portfolio: [] });
  const [drafts, setDrafts] = useState<Record<string, PickDraft>>({});
  const [customs, setCustoms] = useState<ResumeCustom[]>([]);
  const [missing, setMissing] = useState<ResumePick[]>([]);
  const [facts, setFacts] = useState<Array<{ when: string; title: string; detail: string }>>([]);
  const [savedSnapshot, setSavedSnapshot] = useState('');

  const snapshot = useMemo(() => JSON.stringify({ settings, drafts, customs }), [settings, drafts, customs]);
  const dirty = Boolean(savedSnapshot) && snapshot !== savedSnapshot;

  useEffect(() => {
    let cancelled = false;
    api.adminResume()
      .then((result) => {
        if (cancelled) return;
        const nextDrafts = draftsFrom(result.settings, result.catalog);
        const nextCustoms = result.settings.customs;
        setSettings(result.settings);
        setCatalog(result.catalog);
        setDrafts(nextDrafts);
        setCustoms(nextCustoms);
        setMissing(result.missing);
        setFacts(result.facts);
        setSavedSnapshot(JSON.stringify({
          settings: result.settings,
          drafts: nextDrafts,
          customs: nextCustoms,
        }));
        setLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        toast(getErrorMessage(error), 'error');
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [toast]);

  function updateDraft(key: string, patch: Partial<PickDraft>) {
    setDrafts((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  }

  function updateCustom(id: string, patch: Partial<ResumeCustom>) {
    setCustoms((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  async function uploadCover(id: string, file: File) {
    try {
      const uploaded = await api.upload(file, 'note');
      updateCustom(id, { coverUrl: uploaded.url });
      toast('封面已上传，记得保存。', 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    }
  }

  async function persist() {
    const incomplete = customs.find((item) => item.enabled && !item.title.trim());
    if (incomplete) {
      toast('要展示的自定义条目需要标题。', 'error');
      return false;
    }
    const picks: ResumePick[] = [];
    for (const [key, draft] of Object.entries(drafts)) {
      if (!draft?.enabled) continue;
      const [source, id] = key.split(':');
      if (source !== 'project' && source !== 'page' && source !== 'portfolio') continue;
      picks.push({ source, id, enabled: true, order: Number(draft.order) || 0 });
    }
    setSaving(true);
    try {
      const result = await api.saveResume({
        published: settings.published,
        name: settings.name,
        role: settings.role,
        tagline: settings.tagline,
        bio: settings.bio,
        picks,
        customs: customs.filter((item) => item.title.trim()),
      });
      const nextDrafts = draftsFrom(result.settings, result.catalog);
      setSettings(result.settings);
      setCatalog(result.catalog);
      setDrafts(nextDrafts);
      setCustoms(result.settings.customs);
      setMissing(result.missing);
      setFacts(result.facts);
      setSavedSnapshot(JSON.stringify({
        settings: result.settings,
        drafts: nextDrafts,
        customs: result.settings.customs,
      }));
      setResumePublished(result.settings.published);
      setSaving(false);
      return true;
    } catch (error) {
      toast(getErrorMessage(error), 'error');
      setSaving(false);
      return false;
    }
  }

  async function save() {
    const ok = await persist();
    if (ok) toast('求职模式已保存。', 'success');
  }

  async function preview(path: '/resume' | '/') {
    const ok = dirty ? await persist() : true;
    if (!ok) return;
    sessionStorage.setItem('devforge.resumePreview', '1');
    if (path === '/') sessionStorage.setItem('devforge.entry', 'guest');
    window.location.assign(path);
  }

  if (loading) {
    return <div className="hiring-page"><p className="hire-hint">正在读取求职模式…</p></div>;
  }

  return (
    <div className="hiring-page">
      <h1>求职模式</h1>
      <p className="hiring-lead">仅管理员可见、可编辑。默认不对访客开放：客人仍看到现在的大千图书馆。这里不公开联系方式，也不提供 PDF。</p>

      <section className="hire-panel">
        <h2>对访客开放</h2>
        <p className="hire-hint">
          默认关闭。关闭时，访客访问 <span className="resume-path">/</span> 仍是公开首页，打开 <span className="resume-path">/resume</span> 也会回到图书馆，公开接口不返回简历内容。
          打开并保存后，访客访问 <span className="resume-path">/</span> 会进入 <span className="resume-path">/resume</span>，并可以阅读简历。管理员在关闭时仍可预览和编辑。
        </p>
        <div className="hire-switch-row">
          <div>
            <strong>对访客开放</strong>
            <div className="sub" style={{ color: 'var(--ink-mute)', fontSize: '0.88em', marginTop: 4 }}>
              当前{dirty ? '未保存草稿' : '已保存'}：{settings.published ? '对访客开放' : '仅管理员'}
            </div>
          </div>
          <label className="hire-switch" title="对访客开放">
            <input
              type="checkbox"
              checked={settings.published}
              aria-label="对访客开放"
              onChange={(event) => setSettings({ ...settings, published: event.target.checked })}
            />
            <span className="slider" />
          </label>
        </div>
        <div className="hire-actions">
          <button type="button" className="resume-btn primary" onClick={() => { void preview('/resume'); }} disabled={saving}>
            预览简历
          </button>
          <button type="button" className="resume-btn" onClick={() => { void preview('/'); }} disabled={saving}>
            查看根路径
          </button>
        </div>
      </section>

      <section className="hire-panel">
        <h2>身份与简介</h2>
        <p className="hire-hint">写入访客简历概览首屏。这里不放邮箱、微信、电话，也不提供 PDF。</p>
        <div className="hire-grid">
          <label className="hire-field">姓名
            <input type="text" value={settings.name} onChange={(event) => setSettings({ ...settings, name: event.target.value })} />
          </label>
          <label className="hire-field">方向
            <input type="text" value={settings.role} onChange={(event) => setSettings({ ...settings, role: event.target.value })} />
          </label>
          <label className="hire-field full">一句话定位
            <input type="text" value={settings.tagline} onChange={(event) => setSettings({ ...settings, tagline: event.target.value })} />
          </label>
          <label className="hire-field full">简介
            <textarea value={settings.bio} onChange={(event) => setSettings({ ...settings, bio: event.target.value })} />
          </label>
        </div>
      </section>

      <section className="hire-panel">
        <h2>网站简历卡片</h2>
        <p className="hire-hint">勾选站内现有项目、笔记或作品集。数字越小越靠前。未公开的内容即使勾选，访客也看不到。</p>
        <PickGroup
          title="项目"
          empty="站内还没有小项目。"
          items={catalog.projects.map((item) => ({
            key: pickKey('project', item.id),
            title: item.title,
            sub: `现有项目${item.isPublic ? '' : ' · 未公开，访客看不到'}`,
          }))}
          drafts={drafts}
          onChange={updateDraft}
        />
        <PickGroup
          title="笔记"
          empty="站内还没有笔记。"
          items={catalog.pages.map((item) => ({
            key: pickKey('page', item.id),
            title: item.title,
            sub: `现有笔记 · ${item.moduleTitle}${item.isPublic ? '' : ' · 未公开，访客看不到'}`,
          }))}
          drafts={drafts}
          onChange={updateDraft}
        />
        <PickGroup
          title="作品集"
          empty="站内还没有作品集文件。"
          items={catalog.portfolio.map((item) => ({
            key: pickKey('portfolio', item.id),
            title: item.title,
            sub: `现有作品集${item.visible ? '' : ' · 未公开，访客看不到'}${item.originalName ? ` · ${item.originalName}` : ''}`,
          }))}
          drafts={drafts}
          onChange={updateDraft}
        />
        {missing.length ? (
          <p className="hire-warn">有 {missing.length} 条已选内容已从站内删除，保存后会移除。</p>
        ) : null}

        <div className="hire-actions">
          <button type="button" className="resume-btn" onClick={() => setCustoms((current) => [...current, newCustom(current.length + 1)])}>
            新建条目
          </button>
        </div>
        {customs.map((item, index) => (
          <div className="hire-new" key={item.id}>
            <h3>
              自定义条目 {index + 1}
              <span className="resume-chip">仅后台编辑</span>
            </h3>
            <div className="hire-grid">
              <label className="hire-field">标题
                <input type="text" value={item.title} onChange={(event) => updateCustom(item.id, { title: event.target.value })} />
              </label>
              <label className="hire-field">封面字
                <input type="text" value={item.coverGlyph} placeholder="留空则用标题首字" onChange={(event) => updateCustom(item.id, { coverGlyph: event.target.value })} />
              </label>
              <label className="hire-field full">一句话
                <input type="text" value={item.blurb} onChange={(event) => updateCustom(item.id, { blurb: event.target.value })} />
              </label>
              <label className="hire-field full">详情补充
                <textarea value={item.body} onChange={(event) => updateCustom(item.id, { body: event.target.value })} />
              </label>
              <label className="hire-field">标签
                <input type="text" value={item.roleLabel} onChange={(event) => updateCustom(item.id, { roleLabel: event.target.value })} />
              </label>
              <label className="hire-field">排序
                <input type="number" value={item.order} onChange={(event) => updateCustom(item.id, { order: Number(event.target.value) })} />
              </label>
              <div className="hire-field full">封面
                <div className="hire-cover-row">
                  {item.coverUrl ? <img src={item.coverUrl} alt="" /> : null}
                  <input
                    type="text"
                    value={item.coverUrl}
                    placeholder="站内图片地址，或上传"
                    onChange={(event) => updateCustom(item.id, { coverUrl: event.target.value })}
                  />
                  <label className="resume-btn">
                    上传封面
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file) void uploadCover(item.id, file);
                      }}
                    />
                  </label>
                </div>
              </div>
              <label className="hire-field" style={{ justifyContent: 'flex-end' }}>
                <span>&nbsp;</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ink)' }}>
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    style={{ accentColor: '#a93226', width: 18, height: 18 }}
                    onChange={(event) => updateCustom(item.id, { enabled: event.target.checked })}
                  />
                  展示在简历页
                </span>
              </label>
            </div>
            <div className="hire-actions">
              <button type="button" className="resume-btn ghost" onClick={() => setCustoms((current) => current.filter((entry) => entry.id !== item.id))}>
                删除这条
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="hire-panel">
        <h2>经历</h2>
        <p className="hire-hint">只展示已知事实，不能在这里改写成别的公司或履历。</p>
        {facts.map((fact) => (
          <div className="resume-tl" key={fact.title}>
            <div className="resume-when">{fact.when}</div>
            <div><strong>{fact.title}</strong></div>
          </div>
        ))}
      </section>

      <div className="hire-actions">
        <button type="button" className="resume-btn primary" onClick={() => { void save(); }} disabled={saving}>
          {saving ? '保存中…' : '保存'}
        </button>
        <button type="button" className="resume-btn" onClick={() => { void preview('/resume'); }} disabled={saving}>
          预览简历
        </button>
      </div>
    </div>
  );
}

function PickGroup({
  title,
  empty,
  items,
  drafts,
  onChange,
}: {
  title: string;
  empty: string;
  items: Array<{ key: string; title: string; sub: string }>;
  drafts: Record<string, PickDraft>;
  onChange: (key: string, patch: Partial<PickDraft>) => void;
}) {
  return (
    <div className="hire-group">
      <h3>{title}</h3>
      {items.length ? (
        <div className="hire-list">
          {items.map((item) => {
            const draft = drafts[item.key] || { enabled: false, order: 0 };
            return (
              <div className="hire-pick" key={item.key}>
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  aria-label={`展示 ${item.title}`}
                  onChange={(event) => onChange(item.key, { enabled: event.target.checked })}
                />
                <span>
                  <span className="title">{item.title}</span>
                  <span className="sub">{item.sub}</span>
                </span>
                <input
                  className="ord"
                  type="number"
                  value={draft.order}
                  aria-label={`${item.title} 的排序`}
                  onChange={(event) => onChange(item.key, { order: Number(event.target.value) })}
                />
              </div>
            );
          })}
        </div>
      ) : <p className="hire-hint">{empty}</p>}
    </div>
  );
}
