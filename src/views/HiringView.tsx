import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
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
  ResumeAdmin,
  ResumeSection,
  ResumeWorkSection,
} from '../types';
import { getErrorMessage } from '../utils';
import '../styles/resume.css';

type Catalog = {
  projects: ResumeCatalogProject[];
  pages: ResumeCatalogPage[];
  portfolio: ResumeCatalogPortfolio[];
};

type PickDraft = Pick<ResumePick, 'enabled' | 'order' | 'title' | 'blurb' | 'coverUrl' | 'section' | 'layout' | 'focus' | 'action'>;

const EMPTY_SETTINGS: ResumeSettings = {
  published: false, revision: 0, publishedAt: null, sections: [], facts: [], achievement: '', heroCover: '', libraryIntro: '',
  name: '杨浩源',
  role: '战斗策划',
  tagline: '关注手感、节奏与可读性',
  bio: '用作品说话：横版小品、射击手感练习，以及战斗手感笔记。',
  picks: [],
  customs: [],
};

const RPG_CARD_ID = '13a9a909-dccb-43c8-92dc-2439867b8295';

const EDITOR_SECTIONS = [
  { id: 'hero', label: '首屏' },
  { id: 'works', label: '代表作品' },
  { id: 'prototypes', label: '可玩原型' },
  { id: 'demos', label: '独立游戏 Demo' },
  { id: 'experience', label: '项目经历' },
  { id: 'library', label: '图书馆' },
] as const;

type CatalogItem = { key: string; title: string; kind: '项目' | '笔记' | '文件'; note: string; available: boolean };

function catalogItems(catalog: Catalog): CatalogItem[] {
  return [
    ...catalog.projects.map((item) => ({ key: pickKey('project', item.id), title: item.title, kind: '项目' as const, note: item.description, available: item.isPublic })),
    ...catalog.pages.map((item) => ({ key: pickKey('page', item.id), title: item.title, kind: '笔记' as const, note: item.moduleTitle, available: item.isPublic })),
    ...catalog.portfolio.map((item) => ({ key: pickKey('portfolio', item.id), title: item.title, kind: '文件' as const, note: item.originalName, available: item.visible })),
  ];
}

function pickKey(source: string, id: string) {
  return `${source}:${id}`;
}

