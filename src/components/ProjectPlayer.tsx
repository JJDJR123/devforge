import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, LockKeyhole, X } from 'lucide-react';
import type { ProjectItem } from '../types';
import '../styles/projects.css';

export function ProjectPlayer({ project, onClose }: { project: ProjectItem; onClose: () => void }) {
  const [frameSrc, setFrameSrc] = useState(project.entryUrl);
  const [loading, setLoading] = useState(project.kind !== 'concept' && !!project.entryUrl);
  const needsHttps = project.kind !== 'concept' && !!project.entryUrl && !window.isSecureContext;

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

  useEffect(() => {
    if (needsHttps) {
      setLoading(false);
      return;
    }
    if (project.kind === 'concept' || !project.entryUrl) {
      setFrameSrc(project.entryUrl);
      setLoading(false);
      return;
    }
    const entry = project.entryUrl;
    // Combat Lab is same-origin and its static route already permits framing.
    // Loading it directly avoids fetching its WebAssembly twice on open.
    if (entry.startsWith('/games-static/combat-lab/') || (!entry.startsWith('/games/') && !entry.startsWith('/games-static/'))) {
      setFrameSrc(entry);
      setLoading(true);
      return;
    }
    let objectUrl = '';
    let cancelled = false;
    setLoading(true);
    fetch(entry, { credentials: 'same-origin' })
      .then((response) => {
        if (!response.ok) throw new Error('game entry failed');
        return response.text();
      })
      .then((html) => {
        if (cancelled) return;
        const base = new URL('.', new URL(entry, window.location.origin)).href;
        const withBase = /<head[^>]*>/i.test(html)
          ? html.replace(/<head([^>]*)>/i, `<head$1><base href="${base}">`)
          : `<!doctype html><html><head><base href="${base}"></head><body>${html}</body></html>`;
        objectUrl = URL.createObjectURL(new Blob([withBase], { type: 'text/html' }));
        setFrameSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFrameSrc(entry);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [project.entryUrl, project.kind, needsHttps]);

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
          {needsHttps ? (
            <div className="project-player-empty project-player-https">
              <LockKeyhole size={25} />
              <strong>需要 HTTPS 才能运行这个游戏</strong>
              <span>当前页面是 HTTP。Godot Web 需要安全上下文才能启动音频和 WebAssembly；换成 HTTPS 域名后再打开即可。</span>
              <a className="btn btn-ghost" href={project.entryUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={13} /> 仍要在新窗口打开
              </a>
            </div>
          ) : playable ? (
            <>
              <iframe
                src={frameSrc}
                title={project.title}
                width="100%"
                height="100%"
                allow="fullscreen; autoplay; gamepad; clipboard-write; cross-origin-isolated"
                allowFullScreen
                onLoad={() => setLoading(false)}
              />
              {loading ? <div className="project-player-loading"><Loader2 size={18} className="spin" /> 正在载入游戏…</div> : null}
            </>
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
