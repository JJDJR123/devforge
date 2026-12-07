import type {
  AuthStatus,
  AIChatResponse,
  AIConversation,
  AIMessage,
  AIStatus,
  AdminUser,
  PortfolioItem,
  AssetPurpose,
  AssetsDeleteResult,
  AssetsResponse,
  BlockRecord,
  Bootstrap,
  Breadcrumb,
  MemberAsset,
  MemberKbDoc,
  PageDecoration,
  RpgGameSave,
  ProjectItem,
  ChatMessage,
  Suggestion,
  InviteCode,
  FriendData,
  FriendUser,
  DmConversation,
  DmMessage,
  AdminDmConversation,
  Module,
  Page,
  PageLinks,
  PageMeta,
  PublicBootstrap,
  RegistrationRequest,
  ResumeAdmin,
  ResumeDetail,
  ResumePublic,
  ResumeSettings,
  SearchResult,
  SiteSettings,
  Theme,
  UploadResult,
  User,
} from './types';
import { compressImageForUpload } from './imageCompression';

export const UNAUTHORIZED_EVENT = 'devforge:unauthorized';

type ApiOptions = Omit<RequestInit, 'body'> & { body?: unknown };

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 0, code = 'UNKNOWN') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');

  let body = options.body;
  if (body !== undefined && body !== null && !(body instanceof FormData) && typeof body !== 'string') {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      body: body as BodyInit | undefined,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('网络连接失败，请检查网络后重试。', 0, 'NETWORK_ERROR');
  }

  if (response.status === 401 && !path.startsWith('/api/auth/')) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  if (!response.ok) {
    let message = '请求失败，请稍后再试。';
    let code = 'REQUEST_FAILED';
    try {
      const data = await response.json() as { error?: string; message?: string };
      message = data.message || message;
      code = data.error || code;
    } catch {
      // Non-JSON failures (proxy, HTML error page) keep the generic message.
    }
    throw new ApiError(message, response.status, code);
  }

  if (response.status === 204) return undefined as T;
  const type = response.headers.get('content-type') || '';
  if (!type.includes('application/json')) return (await response.text()) as unknown as T;
  return response.json() as Promise<T>;
}

