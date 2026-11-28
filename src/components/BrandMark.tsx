import { cn } from '../utils';

export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={cn('brand-mark', className)}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="大千"
    >
      <rect x="4" y="4" width="56" height="56" rx="3" fill="#a93226" />
      <g fill="none" stroke="#fbf6e9" strokeWidth="4.2" strokeLinecap="square">
        <path d="M16 24 48 19M18 38h30M32 15v37" />
      </g>
    </svg>
  );
}

export function BrandLockup({
  compact = false,
  name = '大千',
  tagline = '独立游戏开发学习舱',
  logoUrl = '',
}: {
  compact?: boolean;
  name?: string;
  tagline?: string;
  logoUrl?: string;
}) {
  return (
    <div className={cn('brand-lockup', compact && 'is-compact')}>
      {logoUrl ? (
        <img className="brand-custom-logo" src={logoUrl} alt={name} width={compact ? 36 : 42} height={compact ? 36 : 42} />
      ) : (
        <BrandMark size={compact ? 36 : 42} />
      )}
      <div className="brand-type">
        <span className="brand-name">{name}</span>
        {!compact ? <span className="brand-sub">{tagline}</span> : null}
      </div>
    </div>
  );
}
