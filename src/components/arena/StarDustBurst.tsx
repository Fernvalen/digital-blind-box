import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';

export type StarDustVariant = 'match' | 'victory';

export interface StarDustOrigin {
  x?: number;
  y?: number;
}

export interface StarDustOptions {
  variant: StarDustVariant;
  particleCount: number;
  spread: number;
  origin?: StarDustOrigin;
  startVelocity?: number;
}

interface StarDustBurstProps extends StarDustOptions {
  /** Incrementing identifier for each burst; 0 renders nothing. */
  burstId: number;
}

interface DustParticle {
  id: number;
  kind: 'mote' | 'sparkle';
  tx: number;
  ty: number;
  size: number;
  delay: number;
  duration: number;
  rotate: number;
  color: string;
  originX: number;
  originY: number;
}

const STAR_DUST_COLORS = [
  '#fbbf24', // accent-gold
  '#fde68a', // warm champagne
  '#c4b5fd', // soft lavender
  '#8b5cf6', // accent-purple
  '#e0e7ff', // starlight white-indigo
  '#ffffff'  // crisp starlight
];

function createParticles(
  seed: number,
  variant: StarDustVariant,
  particleCount: number,
  spread: number,
  origin: StarDustOrigin,
  startVelocity: number
): DustParticle[] {
  const isVictory = variant === 'victory';
  const count = Math.max(0, Math.round(particleCount));
  const originX = (origin.x ?? 0.5) * 100;
  const originY = (origin.y ?? 0.5) * 100;
  const spreadRad = (spread * Math.PI) / 180;
  // Straight up (-90deg in screen coordinates where +y is down)
  const baseAngle = -Math.PI / 2;
  const velocityScale = startVelocity / 45;
  const particles: DustParticle[] = [];

  for (let i = 0; i < count; i++) {
    const r1 = ((seed * 13 + i * 29 + 7) % 100) / 100;
    const r2 = ((seed * 19 + i * 37 + 11) % 100) / 100;
    const r3 = ((seed * 23 + i * 43 + 3) % 100) / 100;

    // Distribute across the exact spread cone centered upward
    const t = count > 1 ? i / (count - 1) - 0.5 : 0;
    const jitter = (r1 - 0.5) * (spreadRad / Math.max(4, count));
    const angle = baseAngle + t * spreadRad + jitter;

    const minDist = (isVictory ? 95 : 55) * velocityScale;
    const varDist = (isVictory ? 210 : 120) * velocityScale;
    const distance = minDist + r2 * varDist;

    const tx = Math.cos(angle) * distance;
    const ty = Math.sin(angle) * distance;

    particles.push({
      id: i,
      kind: i % 3 === 0 ? 'sparkle' : 'mote',
      tx: Math.round(tx),
      ty: Math.round(ty),
      size: i % 3 === 0
        ? (isVictory ? 12 + r2 * 10 : 9 + r2 * 7)
        : (isVictory ? 3 + r2 * 5 : 2.5 + r2 * 3.5),
      delay: Math.round(r3 * (isVictory ? 240 : 80)),
      duration: Math.round((isVictory ? 1350 : 720) + r1 * (isVictory ? 500 : 240)),
      rotate: Math.round((r2 - 0.5) * 180),
      color: STAR_DUST_COLORS[(seed + i * 5) % STAR_DUST_COLORS.length],
      originX,
      originY
    });
  }

  return particles;
}

export default function StarDustBurst({
  burstId,
  variant,
  particleCount,
  spread,
  origin = { x: 0.5, y: 0.5 },
  startVelocity = 45
}: StarDustBurstProps) {
  const [visible, setVisible] = useState(false);

  const particles = useMemo(
    () =>
      burstId > 0
        ? createParticles(burstId, variant, particleCount, spread, origin, startVelocity)
        : [],
    [burstId, variant, particleCount, spread, origin.x, origin.y, startVelocity]
  );

  useEffect(() => {
    if (burstId <= 0) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const maxMs = variant === 'victory' ? 2250 : 1100;
    const timer = window.setTimeout(() => setVisible(false), maxMs);
    return () => window.clearTimeout(timer);
  }, [burstId, variant]);

  if (!visible || particles.length === 0) return null;

  return (
    <div
      key={burstId}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {particles.map((p) => {
        const style = {
          left: `${p.originX}%`,
          top: `${p.originY}%`,
          width: `${p.size}px`,
          height: `${p.size}px`,
          color: p.color,
          backgroundColor: p.kind === 'mote' ? p.color : 'transparent',
          '--sd-tx': `${p.tx}px`,
          '--sd-ty': `${p.ty}px`,
          '--sd-rot': `${p.rotate}deg`,
          '--sd-delay': `${p.delay}ms`,
          '--sd-duration': `${p.duration}ms`
        } as CSSProperties;

        return p.kind === 'sparkle' ? (
          <span key={p.id} className="star-dust-particle star-dust-sparkle" style={style}>
            ✦
          </span>
        ) : (
          <span key={p.id} className="star-dust-particle star-dust-mote" style={style} />
        );
      })}
    </div>
  );
}
