import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { PageDecoration as PageDecorationConfig } from '../types';
import '../styles/page-decoration.css';

export function PageDecoration({ decoration }: { decoration?: PageDecorationConfig | null }) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHost(document.querySelector<HTMLElement>('.app-view'));
  }, []);

  if (!decoration?.enabled || !decoration.src || !host) return null;

  const style = {
    '--decoration-top': `${decoration.top}px`,
    '--decoration-right': `${decoration.right}px`,
    '--decoration-width': `${decoration.width}px`,
    '--decoration-opacity': decoration.opacity,
  } as CSSProperties;

  return createPortal(
    <div
      className={`page-decoration${decoration.sway ? ' has-sway' : ''}${decoration.shadow ? ' has-shadow' : ''}`}
      style={style}
      aria-hidden="true"
    >
      <img src={decoration.src} alt="" draggable={false} />
    </div>,
    host,
  );
}
