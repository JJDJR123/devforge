import crypto from 'node:crypto';
import {
  COMBAT_LAB_PROJECT,
  db,
  getModule,
  getAsset,
  getPortfolioItem,
  getProject,
  getPublicPage,
  getSetting,
  listPageMeta,
  listPortfolioItems,
  listProjects,
  setSetting,
} from './db.js';

const SOURCES = new Set(['project', 'page', 'portfolio']);
const RPG_ID = '13a9a909-dccb-43c8-92dc-2439867b8295';
const RPG = { id: RPG_ID, title: 'RPG 回合制小游戏', blurb: '试玩七关回合制战斗，观察装备和数值如何影响战局。', roleLabel: '可玩原型' };
const { id: COMBAT_LAB_ID, entryUrl: COMBAT_LAB_URL } = COMBAT_LAB_PROJECT;
const COMBAT_LAB = {
  id: COMBAT_LAB_ID,
  section: 'demos',
  title: COMBAT_LAB_PROJECT.title,
  blurb: COMBAT_LAB_PROJECT.description,
  body: '按住 J 体验连击。选择任意一段即可逐帧查看和调整，点击「重置参数」可恢复作者的整套参数。',
  roleLabel: '战斗调参',
  coverUrl: COMBAT_LAB_PROJECT.coverUrl,
};
const SECTION_TITLES = { works: '代表作品', prototypes: '可玩原型', demos: '独立游戏 Demo', experience: '项目经历', library: '大千图书馆' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TONES = ['tone-a', 'tone-b', 'tone-c', 'tone-d', 'tone-e'];

const DEFAULT_RESUME = {
  name: '杨浩源',
  role: '战斗策划',
  tagline: '关注手感、节奏与可读性',
  bio: '用作品说话：横版小品、射击手感练习，以及战斗手感笔记。',
};

/** Guest-facing resume is closed unless this exact flag was saved as true. */
export function isResumePublished(settings = getResumeSettings()) {
  return settings.published === true;
}

// Initial entries for installations without an editable experience section.
const RESUME_FACTS = [
  {
    when: '2026.07 – 2026.11',
    title: '广州火柴人网络有限公司 · 战斗策划',
    detail: '',
  },
  {
    when: '2026.07',
    title: '凯里学院 · 人工智能专业本科毕业',
    detail: '',
  },
];

const TYPE_LABEL = {
  project: '项目',
  page: '笔记',
  portfolio: '作品集',
  custom: '自定义',
};

function cleanLine(value, max, fallback = '') {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  const next = text || fallback;
  return [...next].slice(0, max).join('');
}

function cleanMultiline(value, max) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
}

function cleanOrder(value, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(-9999, Math.min(9999, Math.round(number)));
}

function cleanBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1' || value === 'true') return true;
  if (value === 0 || value === '0' || value === 'false') return false;
  return fallback;
}

function cleanCoverUrl(value) {
  const url = String(value ?? '').trim();
  if (!url || url.includes('..') || url.startsWith('//')) return '';
  if (
    url.startsWith('/api/assets/')
    || url.startsWith('/api/public/assets/')
    || url.startsWith('/games-static/')
    || url.startsWith('/games/')
    || /^https:\/\//i.test(url)
  ) {
    return url.slice(0, 500);
  }
  return '';
}

function cleanEntryUrl(value) {
  const url = String(value ?? '').trim();
  if (!url || url.includes('..') || url.startsWith('//')) return '';
  if (url.startsWith('/') || /^https:\/\//i.test(url)) return url.slice(0, 500);
  return '';
}

function publicAssetUrl(url) {
  return String(url || '').replaceAll('/api/assets/', '/api/public/assets/');
}

function glyphFrom(explicit, title) {
  const typed = String(explicit || '').trim();
  const source = typed || String(title || '').trim();
  const chars = [...source];
  return chars.slice(0, typed ? 2 : 1).join('') || '千';
}

function snippet(text, fallback, max = 72) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  const chars = [...clean];
  if (chars.length <= max) return clean;
  return `${chars.slice(0, max).join('')}…`;
}

function firstImageUrl(blocks) {
  let found = '';
  const walk = (list) => {
    if (found || !Array.isArray(list)) return;
    for (const block of list) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'image' && typeof block.props?.url === 'string' && block.props.url.trim()) {
        found = block.props.url.trim();
        return;
      }
      if (Array.isArray(block.children)) walk(block.children);
      if (found) return;
    }
  };
  walk(blocks);
  return found;
}

