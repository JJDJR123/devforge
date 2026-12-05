import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const PORT = 3217;
const TOKEN = 'resume-smoke-token';
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'devforge-resume-'));
const BASE = `http://127.0.0.1:${PORT}`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function cookieFrom(response) {
  const lines = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie') || ''];
  return lines.map((line) => String(line).split(';')[0]).find((line) => line.startsWith('df_session=')) || '';
}

async function request(urlPath, { method = 'GET', body, cookie, form } = {}) {
  const headers = { Accept: 'application/json' };
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${BASE}${urlPath}`, {
    method,
    headers,
    body: form || (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { status: response.status, data, cookie: cookieFrom(response) || cookie || '' };
}

function startServer() {
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
    env: {
      ...process.env,
      DATA_DIR,
      PORT: String(PORT),
      HOST: '127.0.0.1',
      SETUP_TOKEN: TOKEN,
      LOG_LEVEL: 'warn',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (chunk) => { logs += chunk; });
  child.stderr.on('data', (chunk) => { logs += chunk; });
  child.logs = () => logs;
  return child;
}

async function waitForHealth(child) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`server exited early\n${child.logs()}`);
    }
    try {
      const result = await request('/api/health');
      if (result.status === 200 && result.data?.ok) return;
    } catch { /* still booting */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server did not become healthy\n${child.logs()}`);
}

function stopServer(child) {
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
    setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL');
    }, 2000);
  });
}

function forbiddenKeys(value, trail = []) {
  if (!value || typeof value !== 'object') return [];
  const hits = [];
  for (const [key, child] of Object.entries(value)) {
    if (/email|phone|wechat|weixin|pdf|contact/i.test(key)) hits.push([...trail, key].join('.'));
    hits.push(...forbiddenKeys(child, [...trail, key]));
  }
  return hits;
}

function assertClosed(data, label) {
  const text = JSON.stringify(data);
  assert(data && data.published === false, `${label}: published flag`);
  assert(data.profile === undefined, `${label}: profile leaked`);
  assert(data.cards === undefined, `${label}: cards leaked`);
  assert(data.facts === undefined, `${label}: facts leaked`);
  for (const secret of ['杨浩源', '测试', '火柴人', '凯里学院', '前摇']) {
    assert(!text.includes(secret), `${label}: leaked ${secret}`);
  }
}

