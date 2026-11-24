'use client';

import {
  BellRing,
  TrendingUp,
  CalendarClock,
  ListChecks,
  PackageOpen,
  PiggyBank,
  Scale,
  Banknote,
  Boxes,
  Calculator,
  Factory,
  LifeBuoy,
  ReceiptText,
  TicketPercent,
  Undo2,
  Users,
  ClipboardList,
  Star,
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
    group: 'Sprzedaż',
    items: [
      { href: '/tasks', label: 'Zadania', icon: ListChecks },
      { href: '/orders', label: 'Zamówienia', icon: ReceiptText },
      { href: '/trends', label: 'Trendy', icon: TrendingUp },
      { href: '/production', label: 'Produkcja', icon: Factory },
      { href: '/returns', label: 'Zwroty i reklamacje', icon: Undo2 },
      { href: '/tickets', label: 'Zgłoszenia', icon: LifeBuoy },
      { href: '/reviews', label: 'Opinie', icon: Star },
      { href: '/customers', label: 'Klienci', icon: Users },
      { href: '/coupons', label: 'Kupony', icon: TicketPercent },
      { href: '/stock-alerts', label: 'Powiadomienia', icon: BellRing },
    ],
  },
  {
    group: 'Katalog',
    items: [
      { href: '/products', label: 'Produkty', icon: Package },
      { href: '/categories', label: 'Kategorie i motywy', icon: Shapes },
      { href: '/pages', label: 'Strony', icon: FileText },
      { href: '/stock', label: 'Magazyn', icon: Boxes },
      { href: '/packaging', label: 'Opakowania i EPR', icon: PackageOpen },
      { href: '/schedules', label: 'Harmonogram', icon: CalendarClock },
    ],
  },
  {
    group: 'Finanse',
    items: [
      { href: '/costs', label: 'Koszty i marże', icon: Calculator },
      { href: '/finance', label: 'Raporty i VAT', icon: Banknote },
      { href: '/reconciliation', label: 'Uzgadnianie', icon: Scale },
      { href: '/cost-dashboard', label: 'Koszty usług', icon: PiggyBank },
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
