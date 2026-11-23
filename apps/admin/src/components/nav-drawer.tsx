'use client';

import { Menu, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { SidebarNav } from './sidebar';

/**
 * Admin navigation: a sticky sidebar from `md` up; below that a top bar with a menu button and a
 * slide-in drawer that closes on the X button, the backdrop, Escape or any navigation. While
 * closed on mobile the drawer is `invisible`, so it is out of the tab order and screen readers.
 */
export function NavDrawer({
  brand,
  tools,
  footer,
}: {
  brand: ReactNode;
  tools: ReactNode;
  footer: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // Close after navigation (state adjusted during render - no effect needed).
  const [seenPath, setSeenPath] = useState(pathname);
  if (pathname !== seenPath) {
    setSeenPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <>
      <div className="border-line bg-surface sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b px-4 md:hidden print:hidden">
        {brand}
        <div className="flex items-center gap-1">
          {tools}
          <button
            type="button"
            aria-label="Otwórz menu"
            aria-expanded={open}
            aria-controls="admin-nav"
            onClick={() => {
              setOpen(true);
            }}
            className="hover:bg-tile grid h-10 w-10 place-items-center rounded-full"
          >
            <Menu size={20} aria-hidden />
          </button>
        </div>
      </div>

      <div
        aria-hidden
        onClick={() => {
          setOpen(false);
        }}
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity md:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />

      <aside
        id="admin-nav"
        aria-label="Menu panelu"
        className={`border-line bg-surface flex flex-col gap-6 p-4 transition-[transform,visibility] duration-200 max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:w-[min(300px,86vw)] max-md:border-r max-md:shadow-xl md:sticky md:top-0 md:h-dvh md:border-r print:hidden ${
          open ? 'max-md:visible max-md:translate-x-0' : 'max-md:invisible max-md:-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-2 pt-1">
          {brand}
          <div className="flex items-center gap-1">
            <span className="max-md:hidden">{tools}</span>
            <button
              type="button"
              aria-label="Zamknij menu"
              onClick={() => {
                setOpen(false);
              }}
              className="hover:bg-tile grid h-10 w-10 place-items-center rounded-full md:hidden"
            >
              <X size={20} aria-hidden />
            </button>
          </div>
        </div>
        <div className="-mx-1 flex-1 overflow-y-auto overscroll-contain px-1">
          <SidebarNav />
        </div>
        {footer}
      </aside>
    </>
  );
}
