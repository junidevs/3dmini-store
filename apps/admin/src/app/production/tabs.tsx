const TABS = [
  { href: '/production', label: 'Pozycje zamówień' },
  { href: '/production/print', label: 'Kolejka druku' },
  { href: '/production/pick', label: 'Lista kompletacji' },
  { href: '/production/catalog', label: 'Drukarki i żywice' },
];

/** Sub-navigation of the production area. */
export function ProductionTabs({ current }: { current: string }) {
  return (
    <nav
      aria-label="Produkcja"
      className="border-line mb-6 flex [scrollbar-width:none] gap-1 overflow-x-auto overflow-y-hidden border-b text-sm whitespace-nowrap [&::-webkit-scrollbar]:hidden"
    >
      {TABS.map((t) => (
        <a
          key={t.href}
          href={t.href}
          aria-current={t.href === current ? 'page' : undefined}
          className={`-mb-px border-b-2 px-3 py-2 ${
            t.href === current
              ? 'border-ink text-ink font-medium'
              : 'text-ink-muted hover:text-ink border-transparent'
          }`}
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}
