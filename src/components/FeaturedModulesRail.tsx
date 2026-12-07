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

  const moduleCards = ordered.map((module, index) => {
    const copy = home.moduleCopy[module.id] || {};
    const count = moduleTreeStats(modules, pages, module.id).pageCount;
    return {
      key: `module-${module.id}-${index}`,
      title: copy.title || module.title,
      description: copy.description || `${count} 个页面`,
      icon: <ModuleIconContent module={module} />,
      accent: module.accent,
      label: '进入模块 ↗',
      onClick: () => navigate(`/module/${module.id}`),
      ariaLabel: `打开模块 ${copy.title || module.title}`,
      model: false,
    };
  });

  const linkCards = (home.featuredLinks || [])
    .filter((entry) => entry.visible !== false)
    .map((entry, index) => ({
      key: `link-${entry.id}-${index}`,
      title: entry.title,
      description: entry.description,
      icon: entry.icon || '🔗',
      accent: 'var(--accent)',
      label: entry.badge === 'MODEL' ? '打开模型 ↗' : '打开卡片 ↗',
      onClick: () => {
        if (/^https?:\/\//.test(entry.href)) window.location.href = entry.href;
        else navigate(entry.href);
      },
      ariaLabel: `打开 ${entry.title}`,
      model: true,
      badge: entry.badge || 'LINK',
    }));

  const allCards = [...moduleCards, ...linkCards];

  const cards = (allCards.length >= 5 ? [...allCards, ...allCards] : allCards).map((card, index) => (
    <button
      type="button"
      className={`home-module-card${card.model ? ' is-model' : ''}`}
      key={`${card.key}-${index}`}
      onClick={card.onClick}
      aria-label={card.ariaLabel}
    >
      <span className="home-module-icon" style={{ color: card.accent }}>{card.icon}</span>
      <strong>{card.title}</strong>
      <span>{card.description}</span>
      <em>{card.label}</em>
      {card.model ? <i className="home-model-badge">{'badge' in card ? card.badge : 'LINK'}</i> : null}
    </button>
  ));

  return (
    <section className="home-modules-section">
      <div className="home-section-head">
        <h2>{home.modulesTitle || '精选模块'}</h2>
        <span>{allCards.length >= 5 ? '缓慢移动 · 悬停暂停' : '模块不足 5 个 · 保持静止'}</span>
      </div>
      <div className={`home-modules-viewport${allCards.length >= 5 ? ' is-moving' : ''}`}>
        <div className="home-modules-track" style={allCards.length >= 5 ? { animationDuration: `${home.moduleSpeed || 42}s` } : undefined}>{cards}</div>
      </div>
    </section>
  );
}
