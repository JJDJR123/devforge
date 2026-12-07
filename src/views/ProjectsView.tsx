import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Gamepad2, Loader2, Play, Plus, Trash2, Upload, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useApp } from '../state/AppContext';
import { pageCopyOf } from '../pageCopy';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import { ProjectPlayer } from '../components/ProjectPlayer';
import type { ProjectItem, ProjectKind } from '../types';
import { getErrorMessage } from '../utils';
import '../styles/projects.css';

type Draft = {
  id: string;
  title: string;
  description: string;
  kind: ProjectKind;
  coverUrl: string;
  entryUrl: string;
  width: number;
  height: number;
  isPublic: boolean;
};

const EMPTY: Draft = {
  id: '',
  title: '新的小游戏',
  description: '',
  kind: 'game',
  coverUrl: '',
  entryUrl: '',
  width: 960,
  height: 620,
  isPublic: true,
};

export function ProjectsView() {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { data: appData } = useApp();
  const page = pageCopyOf(appData?.site, 'projects');
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [playing, setPlaying] = useState<ProjectItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    setLoading(true);
    try {
      const result = await api.projects();
      setProjects(result.projects);
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  function edit(project: ProjectItem) {
    setDraft({
      id: project.id,
      title: project.title,
      description: project.description,
      kind: project.kind,
      coverUrl: project.coverUrl,
      entryUrl: project.entryUrl,
      width: project.width,
      height: project.height,
      isPublic: project.isPublic,
    });
  }

  async function save() {
    if (!draft || saving) return;
    if (!draft.title.trim()) {
      toast('先给小项目起一个名字。', 'error');
      return;
    }
    setSaving(true);
    try {
      const input = {
        title: draft.title.trim(),
        description: draft.description.trim(),
        kind: draft.kind,
        coverUrl: draft.coverUrl.trim(),
        entryUrl: draft.entryUrl.trim(),
        width: draft.width,
        height: draft.height,
        isPublic: draft.isPublic,
      };
      if (draft.id) await api.updateProject(draft.id, input);
      else await api.createProject(input);
      await load();
      setDraft(null);
      toast('小项目已保存。', 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function remove(project: ProjectItem) {
    const yes = await confirm({
      title: `删除「${project.title}」？`,
      message: '会同时删除已上传的游戏文件，无法恢复。',
      confirmText: '删除',
      danger: true,
    });
    if (!yes) return;
    try {
      await api.deleteProject(project.id);
      await load();
      if (draft?.id === project.id) setDraft(null);
      toast('已删除。', 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    }
  }

  async function upload(project: ProjectItem, file: File) {
    setUploading(project.id);
    try {
      const result = await api.uploadProjectArchive(project.id, file);
      await load();
      if (draft?.id === project.id) edit(result.project);
      toast(`已导入 ${result.entry || 'index.html'}。`, 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setUploading('');
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="projects-view">
      <header className="assets-head">
        <div>
          <span className="eyebrow">ADMIN / PROJECTS</span>
          <h1>{page.title}</h1>
          <p>{page.description}</p>
        </div>
        <div className="projects-head-actions">
          <Link className="btn btn-ghost" to="/"><ArrowLeft size={15} /> 回工作台</Link>
          <button type="button" className="btn btn-primary" onClick={() => setDraft({ ...EMPTY })}>
            <Plus size={15} /> 新建小项目
          </button>
        </div>
      </header>

      {loading ? (
        <div className="assets-empty"><Loader2 size={22} className="spin" /><p>正在读取小项目…</p></div>
      ) : (
        <div className="projects-admin-grid">
          {projects.map((project) => (
            <article className="project-admin-card" key={project.id}>
              <div className="project-admin-cover">
                {project.coverUrl ? <img src={project.coverUrl} alt="" /> : <Gamepad2 size={25} />}
                <span>{project.kind}</span>
              </div>
              <div className="project-admin-body">
                <div className="project-admin-title">
                  <h3>{project.title}</h3>
                  <span>{project.isPublic ? '公开' : '私密'}</span>
                </div>
                <p>{project.description || '还没有说明。'}</p>
                <code>{project.entryUrl || '还没有游戏入口'}</code>
                <div className="project-admin-actions">
                  {project.kind !== 'concept' && project.entryUrl ? (
                    <button type="button" className="btn btn-ghost" onClick={() => setPlaying(project)} aria-label={`试玩 ${project.title}`}>
                      <Play size={14} /> 小窗口试玩
                    </button>
                  ) : null}
                  <button type="button" className="btn btn-ghost" onClick={() => edit(project)}>编辑</button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={uploading === project.id}
                    onClick={() => {
                      const input = document.createElement('input');
                      input.type = 'file';
                      input.accept = '.zip,application/zip';
                      input.onchange = () => {
                        const file = input.files?.[0];
                        if (file) void upload(project, file);
                      };
                      input.click();
                    }}
                  >
                    {uploading === project.id ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                    {uploading === project.id ? '导入中…' : '上传 Web 包'}
                  </button>
                  <button type="button" className="icon-btn danger" onClick={() => { void remove(project); }} aria-label="删除">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </article>
          ))}
          {projects.length === 0 ? (
            <button type="button" className="project-admin-empty" onClick={() => setDraft({ ...EMPTY })}>
              <Plus size={22} /><strong>添加第一个小项目</strong><span>上传 Godot Web 导出 ZIP 后会自动填好入口。</span>
            </button>
          ) : null}
        </div>
      )}

      {draft ? (
        <>
          <button type="button" className="page-copy-scrim" onClick={() => setDraft(null)} aria-label="关闭编辑" />
          <section className="project-editor" aria-label="编辑小项目">
            <header className="page-copy-head">
              <div>
                <span className="eyebrow">PROJECT / 小项目</span>
                <h2>{draft.id ? '编辑小项目' : '新建小项目'}</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setDraft(null)} aria-label="关闭"><X size={17} /></button>
            </header>

            <div className="project-editor-fields">
              <label className="field"><span className="field-label">标题</span>
                <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={80} />
              </label>
              <label className="field"><span className="field-label">说明</span>
                <textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} rows={3} maxLength={240} />
              </label>
              <div className="project-editor-row">
                <label className="field"><span className="field-label">类型</span>
                  <select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as ProjectKind })}>
                    <option value="game">小游戏</option>
                    <option value="demo">Demo</option>
                    <option value="concept">概念图</option>
                  </select>
                </label>
                <label className="field"><span className="field-label">入口地址</span>
                  <input value={draft.entryUrl} onChange={(event) => setDraft({ ...draft, entryUrl: event.target.value })} placeholder="/games/id/index.html 或 https://…" />
                </label>
              </div>
              <label className="field"><span className="field-label">封面图地址（可选）</span>
                <input value={draft.coverUrl} onChange={(event) => setDraft({ ...draft, coverUrl: event.target.value })} placeholder="https://… 或 /api/assets/…" />
              </label>
              <div className="project-editor-row">
                <label className="field"><span className="field-label">窗口宽</span>
                  <input type="number" value={draft.width} onChange={(event) => setDraft({ ...draft, width: Number(event.target.value) })} />
                </label>
                <label className="field"><span className="field-label">窗口高</span>
                  <input type="number" value={draft.height} onChange={(event) => setDraft({ ...draft, height: Number(event.target.value) })} />
                </label>
              </div>
              <label className="project-check">
                <input type="checkbox" checked={draft.isPublic} onChange={(event) => setDraft({ ...draft, isPublic: event.target.checked })} />
                公开到首页
              </label>
              <div className="project-editor-hint">
                Godot 请导出 <strong>Web</strong> 预设并打包成 ZIP。ZIP 里要有 <code>index.html</code>；上传后入口会自动填好。
              </div>
            </div>

            <footer className="page-copy-foot">
              <span>{draft.id ? '保存后立即更新首页' : '创建后可以继续上传 ZIP'}</span>
              <button type="button" className="btn btn-primary" onClick={() => { void save(); }} disabled={saving}>
                {saving ? <Loader2 size={15} className="spin" /> : <Check size={15} />} 保存
              </button>
            </footer>
          </section>
        </>
      ) : null}
      {playing ? <ProjectPlayer project={playing} onClose={() => setPlaying(null)} /> : null}
      <input ref={fileRef} type="file" accept=".zip,application/zip" hidden />
    </div>
  );
}
