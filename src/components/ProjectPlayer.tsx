import { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { ProjectItem } from '../types';
import '../styles/projects.css';

export function ProjectPlayer({ project, onClose }: { project: ProjectItem; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const playable = project.kind !== 'concept' && project.entryUrl;
  const width = Math.max(320, Math.min(1280, project.width || 960));
  const height = Math.max(240, Math.min(820, project.height || 620));

  return (
    <div className="project-player-layer" role="dialog" aria-modal="true" aria-label={`${project.title} 试玩`}>
      <button type="button" className="project-player-scrim" onClick={onClose} aria-label="关闭" />
      <section className="project-player" style={{ '--player-w': `${width}px`, '--player-h': `${height}px` } as React.CSSProperties}>
        <header className="project-player-head">
          <div>
            <span className="eyebrow">{project.kind === 'concept' ? 'CONCEPT / 概念图' : 'PLAY / 小游戏'}</span>
            <h2>{project.title}</h2>
          </div>
          <div className="project-player-actions">
            {project.entryUrl ? (
              <a className="btn btn-ghost" href={project.entryUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={13} /> 新窗口
              </a>
            ) : null}
            <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
              <X size={17} />
            </button>
          </div>
        </header>
        <div className="project-player-body">
          {playable ? (
            <iframe
              src={project.entryUrl}
              title={project.title}
              width="100%"
              height="100%"
              allow="fullscreen; autoplay; gamepad; clipboard-write; cross-origin-isolated"
              allowFullScreen
            />
          ) : project.coverUrl ? (
            <figure className="project-player-concept">
              <img src={project.coverUrl} alt={project.title} />
              {project.description ? <figcaption>{project.description}</figcaption> : null}
            </figure>
          ) : (
            <div className="project-player-empty">
              <p>这个小项目还没有可打开的入口。</p>
              {project.description ? <span>{project.description}</span> : null}
            </div>
          )}
        </div>
        {playable && project.description ? <footer className="project-player-foot">{project.description}</footer> : null}
      </section>
    </div>
  );
}