function publicBlocks(blocks) {
  try {
    const text = JSON.stringify(Array.isArray(blocks) ? blocks : []).replaceAll('/api/assets/', '/api/public/assets/');
    return JSON.parse(text);
  } catch {
    return [];
  }
}

function projectRole(kind) {
  if (kind === 'demo') return '演示';
  if (kind === 'concept') return '概念';
  return '玩法';
}

function isUuid(value) {
  return UUID_RE.test(String(value || ''));
}

function validCardId(source, id) {
  return source === 'project' ? /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(id) : isUuid(id);
}

function pageSearchText(id) {
  const row = db.prepare('SELECT search_text FROM pages WHERE id = ?').get(id);
  return row?.search_text || '';
}

function workSection(value) {
  return value === 'demos' ? 'demos' : 'works';
}

function presentation(raw) {
  return {
    layout: ['cover', 'text'].includes(raw.layout) ? raw.layout : 'auto',
    focus: Number.isFinite(raw.focus) ? Math.max(0, Math.min(100, raw.focus)) : 50,
    action: ['play', 'detail', 'download'].includes(raw.action) ? raw.action : 'auto',
  };
}

function profileFields(source) {
  const legacy = String(source.tagline || '').match(/^作品集详情[：:]\s*链接[：:]\s*(https:\/\/pan\.baidu\.com\/\S+)\s+提取码[：:]\s*(\w+)\s*$/);
  return {
    tagline: legacy ? '' : cleanLine(source.tagline, 80),
    portfolioUrl: cleanEntryUrl(legacy?.[1] ?? source.portfolioUrl),
    accessCode: cleanLine(legacy?.[2] ?? source.accessCode, 24),
    featuredKey: cleanLine(source.featuredKey, 160, 'auto'),
    headline: cleanMultiline(source.headline, 80),
  };
}

function normalizePick(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const source = String(raw.source || '');
  const id = String(raw.id || '');
  if (!SOURCES.has(source) || !validCardId(source, id)) return null;
  return {
    source,
    id,
    ...presentation(raw),
    section: workSection(raw.section),
    title: cleanLine(raw.title, 80),
    blurb: cleanLine(raw.blurb, 160),
    coverUrl: cleanCoverUrl(raw.coverUrl),
    enabled: cleanBool(raw.enabled, true),
    order: cleanOrder(raw.order, index + 1),
  };
}

function normalizeCustom(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const id = isUuid(raw.id) ? String(raw.id) : crypto.randomUUID();
  const title = cleanLine(raw.title, 80);
  if (!title) return null;
  return {
    id,
    ...presentation(raw),
    section: workSection(raw.section),
    title,
    blurb: cleanLine(raw.blurb, 160),
    body: cleanMultiline(raw.body, 4000),
    coverGlyph: glyphFrom(raw.coverGlyph, title),
    coverUrl: cleanCoverUrl(raw.coverUrl),
    roleLabel: cleanLine(raw.roleLabel, 24, '自定义'),
    order: cleanOrder(raw.order, index + 1),
    enabled: cleanBool(raw.enabled, true),
  };
}

function normalizeSections(input) {
  const saved = Array.isArray(input) ? input : [];
  const sections = Object.entries(SECTION_TITLES).map(([id, label], index) => {
    const section = saved.find((entry) => entry?.id === id);
    return { id, title: cleanLine(section?.title, 40, label), order: cleanOrder(section?.order, index + 1), enabled: cleanBool(section?.enabled, true) };
  }).sort((a, b) => a.order - b.order);
  if (saved.some((entry) => entry?.id === 'demos')) return sections;
  const [demos] = sections.splice(sections.findIndex((section) => section.id === 'demos'), 1);
  sections.splice(sections.findIndex((section) => section.id === 'prototypes') + 1, 0, demos);
  return sections.map((section, index) => ({ ...section, order: index + 1 }));
}

