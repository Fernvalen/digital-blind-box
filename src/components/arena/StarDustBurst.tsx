import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';

export type StarDustVariant = 'match' | 'victory';

interface StarDustBurstProps {
  /** Incrementing identifier for each burst; 0 or null renders nothing. */
  burstId: number;
  variant: StarDustVariant;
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

function createParticles(seed: number, variant: StarDustVariant): DustParticle[] {
  const isVictory = variant === 'victory';
  const count = isVictory ? 54 : 18;
  const particles: DustParticle[] = [];

  for (let i = 0; i < count; i++) {
    // Spread angles evenly with subtle jitter for an organic celestial burst
    const baseAngle = (i / count) * Math.PI * 2;
    const jitter = (((seed * 31 + i * 17) % 100) / 100 - 0.5) * 0.45;
    const angle = baseAngle + jitter;

    const r1 = ((seed * 13 + i * 29) % 100) / 100;
    const r2 = ((seed * 19 + i * 37) % 100) / 100;
    const r3 = ((seed * 23 + i * 43) % 100) / 100;

    const distance = isVictory
      ? 90 + r1 * 230
      : 36 + r1 * 90;

    const tx = Math.cos(angle) * distance;
    // Slight upward cosmic float
    const ty = Math.sin(angle) * distance - (isVictory ? 35 + r2 * 45 : 14 + r2 * 20);

    particles.push({
      id: i,
      kind: i % 3 === 0 ? 'sparkle' : 'mote',
      tx: Math.round(tx),
      ty: Math.round(ty),
      size: i % 3 === 0
        ? (isVictory ? 12 + r2 * 10 : 9 + r2 * 7)
        : (isVictory ? 3 + r2 * 5 : 2.5 + r2 * 3.5),
      delay: Math.round(r3 * (isVictory ? 280 : 90)),
      duration: Math.round((isVictory ? 1350 : 680) + r1 * (isVictory ? 550 : 240)),
      rotate: Math.round((r2 - 0.5) * 180),
      color: STAR_DUST_COLORS[(seed + i * 5) % STAR_DUST_COLORS.length],
      originX: isVictory ? 50 + (r1 - 0.5) * 34 : 50 + (r1 - 0.5) * 16,
      originY: isVictory ? 46 + (r2 - 0.5) * 20 : 50 + (r2 - 0.5) * 12
    });
  }

  return particles;
}

export default function StarDustBurst({ burstId, variant }: StarDustBurstProps) {
  const [visible, setVisible] = useState(false);

  const particles = useMemo(
    () => (burstId > 0 ? createParticles(burstId, variant) : []),
    [burstId, variant]
  );

  useEffect(() => {
    if (burstId <= 0) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const maxMs = variant === 'victory' ? 2250 : 1050;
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
