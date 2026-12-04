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

type FeaturedModel = { pageId: string; href?: never; title: string; description: string; icon: string } | { href: string; pageId?: never; title: string; description: string; icon: string };

const FEATURED_MODELS: FeaturedModel[] = [
  {
    href: '/planning/models/rpg-text',
    title: 'RPG 模型',
    description: '策划 · 数值策划',
    icon: '🧮',
  },
];

export function FeaturedModulesRail({ modules, pages, home }: Props) {
  const navigate = useNavigate();
  const ordered = useMemo(() => {
    const byId = new Map(modules.map((module) => [module.id, module]));
    const configured = home.featuredModuleIds
      .map((id) => byId.get(id))
      .filter((module): module is Module => Boolean(module));
    return (configured.length ? configured : modules).filter((module) => home.moduleCopy[module.id]?.visible !== false);
  }, [modules, home.featuredModuleIds, home.moduleCopy]);

  const pageById = useMemo(() => new Map(pages.map((page) => [page.id, page])), [pages]);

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

  const hasPlanning = ordered.some((module) => module.title === '策划');
  const modelCards = hasPlanning
    ? FEATURED_MODELS.flatMap((entry) => {
      const page = entry.pageId ? pageById.get(entry.pageId) : null;
      if (entry.pageId && !page) return [];
      const title = page?.title || entry.title;
      return [{
        key: `model-${entry.pageId || entry.href}`,
        title,
        description: entry.description,
        icon: entry.icon,
        accent: 'var(--accent)',
        label: '打开模型 ↗',
        onClick: () => navigate(entry.pageId ? `/page/${entry.pageId}` : entry.href || '/planning'),
        ariaLabel: `打开模型 ${title}`,
        model: true,
      }];
    })
    : [];

  const allCards = [...moduleCards, ...modelCards];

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
      {card.model ? <i className="home-model-badge">MODEL</i> : null}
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
