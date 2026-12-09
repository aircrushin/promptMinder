import Link from 'next/link';

const PRODUCT_LINKS = [
  { href: '/settings/cli-tokens', key: 'cli' },
  { href: '/settings/mcp/docs', key: 'mcp' },
  { href: '/gpt-image2', key: 'gptImage2' },
  { href: '/privacy', key: 'privacyPolicy' },
  { href: '/terms', key: 'termsOfUse' },
];

const SUPPORT_LINKS = [
  { href: '/community', key: 'community' },
  { href: '/feedback', key: 'feedback' },
  { href: 'https://prompt-minder.canny.io/changelog', key: 'changelog', external: true },
];

const FRIENDLY_LINKS = [
  { href: 'https://code.lucids.top/', key: 'promptCoder', external: true },
  { href: 'https://live.lucids.top/', key: 'liveDrop', external: true },
  { href: 'https://www.aishort.top/', key: 'aiShort', external: true },
  { href: 'https://reader.prompt-minder.com/', key: 'llmReadify', external: true },
];

function LinkColumn({ title, links, translations, className = 'text-left' }) {
  return (
    <div className={className}>
      <h3 className="text-sm font-semibold text-gray-900 tracking-wider uppercase dark:text-foreground">{title}</h3>
      <ul className="mt-4 space-y-4">
        {links.map(({ href, key, external }) => (
          <li key={href}>
            <Link
              href={href}
              {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              {translations[key]}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Footer({ t }) {
  const translations = t || {};
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-border bg-gradient-to-b from-white via-slate-50 to-white dark:from-background dark:via-background dark:to-background">
      <div className="max-w-7xl mx-auto pt-12 pb-8 px-4 sm:px-6 lg:px-8">
        <div className="xl:grid xl:grid-cols-3 xl:gap-8">
          <div className="space-y-8 xl:col-span-1">
            <Link href="/" className="flex items-center space-x-2">
              <span className="text-xl font-bold bg-gradient-to-r from-slate-900 via-slate-700 to-slate-500 [-webkit-background-clip:text] [background-clip:text] text-transparent dark:text-foreground dark:bg-none">
                PromptMinder
              </span>
            </Link>
            <p className="text-muted-foreground text-sm leading-6">{translations.description}</p>
            <div className="flex space-x-6">
              <Link href="https://github.com/aircrushin/promptMinder" target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground transition-colors duration-200">
                <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24">
                  <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
                </svg>
              </Link>
              <Link href="mailto:ultrav0229@gmail.com" className="text-muted-foreground hover:text-foreground transition-colors duration-200">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </Link>
            </div>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-20 xl:mt-0 xl:col-span-2 justify-self-end">
            <div className="md:grid md:grid-cols-2 md:gap-12">
              <LinkColumn title={translations.product} links={PRODUCT_LINKS} translations={translations} />
              <LinkColumn title={translations.support} links={SUPPORT_LINKS} translations={translations} className="mt-12 md:mt-0 text-left" />
            </div>
            <LinkColumn title={translations.friendlyLinks} links={FRIENDLY_LINKS} translations={translations} />
          </div>
        </div>

        <div className="mt-4 pt-8">
          <p className="text-sm text-muted-foreground text-center">
            {(translations.copyright || '© {year} PromptMinder. All rights reserved').replace('{year}', currentYear.toString())}
          </p>
        </div>
      </div>
    </footer>
  );
}
