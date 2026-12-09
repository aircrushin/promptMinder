'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Library, LayoutGrid, Languages, Puzzle } from 'lucide-react';
import { SignedIn, SignedOut, UserButton } from '@clerk/nextjs';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { ThemeToggle } from '@/components/theme/ThemeToggle';

const NAV_ITEMS = [
  { href: '/prompts', Icon: Library, label: (t) => t.header.manage, match: (p) => p === '/prompts' },
  { href: '/public', Icon: LayoutGrid, label: (t) => t.header.public, match: (p) => p === '/public' },
  { href: '/skills', Icon: Puzzle, label: (t) => t.header.skills || 'Skills', match: (p) => p?.startsWith('/skills') },
];

export function Header() {
  const pathname = usePathname();
  const { toggleLanguage, t } = useLanguage();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (!t) return null;

  return (
    <header className={`fixed top-0 left-0 right-0 z-50 bg-white transition-[border-color] duration-200 dark:bg-card border-b ${scrolled ? 'border-gray-200 dark:border-border' : 'border-transparent'}`}>
      <div className="flex h-16 items-center justify-between px-5 sm:px-8 lg:px-12">
        <Link href="/" className="flex items-center gap-2.5">
          <Image src="/logo2.png" alt="PromptMinder" width={32} height={32} priority className="rounded-lg" />
          <span className="hidden text-lg font-semibold text-gray-900 sm:block dark:text-foreground">PromptMinder</span>
        </Link>

        <div className="flex items-center gap-3">
          <SignedOut>
            <Link href="/sign-in">
              <Button variant="ghost" className="hidden px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 sm:inline-flex dark:text-muted-foreground dark:hover:text-foreground">
                {t.auth.login}
              </Button>
            </Link>
            <Link href="/sign-up">
              <Button className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-slate-900/20 transition-all hover:bg-slate-800 hover:shadow-slate-900/30 dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90">
                {t.auth.signup}
              </Button>
            </Link>
          </SignedOut>

          <SignedIn>
            {NAV_ITEMS.map(({ href, Icon, label, match }) => (
              <Link
                key={href}
                href={href}
                className={`hidden items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 sm:flex ${match(pathname) ? 'text-gray-900 dark:text-foreground' : 'text-gray-500 hover:text-gray-900 dark:text-muted-foreground dark:hover:text-foreground'}`}
              >
                <Icon className="h-4 w-4" />
                {label(t)}
              </Link>
            ))}
          </SignedIn>

          <ThemeToggle />
          <Button variant="ghost" size="icon" onClick={toggleLanguage} className="h-9 w-9 rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground">
            <Languages className="h-[18px] w-[18px]" />
          </Button>
          <SignedIn>
            <UserButton afterSignOutUrl="/" appearance={{ elements: { avatarBox: 'h-8 w-8' } }} />
          </SignedIn>
        </div>
      </div>
    </header>
  );
}