function normalizeContent(source) {
  const picks = Array.isArray(source.picks)
    ? source.picks.map(normalizePick).filter(Boolean)
    : [];
  const customs = Array.isArray(source.customs) ? source.customs.map(normalizeCustom).filter(Boolean) : [];
  return {
    combatLabInitialized: source.combatLabInitialized === true,
    name: cleanLine(source.name, 40, DEFAULT_RESUME.name),
    role: cleanLine(source.role, 40),
    ...profileFields(source),
    bio: cleanMultiline(source.bio, 600),
    achievement: cleanLine(source.achievement, 180),
    heroCover: cleanCoverUrl(source.heroCover),
    libraryIntro: cleanLine(source.libraryIntro, 160, '浏览游戏拆解、Godot 笔记和数值模型。'),
    sections: normalizeSections(source.sections),
    facts: (Array.isArray(source.facts) ? source.facts : RESUME_FACTS).map((fact) => ({
      when: cleanLine(fact?.when, 40), title: cleanLine(fact?.title, 100), detail: cleanMultiline(fact?.detail, 320),
    })).filter((fact) => fact.title),
    picks,
    customs,
  };
}

function initializeCombatLab(content) {
  if (content.combatLabInitialized) return content;
  const customs = content.customs.filter((card) => card.id !== COMBAT_LAB_ID);
  const orders = [...content.picks, ...customs].filter((card) => card.section === 'demos').map((card) => card.order);
  const order = Math.min(9999, Math.max(0, ...orders) + 1);
  return { ...content, combatLabInitialized: true, customs: [...customs, normalizeCustom({ ...COMBAT_LAB, order }, 0)] };
}

function editorialSections(content) {
  const sections = normalizeSections(content.sections);
  const original = ['works', 'prototypes', 'demos', 'experience', 'library'];
  if (content.editorialOrder || !sections.every((section, i) => section.id === original[i] && section.order === i + 1)) return sections;
  const [experience] = sections.splice(3, 1);
  sections.splice(1, 0, experience);
  return sections.map((section, i) => ({ ...section, order: i + 1 }));
}

function readResume() {
  const stored = getSetting('resume', {}) || {};
  if (stored.schema === 1) return { ...stored,
    draft: initializeCombatLab({ ...stored.draft, sections: editorialSections(stored.draft) }),
    live: stored.live ? initializeCombatLab({ ...stored.live, sections: editorialSections(stored.live) }) : null,
  };
  const published = stored.published === true;
  const legacy = normalizeContent({ ...DEFAULT_RESUME, ...stored });
  legacy.sections = editorialSections(legacy);
  return {
    schema: 1, published, revision: 0, publishedAt: null,
    draft: initializeCombatLab({ ...legacy, customs: [normalizeCustom(RPG, 0), ...legacy.customs.filter((card) => card.id !== RPG_ID)] }),
    live: published ? initializeCombatLab(legacy) : null,
  };
}

export function getResumeSettings() {
  const { draft, published, revision, publishedAt } = readResume();
  return { ...draft, ...profileFields(draft), published, revision, publishedAt };
}

export function updateResumeSettings(body) {
  const current = readResume();
  if (body.revision !== current.revision) return false;
  const draft = { ...normalizeContent({ ...current.draft, ...body }), editorialOrder: true };
  setSetting('resume', { ...current, draft, revision: current.revision + 1 });
  return true;
}

