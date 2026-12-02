import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  FilePlus2,
  FolderPlus,
  Globe2,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import { useApp } from '../state/AppContext';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import { DropdownMenu } from '../components/DropdownMenu';
import { ModuleDialog } from '../components/ModuleDialog';
import { ModuleIconContent } from '../components/ModuleIcon';
import { ProjectShowcase } from '../components/ProjectShowcase';
import { HomeFeatureCard } from '../components/HomeFeatureCard';
import { FeaturedModulesRail } from '../components/FeaturedModulesRail';
import { HomeSettingsDialog } from '../components/HomeSettingsDialog';
import type { Module } from '../types';
import { extractPlainText, firstImageUrl, formatNumber, formatRelativeTime, moduleTreeStats, todayLabel } from '../utils';
import { pageCopyOf } from '../pageCopy';
import '../styles/forge-dashboard.css';

type PageDetail = { excerpt: string; cover: string | null };

function moduleIcon(module: Module) {
  return (
    <span className="fd-module-icon">
      <ModuleIconContent module={module} />
    </span>
  );
}

export function Dashboard() {
  const { data, refresh, removeModuleLocal } = useApp();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const navigate = useNavigate();
  const [moduleDialog, setModuleDialog] = useState<{
    open: boolean;
    module: Module | null;
    parentId?: string | null;
    parentTitle?: string;
  }>({ open: false, module: null });
  const [homeSettingsOpen, setHomeSettingsOpen] = useState(false);

  const pages = data?.pages || [];
  const page = pageCopyOf(data?.site, 'dashboard');
  const modules = useMemo(
    () => [...(data?.modules || [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [data?.modules],
  );
  const topModules = useMemo(() => modules.filter((module) => !module.parentId), [modules]);
  const home = data?.site.home;
  const featurePages = (home?.featurePageIds || [])
    .map((id) => pages.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const resolvedFeaturePages = (featurePages.length ? featurePages : (data?.recent || [])).slice(0, 4);

  if (!data) return null;

  async function addPage(moduleId: string) {
    try {
      const result = await api.createPage({ moduleId, title: '未命名页面', icon: '📄' });
      await refresh();
      navigate(`/page/${result.page.id}`);
      toast('新页面已创建。', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '创建失败', 'error');
    }
  }

  async function deleteModule(module: Module) {
    const tree = moduleTreeStats(modules, pages, module.id);
    const count = tree.pageCount;
    const ok = await confirm({
      title: `删除「${module.title}」？`,
      message: count > 0 || tree.moduleCount > 0
        ? `这个模块下的 ${count} 个页面${tree.moduleCount ? `、${tree.moduleCount} 个小模块` : ''}也会一起删除，且不能撤销。建议先在设置里导出备份。`
        : '这个模块会被永久删除，且不能撤销。',
      confirmText: '删除模块',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteModule(module.id);
      removeModuleLocal(module.id);
      await refresh();
      toast('模块已删除。', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '删除失败', 'error');
    }
  }

  async function togglePublic(module: Module) {
    try {
      await api.updateModule(module.id, { isPublic: !module.isPublic });
      await refresh();
      toast(module.isPublic ? '模块已设为私密。' : '模块已公开到网站。', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '操作失败', 'error');
    }
  }

  const newPageMenu = modules.length ? (
    <DropdownMenu
      trigger={(
        <button type="button" className="btn btn-primary fd-primary-btn">
          <Plus size={16} /> 新建页面
        </button>
      )}
      items={modules.map((module) => ({
        label: `${module.icon}  ${module.title}`,
        onSelect: () => { void addPage(module.id); },
      }))}
    />
  ) : (
    <button type="button" className="btn btn-primary fd-primary-btn" onClick={() => setModuleDialog({ open: true, module: null })}>
      <Plus size={16} /> 新建模块
    </button>
  );

  return (
    <div className="fd-dashboard">
      <header className="fd-head">
        <div>
          <span className="fd-eyebrow"><Sparkles size={12} /> WORKBENCH / 工作台 · {todayLabel()}</span>
          <h1>{page.title}</h1>
          <p>{page.description}</p>
        </div>
        <div className="fd-head-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setHomeSettingsOpen(true)}>
            <Sparkles size={15} /> 首页设置
          </button>
          {newPageMenu}
          <button type="button" className="btn btn-ghost" onClick={() => setModuleDialog({ open: true, module: null })}>
            <FolderPlus size={16} /> 新建模块
          </button>
        </div>
      </header>

      {home ? <HomeFeatureCard pages={resolvedFeaturePages} home={home} mode="admin" onNavigate={navigate} /> : null}

      {home && data.site.sections?.modules !== false ? (
        <FeaturedModulesRail modules={modules} pages={pages} home={home} />
      ) : null}

      {data.site.sections?.projects ? <ProjectShowcase admin /> : null}

      <footer className="fd-footer">
        <span>{data.site.name} / BUILD {data.system.version}</span>
        <span>{data.system.icp?.number ? (
          <a href={data.system.icp.link || 'https://beian.miit.gov.cn/'} target="_blank" rel="noreferrer">
            {data.system.icp.number}
          </a>
        ) : '做小，做完，再做下一个。'}</span>
      </footer>

      {homeSettingsOpen ? <HomeSettingsDialog onClose={() => setHomeSettingsOpen(false)} /> : null}

      <ModuleDialog
        open={moduleDialog.open}
        module={moduleDialog.module}
        parentId={moduleDialog.parentId ?? null}
        parentTitle={moduleDialog.parentTitle}
        onClose={() => setModuleDialog({ open: false, module: null })}
      />
    </div>
  );
}
