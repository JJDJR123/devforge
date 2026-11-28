import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { PublicBootstrap } from '../types';
import { formatNumber, formatRelativeTime } from '../utils';

export function PublicSiteHome({ onLogin }: { onLogin: () => void }) {
  const [pub, setPub] = useState<PublicBootstrap | null>(null);
  const [error, setError] = useState('');
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    let alive = true;
    api.publicBootstrap()
      .then((data) => { if (alive) setPub(data); })
      .catch((loadError) => { if (alive) setError(String(loadError)); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 4);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const pages = pub?.pages || [];
  const modules = pub?.modules || [];
  const siteName = pub?.site?.name || 'DEVFORGE';
  const tagline = pub?.site?.tagline || '把想做的游戏，拆成今天能完成的一步。';
  const copy = pub?.site?.copy || {
    publicTitle: '公开学习记录',
    publicDescription: '把想做的游戏，拆成今天能完成的一步。',
  };

  const pagesByModule = useMemo(() => {
    const map = new Map<string, typeof pages>();
    for (const page of pages) {
      const list = map.get(page.moduleId) || [];
      list.push(page);
      map.set(page.moduleId, list);
    }
    for (const list of map.values()) list.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    return map;
  }, [pages]);

  const recent = useMemo(
    () => [...pages].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 10),
    [pages],
  );

  if (!pub) {
    return (
      <div className="site">
        <div className="site-loading">
          <span className="sn-brand">{siteName}</span>
          <p>{error || '正在打开公开页面…'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="site">
      <nav className={stuck ? 'site-nav is-stuck' : 'site-nav'} aria-label="公开站导航">
        <span className="sn-brand">{siteName}</span>
        {modules.map((module) => {
          const list = pagesByModule.get(module.id) || [];
          return (
            <div className="sn-item" key={module.id}>
              <button
                type="button"
                onClick={() => document.getElementById(`mod-${module.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                <span>{module.icon || '▤'}</span>{module.title}
              </button>
              {list.length ? (
                <div className="sn-menu">
                  {list.slice(0, 8).map((page) => (
                    <a key={page.id} href={`/page/${page.id}`}>
                      <b>{page.title}</b>
                      <small>{formatRelativeTime(page.updatedAt)}</small>
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        <span className="sn-sp" />
        <a className="sn-link" href="#recent">近期修改</a>
        <a className="sn-link" href="#rooms">聊天 / 好友</a>
        <button type="button" className="sn-login" onClick={onLogin}>登录</button>
      </nav>

      <div className="site-lede">
        <span><strong>{copy.publicTitle}</strong> {copy.publicDescription}</span>
        <span>{modules.length} 个模块 · {pages.length} 篇笔记 · {formatNumber(pub.stats.chars)} 字</span>
      </div>

      <main className="site-body">
        {modules.length ? modules.map((module, index) => {
          const list = pagesByModule.get(module.id) || [];
          return (
            <section className="mod-sec" id={`mod-${module.id}`} key={module.id}>
              <header className="mod-head">
                <span className="mod-no">{String(index + 1).padStart(2, '0')}</span>
                <span className="mod-icon">{module.icon || '▤'}</span>
                <h2>{module.title}</h2>
                <span className="mod-count">{list.length} 页</span>
                <span className="mod-rule" />
                <a className="mod-more" href={`/module/${module.id}`}>打开模块 →</a>
              </header>
              <div className="mod-cards">
                {list.slice(0, 8).map((page) => (
                  <a className="mod-card" key={page.id} href={`/page/${page.id}`}>
                    <span className="mc-title">{page.title}</span>
                    <span className="mc-meta">
                      <em>{page.chars} 字</em>
                      <i>{formatRelativeTime(page.updatedAt)}</i>
                    </span>
                  </a>
                ))}
                {!list.length ? <div className="mod-empty">这个模块还没有公开页面。</div> : null}
              </div>
            </section>
          );
        }) : <div className="site-empty">还没有公开模块。</div>}
      </main>

      <section className="recent-strip" id="recent">
        <header className="strip-head">
          <h2>近期修改</h2>
          <span>横向滚动，最近 10 条</span>
        </header>
        <div className="strip-track">
          {recent.map((page) => (
            <a className="strip-card" key={page.id} href={`/page/${page.id}`}>
              <b>{page.title}</b>
              <small>{formatRelativeTime(page.updatedAt)}</small>
              <em>{page.chars} 字</em>
            </a>
          ))}
          {!recent.length ? <div className="strip-empty">还没有公开页面。</div> : null}
        </div>
      </section>

      <section className="rooms" id="rooms">
        <header className="strip-head"><h2>聊天 / 好友</h2><span>和笔记分开的独立入口</span></header>
        <div className="rooms-row">
          <a className="room-card" href="/kb">知识库<b>成员可见的笔记和 AI 配方</b></a>
          <a className="room-card" href="/chat">聊天室<b>成员之间交流，游客可预览</b></a>
          <a className="room-card" href="/friends">好友<b>添加学习搭子，发私信</b></a>
          <a className="room-card" href="/apply">申请成员账号<b>说明来意，管理员审批</b></a>
        </div>
      </section>

      <footer className="site-foot">
        <span>{siteName} · {tagline}</span>
        <span className="site-foot-right">
          {pub.icp?.number ? <a href={pub.icp.link || 'https://beian.miit.gov.cn/'}>{pub.icp.number}</a> : null}
          <span>DF-001</span>
        </span>
      </footer>
    </div>
  );
}