export const api = {
  status: () => request<AuthStatus>('/api/auth/status'),

  setup: (input: { token: string; username: string; password: string }) =>
    request<{ user: User; setupRequired: boolean }>('/api/auth/setup', {
      method: 'POST',
      body: input,
    }),

  login: (input: { username: string; password: string }) =>
    request<{ user: User }>('/api/auth/login', { method: 'POST', body: input }),

  register: (input: { username: string; password: string; reason?: string; contact?: string; website?: string; inviteCode?: string }) =>
    request<{ ok: true; message: string; activated?: boolean; user?: User }>('/api/register', { method: 'POST', body: input }),

  chatMessages: () => request<{ messages: ChatMessage[] }>('/api/chat/messages'),

  sendChatMessage: (body: string) =>
    request<{ message: ChatMessage }>('/api/chat/messages', { method: 'POST', body: { body } }),

  mailboxMine: () => request<{ messages: Suggestion[] }>('/api/mailbox/mine'),

  sendSuggestion: (body: string) =>
    request<{ message: Suggestion }>('/api/mailbox', { method: 'POST', body: { body } }),

  adminMailbox: (status = '') =>
    request<{ messages: Suggestion[] }>(`/api/admin/mailbox?status=${encodeURIComponent(status)}`),

  markSuggestionRead: (id: string) =>
    request<{ ok: true }>(`/api/admin/mailbox/${encodeURIComponent(id)}/read`, { method: 'POST', body: {} }),

  replySuggestion: (id: string, body: string) =>
    request<{ message: Suggestion }>(`/api/admin/mailbox/${encodeURIComponent(id)}/reply`, {
      method: 'POST',
      body: { body },
    }),

  invites: () => request<{ codes: InviteCode[] }>('/api/admin/invites'),

  generateInvites: (count = 10) =>
    request<{ codes: InviteCode[] }>('/api/admin/invites', { method: 'POST', body: { count } }),

  friends: () => request<FriendData>('/api/friends'),

  searchFriendUsers: (q: string) =>
    request<{ users: FriendUser[] }>(`/api/friends/search?q=${encodeURIComponent(q)}`),

  requestFriend: (userId: string) =>
    request<{ friendship: unknown; autoAccepted: boolean }>('/api/friends/requests', {
      method: 'POST',
      body: { userId },
    }),

  acceptFriend: (id: string) =>
    request<{ ok: true }>(`/api/friends/requests/${encodeURIComponent(id)}/accept`, { method: 'POST', body: {} }),

  rejectFriend: (id: string) =>
    request<{ ok: true }>(`/api/friends/requests/${encodeURIComponent(id)}/reject`, { method: 'POST', body: {} }),

  removeFriend: (userId: string) =>
    request<{ ok: true }>(`/api/friends/${encodeURIComponent(userId)}`, { method: 'DELETE' }),

  blockFriend: (userId: string) =>
    request<{ ok: true }>(`/api/friends/${encodeURIComponent(userId)}/block`, { method: 'POST', body: {} }),

  unblockFriend: (userId: string) =>
    request<{ ok: true }>(`/api/friends/${encodeURIComponent(userId)}/unblock`, { method: 'POST', body: {} }),

  setFriendNote: (userId: string, note: string) =>
    request<{ note: string }>(`/api/friends/${encodeURIComponent(userId)}/note`, {
      method: 'PATCH',
      body: { note },
    }),

  dmConversations: () => request<{ conversations: DmConversation[] }>('/api/dm/conversations'),

  dmMessages: (userId: string) =>
    request<{ user: FriendUser; messages: DmMessage[] }>(`/api/dm/conversations/${encodeURIComponent(userId)}`),

  sendDm: (toUserId: string, body: string, attachmentId?: string) =>
    request<{ message: DmMessage }>('/api/dm/messages', {
      method: 'POST',
      body: { toUserId, body, ...(attachmentId ? { attachmentId } : {}) },
    }),

  uploadDmImage: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ id: string; url: string; name: string; mime: string; size: number }>(
      '/api/dm/upload',
      { method: 'POST', body: form },
    );
  },

  adminDmConversations: () =>
    request<{ conversations: AdminDmConversation[] }>('/api/admin/dm/conversations'),

  adminDmMessages: (key: string) =>
    request<{ messages: DmMessage[] }>(`/api/admin/dm/messages?key=${encodeURIComponent(key)}`),

  registrations: (status = 'pending') =>
    request<{ requests: RegistrationRequest[] }>(`/api/admin/registrations?status=${encodeURIComponent(status)}`),

  adminUsers: () => request<{ users: AdminUser[] }>('/api/admin/users'),

  updateAdminUser: (id: string, patch: { note?: string; status?: 'active' | 'suspended' }) =>
    request<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: patch,
    }),

  resetAdminUserPassword: (id: string) =>
    request<{ ok: true; temporaryPassword: string; user: AdminUser }>(
      `/api/admin/users/${encodeURIComponent(id)}/reset-password`,
      { method: 'POST', body: {} },
    ),

  deleteAdminUser: (id: string) =>
    request<{ ok: true }>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  batchAdminUsers: (ids: string[], action: 'suspend' | 'activate' | 'delete') =>
    request<{ updated: string[]; skipped: Array<{ id: string; reason: string }> }>('/api/admin/users/batch', {
      method: 'POST',
      body: { ids, action },
    }),

  approveRegistration: (id: string) =>
    request<{ ok: true; user: User }>(`/api/admin/registrations/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: {},
    }),

  rejectRegistration: (id: string) =>
    request<{ ok: true }>(`/api/admin/registrations/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: {},
    }),

  memberKb: (q = '') =>
    request<{ docs: MemberKbDoc[] }>(`/api/member/kb?q=${encodeURIComponent(q)}`),

  publicKb: (q = '') =>
    request<{ docs: MemberKbDoc[] }>(`/api/public/kb?q=${encodeURIComponent(q)}`),

  publicProjects: () =>
    request<{ projects: ProjectItem[] }>('/api/public/projects'),

  projects: () =>
    request<{ projects: ProjectItem[] }>('/api/projects'),

  createProject: (input: Partial<ProjectItem>) =>
    request<{ project: ProjectItem }>('/api/projects', { method: 'POST', body: input }),

  updateProject: (id: string, input: Partial<ProjectItem>) =>
    request<{ project: ProjectItem }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'PATCH', body: input }),

  deleteProject: (id: string) =>
    request<{ ok: true }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  uploadProjectArchive: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return new Promise<{ project: ProjectItem; entry: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/projects/${encodeURIComponent(id)}/archive`);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.onerror = () => reject(new ApiError('网络连接失败，请检查网络后重试。', 0, 'NETWORK_ERROR'));
      xhr.onload = () => {
        let data: { project?: ProjectItem; entry?: string; message?: string; error?: string } = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* non-JSON proxy error */ }
        if (xhr.status >= 200 && xhr.status < 300 && data.project) {
          resolve({ project: data.project, entry: data.entry || '' });
          return;
        }
        if (xhr.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
        reject(new ApiError(data.message || 'ZIP 上传失败。', xhr.status, data.error || 'ARCHIVE_FAILED'));
      };
      xhr.send(form);
    });
  },

  memberAssets: () =>
    request<{ assets: MemberAsset[] }>('/api/member/assets'),

  logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST', body: {} }),

  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    request<{ ok: true }>('/api/auth/password', { method: 'POST', body: input }),

  updateAccount: (input: { username: string; currentPassword: string }) =>
    request<{ user: User }>('/api/auth/account', { method: 'PATCH', body: input }),

  updateSite: (input: Partial<SiteSettings>) =>
    request<{ site: SiteSettings }>('/api/settings/site', { method: 'PUT', body: input }),

  bootstrap: () => request<Bootstrap>('/api/bootstrap'),

  aiStatus: () => request<AIStatus>('/api/ai/status'),

  setAIModel: (model: string) =>
    request<AIStatus>('/api/ai/model', { method: 'PUT', body: { model } }),

  aiConversations: () => request<{ conversations: AIConversation[] }>('/api/ai/conversations'),

  aiConversation: (id: string) =>
    request<{ conversation: AIConversation; messages: AIMessage[] }>(
      `/api/ai/conversations/${encodeURIComponent(id)}`,
    ),

  deleteAIConversation: (id: string) =>
    request<{ ok: boolean }>(`/api/ai/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  aiChat: (input: { message: string; pageId?: string | null; conversationId?: string | null }) =>
    request<AIChatResponse>('/api/ai/chat', { method: 'POST', body: input }),

  publicBootstrap: () => request<PublicBootstrap>('/api/public/bootstrap'),

  publicResume: (preview = false) => request<ResumePublic>(preview ? '/api/admin/resume/preview' : '/api/public/resume'),

  publicResumeCard: (source: string, id: string, preview = false) =>
    request<ResumeDetail>(`${preview ? '/api/admin/resume/preview' : '/api/public/resume'}/${encodeURIComponent(source)}/${encodeURIComponent(id)}`),

  adminResume: () => request<ResumeAdmin>('/api/admin/resume'),

  saveResume: (input: ResumeSettings) =>
    request<ResumeAdmin>('/api/admin/resume', { method: 'PUT', body: input }),

  publishResume: (revision: number, published: boolean) =>
    request<ResumeAdmin>('/api/admin/resume/publication', { method: 'POST', body: { revision, published } }),

  publicPage: (id: string) =>
    request<{ page: Page; breadcrumb: Breadcrumb }>(`/api/public/pages/${encodeURIComponent(id)}`),

  publicPageLinks: (id: string) =>
    request<PageLinks>(`/api/public/pages/${encodeURIComponent(id)}/links`),

  publicSearch: (q: string) =>
    request<{ query: string; results: SearchResult[] }>(`/api/public/search?q=${encodeURIComponent(q)}`),

  getPage: (id: string) =>
    request<{ page: Page; breadcrumb: Breadcrumb }>(`/api/pages/${encodeURIComponent(id)}`),

  pageLinks: (id: string) =>
    request<PageLinks>(`/api/pages/${encodeURIComponent(id)}/links`),

  createPage: (input: { moduleId: string; parentId?: string | null; title?: string; icon?: string }) =>
    request<{ page: Page }>('/api/pages', { method: 'POST', body: input }),

  updatePageMeta: (id: string, input: { title?: string; icon?: string }) =>
    request<{ page: PageMeta }>(`/api/pages/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: input,
    }),

  deletePage: (id: string) =>
    request<{ ok: true }>(`/api/pages/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  saveContent: (id: string, blocks: BlockRecord[] | unknown[], searchText: string) =>
    request<{ ok: true; updatedAt: string; todoTotal: number; todoDone: number; locked: boolean }>(
      `/api/pages/${encodeURIComponent(id)}/content`,
      {
        method: 'PUT',
        body: { blocks, searchText },
      },
    ),

  updateSiteDecoration: (decoration: PageDecoration) =>
    request<{ decoration: PageDecoration }>('/api/settings/decoration', {
      method: 'PATCH',
      body: decoration,
    }),

  getGameSave: () => request<{ save: RpgGameSave | null }>('/api/games/rpg/save'),

  saveGame: (state: unknown, revision: number) =>
    request<{ save: RpgGameSave }>('/api/games/rpg/save', {
      method: 'PUT',
      body: { state, revision },
    }),

  deleteGameSave: () => request<{ ok: true }>('/api/games/rpg/save', { method: 'DELETE' }),

  setPageLock: (id: string, locked: boolean) =>
    request<{ page: PageMeta }>(`/api/pages/${encodeURIComponent(id)}/lock`, {
      method: 'PATCH',
      body: { locked },
    }),

  createModule: (input: { title: string; icon: string; iconUrl?: string; accent: string; isPublic?: boolean; parentId?: string | null }) =>
    request<{ module: Module }>('/api/modules', { method: 'POST', body: input }),

  updateModule: (id: string, input: { title?: string; icon?: string; iconUrl?: string; accent?: string; isPublic?: boolean; parentId?: string | null }) =>
    request<{ module: Module }>(`/api/modules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: input,
    }),

  publishAllModules: (isPublic = true) =>
    request<{ ok: true; count: number; isPublic: boolean }>('/api/modules/publish-all', {
      method: 'POST',
      body: { isPublic },
    }),

  unlockModulePages: (id: string) =>
    request<{ ok: true; count: number }>(`/api/modules/${encodeURIComponent(id)}/unlock-pages`, {
      method: 'POST',
    }),

  deleteModule: (id: string) =>
    request<{ ok: true; deletedPages: number; deletedModules?: number }>(`/api/modules/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  reorderModules: (ids: string[]) =>
    request<{ ok: true; modules: Module[] }>('/api/modules/reorder', {
      method: 'POST',
      body: { ids },
    }),

  reorderPages: (input: { ids: string[]; moduleId: string; parentId?: string | null }) =>
    request<{ ok: true }>('/api/pages/reorder', { method: 'POST', body: input }),

  saveTheme: (theme: Theme) =>
    request<{ theme: Theme }>('/api/settings/theme', { method: 'PUT', body: { theme } }),

  search: (q: string) =>
    request<{ query: string; results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(q)}`),

  upload: async (file: File, purpose: AssetPurpose = 'note') => {
    const prepared = await compressImageForUpload(file);
    const form = new FormData();
    form.append('file', prepared);
    return request<UploadResult>(`/api/uploads?purpose=${encodeURIComponent(purpose)}`, { method: 'POST', body: form });
  },

  assets: () => request<AssetsResponse>('/api/assets'),

  publicPortfolio: () => request<{ items: PortfolioItem[] }>('/api/works'),

  adminPortfolio: () => request<{ items: PortfolioItem[]; maxBytes: number }>('/api/admin/portfolio'),

  uploadPortfolio: (
    file: File,
    input: { title: string; description?: string; visible?: boolean },
    onProgress?: (loaded: number, total: number) => void,
  ) => {
    const form = new FormData();
    form.append('file', file);
    form.append('title', input.title);
    form.append('description', input.description || '');
    form.append('visible', input.visible === false ? 'false' : 'true');
    return new Promise<{ item: PortfolioItem }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/portfolio');
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded, event.total);
      };
      xhr.onerror = () => reject(new ApiError('网络连接失败，请检查网络后重试。', 0, 'NETWORK_ERROR'));
      xhr.onload = () => {
        let data: { item?: PortfolioItem; message?: string; error?: string } = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* non-JSON proxy error */ }
        if (xhr.status >= 200 && xhr.status < 300 && data.item) {
          resolve({ item: data.item });
          return;
        }
        if (xhr.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
        reject(new ApiError(
          data.message || (xhr.status === 413 ? '文件被反向代理拦截，请检查 Nginx 上传上限。' : '上传失败，请稍后再试。'),
          xhr.status,
          data.error || 'UPLOAD_FAILED',
        ));
      };
      xhr.send(form);
    });
  },

  replacePortfolioFile: (
    id: string,
    file: File,
    onProgress?: (loaded: number, total: number) => void,
  ) => {
    const form = new FormData();
    form.append('file', file);
    return new Promise<{ item: PortfolioItem }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/admin/portfolio/${encodeURIComponent(id)}/file`);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded, event.total);
      };
      xhr.onerror = () => reject(new ApiError('网络连接失败，请检查网络后重试。', 0, 'NETWORK_ERROR'));
      xhr.onload = () => {
        let data: { item?: PortfolioItem; message?: string; error?: string } = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* non-JSON proxy error */ }
        if (xhr.status >= 200 && xhr.status < 300 && data.item) {
          resolve({ item: data.item });
          return;
        }
        if (xhr.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
        reject(new ApiError(
          data.message || (xhr.status === 413 ? '文件被反向代理拦截，请检查 Nginx 上传上限。' : '替换失败，请稍后再试。'),
          xhr.status,
          data.error || 'REPLACE_FAILED',
        ));
      };
      xhr.send(form);
    });
  },

  updatePortfolio: (id: string, input: { title?: string; description?: string; visible?: boolean }) =>
    request<{ item: PortfolioItem }>(`/api/admin/portfolio/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: input,
    }),

  deletePortfolio: (id: string) =>
    request<{ ok: true }>(`/api/admin/portfolio/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  deleteAssets: (ids: string[]) =>
    request<AssetsDeleteResult>('/api/assets/delete', { method: 'POST', body: { ids } }),

  downloadExport: async () => {
    const response = await fetch('/api/export', { credentials: 'include' });
    if (!response.ok) throw new ApiError('导出失败，请稍后再试。', response.status, 'EXPORT_FAILED');
    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') || '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const filename = match?.[1] || `devforge-export-${new Date().toISOString().slice(0, 10)}.json`;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  },
};