export function publishResume(revision, published) {
  const current = readResume();
  if (revision !== current.revision) return 'conflict';
  const cards = published ? buildPublicCards(current.draft) : [];
  if (published) {
    const enabled = new Set(current.draft.sections.filter((section) => section.enabled).map((section) => section.id));
    if (current.draft.picks.some((pick) => pick.enabled && enabled.has(workSection(pick.section)) && !cards.some((card) => card.source === pick.source && card.id === pick.id))) return 'private-reference';
    const covers = [current.draft.heroCover, ...cards.map((card) => (
      card.source === 'custom' ? card.coverUrl : current.draft.picks.find((pick) => pick.source === card.source && pick.id === card.id)?.coverUrl ?? ''
    ))];
    for (const cover of covers) {
      const match = /^\/api\/(?:public\/)?assets\/([^/?#]+)/.exec(cover);
      if (!match) continue;
      const asset = getAsset(match[1]);
      if (!asset || asset.purpose === 'dm' || !asset.mime.startsWith('image/')) return 'missing-cover';
    }
  }
  const live = published ? {
    ...current.draft,
    picks: current.draft.picks.map((pick) => {
      const card = cards.find((entry) => entry.source === pick.source && entry.id === pick.id);
      if (!card) return pick;
      return { ...pick, title: card.title, blurb: card.blurb, snapshotCover: card.coverUrl };
    }),
  } : current.live;
  setSetting('resume', {
    ...current, published, revision: current.revision + 1,
    live,
    publishedAt: published ? new Date().toISOString() : current.publishedAt,
  });
  return 'ok';
}

function mapAssetUrl(url, publishAssets) {
  const value = String(url || '');
  if (publishAssets) return publicAssetUrl(value);
  if (/^\/api\/(?:public\/)?assets\/[^/?#]+$/.test(value)) {
    return value.replace('/api/public/assets/', '/api/assets/') + '?resumePreview=1';
  }
  return value;
}

function buildPublicCards(settings, { publishAssets = false } = {}) {
  const cards = [];
  for (const pick of settings.picks) {
    if (!pick.enabled) continue;
    if (pick.source === 'project') {
      const project = getProject(pick.id);
      if (!project?.isPublic) continue;
      cards.push({
        source: 'project',
        id: project.id,
        title: project.title,
        blurb: snippet(project.description, '站内小项目。'),
        typeLabel: TYPE_LABEL.project,
        roleLabel: projectRole(project.kind),
        coverUrl: mapAssetUrl(project.coverUrl, publishAssets),
        glyph: glyphFrom('', project.title),
        order: pick.order,
        entryUrl: cleanEntryUrl(project.entryUrl),
        downloadUrl: '',
        fileName: '',
        libraryUrl: '',
        body: project.description || '',
        blocks: [],
      });
      continue;
    }
    if (pick.source === 'page') {
      const page = getPublicPage(pick.id);
      if (!page) continue;
      const module = getModule(page.moduleId);
      const text = pageSearchText(page.id);
      cards.push({
        source: 'page',
        id: page.id,
        title: page.title,
        blurb: snippet(text, '站内笔记。'),
        typeLabel: TYPE_LABEL.page,
        roleLabel: snippet(module?.title || '笔记', '笔记', 16),
        coverUrl: mapAssetUrl(firstImageUrl(page.blocks), publishAssets),
        glyph: glyphFrom('', page.title),
        order: pick.order,
        entryUrl: '',
        downloadUrl: '',
        fileName: '',
        libraryUrl: `/page/${page.id}`,
        body: '',
        blocks: publishAssets ? publicBlocks(page.blocks) : (Array.isArray(page.blocks) ? page.blocks : []),
      });
      continue;
    }
    if (pick.source === 'portfolio') {
      const item = getPortfolioItem(pick.id);
      if (!item?.visible) continue;
      const preview = /^image\//.test(item.mime) ? `/api/works/${item.id}/file` : '';
      cards.push({
        source: 'portfolio',
        id: item.id,
        title: item.title,
        blurb: snippet(item.description, '站内作品集文件。'),
        typeLabel: TYPE_LABEL.portfolio,
        roleLabel: '作品集',
        coverUrl: preview,
        glyph: glyphFrom('', item.title),
        order: pick.order,
        entryUrl: '',
        downloadUrl: `/api/works/${item.id}/download`,
        fileName: item.originalName || '',
        libraryUrl: '/works',
        body: item.description || '',
        blocks: [],
      });
    }
  }

  for (const custom of settings.customs) {
    if (!custom.enabled) continue;
    cards.push({
      ...presentation(custom),
      source: 'custom',
      id: custom.id,
      section: custom.id === RPG_ID ? 'prototypes' : workSection(custom.section),
      title: custom.title,
      blurb: snippet(custom.blurb, '自定义简历条目。'),
      typeLabel: TYPE_LABEL.custom,
      roleLabel: custom.roleLabel || '自定义',
      coverUrl: mapAssetUrl(custom.coverUrl, publishAssets),
      glyph: custom.coverGlyph || glyphFrom('', custom.title),
      order: custom.order,
      entryUrl: custom.id === RPG_ID ? '/planning/games/rpg' : custom.id === COMBAT_LAB_ID ? COMBAT_LAB_URL : '',
      downloadUrl: '',
      fileName: '',
      libraryUrl: '',
      body: custom.body || '',
      blocks: [],
    });
  }

  for (const card of cards) {
    const pick = settings.picks.find((entry) => entry.source === card.source && entry.id === card.id);
    card.title = pick?.title || card.title;
    card.blurb = pick?.blurb || card.blurb;
    if (pick?.snapshotCover !== undefined) {
      card.coverUrl = mapAssetUrl(pick.snapshotCover.replace(/\?resumePreview=1$/, ''), publishAssets);
    } else if (pick?.coverUrl) {
      card.coverUrl = mapAssetUrl(pick.coverUrl, publishAssets);
    }
    if (pick) Object.assign(card, presentation(pick), { section: workSection(pick.section) });
  }
  const enabled = new Set(settings.sections.filter((section) => section.enabled).map((section) => section.id));
  cards.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'zh'));
  return cards.filter((card) => enabled.has(card.section)).map((card, index) => ({ ...card, tone: TONES[index % TONES.length] }));
}

function presentCard(card) {
  return {
    ...presentation(card),
    source: card.source,
    id: card.id,
    title: card.title,
    blurb: card.blurb,
    typeLabel: card.typeLabel,
    roleLabel: card.roleLabel,
    coverUrl: card.coverUrl,
    glyph: card.glyph,
    tone: card.tone,
    order: card.order,
    section: card.section,
    entryUrl: card.entryUrl,
  };
}

function viewSettings(preview) {
  const current = readResume();
  return preview ? current.draft : current.published ? current.live : null;
}

export function getPublicResume(preview = false) {
  const settings = viewSettings(preview);
  if (!settings) return { published: false };
  const sections = settings.sections.filter((section) => section.enabled);
  return {
    published: !preview,
    profile: {
      name: settings.name,
      role: settings.role,
      ...profileFields(settings),
      bio: settings.bio,
      achievement: settings.achievement,
      heroCover: mapAssetUrl(settings.heroCover, !preview),
    },
    sections,
    libraryIntro: settings.libraryIntro,
    facts: sections.some((section) => section.id === 'experience') ? settings.facts : [],
    cards: buildPublicCards(settings, { publishAssets: !preview }).map(presentCard),
  };
}

export function getPublicResumeCard(source, id, preview = false) {
  if (!SOURCES.has(source) && source !== 'custom') return null;
  if (!validCardId(source, id)) return null;
  const settings = viewSettings(preview);
  if (!settings) return null;
  const card = buildPublicCards(settings, { publishAssets: !preview }).find((item) => item.source === source && item.id === id);
  if (!card) return null;
  return {
    ...presentCard(card),
    body: card.body,
    blocks: card.blocks,
    downloadUrl: card.downloadUrl,
    fileName: card.fileName,
    entryUrl: card.entryUrl,
    libraryUrl: card.libraryUrl,
  };
}

export function publicResumeCoverUrls() {
  const settings = viewSettings(false);
  return settings ? [mapAssetUrl(settings.heroCover, true), ...buildPublicCards(settings, { publishAssets: true }).map((card) => card.coverUrl)].filter(Boolean) : [];
}

export function resumeCoverRefs() {
  const { draft, live } = readResume();
  return [draft, live].filter(Boolean).flatMap((settings) => [
    { coverUrl: settings.heroCover, title: '作品集首屏' }, ...settings.customs, ...settings.picks,
  ]).map((item) => ({ url: (item.snapshotCover ?? item.coverUrl)?.replace(/\?resumePreview=1$/, ''), label: item.title || '作品封面' }))
    .filter((item) => item.url);
}

export function getResumeAdmin() {
  const settings = getResumeSettings();
  const projects = listProjects().map((project) => ({
    id: project.id,
    title: project.title,
    description: project.description || '',
    kind: project.kind,
    isPublic: project.isPublic,
    coverUrl: project.coverUrl || '',
  }));
  const pages = listPageMeta().map((page) => {
    const module = getModule(page.moduleId);
    return {
      id: page.id,
      title: page.title,
      icon: page.icon,
      moduleTitle: module?.title || '未分类',
      isPublic: Boolean(getPublicPage(page.id)),
      snippet: snippet(pageSearchText(page.id), ''),
    };
  });
  const portfolio = listPortfolioItems().map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description || '',
    visible: item.visible,
    mime: item.mime,
    originalName: item.originalName || '',
  }));
  const known = new Set([
    ...projects.map((item) => `project:${item.id}`),
    ...pages.map((item) => `page:${item.id}`),
    ...portfolio.map((item) => `portfolio:${item.id}`),
  ]);
  const missing = settings.picks.filter((pick) => !known.has(`${pick.source}:${pick.id}`));
  return {
    settings,
    facts: settings.facts,
    catalog: { projects, pages, portfolio },
    missing,
  };
}
