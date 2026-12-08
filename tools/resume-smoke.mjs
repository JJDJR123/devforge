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

async function assertWheelScroll(page, selector, label) {
  const container = page.locator(selector);
  await container.evaluate((element) => { element.scrollTop = 0; });
  const canScroll = await container.evaluate((element) => element.scrollHeight > element.clientHeight + 1);
  assert(canScroll, `${label}: browser fixture must overflow the viewport`);
  const box = await container.boundingBox();
  assert(box, `${label}: scroll container is visible`);
  await page.mouse.move(box.x + Math.min(45, box.width / 2), box.y + box.height * 0.65);
  await page.mouse.wheel(0, 650);
  await page.waitForFunction((target) => document.querySelector(target)?.scrollTop > 0, selector, { timeout: 3000 })
    .catch(() => { throw new Error(`${label}: mouse wheel did not scroll ${selector}`); });
}

async function checkBrowser(cookie) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.DEVFORGE_BROWSER, headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await guest.goto(BASE);
    await guest.waitForURL('**/resume');
    await guest.getByRole('heading', { name: 'RPG 回合制小游戏' }).waitFor();
    const demo = guest.locator('#prototypes + #demos');
    assert(await demo.getByRole('link', { name: '打开 Demo' }).getAttribute('href') === '/planning/prototypes', 'Demo section follows the playable prototype and links to its project');
    assert(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'mobile resume fits the viewport');
    await assertWheelScroll(guest, '.resume-site', 'guest portfolio');
    await guest.getByRole('link', { name: '大千图书馆', exact: true }).click();
    await guest.waitForURL('**/library');
    await guest.goto(BASE);
    await guest.getByRole('link', { name: '立即试玩' }).click();
    await guest.waitForURL('**/planning/games/rpg');
    await guest.getByText('游客试玩 · 不保存', { exact: true }).first().waitFor();

    const admin = await browser.newContext({ viewport: { width: 1440, height: 600 } });
    await admin.addCookies([{ name: 'df_session', value: cookie.slice('df_session='.length), url: BASE }]);
    const preview = await admin.newPage();
    await preview.goto(`${BASE}/resume?preview=1`);
    await preview.getByText('仅管理员预览', { exact: true }).waitFor();
    await assertWheelScroll(preview, '.resume-site', 'admin draft preview');
    await preview.locator('#prototypes').getByRole('button', { name: '编辑此区块' }).click();
    await preview.waitForURL('**/hiring#prototypes');
    await preview.getByRole('heading', { name: 'RPG 试玩入口' }).waitFor();
    await assertWheelScroll(preview, '.app-view', 'hiring editor');
    await preview.setViewportSize({ width: 1440, height: 900 });
    await preview.goto(`${BASE}/projects`);
    await preview.getByRole('button', { name: '试玩 可视化手感' }).click();
    const player = preview.getByRole('dialog', { name: '可视化手感 试玩' });
    await player.waitFor();
    assert(await player.locator('iframe').getAttribute('src') === '/games-static/combat-lab/index.html', 'Combat Lab uses its direct same-origin iframe');
    const game = player.frameLocator('iframe[title="可视化手感"]');
    await game.locator('canvas').waitFor({ timeout: 20000 });
    await game.locator('#status').waitFor({ state: 'detached', timeout: 60000 });
    await player.getByText('正在载入游戏…').waitFor({ state: 'hidden' });
    await preview.waitForURL('**/projects');
    await player.locator('header').getByRole('button', { name: '关闭' }).click();
    const frogEntries = [];
    preview.on('request', (request) => {
      if (new URL(request.url()).pathname === '/games-static/frog/wawawa.html') frogEntries.push(request.url());
    });
    await preview.getByRole('button', { name: '试玩 青蛙' }).click();
    const frogPlayer = preview.getByRole('dialog', { name: '青蛙 试玩' });
    await frogPlayer.frameLocator('iframe').locator('canvas').waitFor();
    await frogPlayer.frameLocator('iframe').locator('#status').waitFor({ state: 'detached', timeout: 60000 });
    assert(frogEntries.length === 1, 'legacy Godot game loads its entry once per launch');
    console.log('resume browser smoke ok');
  } finally {
    await browser.close();
  }
}

