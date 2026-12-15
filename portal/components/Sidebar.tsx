'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import type { ComponentType, SVGProps } from 'react';

export interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  badgeKey?: string;
}

export function Sidebar({
  items,
  title,
  subtitle,
  badges = {},
}: {
  items: NavItem[];
  title: string;
  subtitle?: string;
  badges?: Record<string, number>;
}) {
  const path = usePathname();
  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
      <div className="h-16 flex items-center px-5 border-b border-slate-200 dark:border-slate-800">
        <div className="w-9 h-9 rounded-lg bg-brand-600 text-white grid place-items-center mr-3">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 7l9-4 9 4-9 4-9-4z" />
            <path d="M3 12l9 4 9-4" />
          </svg>
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate">{title}</div>
          {subtitle && <div className="text-xs text-slate-500 truncate">{subtitle}</div>}
        </div>
      </div>
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {items.map((item) => {
          const active = path === item.href || path.startsWith(item.href + '/');
          const Icon = item.icon;
          const count = item.badgeKey ? badges[item.badgeKey] : undefined;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn('sidebar-link', active && 'sidebar-link-active')}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              {count ? (
                <span className="ml-auto badge bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200">
                  {count}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <form action="/api/auth/logout" method="post" className="p-3 border-t border-slate-200 dark:border-slate-800">
        <button className="btn-ghost w-full justify-start" type="submit">
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
            <path d="M16 17l5-5-5-5" />
            <path d="M21 12H9" />
          </svg>
          Sign out
        </button>
      </form>
    </aside>
  );
}