function draftsFrom(settings: ResumeSettings, catalog: Catalog): Record<string, PickDraft> {
  const saved = new Map(settings.picks.map((pick) => [pickKey(pick.source, pick.id), pick]));
  return Object.fromEntries(catalogItems(catalog).map(({ key }, index) => {
    const pick = saved.get(key);
    return [key, { layout: pick?.layout, focus: pick?.focus, action: pick?.action, enabled: Boolean(pick?.enabled), order: pick?.order ?? index + 1, title: pick?.title ?? '', blurb: pick?.blurb ?? '', coverUrl: pick?.coverUrl ?? '', section: pick?.section ?? 'works' }];
  }));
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
  const location = useLocation();
  const active = EDITOR_SECTIONS.find(({ id }) => location.hash === `#${id}`) ?? EDITOR_SECTIONS[0];
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [settings, setSettings] = useState<ResumeSettings>(EMPTY_SETTINGS);
  const [catalog, setCatalog] = useState<Catalog>({ projects: [], pages: [], portfolio: [] });
  const [drafts, setDrafts] = useState<Record<string, PickDraft>>({});
  const [customs, setCustoms] = useState<ResumeCustom[]>([]);
  const [missing, setMissing] = useState<ResumePick[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const items = useMemo(() => catalogItems(catalog), [catalog]);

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
        setLoadFailed(true);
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

  function updateSection(id: ResumeSection['id'], patch: Partial<ResumeSection>) {
    setSettings((current) => ({ ...current, sections: current.sections.map((entry) => entry.id === id ? { ...entry, ...patch } : entry) }));
  }

  async function uploadCover(file: File, applyUrl: (url: string) => void) {
    setSaving(true);
    try {
      const uploaded = await api.upload(file, 'note');
      applyUrl(uploaded.url);
      toast('封面已上传，记得保存。', 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function persist() {
    if (settings.portfolioUrl && !/^(https:\/\/[^\s/]+|\/(?!\/))/.test(settings.portfolioUrl.trim())) {
      setFeedback({ text: '完整作品集链接请使用 HTTPS 或站内地址。', error: true });
      return false;
    }
    const incomplete = customs.find((item) => item.enabled && !item.title.trim());
    if (incomplete) {
      setFeedback({ text: '要展示的自定义条目需要标题。', error: true });
      return false;
    }
    if (settings.facts.some((fact) => !fact.title.trim())) {
      setFeedback({ text: '请补齐项目经历的名称，或移除空条目。', error: true });
      return false;
    }
    const picks: ResumePick[] = [];
    for (const [key, draft] of Object.entries(drafts)) {
      if (!draft?.enabled) continue;
      const [source, id] = key.split(':');
      if (source !== 'project' && source !== 'page' && source !== 'portfolio') continue;
      picks.push({ source, id, ...draft });
    }
    return api.saveResume({ ...settings, picks, customs: customs.filter((item) => item.title.trim()) });
  }

  function applyResult(result: ResumeAdmin) {
    const nextDrafts = draftsFrom(result.settings, result.catalog);
    setSettings(result.settings);
    setCatalog(result.catalog);
    setDrafts(nextDrafts);
    setCustoms(result.settings.customs);
    setMissing(result.missing);
    setSavedSnapshot(JSON.stringify({ settings: result.settings, drafts: nextDrafts, customs: result.settings.customs }));
    setResumePublished(result.settings.published);
  }

  async function act(action: 'save' | 'preview' | 'publish' | 'close') {
    setSaving(true);
    setFeedback(null);
    try {
      const saved = action === 'close' || (!dirty && action !== 'save') ? null : await persist();
      if (saved === false) return;
      if (saved) applyResult(saved);
      if (action === 'preview') {
        window.location.assign('/resume?preview=1');
      } else if (action === 'publish' || action === 'close') {
        applyResult(await api.publishResume(saved?.settings.revision ?? settings.revision, action === 'publish'));
        setFeedback({ text: action === 'publish' ? '发布成功。点「查看已发布版」即可检查访客看到的页面。' : '求职模式已关闭，访客首页已恢复。' });
      } else {
        setFeedback({ text: '草稿已保存。你可以预览草稿，或发布本版让访客看到改动。' });
      }
    } catch (error) {
      setFeedback({ text: getErrorMessage(error), error: true });
    } finally {
      setSaving(false);
    }
  }

  const actions = (
    <div>
      <div className="hire-actions">
        <button type="button" className="resume-btn primary" onClick={() => void act('save')} disabled={saving}>保存草稿</button>
        <button type="button" className="resume-btn" onClick={() => void act('preview')} disabled={saving}>预览草稿</button>
        <button type="button" className="resume-btn" onClick={() => void act('publish')} disabled={saving}>发布本版</button>
        {settings.published ? <>
          <Link className="resume-btn" to="/resume" target="_blank" rel="noopener">查看已发布版</Link>
          <button type="button" className="resume-btn ghost" onClick={() => void act('close')} disabled={saving || dirty}>关闭求职模式</button>
        </> : null}
      </div>
      {feedback ? <p className={feedback.error ? 'hire-warn' : 'hire-hint'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p> : null}
    </div>
  );

  if (loading) {
    return <div className="hiring-page"><p className="hire-hint">正在读取求职模式…</p></div>;
  }

  if (loadFailed) return <div className="hiring-page"><p>暂时无法读取作品集草稿，请刷新重试。</p></div>;

  const section = settings.sections.find((item) => item.id === active.id);
  const cardSection = active.id === 'demos' || active.id === 'works' ? active.id : null;
  const rpg = customs.find((item) => item.id === RPG_CARD_ID);
  const selected = items.filter((item) => drafts[item.key]?.enabled);
  const cards = [
    ...selected.map((item) => ({ key: item.key, order: drafts[item.key].order, section: drafts[item.key].section ?? 'works', item, custom: undefined })),
    ...customs.filter((item) => item.id !== RPG_CARD_ID)
      .map((custom) => ({ key: custom.id, order: custom.order, section: custom.section ?? 'works', item: undefined, custom })),
  ];
  const works = cards.filter((card) => card.section === cardSection).sort((a, b) => a.order - b.order);
  const nextOrder = () => Math.max(0, ...works.map((item) => item.order)) + 1;

  function moveWork(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= works.length) return;
    const ordered = [...works];
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    const orderById = new Map(ordered.map(({ key }, position) => [key, position + 1]));
    setDrafts((current) => Object.fromEntries(Object.entries(current).map(([key, draft]) => {
      const order = orderById.get(key);
      return [key, order === undefined ? draft : { ...draft, order }];
    })));
    setCustoms((current) => current.map((item) => {
      const order = orderById.get(item.id);
      return order === undefined ? item : { ...item, order };
    }));
  }

  function renderCustom(item: ResumeCustom) {
    const isRpg = item.id === RPG_CARD_ID;
    return (
      <div className="hire-card-edit">
        <div className="hire-grid">
          <label className="hire-field">标题
            <input value={item.title} onChange={(event) => updateCustom(item.id, { title: event.target.value })} />
          </label>
          <label className="hire-field">标签
            <input value={item.roleLabel} onChange={(event) => updateCustom(item.id, { roleLabel: event.target.value })} />
          </label>
          {!isRpg ? <CardSectionField value={item.section} change={(section) => updateCustom(item.id, { section })} /> : null}
          <label className="hire-field full">卡片简介
            <input value={item.blurb} onChange={(event) => updateCustom(item.id, { blurb: event.target.value })} />
          </label>
          <label className="hire-field full">详情正文
            <textarea value={item.body} onChange={(event) => updateCustom(item.id, { body: event.target.value })} />
          </label>
          <PresentationFields value={item} change={(patch) => updateCustom(item.id, patch)} playable={isRpg || item.id === '79dbd1c7-87ed-4fac-a99a-46d0df35c5c3'} />
          <CoverField value={item.coverUrl} change={(coverUrl) => updateCustom(item.id, { coverUrl })}
            upload={(file) => void uploadCover(file, (coverUrl) => updateCustom(item.id, { coverUrl }))} />
          <label className="hire-field">无图片时的封面字
            <input value={item.coverGlyph} onChange={(event) => updateCustom(item.id, { coverGlyph: event.target.value })} />
          </label>
        </div>
        <div className="hire-actions hire-card-controls">
          <label><input type="checkbox" checked={item.enabled} onChange={(event) => updateCustom(item.id, { enabled: event.target.checked })} /> 展示此卡片</label>
          {isRpg ? (
            <Link className="resume-btn" to="/planning/games/rpg" target="_blank" rel="noopener">打开 RPG 小游戏</Link>
          ) : (
            <button type="button" className="resume-btn ghost" onClick={() => setCustoms((current) => current.filter((entry) => entry.id !== item.id))}>从草稿删除</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <fieldset className="hiring-page hire-editor" disabled={saving}>
      <header className="hire-toolbar">
        <div className="hire-toolbar-title">
          <h1>求职作品集</h1>
          <div className="hire-status">
            <span className={settings.published ? 'is-live' : undefined}>{settings.published ? '已对访客开放' : '仅管理员可见'}</span>
            <span>{dirty ? '有未保存修改' : '草稿已保存'}</span>
            {settings.publishedAt ? <time dateTime={settings.publishedAt}>上次发布 {new Date(settings.publishedAt).toLocaleString('zh-CN', {
              month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
            })}</time> : null}
          </div>
        </div>
        {actions}
      </header>

      <div className="hire-workspace">
        <nav className="hire-nav" aria-label="作品集区块">
          {EDITOR_SECTIONS.map(({ id, label }) => (
            <Link key={id} to={'#' + id} aria-current={active.id === id ? 'location' : undefined} onClick={() => { setPicking(false); setExpanded(null); }}>
              {label}
              {id === 'works' || id === 'demos' ? <span>{cards.filter((card) => card.section === id).length}</span> : null}
            </Link>
          ))}
        </nav>

        <section className="hire-panel hire-active-panel" id={active.id} aria-labelledby="hire-section-title">
          <div className="hire-section-header">
            <h2 id="hire-section-title">{active.label}</h2>
            {cardSection ? <div className="hire-section-actions">
              <button type="button" className="resume-btn primary" aria-expanded={picking} onClick={() => setPicking((current) => !current)}>{picking ? '关闭内容选择' : '添加站内作品'}</button>
              <button type="button" className="resume-btn" onClick={() => {
                const item = { ...newCustom(nextOrder()), section: cardSection };
                setCustoms((current) => [...current, item]);
                setExpanded(item.id);
                setPicking(false);
              }}>新建自定义卡片</button>
            </div> : null}
          </div>

          {section ? <details key={section.id} className="hire-section-options">
            <summary>区块显示设置{section.enabled ? '' : ' · 已隐藏'}</summary>
            <div className="hire-grid">
              <label className="hire-field">区块标题
                <input value={section.title} onChange={(event) => updateSection(section.id, { title: event.target.value })} />
              </label>
              <label className="hire-field">首页顺序（数字越小越靠前）
                <input type="number" value={section.order} onChange={(event) => updateSection(section.id, { order: Number(event.target.value) })} />
              </label>
              <label><input type="checkbox" checked={section.enabled} onChange={(event) => updateSection(section.id, { enabled: event.target.checked })} /> 展示此区块</label>
            </div>
          </details> : null}

          {active.id === 'hero' ? (
        <div className="hire-grid">
          <label className="hire-field">首屏主推作品
            <select value={settings.featuredKey || 'auto'} onChange={(event) => setSettings({ ...settings, featuredKey: event.target.value })}>
              <option value="auto">自动选择首个可玩 Demo</option>
              {settings.featuredKey && !['off', 'auto'].includes(settings.featuredKey) &&
                !selected.some((item) => item.available && item.key === settings.featuredKey) &&
                !customs.some((item) => item.enabled && 'custom:' + item.id === settings.featuredKey) &&
                <option value={settings.featuredKey}>原主推作品已移除，请重新选择</option>}
              <option value="off">关闭主推，展示个人简介</option>
              {selected.filter((item) => item.available).map((item) => <option key={item.key} value={item.key}>{drafts[item.key].title || item.title}</option>)}
              {customs.filter((item) => item.enabled && item.title).map((item) => <option key={item.id} value={'custom:' + item.id}>{item.title}</option>)}
            </select>
          </label>
          <label className="hire-field">首屏大标题
            <textarea maxLength={80} placeholder="留空时跟随主推作品，可换行" value={settings.headline || ''} onChange={(event) => setSettings({ ...settings, headline: event.target.value })} />
          </label>
          <label className="hire-field">完整作品集链接
            <input placeholder="https://…" value={settings.portfolioUrl || ''} onChange={(event) => setSettings({ ...settings, portfolioUrl: event.target.value })} />
          </label>
          <label className="hire-field">提取码
            <input maxLength={24} value={settings.accessCode || ''} onChange={(event) => setSettings({ ...settings, accessCode: event.target.value })} />
          </label>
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
          <label className="hire-field full">代表交付
            <input value={settings.achievement} onChange={(event) => setSettings({ ...settings, achievement: event.target.value })} />
          </label>
          <div className="hire-field full">
            <label className="hire-field">首屏封面地址
              <input value={settings.heroCover} onChange={(event) => setSettings({ ...settings, heroCover: event.target.value })} />
            </label>
            <label className="resume-btn">上传首屏封面
              <input type="file" accept="image/*" hidden onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void uploadCover(file, (heroCover) => setSettings((current) => ({ ...current, heroCover })));
              }} />
            </label>
          </div>
        </div>
          ) : null}

          {cardSection ? <>
            {picking ? <CatalogPicker items={items.filter((item) => !drafts[item.key]?.enabled)} onAdd={(item) => {
              updateDraft(item.key, { enabled: true, order: nextOrder(), section: cardSection });
              setExpanded(item.key);
              setPicking(false);
            }} /> : null}
            {missing.length ? <p className="hire-warn">有 {missing.length} 项已选作品的原内容已删除，保存草稿时会移除这些引用。</p> : null}
            {works.length ? <div className="hire-work-list">
              {works.map(({ key, item, custom }, index) => {
                const draft = drafts[key];
                const title = custom ? custom.title || '未命名作品' : draft.title || item?.title || '';
                const open = expanded === key;
                return (
                  <article className="hire-work-row" key={key}>
                    <button type="button" className="hire-work-toggle" aria-expanded={open} onClick={() => setExpanded(open ? null : key)}>
                      <span><strong>{title}</strong><small>{item ? item.kind + (item.available ? '' : ' · 原内容未公开') : custom?.enabled ? '自定义作品' : '自定义作品 · 已隐藏'}</small></span>
                      <span>{open ? '收起' : '编辑'}</span>
                    </button>
                    {open && works.length > 1 ? <div className="hire-order-actions">
                      <button type="button" className="resume-btn ghost" disabled={index === 0} onClick={() => moveWork(index, -1)}>上移作品</button>
                      <button type="button" className="resume-btn ghost" disabled={index === works.length - 1} onClick={() => moveWork(index, 1)}>下移作品</button>
                    </div> : null}
                    {open && custom ? renderCustom(custom) : null}
                    {open && item ? <div className="hire-card-edit">
                      <div className="hire-grid">
                        <label className="hire-field">展示标题
                          <input value={draft.title} placeholder={item.title} onChange={(event) => updateDraft(key, { title: event.target.value })} />
                        </label>
                        <CardSectionField value={draft.section} change={(section) => updateDraft(key, { section })} />
                        <label className="hire-field full">卡片简介
                          <input value={draft.blurb} placeholder="留空时沿用原内容摘要" onChange={(event) => updateDraft(key, { blurb: event.target.value })} />
                        </label>
                        <PresentationFields value={draft} playable={key.startsWith('project:')} file={key.startsWith('portfolio:')} change={(patch) => updateDraft(key, patch)} />
                        <CoverField value={draft.coverUrl} change={(coverUrl) => updateDraft(key, { coverUrl })}
                          upload={(file) => void uploadCover(file, (coverUrl) => updateDraft(key, { coverUrl }))} />
                      </div>
                      <div className="hire-actions"><button type="button" className="resume-btn ghost" onClick={() => {
                        updateDraft(key, { enabled: false });
                        setExpanded(null);
                      }}>移出栏目</button></div>
                    </div> : null}
                  </article>
                );
              })}
            </div> : <p className="hire-empty">{cardSection === 'demos' ? '还没有独立游戏 Demo。添加一个已公开的小项目，或新建一张介绍卡。' : '还没有代表作品。添加一篇已公开的文章、项目或作品文件，或新建一张卡片。'}</p>}
          </> : null}

          {active.id === 'prototypes' ? (
            rpg ? <article className="hire-work-row">
              <div className="hire-work-toggle hire-work-heading"><h3>RPG 试玩入口</h3><span>{rpg.enabled ? '已选入' : '已隐藏'}</span></div>
              {renderCustom(rpg)}
            </article> : <button type="button" className="resume-btn primary" onClick={() => setCustoms((current) => [...current, {
              ...newCustom(1), id: RPG_CARD_ID, title: 'RPG 回合制小游戏', roleLabel: '可玩原型',
              blurb: '试玩七关回合制战斗，观察装备和数值如何影响战局。',
            }])}>添加 RPG 小游戏</button>
          ) : null}

          {active.id === 'experience' ? <div className="hire-experience">
        {settings.facts.map((fact, index) => (
          <div className="hire-grid hire-section-settings" key={index}>
            {([['when', '时间'], ['title', '项目与职责'], ['detail', '交付与结果']] as const).map(([field, label]) => (
              <label className="hire-field" key={field}>{label}
                {field === 'detail' ? <textarea rows={6} maxLength={320} value={fact.detail} onChange={(event) => setSettings({ ...settings, facts: settings.facts.map((entry, position) => position === index ? { ...entry, detail: event.target.value } : entry) })} /> :
                <input value={fact[field]} onChange={(event) => setSettings({ ...settings, facts: settings.facts.map((entry, position) => position === index ? { ...entry, [field]: event.target.value } : entry) })} />}
              </label>
            ))}
            <button type="button" className="resume-btn" onClick={() => setSettings({ ...settings, facts: settings.facts.filter((_, position) => position !== index) })}>移除经历</button>
          </div>
        ))}
        <button type="button" className="resume-btn" onClick={() => setSettings({ ...settings, facts: [...settings.facts, { when: '', title: '', detail: '' }] })}>添加经历</button>
          </div> : null}

          {active.id === 'library' ? <label className="hire-field">图书馆入口简介
            <textarea value={settings.libraryIntro} onChange={(event) => setSettings({ ...settings, libraryIntro: event.target.value })} />
          </label> : null}
        </section>
      </div>
    </fieldset>
  );
}

function PresentationFields({ value, change, playable, file }: {
  value: PickDraft | ResumeCustom;
  change: (patch: import('../types').ResumePresentation) => void;
  playable: boolean;
  file?: boolean;
}) {
  return <>
    <label className="hire-field">展示形式
      <select value={value.layout || 'auto'} onChange={(event) => change({ layout: event.target.value as PickDraft['layout'] })}>
        <option value="auto">跟随栏目</option><option value="text">文字索引</option><option value="cover">图文封面</option>
      </select>
    </label>
    <label className="hire-field">主要操作
      <select value={value.action || 'auto'} onChange={(event) => change({ action: event.target.value as PickDraft['action'] })}>
        <option value="auto">自动</option><option value="detail">阅读详情</option>
        {playable && <option value="play">试玩</option>}
        {file && <option value="download">下载</option>}
      </select>
    </label>
    {value.layout !== 'text' && <label className="hire-field full">封面垂直焦点 · {value.focus ?? 50}%
      <input type="range" min="0" max="100" value={value.focus ?? 50} onChange={(event) => change({ focus: Number(event.target.value) })} />
    </label>}
  </>;
}

function CoverField({ value, change, upload }: { value: string; change: (value: string) => void; upload: (file: File) => void }) {
  return (
    <div className="hire-field full">
      <label className="hire-field">封面地址
        <input value={value} placeholder="可粘贴图片地址，或直接上传" onChange={(event) => change(event.target.value)} />
      </label>
      <div className="hire-cover-row">
        {value ? <img src={value} alt="当前封面" /> : null}
        <label className="resume-btn hire-upload">
          上传封面
          <input type="file" accept="image/*" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) upload(file);
          }} />
        </label>
      </div>
    </div>
  );
}

function CardSectionField({ value = 'works', change }: { value?: ResumeWorkSection; change: (section: ResumeWorkSection) => void }) {
  return <label className="hire-field">所属栏目
    <select value={value} onChange={(event) => change(event.target.value === 'demos' ? 'demos' : 'works')}>
      <option value="works">代表作品</option>
      <option value="demos">独立游戏 Demo</option>
    </select>
  </label>;
}

function CatalogPicker({ items, onAdd }: { items: CatalogItem[]; onAdd: (item: CatalogItem) => void }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [limit, setLimit] = useState(20);
  const search = query.trim().toLocaleLowerCase();
  const matches = items.filter((item) => (!kind || item.kind === kind) && (item.title + ' ' + item.note).toLocaleLowerCase().includes(search));
  return (
    <div className="hire-picker">
      <div className="hire-picker-tools">
        <label className="hire-field">搜索站内内容
          <input type="search" autoFocus value={query} placeholder="输入标题或模块名" onChange={(event) => { setQuery(event.target.value); setLimit(20); }} />
        </label>
        <label className="hire-field">类型
          <select value={kind} onChange={(event) => { setKind(event.target.value); setLimit(20); }}>
            <option value="">全部类型</option><option>项目</option><option>笔记</option><option>文件</option>
          </select>
        </label>
      </div>
      {matches.length ? <ul className="hire-search-results">
        {matches.slice(0, limit).map((item) => (
          <li key={item.key}>
            <span><strong>{item.title}</strong><small>{item.kind}{item.note ? ' · ' + item.note : ''}</small></span>
            {item.available ? <button type="button" className="resume-btn" aria-label={'添加 ' + item.title} onClick={() => onAdd(item)}>添加</button> : <span className="hire-hint">未公开</span>}
          </li>
        ))}
      </ul> : <p className="hire-empty">没有符合条件的站内内容。</p>}
      {matches.length > limit ? <button type="button" className="resume-btn" onClick={() => setLimit((current) => current + 20)}>显示更多</button> : null}
    </div>
  );
}
