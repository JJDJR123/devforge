import { Search } from 'lucide-react';
import '../styles/library.css';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PublicBootstrap } from '../types';
import { ProjectShowcase } from '../components/ProjectShowcase';
import { HomeFeatureCard } from '../components/HomeFeatureCard';
import { FeaturedModulesRail } from '../components/FeaturedModulesRail';
import '../styles/forge-dashboard.css';

/** Reader overview. Same information architecture as the admin Forge home, without write actions. */
export function MemberHome({ data, guest = false, onMenu, onSearch }: { onMenu: () => void; onSearch: () => void; data: PublicBootstrap; guest?: boolean }) {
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
    <div className="library-page">
      <header className="library-mast">
        <h1><span aria-hidden="true">千</span>{copy.publicTitle || data.site.name}</h1>
        <nav aria-label="图书馆">
          <button onClick={onMenu}>目录</button>
          {data.site.sections?.projects && <button onClick={() => document.getElementById('library-projects')?.scrollIntoView()}>小项目</button>}
          {data.resumePublished && <button onClick={() => navigate('/resume')}>作品集</button>}
          <button onClick={onSearch} aria-label="搜索"><Search size={19}/><span>搜索</span></button>
        </nav>
      </header>

      {home ? <HomeFeatureCard pages={resolvedFeaturePages} home={home} mode="public" onNavigate={navigate} /> : null}

      <div className="library-index">
      {home && data.site.sections?.modules !== false ? (
        <FeaturedModulesRail modules={modules} pages={data.pages} home={home} />
      ) : null}

      {data.site.sections?.projects ? <div id="library-projects"><ProjectShowcase /></div> : null}

      </div>
      {data.recent.length > 0 && <section className="library-recent">
        <h2>最近更新</h2>
        {data.recent.map((page) => <button type="button" key={page.id} onClick={() => navigate('/page/' + page.id)}>
          <span>{page.title}</span><time dateTime={page.updatedAt}>{new Date(page.updatedAt).toLocaleDateString('zh-CN')}</time>
        </button>)}
      </section>}
      <footer className="fd-footer">
        <span>{guest ? copy.publicDescription : data.site.name}</span>
        <span>{data.icp?.number ? (
          <a href={data.icp.link || 'https://beian.miit.gov.cn/'} target="_blank" rel="noreferrer">
            {data.icp.number}
          </a>
        ) : '内容由管理员维护'}</span>
      </footer>
    </div>
  );
}