export function saveContentKeepalive(id: string, blocks: unknown[], searchText: string) {
  try {
    fetch(`/api/pages/${encodeURIComponent(id)}/content`, {
      method: 'PUT',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blocks, searchText }),
    });
  } catch {
    // Best effort on page unload.
  }
}

export function saveMetaKeepalive(id: string, title: string, icon?: string) {
  try {
    fetch(`/api/pages/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, ...(icon ? { icon } : {}) }),
    });
  } catch {
    // Best effort on page unload.
  }
}

/* ------------------------------------------------------------------ */
/* AI 知识库                                                            */
/* ------------------------------------------------------------------ */

export type KbListParams = { status?: string; kind?: string; q?: string; limit?: number };

export const kbApi = {
  list: (params: KbListParams = {}) => {
    const search = new URLSearchParams();
    if (params.status) search.set('status', params.status);
    if (params.kind) search.set('kind', params.kind);
    if (params.q) search.set('q', params.q);
    if (params.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return request<{ docs: import('./types').KbDoc[]; stats: import('./types').KbStats; kinds: string[]; statuses: string[] }>(
      `/api/kb${qs ? `?${qs}` : ''}`,
    );
  },
  get: (id: string) => request<{ doc: import('./types').KbDoc }>(`/api/kb/${encodeURIComponent(id)}`),
  create: (input: Partial<import('./types').KbDoc> & { title: string }) =>
    request<{ doc: import('./types').KbDoc }>('/api/kb', { method: 'POST', body: input }),
  update: (id: string, input: Partial<import('./types').KbDoc>) =>
    request<{ doc: import('./types').KbDoc }>(`/api/kb/${encodeURIComponent(id)}`, { method: 'PATCH', body: input }),
  setStatus: (id: string, status: string) =>
    request<{ doc: import('./types').KbDoc }>(`/api/kb/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: { status },
    }),
  remove: (id: string) =>
    request<{ ok: true }>(`/api/kb/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  stats: () => request<{ stats: import('./types').KbStats }>('/api/kb/stats'),
  token: () => request<{ token: string }>('/api/kb/token'),
  rotateToken: () => request<{ token: string }>('/api/kb/token', { method: 'POST', body: {} }),
  search: (q: string, kind = '', limit = 8) =>
    request<{ query: string; results: import('./types').KbSearchHit[] }>(
      `/api/kb/search?q=${encodeURIComponent(q)}${kind ? `&kind=${encodeURIComponent(kind)}` : ''}&limit=${limit}`,
    ),
};
