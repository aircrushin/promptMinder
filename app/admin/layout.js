'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, ArrowLeft, LogOut, Globe, MessageSquare, PanelLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import AdminAuth, { useAdminAuth } from '@/components/admin/AdminAuth';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/admin/contributions', label: '贡献审核', Icon: LayoutDashboard },
  { href: '/admin/public-prompts', label: '公开提示词', Icon: Globe },
  { href: '/admin/feedback', label: '用户反馈', Icon: MessageSquare },
  { href: '/admin/premium-interest', label: 'Premium 意向报表', Icon: LayoutDashboard },
];

function SidebarNav({ collapsed, onNavigate }) {
  const pathname = usePathname();
  const { email, logout } = useAdminAuth();

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="p-3">
        <Link href="/admin" onClick={onNavigate} className={cn('flex items-center gap-3 rounded-lg p-1.5 hover:bg-muted', collapsed && 'justify-center')}>
          <div className="relative flex aspect-square size-9 items-center justify-center rounded-xl overflow-hidden shrink-0 shadow-sm">
            <Image src="/logo.svg" alt="Prompt Manage" fill className="object-cover" priority />
          </div>
          {!collapsed && (
            <div className="grid flex-1 text-left leading-tight overflow-hidden">
              <span className="truncate font-semibold text-base">Prompt Manage</span>
              <span className="truncate text-xs text-muted-foreground">Admin Dashboard</span>
            </div>
          )}
        </Link>
      </div>

      <nav className="flex-1 space-y-1 px-2 py-2 overflow-y-auto">
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active = pathname?.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              title={label}
              onClick={onNavigate}
              className={cn(
                'flex items-center gap-3 h-11 px-3 text-sm rounded-lg transition-all duration-200',
                active ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-muted',
                collapsed && 'justify-center px-0',
              )}
            >
              <Icon className="size-5 shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="px-2 pb-4">
        <Link
          href="/"
          title="返回首页"
          onClick={onNavigate}
          className={cn('flex items-center gap-3 h-10 px-3 text-sm rounded-lg hover:bg-muted transition-all duration-200', collapsed && 'justify-center px-0')}
        >
          <ArrowLeft className="size-5 shrink-0" />
          {!collapsed && <span>返回首页</span>}
        </Link>
        <Separator className="my-3" />
        {!collapsed ? (
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/50">
            <span className="text-xs text-muted-foreground truncate px-1" title={email}>{email}</span>
            <Button variant="ghost" size="icon" onClick={logout} className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 rounded-lg">
              <LogOut className="h-4 w-4" />
              <span className="sr-only">退出</span>
            </Button>
          </div>
        ) : (
          <div className="flex justify-center">
            <Button variant="ghost" size="icon" onClick={logout} title="退出" className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg">
              <LogOut className="h-4 w-4" />
              <span className="sr-only">退出</span>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function AdminLayoutContent({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-svh w-full bg-background">
      <aside className={cn('hidden md:flex flex-col shrink-0 border-r transition-[width] duration-200', collapsed ? 'w-16' : 'w-64')}>
        <SidebarNav collapsed={collapsed} />
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 p-0">
          <SheetTitle className="sr-only">管理后台导航</SheetTitle>
          <SidebarNav collapsed={false} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>
      <main className="flex flex-1 flex-col min-w-0">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <Button variant="ghost" size="icon" className="-ml-1 h-7 w-7 md:hidden" onClick={() => setMobileOpen(true)}>
            <PanelLeft className="h-4 w-4" />
            <span className="sr-only">切换导航栏</span>
          </Button>
          <Button variant="ghost" size="icon" className="-ml-1 h-7 w-7 hidden md:inline-flex" onClick={() => setCollapsed((v) => !v)}>
            <PanelLeft className="h-4 w-4" />
            <span className="sr-only">切换导航栏</span>
          </Button>
          <Separator orientation="vertical" className="mr-2 h-4" />
          <span className="text-sm text-muted-foreground">管理后台</span>
        </header>
        <div className="flex-1 p-4 pt-0">{children}</div>
      </main>
    </div>
  );
}

export default function AdminLayout({ children }) {
  return (
    <AdminAuth>
      <AdminLayoutContent>{children}</AdminLayoutContent>
    </AdminAuth>
  );
}
