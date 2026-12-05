import crypto from 'node:crypto';
import {
  db,
  getModule,
  getPage,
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

/** Known facts only. These are not editable and are not stored as free-form history. */
export const RESUME_FACTS = [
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

function sourceExists(source, id) {
  if (source === 'project') return Boolean(getProject(id));
  if (source === 'page') return Boolean(getPage(id));
  if (source === 'portfolio') return Boolean(getPortfolioItem(id));
  return false;
}

function pageSearchText(id) {
  const row = db.prepare('SELECT search_text FROM pages WHERE id = ?').get(id);
  return row?.search_text || '';
}

function normalizePick(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const source = String(raw.source || '');
  const id = String(raw.id || '');
  if (!SOURCES.has(source) || !isUuid(id)) return null;
  return {
    source,
    id,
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

export function getResumeSettings() {
  const stored = getSetting('resume', {});
  const source = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  const picks = Array.isArray(source.picks)
    ? source.picks.map(normalizePick).filter(Boolean).slice(0, 80)
    : [];
  const customs = Array.isArray(source.customs)
    ? source.customs.map(normalizeCustom).filter(Boolean).slice(0, 40)
    : [];
  return {
    // Ignore a legacy `enabled` flag. Older preview builds stored that as
    // "show the resume", which must not open the site to guests.
    published: source.published === true,
    name: cleanLine(source.name, 40, DEFAULT_RESUME.name),
    role: cleanLine(source.role, 40, DEFAULT_RESUME.role),
    tagline: cleanLine(source.tagline, 80, DEFAULT_RESUME.tagline),
    bio: cleanMultiline(source.bio, 600) || DEFAULT_RESUME.bio,
    picks,
    customs,
  };
}

export function updateResumeSettings(patch) {
  const current = getResumeSettings();
  const body = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  const picks = Array.isArray(body.picks)
    ? body.picks.map(normalizePick).filter((pick) => pick && sourceExists(pick.source, pick.id)).slice(0, 80)
    : current.picks;
  const customs = Array.isArray(body.customs)
    ? body.customs.map(normalizeCustom).filter(Boolean).slice(0, 40)
    : current.customs;
  const next = {
    published: body.published === undefined ? current.published : body.published === true,
    name: body.name === undefined ? current.name : (cleanLine(body.name, 40) || DEFAULT_RESUME.name),
    role: body.role === undefined ? current.role : (cleanLine(body.role, 40) || DEFAULT_RESUME.role),
    tagline: body.tagline === undefined ? current.tagline : (cleanLine(body.tagline, 80) || DEFAULT_RESUME.tagline),
    bio: body.bio === undefined ? current.bio : (cleanMultiline(body.bio, 600) || DEFAULT_RESUME.bio),
    picks,
    customs,
  };
  setSetting('resume', next);
  return getResumeSettings();
}

function mapAssetUrl(url, publishAssets) {
  const value = String(url || '');
  return publishAssets ? publicAssetUrl(value) : value;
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
      source: 'custom',
      id: custom.id,
      title: custom.title,
      blurb: snippet(custom.blurb, '自定义简历条目。'),
      typeLabel: TYPE_LABEL.custom,
      roleLabel: custom.roleLabel || '自定义',
      coverUrl: mapAssetUrl(custom.coverUrl, publishAssets),
      glyph: custom.coverGlyph || glyphFrom('', custom.title),
      order: custom.order,
      entryUrl: '',
      downloadUrl: '',
      fileName: '',
      libraryUrl: '',
      body: custom.body || '',
      blocks: [],
    });
  }

  cards.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'zh'));
  return cards.map((card, index) => ({ ...card, tone: TONES[index % TONES.length] }));
}

function presentCard(card) {
  return {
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
  };
}

export function getPublicResume() {
  const settings = getResumeSettings();
  const published = isResumePublished(settings);
  return {
    published,
    profile: {
      name: settings.name,
      role: settings.role,
      tagline: settings.tagline,
      bio: settings.bio,
    },
    facts: RESUME_FACTS,
    cards: buildPublicCards(settings, { publishAssets: published }).map(presentCard),
  };
}

export function getPublicResumeCard(source, id) {
  if (!SOURCES.has(source) && source !== 'custom') return null;
  if (!isUuid(id)) return null;
  const settings = getResumeSettings();
  const card = buildPublicCards(settings, { publishAssets: isResumePublished(settings) }).find((item) => item.source === source && item.id === id);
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
  if (!isResumePublished()) return [];
  return buildPublicCards(getResumeSettings(), { publishAssets: true }).map((card) => card.coverUrl).filter(Boolean);
}

export function resumeCoverRefs() {
  const settings = getResumeSettings();
  return settings.customs
    .filter((custom) => custom.coverUrl)
    .map((custom) => ({ url: custom.coverUrl, label: custom.title || '简历封面' }));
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
    facts: RESUME_FACTS,
    catalog: { projects, pages, portfolio },
    missing,
  };
}
