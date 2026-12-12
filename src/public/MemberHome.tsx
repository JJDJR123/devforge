import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PublicBootstrap } from '../types';
import { ProjectShowcase } from '../components/ProjectShowcase';
import { HomeFeatureCard } from '../components/HomeFeatureCard';
import { FeaturedModulesRail } from '../components/FeaturedModulesRail';
import '../styles/forge-dashboard.css';

/** Reader overview. Same information architecture as the admin Forge home, without write actions. */
export function MemberHome({ data, guest = false }: { data: PublicBootstrap; guest?: boolean }) {
  const navigate = useNavigate();
  const copy = data.site.copy || {
    publicTitle: '公开学习记录',
    publicDescription: '把想做的游戏，拆成今天能完成的一步。',
  };

  const modules = useMemo(
    () => [...data.modules].sort((a, b) => a.sortOrder - b.sortOrder),
    [data.modules],
  );
  const home = data.site.home;
  const featurePages = (home.featurePageIds || [])
    .map((id) => data.pages.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const resolvedFeaturePages = (featurePages.length ? featurePages : data.recent).slice(0, 4);

  return (
    <div className="fd-dashboard">
      <header className="fd-head">
        <div>
          <h1>{guest ? copy.publicTitle : '继续阅读。'}</h1>
          <p>{guest ? copy.publicDescription : '公开页面 · 成员只读空间 · 内容由管理员维护'}</p>
        </div>
        {data.resumePublished && <button className="btn btn-ghost" onClick={() => navigate('/resume')}>返回作品集 ↗</button>}
      </header>

      {home ? <HomeFeatureCard pages={resolvedFeaturePages} home={home} mode="public" onNavigate={navigate} /> : null}

      {home && data.site.sections?.modules !== false ? (
        <FeaturedModulesRail modules={modules} pages={data.pages} home={home} />
      ) : null}

      {data.site.sections?.projects ? <ProjectShowcase /> : null}

      {data.recent.length > 0 && <section className="library-recent">
        <h2>最近更新</h2>
        {data.recent.map((page) => <button type="button" key={page.id} onClick={() => navigate('/page/' + page.id)}>
          <span>{page.title}</span><time dateTime={page.updatedAt}>{new Date(page.updatedAt).toLocaleDateString('zh-CN')}</time>
        </button>)}
      </section>}
      <footer className="fd-footer">
        <span>{data.site.name} · {guest ? 'PUBLIC READ ONLY' : 'MEMBER READ ONLY'}</span>
        <span>{data.icp?.number ? (
          <a href={data.icp.link || 'https://beian.miit.gov.cn/'} target="_blank" rel="noreferrer">
            {data.icp.number}
          </a>
        ) : '内容由管理员维护'}</span>
      </footer>
    </div>
  );
}
