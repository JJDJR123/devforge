import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ModuleIconContent } from './ModuleIcon';
import { moduleTreeStats } from '../utils';
import type { HomeSettings, Module, PageMeta } from '../types';

type Props = {
  modules: Module[];
  pages: PageMeta[];
  home: HomeSettings;
};

export function FeaturedModulesRail({ modules, pages, home }: Props) {
  const navigate = useNavigate();
  const ordered = useMemo(() => {
    const byId = new Map(modules.map((module) => [module.id, module]));
    const configured = home.featuredModuleIds
      .map((id) => byId.get(id))
      .filter((module): module is Module => Boolean(module));
    return (configured.length ? configured : modules).filter((module) => home.moduleCopy[module.id]?.visible !== false);
  }, [modules, home.featuredModuleIds, home.moduleCopy]);

  if (!ordered.length) return null;

  const cards = (ordered.length >= 5 ? [...ordered, ...ordered] : ordered).map((module, index) => {
    const copy = home.moduleCopy[module.id] || {};
    const count = moduleTreeStats(modules, pages, module.id).pageCount;
    return (
      <button
        type="button"
        className="home-module-card"
        key={`${module.id}-${index}`}
        onClick={() => navigate(`/module/${module.id}`)}
        aria-label={`打开模块 ${copy.title || module.title}`}
      >
        <span className="home-module-icon" style={{ color: module.accent }}>
          <ModuleIconContent module={module} />
        </span>
        <strong>{copy.title || module.title}</strong>
        <span>{copy.description || `${count} 个页面`}</span>
        <em>进入模块 ↗</em>
      </button>
    );
  });

  return (
    <section className="home-modules-section">
      <div className="home-section-head">
        <h2>{home.modulesTitle || '精选模块'}</h2>
        <span>{ordered.length >= 5 ? '缓慢移动 · 悬停暂停' : '模块不足 5 个 · 保持静止'}</span>
      </div>
      <div className={`home-modules-viewport${ordered.length >= 5 ? ' is-moving' : ''}`}>
        <div className="home-modules-track" style={ordered.length >= 5 ? { animationDuration: `${home.moduleSpeed || 42}s` } : undefined}>{cards}</div>
      </div>
    </section>
  );
}
