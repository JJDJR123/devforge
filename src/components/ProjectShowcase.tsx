import { useEffect, useState } from 'react';
import { Gamepad2, Image, Plus, Play, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import type { ProjectItem } from '../types';
import { ProjectPlayer } from './ProjectPlayer';
import '../styles/projects.css';

const KIND_LABEL: Record<ProjectItem['kind'], string> = {
  game: '小游戏',
  demo: 'Demo',
  concept: '概念图',
};

export function ProjectShowcase({ admin = false }: { admin?: boolean }) {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<ProjectItem | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = admin ? api.projects : api.publicProjects;
    load()
      .then((result) => { if (!cancelled) setProjects(result.projects); })
      .catch(() => { if (!cancelled) setProjects([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [admin]);

  return (
    <section className="fd-section project-showcase">
      <div className="fd-section-head">
        <div>
          <span className="fd-eyebrow">PROJECTS / 我的小项目</span>
          <h2>{admin ? '游戏、Demo 和概念图' : '我的小项目'}</h2>
        </div>
        {admin ? (
          <Link className="fd-text-link" to="/projects"><Plus size={14} /> 管理小项目</Link>
        ) : null}
      </div>

      {loading ? (
        <div className="project-skeletons">
          {[0, 1, 2].map((item) => <div className="project-skeleton" key={item} />)}
        </div>
      ) : projects.length === 0 ? (
        <div className="fd-empty project-empty">
          <Gamepad2 size={26} />
          <h3>还没有小项目</h3>
          <p>Godot Web 导出、游戏 demo 和概念图都会放在这里。</p>
          {admin ? <Link className="btn btn-primary" to="/projects"><Plus size={15} /> 添加第一个小项目</Link> : null}
        </div>
      ) : (
        <div className="project-grid">
          {projects.map((project) => (
            <article className="project-card" key={project.id}>
              <button type="button" className="project-cover" onClick={() => setActive(project)} aria-label={`打开 ${project.title}`}>
                {project.coverUrl ? (
                  <img src={project.coverUrl} alt="" loading="lazy" />
                ) : (
                  <div className={`project-cover-fallback is-${project.kind}`}>
                    {project.kind === 'concept' ? <Image size={28} /> : <Gamepad2 size={28} />}
                    <span>{project.title.slice(0, 1)}</span>
                  </div>
                )}
                <span className={`project-kind is-${project.kind}`}>{KIND_LABEL[project.kind]}</span>
                {!project.isPublic ? <span className="project-private">未公开</span> : null}
                <span className="project-play"><Play size={14} /> {project.kind === 'concept' ? '查看' : '游玩'}</span>
              </button>
              <div className="project-card-body">
                <div className="project-card-title">
                  <h3>{project.title}</h3>
                  <Sparkles size={13} />
                </div>
                <p>{project.description || '还没有说明。'}</p>
                <button type="button" className="project-open-link" onClick={() => setActive(project)}>
                  {project.kind === 'concept' ? '查看概念图' : '打开小窗口游玩'} <span>↗</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {active ? <ProjectPlayer project={active} onClose={() => setActive(null)} /> : null}
    </section>
  );
}
