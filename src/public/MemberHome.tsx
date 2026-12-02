import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, BookOpen, Search, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { Module, PublicBootstrap } from '../types';
import { ModuleIconContent } from '../components/ModuleIcon';
import { ProjectShowcase } from '../components/ProjectShowcase';
import { HomeFeatureCard } from '../components/HomeFeatureCard';
import { FeaturedModulesRail } from '../components/FeaturedModulesRail';
import { extractPlainText, firstImageUrl, formatNumber, formatRelativeTime, moduleTreeStats } from '../utils';
import '../styles/forge-dashboard.css';

type PageDetail = { excerpt: string; cover: string | null };

function moduleIcon(module: Module) {
  return (
    <span className="fd-module-icon">
      <ModuleIconContent module={module} />
    </span>
  );
}

/** Reader overview. Same information architecture as the admin Forge home, without write actions. */
export function MemberHome({ data, onOpenSearch, guest = false }: { data: PublicBootstrap; onOpenSearch: () => void; guest?: boolean }) {
  const navigate = useNavigate();
  const copy = data.site.copy || {
    publicTitle: '公开学习记录',
    publicDescription: '把想做的游戏，拆成今天能完成的一步。',
  };

  const modules = useMemo(
    () => [...data.modules].sort((a, b) => a.sortOrder - b.sortOrder),
    [data.modules],
  );
  const topModules = useMemo(() => modules.filter((module) => !module.parentId), [modules]);
  const home = data.site.home;
  const featurePages = (home.featurePageIds || [])
    .map((id) => data.pages.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const resolvedFeaturePages = (featurePages.length ? featurePages : data.recent).slice(0, 4);

  return (
    <div className="fd-dashboard">
      <header className="fd-head">
        <div>
          <span className="fd-eyebrow"><Sparkles size={12} /> {guest ? 'GUEST / 公开工作台' : 'MEMBER / 成员工作台'}</span>
          <h1>{guest ? copy.publicTitle : '继续阅读。'}</h1>
          <p>{guest ? copy.publicDescription : '公开页面 · 成员只读空间 · 内容由管理员维护'}</p>
        </div>
        <div className="fd-head-actions">
          <button type="button" className="btn btn-ghost" onClick={onOpenSearch}>
            <Search size={15} /> 搜索公开内容
          </button>
          <span className="public-topbar-badge"><Sparkles size={12} /> {guest ? '游客' : '成员'} · 只读</span>
        </div>
      </header>

      {home ? <HomeFeatureCard pages={resolvedFeaturePages} home={home} mode="public" onNavigate={navigate} /> : null}

      {home && data.site.sections?.modules !== false ? (
        <FeaturedModulesRail modules={modules} pages={data.pages} home={home} />
      ) : null}

      {data.site.sections?.projects ? <ProjectShowcase /> : null}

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
