import { PLATFORM_NAME } from '@/services/tenant/host-context';

/** The default mark: a faceted gem built from two gradients. */
function Gem({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden style={{ flexShrink: 0, filter: 'drop-shadow(0 6px 18px rgba(124,92,255,0.55))' }}>
      <defs>
        <linearGradient id="gm-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#6d4dff" />
        </linearGradient>
        <linearGradient id="gm-b" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#0ea5c6" />
          <stop offset="1" stopColor="#67e8f9" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="11" fill="url(#gm-a)" />
      <path d="M20 8 L31 16 L20 32 L9 16 Z" fill="url(#gm-b)" opacity="0.95" />
      <path d="M9 16 H31 L20 32 Z" fill="#fff" opacity="0.18" />
      <path d="M20 8 L25 16 H15 Z" fill="#fff" opacity="0.45" />
    </svg>
  );
}

/** A business's uploaded logo (served from the database), or the default gem when it has none. */
export function LogoImage({ src, size, alt = '' }: { src?: string | null; size: number; alt?: string }) {
  if (!src) return <Gem size={size} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny, already-resized, cached API image
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      decoding="async"
      style={{ width: size, height: size, objectFit: 'contain', borderRadius: Math.round(size * 0.28), flexShrink: 0 }}
    />
  );
}

/** Logo plus name. Pass `logoUrl` to show the business's own logo. */
export function BrandMark({ size = 34, label = PLATFORM_NAME, showLabel = true, logoUrl }: { size?: number; label?: string; showLabel?: boolean; logoUrl?: string | null }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
      <LogoImage src={logoUrl} size={size} />
      {showLabel && (
        <span style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {label}
        </span>
      )}
    </span>
  );
}