async function checkDemoEditor(cookie) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.DEVFORGE_BROWSER, headless: true });
  try {
    const editor = await browser.newPage();
    await editor.context().addCookies([{ name: 'df_session', value: cookie.slice('df_session='.length), url: BASE }]);
    await editor.goto(BASE + '/hiring#demos');
    const frog = editor.locator('.hire-work-toggle').filter({ hasText: '青蛙' });
    await frog.click();
    await editor.getByRole('button', { name: '移出栏目' }).click();
    await editor.getByRole('button', { name: '添加站内作品' }).click();
    await editor.getByRole('button', { name: '添加 青蛙', exact: true }).click();
    await editor.getByRole('button', { name: '保存草稿' }).click();
    await editor.getByText(/草稿已保存。/).waitFor();
    await editor.reload();
    await frog.waitFor();
    await editor.getByRole('button', { name: '发布本版' }).click();
    await editor.getByText(/发布成功。/).waitFor();
    const guest = await browser.newPage();
    await guest.goto(BASE + '/resume');
    const card = guest.locator('#demos article').filter({ has: guest.getByRole('heading', { name: '青蛙', exact: true }) });
    await card.getByText('查看详情').click();
    await guest.getByRole('heading', { name: '青蛙', exact: true }).waitFor();
    console.log('Demo editor save, reload, publish and guest detail ok');
  } finally {
    await browser.close();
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
    const initialPreview = await request('/api/admin/resume/preview', { cookie });
    assert(initialPreview.data.cards.some((card) => card.title === '可视化手感' && card.section === 'demos'
      && card.entryUrl === '/games-static/combat-lab/index.html'), 'Combat Lab is available as an independent game demo');
    const initialProjects = await request('/api/projects', { cookie });
    assert(initialProjects.data.projects.some((item) => item.title === '可视化手感' && item.kind === 'demo'
      && item.entryUrl === '/games-static/combat-lab/index.html'), 'Combat Lab is registered in the project list');

    const background = new FormData();
    background.set('file', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDYoAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }), 'background.png');
    const asset = await request('/api/uploads', { method: 'POST', cookie, form: background });
    assert(asset.status === 200, 'upload home background');
    const site = await request('/api/settings/site', { method: 'PUT', cookie, body: { name: '测试', home: { backgroundUrl: asset.data.url } } });
    assert(site.status === 200, 'save home background');
    const home = await request('/api/public/bootstrap');
    assert((await request(home.data.site.home.backgroundUrl)).status === 200, 'guest can load the configured home background');
    const removal = await request('/api/assets/delete', { method: 'POST', cookie, body: { ids: [asset.data.id] } });
    assert(removal.data.skipped.some((item) => item.id === asset.data.id && item.reason === 'IN_USE'), 'active home background protected from asset cleanup');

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
      body: { title: '测试项目甲', description: '公开小项目说明。', kind: 'game', entryUrl: '/planning/prototypes', isPublic: true },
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
        published: true,
        revision: 0,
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

    const guestPreview = await request('/api/admin/resume/preview');
    assert(guestPreview.status === 401, 'guest cannot read draft preview');
    const adminView = await request('/api/admin/resume/preview', { cookie });
    assert(adminView.data.published === false, 'admin sees the closed flag');
    assert(adminView.data.profile.name === '杨浩源', 'admin can read the profile');
    const adminTitles = adminView.data.cards.map((card) => card.title);
    assert(JSON.stringify(adminTitles) === JSON.stringify(['测试自定义条目', '测试笔记', '测试项目甲', '测试作品集']), `admin order ${adminTitles.join(' / ')}`);
    assert(!adminTitles.includes('测试项目乙') && !adminTitles.includes('测试秘密笔记'), 'private sources stay hidden');
    const adminNote = adminView.data.cards.find((card) => card.title === '测试笔记');
    assert(adminNote.blurb.includes('前摇'), 'note blurb comes from the page');
    assert(adminNote.coverUrl.includes('/api/assets/11111111-1111-4111-8111-111111111111'), 'unpublished cover stays on the private asset path');
    assert(!adminNote.coverUrl.includes('/api/public/assets/'), 'unpublished cover is not public');
    const adminDetail = await request(`/api/admin/resume/preview/page/${page.data.page.id}`, { cookie });
    assert(adminDetail.status === 200, `admin detail ${adminDetail.status}`);
    assert(adminDetail.data.blocks.some((block) => block.type === 'paragraph'), 'admin detail includes note blocks');

    const guestAdmin = await request('/api/admin/resume');
    assert(guestAdmin.status === 401, `guest admin read ${guestAdmin.status}`);

    await stopServer(server);
    const database = new DatabaseSync(path.join(DATA_DIR, 'devforge.db'));
    const stored = JSON.parse(database.prepare("SELECT value FROM settings WHERE key = 'resume'").get().value);
    const legacySetting = { ...stored.draft, enabled: true };
    database.prepare('UPDATE settings SET value = ? WHERE key = ?').run(JSON.stringify(legacySetting), 'resume');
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
    const migrated = await request('/api/admin/resume', { cookie: login.cookie });
    const rpg = migrated.data.settings.customs.find((card) => card.title === 'RPG 回合制小游戏');
    assert(rpg, 'legacy migration offers RPG as a draft card');
    const publish = (revision, value) => request('/api/admin/resume/publication', {
      method: 'POST', cookie: login.cookie, body: { revision, published: value },
    });
    const blocked = await publish(migrated.data.settings.revision, true);
    assert(blocked.status === 422, 'cannot publish a private reference');
    const prepared = await request('/api/admin/resume', {
      method: 'PUT', cookie: login.cookie,
      body: {
        revision: migrated.data.settings.revision,
        picks: saved.data.settings.picks.filter((pick) => ![hiddenProject.data.project.id, secretPage.data.page.id].includes(pick.id))
          .map((pick) => pick.id === project.data.project.id ? { ...pick, section: 'demos' } : pick),
        customs: [{ ...rpg, order: 5 }, ...saved.data.settings.customs],
      },
    });
    assert(prepared.status === 200, 'prepare public draft');
    const opened = await publish(prepared.data.settings.revision, true);
    assert(opened.status === 200 && opened.data.settings.published === true, 'admin can open the resume to guests');
    const published = await request('/api/public/resume');
    const titles = published.data.cards.map((card) => card.title);
    assert(JSON.stringify(titles) === JSON.stringify(['测试自定义条目', '测试笔记', '测试项目甲', '测试作品集', 'RPG 回合制小游戏']), `guest order ${titles.join(' / ')}`);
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

    assert(published.data.cards.find((card) => card.id === rpg.id)?.entryUrl === '/planning/games/rpg', 'RPG card links to the playable route');
    const updated = await request('/api/admin/resume', {
      method: 'PUT', cookie: login.cookie,
      body: { revision: opened.data.settings.revision, name: '草稿名字', published: false },
    });
    assert(updated.status === 200 && updated.data.settings.published === true, 'draft save leaves the existing publication open');
    const stale = await publish(opened.data.settings.revision, true);
    assert(stale.status === 409, 'stale revision cannot publish');
    const stillLive = await request('/api/public/resume', { cookie: login.cookie });
    assert(stillLive.data.profile.name === '杨浩源', 'the public endpoint only returns the live version');
    const updatedPreview = await request('/api/admin/resume/preview', { cookie: login.cookie });
    assert(updatedPreview.data.profile.name === '草稿名字', 'admin preview reads the updated draft');
    const republished = await publish(updated.data.settings.revision, true);
    assert(republished.status === 200, 'updated draft can be published');
    const newLive = await request('/api/public/resume');
    assert(newLive.data.profile.name === '草稿名字', 'publish updates visitor content');
    if (process.env.DEVFORGE_BROWSER) await checkBrowser(login.cookie);
    const demos = [project.data.project.id, 'wawawa-frog', initialProjects.data.projects.find((p) => p.title === '可视化手感').id];
    const demoDraft = await request('/api/admin/resume', {
      method: 'PUT', cookie: login.cookie,
      body: { revision: republished.data.settings.revision, picks: demos.map((id, order) => ({ source: 'project', id, order, section: 'demos' })) },
    });
    assert(demoDraft.status === 200 && demoDraft.data.settings.picks.length === demos.length, 'all three selected Demo projects survive save');
    const demoLive = await publish(demoDraft.data.settings.revision, true);
    assert(demoLive.status === 200, 'three Demo projects publish');
    const publicDemos = await request('/api/public/resume');
    for (const id of demos) {
      assert(publicDemos.data.cards.some((card) => card.id === id && card.section === 'demos'), 'published Demo visible: ' + id);
      assert((await request('/api/public/resume/project/' + id)).status === 200, 'published Demo detail: ' + id);
    }
    const extraCards = Array.from({ length: 42 }, (_, i) => ({
      id: crypto.randomUUID(), section: 'demos', title: '扩展 Demo ' + i,
    }));
    const many = await request('/api/admin/resume', {
      method: 'PUT', cookie: login.cookie,
      body: { revision: demoLive.data.settings.revision, customs: [...demoLive.data.settings.customs, ...extraCards] },
    });
    assert(many.status === 200 && extraCards.every(({ id }) => many.data.settings.customs.some((card) => card.id === id)), 'no custom Demo silently truncated');
    const closedAgain = await publish(many.data.settings.revision, false);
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
    const stillThere = await request('/api/admin/resume/preview', { cookie: loginAgain.cookie });
    assert(stillThere.data.cards.some((card) => card.id === customId), 'admin preview survives restart');
    if (process.env.DEVFORGE_BROWSER) await checkDemoEditor(loginAgain.cookie);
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
