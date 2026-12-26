'use client';

// ─── Getting around ───
// Computer: the sidebar. Phone: the same five pages as tabs along the bottom, one tap away,
// under a thin bar with the name and the light / dark switch.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Moon, Search, Sun, Zap } from 'lucide-react';
import clsx from 'clsx';
import Drawing, { type DrawingName } from '@/components/art/Drawing';
import { useFind } from '@/components/find-context';
import { useTheme } from '@/components/ThemeProvider';

const PAGES: { href: string; label: string; art: DrawingName }[] = [
  { href: '/', label: 'This week', art: 'week' },
  { href: '/deals', label: 'Pipeline', art: 'board' },
  { href: '/companies', label: 'Accounts', art: 'visit' },
  { href: '/sales', label: 'Sales', art: 'sales' },
  { href: '/growth', label: 'Growth', art: 'grow' },
];

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-clay-lavender';

export default function Sidebar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { openFind } = useFind();
  const ThemeIcon = theme === 'light' ? Moon : Sun;
  const otherTheme = theme === 'light' ? 'Dark mode' : 'Light mode';

  return (
    <>
      {/* ═══ Phone: name and theme on top, the pages along the bottom ═══ */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-40 bg-clay-canvas/95 backdrop-blur-sm border-b border-clay-hairline">
        <div className="flex items-center justify-between px-4 h-14">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-clay-ink flex items-center justify-center">
              <Zap className="w-3 h-3 text-clay-canvas" strokeWidth={2.5} />
            </div>
            <span className="text-sm font-bold text-clay-ink">LeadPulse</span>
          </div>
          <button type="button" onClick={toggleTheme} aria-label={otherTheme} className={clsx('-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-clay-muted active:bg-clay-surface motion-press', focusRing)}>
            <ThemeIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>
      <nav aria-label="Pages" className="lg:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-clay-hairline bg-clay-canvas/95 px-1 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-sm">
        {PAGES.map(({ href, label, art }) => {
          const here = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={here ? 'page' : undefined}
              className={clsx('flex h-16 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px]', here ? 'font-semibold text-clay-ink' : 'text-clay-muted', focusRing)}
            >
              <span className={clsx('rounded-full px-3 py-0.5 transition-colors', here && 'bg-clay-lavender/30')}>
                <Drawing name={art} bold className="h-7 w-7" />
              </span>
              {label}
            </Link>
          );
        })}
      </nav>

      {/* ═══ Desktop Sidebar ═══ */}
      <aside className="hidden lg:flex lg:w-60 bg-clay-canvas border-r border-clay-hairline flex-col">
        <div className="p-4 border-b border-clay-hairline">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-clay-ink flex items-center justify-center">
              <Zap className="w-4 h-4 text-clay-canvas" strokeWidth={2.5} />
            </div>
            <div>
              <h1 className="text-sm font-bold text-clay-ink">LeadPulse</h1>
              <p className="text-[10px] text-clay-muted">VG Saveur CRM</p>
            </div>
          </div>
        </div>
        <div className="px-2 pt-3">
          <button
            type="button"
            onClick={openFind}
            className="flex min-h-10 w-full items-center gap-2.5 rounded-lg border border-clay-hairline bg-white px-3 text-sm text-clay-muted transition-colors hover:border-clay-lavender hover:text-clay-ink dark:bg-clay-card"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Find or add
            <kbd className="ml-auto font-sans text-xs text-clay-muted-soft">⌘K</kbd>
          </button>
        </div>
        <nav className="flex-1 p-2 overflow-y-auto">
          {PAGES.map(({ href, label, art }) => {
            const here = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={here ? 'page' : undefined}
                className={clsx(
                  'nav-link-motion mb-1 flex items-center gap-3 rounded-lg px-4 py-2 text-sm font-medium',
                  here ? 'bg-clay-card text-clay-ink' : 'text-clay-muted hover:bg-clay-surface hover:text-clay-ink',
                )}
              >
                <Drawing name={art} bold className="h-6 w-6" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 border-t border-clay-hairline">
          <button
            onClick={toggleTheme}
            className="nav-link-motion flex items-center gap-3 w-full px-4 py-2.5 rounded-lg text-sm font-medium text-clay-muted hover:bg-clay-surface"
          >
            <ThemeIcon className="h-4 w-4" aria-hidden="true" />
            {otherTheme}
          </button>
        </div>
      </aside>
    </>
  );
}
