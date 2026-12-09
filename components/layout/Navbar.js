'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList } from '@/components/ui/navigation-menu';
import { Menu, Library, LayoutGrid, Languages, FlaskConical, Bell, Terminal, Puzzle, Plug } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { SignInButton, SignUpButton, SignedIn, SignedOut, UserButton, useUser } from '@clerk/nextjs';
import { useLanguage } from '@/contexts/LanguageContext';
import { TeamSwitcher } from '@/components/team/TeamSwitcher';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import {
  NOTIFICATION_CACHE_KEY, NOTIFICATION_UNREAD_COUNT_EVENT,
  isUnreadCountCacheFresh, readUnreadCountCache, writeUnreadCountCache,
} from '@/lib/notification-unread-sync';

const NOTIFICATION_CACHE_TTL_MS = 15 * 60 * 1000;
const NOTIFICATION_ERROR_COOLDOWN_MS = 10 * 60 * 1000;
const SETTINGS_LINKS = [
  { href: '/settings/cli-tokens', desktopLabel: 'CLI', mobileLabel: 'CLI Tokens', icon: Terminal },
  { href: '/settings/mcp', desktopLabel: 'MCP', mobileLabel: 'MCP', icon: Plug },
];

export default function Navbar() {
  const pathname = usePathname();
  const showTeamSwitcher = pathname?.startsWith('/prompts');
  const { toggleLanguage, t } = useLanguage();
  const { isSignedIn } = useUser();
  const [unreadCount, setUnreadCount] = useState(0);
  const inFlightRef = useRef(null);
  const errorRetryAtRef = useRef(0);

  useEffect(() => {
    if (!isSignedIn) {
      setUnreadCount(0);
      writeUnreadCountCache(0);
      inFlightRef.current = null;
      errorRetryAtRef.current = 0;
      return;
    }
    let active = true;
    const isNotificationsPage = pathname?.startsWith('/notifications');

    const loadUnreadCount = async ({ force = false } = {}) => {
      if (!active || (typeof document !== 'undefined' && document.visibilityState === 'hidden') || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      if (!force && errorRetryAtRef.current > Date.now()) return;
      const cached = readUnreadCountCache();
      if (!force && isUnreadCountCacheFresh(NOTIFICATION_CACHE_TTL_MS) && cached) { setUnreadCount(cached.count); return; }
      if (inFlightRef.current) return inFlightRef.current;
      try {
        inFlightRef.current = fetch('/api/notifications?count_only=true');
        const res = await inFlightRef.current;
        if (!res.ok) { errorRetryAtRef.current = Date.now() + NOTIFICATION_ERROR_COOLDOWN_MS; return; }
        const payload = await res.json();
        if (active) {
          const nextCount = payload?.unread_count || 0;
          setUnreadCount(nextCount);
          writeUnreadCountCache(nextCount);
          errorRetryAtRef.current = 0;
        }
      } catch (error) {
        console.error('Failed to load unread notifications:', error);
        errorRetryAtRef.current = Date.now() + NOTIFICATION_ERROR_COOLDOWN_MS;
      } finally {
        inFlightRef.current = null;
      }
    };

    const cached = readUnreadCountCache();
    if (cached) setUnreadCount(cached.count);
    if (!isNotificationsPage) loadUnreadCount();

    const onFocus = () => loadUnreadCount();
    const onVisibility = () => { if (document.visibilityState === 'visible') loadUnreadCount(); };
    const onOnline = () => loadUnreadCount({ force: true });
    const onSync = (e) => { if (typeof e?.detail?.count === 'number') { setUnreadCount(e.detail.count); errorRetryAtRef.current = 0; } };
    const onStorage = (e) => {
      if (e.key !== NOTIFICATION_CACHE_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue);
        if (typeof parsed?.count === 'number') { setUnreadCount(parsed.count); errorRetryAtRef.current = 0; }
      } catch { /* ignore */ }
    };

    if (!isNotificationsPage) {
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('online', onOnline);
    }
    window.addEventListener(NOTIFICATION_UNREAD_COUNT_EVENT, onSync);
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      if (!isNotificationsPage) {
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('online', onOnline);
      }
      window.removeEventListener(NOTIFICATION_UNREAD_COUNT_EVENT, onSync);
      window.removeEventListener('storage', onStorage);
    };
  }, [isSignedIn, pathname]);

  const isActive = (href) => pathname === href || pathname?.startsWith(`${href}/`);
  const navItems = [
    { href: '/prompts', label: t.header?.manage || t.navbar.manage, icon: Library },
    { href: '/playground', label: t.header?.playground || 'Playground', icon: FlaskConical },
    { href: '/public', label: t.header?.public || t.navbar.public, icon: LayoutGrid },
    { href: '/skills', label: t.header?.skills || t.navbar.skills || 'Skills', icon: Puzzle },
  ];

  return (
    <nav className="border-b border-white/20 bg-white/70 backdrop-blur-xl shadow-sm dark:border-border/20 dark:bg-card/70">
      <div className="mx-auto flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/logo2.png" alt="PromptMinder" width={40} height={40} priority className="rounded-xl" />
          <span className="hidden sm:block text-xl font-bold [-webkit-background-clip:text] [background-clip:text] text-transparent bg-gradient-to-br from-slate-900 via-indigo-900 to-slate-900 dark:text-foreground dark:bg-none">
            PromptMinder
          </span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <NavigationMenu className="hidden sm:flex">
            <NavigationMenuList className="space-x-1">
              {navItems.map(({ href, label, icon: Icon }) => (
                <NavigationMenuItem key={href}>
                  <NavigationMenuLink asChild className={`${isActive(href) ? 'bg-slate-100 text-slate-900 dark:bg-muted dark:text-foreground' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground'} flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors`}>
                    <Link href={href}><Icon className="h-4 w-4" />{label}</Link>
                  </NavigationMenuLink>
                </NavigationMenuItem>
              ))}
            </NavigationMenuList>
          </NavigationMenu>

          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="sm:hidden"><Menu className="h-5 w-5" /></Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[280px] sm:w-[320px]">
              <SheetTitle className="sr-only">{t.navbar.menuTitle}</SheetTitle>
              <div className="flex flex-col gap-1 pb-4 border-b"><p className="text-xs text-muted-foreground">{t.navbar.menuSubtitle}</p></div>
              <div className="flex flex-col gap-6 mt-6">
                <SignedIn>
                  {showTeamSwitcher && (
                    <>
                      <div className="space-y-2">
                        <div className="text-xs font-medium text-muted-foreground px-2">{t.navbar.teamSection}</div>
                        <TeamSwitcher className="w-full" />
                      </div>
                      <div className="border-t" />
                    </>
                  )}
                </SignedIn>
                <nav className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground px-2 mb-2">{t.navbar.navigationSection}</div>
                  {navItems.map(({ href, label, icon: Icon }) => (
                    <Link key={href} href={href} className={`${isActive(href) ? 'bg-primary/10 text-primary font-medium border-l-2 border-primary' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'} flex items-center gap-3 px-3 py-2.5 rounded-md transition-all duration-200`}>
                      <Icon className="h-4 w-4 shrink-0" /><span className="text-sm">{label}</span>
                    </Link>
                  ))}
                </nav>
                <div className="border-t" />
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground px-2 mb-2">{t.navbar.settingsSection}</div>
                  <SignedIn>
                    {SETTINGS_LINKS.map(({ href, mobileLabel, icon: Icon }) => (
                      <Link key={href} href={href} className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-muted-foreground transition-all duration-200 hover:bg-accent hover:text-accent-foreground">
                        <Icon className="h-4 w-4 shrink-0" /><span>{mobileLabel}</span>
                      </Link>
                    ))}
                  </SignedIn>
                  <ThemeToggle showLabel />
                  <Button variant="ghost" onClick={toggleLanguage} className="w-full justify-start gap-3 px-3 py-2.5 h-auto text-muted-foreground hover:bg-accent hover:text-accent-foreground">
                    <Languages className="h-4 w-4 shrink-0" />
                    <div className="flex flex-col items-start">
                      <span className="text-sm">{t.language.switchTo}</span>
                      <span className="text-xs text-muted-foreground">({t.language.current})</span>
                    </div>
                  </Button>
                </div>
              </div>
            </SheetContent>
          </Sheet>

          <SignedIn>{showTeamSwitcher && <TeamSwitcher className="hidden lg:block" />}</SignedIn>
          <ThemeToggle />
          <Button variant="ghost" size="icon" onClick={toggleLanguage} className="rounded-xl text-slate-600 hover:bg-slate-100 dark:text-muted-foreground dark:hover:bg-muted">
            <Languages className="h-5 w-5" />
          </Button>
          <SignedIn>
            {SETTINGS_LINKS.map(({ href, desktopLabel, icon: Icon }) => (
              <Button key={href} asChild variant="ghost" className="hidden md:inline-flex rounded-xl px-2.5 text-slate-600 hover:bg-slate-100 dark:text-muted-foreground dark:hover:bg-muted">
                <Link href={href}><Icon className="h-4 w-4" />{desktopLabel}</Link>
              </Button>
            ))}
            <Button asChild variant="ghost" size="icon" className="relative rounded-xl text-slate-600 hover:bg-slate-100 dark:text-muted-foreground dark:hover:bg-muted">
              <Link href="/notifications">
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-[10px] text-white leading-4 text-center">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Link>
            </Button>
            <UserButton appearance={{ elements: { avatarBox: 'h-9 w-9' } }} />
          </SignedIn>
          <SignedOut>
            <SignInButton mode="modal" redirectUrl="/prompts">
              <Button variant="ghost" className="hidden px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 sm:inline-flex dark:text-muted-foreground dark:hover:text-foreground">{t.auth?.login || '登录'}</Button>
            </SignInButton>
            <SignUpButton mode="modal" redirectUrl="/prompts">
              <Button className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-slate-900/20 transition-all hover:bg-slate-800 hover:shadow-slate-900/30">{t.auth?.signup || '注册'}</Button>
            </SignUpButton>
          </SignedOut>
        </div>
      </div>
    </nav>
  );
}
