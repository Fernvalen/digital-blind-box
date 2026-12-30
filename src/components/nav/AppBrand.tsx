interface AppBrandProps {
  href?: string;
  title?: string;
  subtitle?: string;
  useViewTransition?: boolean;
  className?: string;
}

export default function AppBrand({
  href = '/',
  title = 'Celestial Snacks',
  subtitle = 'Series 1 • Zodiac',
  useViewTransition = false,
  className = ''
}: AppBrandProps) {
  return (
    <a
      href={href}
      className={['flex items-center gap-3 text-main no-underline', className]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        className="brand-mark"
        aria-hidden="true"
        style={useViewTransition ? { viewTransitionName: 'brand-mark' } : undefined}
      >
        ✦
      </div>
      <div>
        <div
          className="text-[0.98rem] font-bold tracking-tight"
          style={useViewTransition ? { viewTransitionName: 'brand-title' } : undefined}
        >
          {title}
        </div>
        <div className="text-xs text-muted">{subtitle}</div>
      </div>
    </a>
  );
}
