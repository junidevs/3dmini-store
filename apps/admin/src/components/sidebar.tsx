'use client';

import {
  Boxes,
  ClipboardList,
  FileText,
  Flag,
  Globe,
  LayoutDashboard,
  type LucideIcon,
  Package,
  ScrollText,
  Settings,
  Shapes,
} from 'lucide-react';
import { usePathname } from 'next/navigation';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV: { group: string; items: NavItem[] }[] = [
  { group: '', items: [{ href: '/', label: 'Pulpit', icon: LayoutDashboard }] },
  {
    group: 'Katalog',
    items: [
      { href: '/products', label: 'Produkty', icon: Package },
      { href: '/categories', label: 'Kategorie i motywy', icon: Shapes },
      { href: '/pages', label: 'Strony', icon: FileText },
      { href: '/stock', label: 'Magazyn', icon: Boxes },
    ],
  },
  {
    group: 'Platforma',
    items: [
      { href: '/settings', label: 'Ustawienia', icon: Settings },
      { href: '/flags', label: 'Flagi', icon: Flag },
      { href: '/markets', label: 'Rynki', icon: Globe },
      { href: '/audit', label: 'Dziennik audytu', icon: ScrollText },
      { href: '/checklist', label: 'Lista startowa', icon: ClipboardList },
    ],
  },
];

export function SidebarNav() {
  const pathname = usePathname();
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  return (
    <nav aria-label="Panel" className="grid gap-5">
      {NAV.map((section) => (
        <div key={section.group || 'root'} className="grid gap-0.5">
          {section.group ? (
            <p className="text-ink-muted px-3 pb-1 text-[11px] font-medium tracking-wide uppercase">
              {section.group}
            </p>
          ) : null}
          {section.items.map(({ href, label, icon: Icon }) => (
            <a
              key={href}
              href={href}
              aria-current={isActive(href) ? 'page' : undefined}
              className={`flex items-center gap-2.5 rounded-sm px-3 py-2 text-sm transition-colors ${
                isActive(href)
                  ? 'bg-tile text-ink font-medium'
                  : 'text-ink-muted hover:bg-tile hover:text-ink'
              }`}
            >
              <Icon size={16} strokeWidth={1.8} aria-hidden />
              {label}
            </a>
          ))}
        </div>
      ))}
    </nav>
  );
}
