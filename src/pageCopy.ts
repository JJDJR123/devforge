import type { PageCopy, PageCopyKey, SiteSettings } from './types';

export const DEFAULT_PAGE_COPY: Record<PageCopyKey, PageCopy> = {
  dashboard: { title: '继续建造。', description: '把想做的游戏，拆成今天能完成的一步。' },
  knowledge: { title: 'AI 知识库', description: '只有管理员可见。已发布的条目会被 AI 检索；待审的不会。' },
  assets: { title: '素材库', description: '区分笔记图片、模块自定义图标、站点 Logo 和未被引用的上传文件。' },
  portfolio: { title: '作品集', description: '只有你在这里管理文件。前台 /works 是不进导航的分享页，拿到链接的人可以直接下载。' },
  accounts: { title: '账号管理', description: '用户备注、注册审批、邀请码和成员信箱统一在这里处理。' },
  chat: { title: '聊天室', description: '成员聊天室，管理员也可以参与。' },
  friends: { title: '好友', description: '添加学习搭子，发私信和图片。' },
  settings: { title: '调整你的工作台', description: '外观、账号和数据都在这里管理。改动会立即生效。' },
  projects: { title: '小项目', description: '放 Godot Web 导出、游戏 Demo 和概念图。首页点卡片会在小窗口里直接游玩。' },
};

export function pageCopyKeyForPath(pathname: string): PageCopyKey | null {
  if (pathname === '/') return 'dashboard';
  if (pathname.startsWith('/kb')) return 'knowledge';
  if (pathname.startsWith('/assets')) return 'assets';
  if (pathname.startsWith('/portfolio')) return 'portfolio';
  if (pathname.startsWith('/projects')) return 'projects';
  if (pathname.startsWith('/accounts') || pathname.startsWith('/requests') || pathname.startsWith('/invites') || pathname.startsWith('/mailbox')) return 'accounts';
  if (pathname.startsWith('/chat')) return 'chat';
  if (pathname.startsWith('/friends')) return 'friends';
  if (pathname.startsWith('/settings')) return 'settings';
  return null;
}

export function pageCopyOf(site: SiteSettings | null | undefined, key: PageCopyKey): PageCopy {
  return {
    ...DEFAULT_PAGE_COPY[key],
    ...(site?.pageCopy?.[key] || {}),
  };
}