async function main() {
  let server = startServer();
  try {
    await waitForHealth(server);

    const initial = await request('/api/public/resume');
    assert(initial.status === 200, `public resume ${initial.status}`);
    assertClosed(initial.data, 'fresh database');
    const initialStatus = await request('/api/auth/status');
    assert(initialStatus.data.resumePublished === false, 'status defaults to closed');

    const denied = await request('/api/admin/resume', {
      method: 'PUT',
      body: { published: true, name: '别人', role: '策划', tagline: 'x', bio: 'x', picks: [], customs: [] },
    });
    assert(denied.status === 401, `guest save should be 401, got ${denied.status}`);

    const setup = await request('/api/auth/setup', {
      method: 'POST',
      body: { token: TOKEN, username: 'resumeadmin', password: 'resume-pass-1234' },
    });
    assert(setup.status === 200, `setup ${setup.status} ${JSON.stringify(setup.data)}`);
    const cookie = setup.cookie;
    assert(cookie.startsWith('df_session='), 'missing session cookie');

    const module = await request('/api/modules', {
      method: 'POST',
      cookie,
      body: { title: '测试模块', icon: '📄', isPublic: true },
    });
    assert(module.status === 200, `module ${module.status}`);
    const secretModule = await request('/api/modules', {
      method: 'POST',
      cookie,
      body: { title: '私密模块', icon: '🔒', isPublic: false },
    });
    assert(secretModule.status === 200, `secret module ${secretModule.status}`);

    const page = await request('/api/pages', {
      method: 'POST',
      cookie,
      body: { moduleId: module.data.module.id, title: '测试笔记', icon: '📝' },
    });
    assert(page.status === 200, `page ${page.status}`);
    const secretPage = await request('/api/pages', {
      method: 'POST',
      cookie,
      body: { moduleId: secretModule.data.module.id, title: '测试秘密笔记', icon: '🔒' },
    });
    assert(secretPage.status === 200, `secret page ${secretPage.status}`);
    const content = await request(`/api/pages/${page.data.page.id}/content`, {
      method: 'PUT',
      cookie,
      body: {
        searchText: '前摇决定玩家能否读出下一次动作。',
        blocks: [
          {
            id: 'b1',
            type: 'paragraph',
            props: {},
            content: [{ type: 'text', text: '前摇决定玩家能否读出下一次动作。', styles: {} }],
            children: [],
          },
          {
            id: 'b2',
            type: 'image',
            props: { url: '/api/assets/11111111-1111-4111-8111-111111111111' },
            children: [],
          },
        ],
      },
    });
    assert(content.status === 200, `content ${content.status} ${JSON.stringify(content.data)}`);

    const project = await request('/api/projects', {
      method: 'POST',
      cookie,
      body: { title: '测试项目甲', description: '公开小项目说明。', kind: 'game', isPublic: true },
    });
    assert(project.status === 200, `project ${project.status}`);
    const hiddenProject = await request('/api/projects', {
      method: 'POST',
      cookie,
      body: { title: '测试项目乙', description: '私密项目不应出现。', kind: 'demo', isPublic: false },
    });
    assert(hiddenProject.status === 200, `hidden project ${hiddenProject.status}`);

    const form = new FormData();
    form.set('title', '测试作品集');
    form.set('description', '作品集压缩包，不是联系方式。');
    form.set('visible', 'true');
    form.set('file', new Blob([Buffer.from('PK\x03\x04resume-smoke')], { type: 'application/zip' }), 'works.zip');
    const portfolio = await request('/api/admin/portfolio', { method: 'POST', cookie, form });
    assert(portfolio.status === 200, `portfolio ${portfolio.status} ${JSON.stringify(portfolio.data)}`);

    const customId = crypto.randomUUID();
    const saved = await request('/api/admin/resume', {
      method: 'PUT',
      cookie,
      body: {
        enabled: true,
        name: '杨浩源',
        role: '战斗策划',
        tagline: '关注手感、节奏与可读性',
        bio: '用作品说话：横版小品、射击手感练习，以及战斗手感笔记。',
        picks: [
          { source: 'page', id: page.data.page.id, enabled: true, order: 2 },
          { source: 'project', id: project.data.project.id, enabled: true, order: 3 },
          { source: 'project', id: hiddenProject.data.project.id, enabled: true, order: 0 },
          { source: 'page', id: secretPage.data.page.id, enabled: true, order: 0 },
          { source: 'portfolio', id: portfolio.data.item.id, enabled: true, order: 4 },
        ],
        customs: [{
          id: customId,
          title: '测试自定义条目',
          blurb: '一条新建的简历说明。',
          body: '详情第一段。',
          coverGlyph: '测',
          coverUrl: '',
          roleLabel: '自定义',
          order: 1,
          enabled: true,
        }],
      },
    });
    assert(saved.status === 200, `save ${saved.status} ${JSON.stringify(saved.data)}`);
    assert(saved.data.settings.published === false, 'legacy enabled flag does not publish');
    assert(saved.data.settings.enabled === undefined, 'enabled is not a visitor switch');
    assert(saved.data.catalog.projects.some((item) => item.title === '测试项目甲'), 'catalog lists project');
    assert(saved.data.catalog.pages.some((item) => item.title === '测试笔记'), 'catalog lists note');
    assert(saved.data.catalog.portfolio.some((item) => item.title === '测试作品集'), 'catalog lists portfolio');
    assert(saved.data.facts.some((fact) => fact.title.includes('广州火柴人网络有限公司')), 'admin keeps known job');
    assert(saved.data.facts.some((fact) => fact.title.includes('凯里学院')), 'admin keeps known school');

    const hiddenGuest = await request('/api/public/resume');
    assertClosed(hiddenGuest.data, 'guest while isolated');
    const hiddenDetail = await request(`/api/public/resume/page/${page.data.page.id}`);
    assert(hiddenDetail.status === 404, `guest detail while isolated ${hiddenDetail.status}`);
    assert(!JSON.stringify(hiddenDetail.data).includes('前摇'), 'guest detail does not leak note text');
    const status = await request('/api/auth/status');
    assert(status.data.resumePublished === false, 'status stays closed');
    const bootstrap = await request('/api/public/bootstrap');
    assert(bootstrap.data.resumePublished === false, 'bootstrap stays closed');

    const adminView = await request('/api/public/resume', { cookie });
    assert(adminView.data.published === false, 'admin sees the closed flag');
    assert(adminView.data.profile.name === '杨浩源', 'admin can read the profile');
    const adminTitles = adminView.data.cards.map((card) => card.title);
    assert(JSON.stringify(adminTitles) === JSON.stringify(['测试自定义条目', '测试笔记', '测试项目甲', '测试作品集']), `admin order ${adminTitles.join(' / ')}`);
    assert(!adminTitles.includes('测试项目乙') && !adminTitles.includes('测试秘密笔记'), 'private sources stay hidden');
    const adminNote = adminView.data.cards.find((card) => card.title === '测试笔记');
    assert(adminNote.blurb.includes('前摇'), 'note blurb comes from the page');
    assert(adminNote.coverUrl.includes('/api/assets/11111111-1111-4111-8111-111111111111'), 'unpublished cover stays on the private asset path');
    assert(!adminNote.coverUrl.includes('/api/public/assets/'), 'unpublished cover is not public');
    const adminDetail = await request(`/api/public/resume/page/${page.data.page.id}`, { cookie });
    assert(adminDetail.status === 200, `admin detail ${adminDetail.status}`);
    assert(adminDetail.data.blocks.some((block) => block.type === 'paragraph'), 'admin detail includes note blocks');

    const guestAdmin = await request('/api/admin/resume');
    assert(guestAdmin.status === 401, `guest admin read ${guestAdmin.status}`);

    await stopServer(server);
    const database = new DatabaseSync(path.join(DATA_DIR, 'devforge.db'));
    const stored = JSON.parse(database.prepare("SELECT value FROM settings WHERE key = 'resume'").get().value);
    delete stored.published;
    stored.enabled = true;
    database.prepare('UPDATE settings SET value = ? WHERE key = ?').run(JSON.stringify(stored), 'resume');
    database.close();
    server = startServer();
    await waitForHealth(server);
    const legacy = await request('/api/public/resume');
    assertClosed(legacy.data, 'legacy enabled setting');
    const legacyStatus = await request('/api/auth/status');
    assert(legacyStatus.data.resumePublished === false, 'legacy enabled does not open the root redirect');

    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'resumeadmin', password: 'resume-pass-1234' },
    });
    assert(login.status === 200, `relogin ${login.status}`);
    const opened = await request('/api/admin/resume', {
      method: 'PUT',
      cookie: login.cookie,
      body: {
        published: true,
        name: '杨浩源',
        role: '战斗策划',
        tagline: '关注手感、节奏与可读性',
        bio: '用作品说话：横版小品、射击手感练习，以及战斗手感笔记。',
        picks: saved.data.settings.picks,
        customs: saved.data.settings.customs,
      },
    });
    assert(opened.status === 200 && opened.data.settings.published === true, 'admin can open the resume to guests');
    const published = await request('/api/public/resume');
    const titles = published.data.cards.map((card) => card.title);
    assert(JSON.stringify(titles) === JSON.stringify(['测试自定义条目', '测试笔记', '测试项目甲', '测试作品集']), `guest order ${titles.join(' / ')}`);
    assert(published.data.profile.name === '杨浩源', 'guest can read the name once opened');
    assert(published.data.facts.some((fact) => fact.title.includes('凯里学院')), 'guest can read known facts once opened');
    const note = published.data.cards.find((card) => card.title === '测试笔记');
    assert(note.coverUrl.includes('/api/public/assets/11111111-1111-4111-8111-111111111111'), 'page cover uses a public asset url');
    const detail = await request(`/api/public/resume/page/${page.data.page.id}`);
    assert(detail.status === 200, `guest detail once opened ${detail.status}`);
    const detailJson = JSON.stringify(detail.data.blocks);
    assert(detailJson.includes('/api/public/assets/11111111-1111-4111-8111-111111111111'), 'detail rewrites asset urls');
    assert(!detailJson.includes('"/api/assets/'), 'detail does not leave private asset urls');
    const secretDetail = await request(`/api/public/resume/page/${secretPage.data.page.id}`);
    assert(secretDetail.status === 404, `secret detail ${secretDetail.status}`);
    const fileDetail = await request(`/api/public/resume/portfolio/${portfolio.data.item.id}`);
    assert(fileDetail.status === 200, `portfolio detail ${fileDetail.status}`);
    assert(fileDetail.data.downloadUrl.includes('/download'), 'portfolio card can download the file');
    assert(!JSON.stringify(fileDetail.data).includes('联系我'), 'portfolio card is not a contact CTA');
    assert(forbiddenKeys(published.data).length === 0, 'published payload has no contact fields');
    const openStatus = await request('/api/auth/status');
    assert(openStatus.data.resumePublished === true, 'status reports the resume is open');

    const closedAgain = await request('/api/admin/resume', {
      method: 'PUT',
      cookie: login.cookie,
      body: {
        published: false,
        name: '杨浩源',
        role: '战斗策划',
        tagline: '关注手感、节奏与可读性',
        bio: '用作品说话：横版小品、射击手感练习，以及战斗手感笔记。',
        picks: saved.data.settings.picks,
        customs: saved.data.settings.customs,
      },
    });
    assert(closedAgain.status === 200 && closedAgain.data.settings.published === false, 'admin can close the resume again');
    await stopServer(server);
    server = startServer();
    await waitForHealth(server);
    const off = await request('/api/auth/status');
    assert(off.data.resumePublished === false, 'closed flag survives restart');
    const stillClosed = await request('/api/public/resume');
    assertClosed(stillClosed.data, 'guest after restart');
    const loginAgain = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'resumeadmin', password: 'resume-pass-1234' },
    });
    const stillThere = await request('/api/public/resume', { cookie: loginAgain.cookie });
    assert(stillThere.data.cards.some((card) => card.id === customId), 'admin preview survives restart');
    console.log('resume smoke ok');
  } finally {
    await stopServer(server);
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
