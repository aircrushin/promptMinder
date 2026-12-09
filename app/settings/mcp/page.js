'use client'

import { useMemo } from 'react'
import { SignedIn, SignedOut, SignInButton } from '@clerk/nextjs'
import { Plug, TerminalSquare, Wand2 } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { cn } from '@/lib/utils'
import enMessages from '@/messages/en.json'
import zhMessages from '@/messages/zh.json'
import {
  CODE_SURFACE_CLASSNAME,
  CommandBlock,
  CopyButton,
  McpAuthCards,
  McpShortcutsGrid,
  McpToolsGrid,
  SectionTitle,
  SettingsHeader,
  getCommonCopy,
  useOrigin,
} from '@/components/settings/SettingsDocsUI'

export default function McpSettingsPage() {
  const { language, t } = useLanguage()
  const origin = useOrigin()
  const fallback = language === 'en' ? enMessages.mcp : zhMessages.mcp
  const translations = { ...fallback, ...(t?.mcp || {}), tools: t?.mcp?.tools || fallback.tools, shortcuts: t?.mcp?.shortcuts || fallback.shortcuts }
  const { copy: copyLabel, copied: copiedLabel } = getCommonCopy(language, t)

  const mcpUrl = `${origin}/mcp`
  const claudeCommand = `claude mcp add --transport http promptminder ${mcpUrl}`
  const tokenConfig = useMemo(
    () => JSON.stringify({ mcpServers: { promptminder: { url: mcpUrl, headers: { Authorization: 'Bearer pm_xxx' } } } }, null, 2),
    [mcpUrl],
  )

  return (
    <div className="min-h-screen bg-white dark:bg-card">
      <div className="mx-auto flex max-w-5xl flex-col gap-10 px-6 py-12">
        <SettingsHeader
          backHref="/settings/cli-tokens"
          backLabel={translations.backAction}
          rightHref="/settings/mcp/docs"
          rightLabel={translations.docsAction}
          icon={Plug}
          badge={translations.pageBadge}
          title={translations.pageTitle}
          status={translations.pageStatus}
          description={translations.pageDescription}
        />

        <SignedOut>
          <section className="border border-black p-6 dark:border-border">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{translations.signInTitle}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-black/58 dark:text-foreground/58">{translations.signInDescription}</p>
            <div className="mt-4">
              <SignInButton mode="modal" redirectUrl="/settings/mcp">
                <button className="border border-black bg-black px-4 py-2 font-mono text-[11px] font-medium uppercase tracking-wide text-white dark:border-border dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90">
                  {translations.signInAction}
                </button>
              </SignInButton>
            </div>
          </section>
        </SignedOut>

        <section className="border border-black dark:border-border">
          <div className="flex items-start justify-between gap-4 border-b border-black px-5 py-4 dark:border-border">
            <div className="space-y-1">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{translations.urlTitle}</h2>
              <p className="max-w-2xl text-sm leading-relaxed text-black/60 dark:text-foreground/60">{translations.urlDescription}</p>
            </div>
            <CopyButton text={mcpUrl} label={copyLabel} copiedLabel={copiedLabel} />
          </div>
          <div className={cn('px-5 py-4', CODE_SURFACE_CLASSNAME)}>
            <code className="block overflow-x-auto font-mono text-sm text-[#f8fafc]">{mcpUrl}</code>
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle icon={Wand2} title={translations.toolsTitle} />
          <McpToolsGrid tools={translations.tools} />
        </section>

        <section className="space-y-4">
          <SectionTitle title={translations.shortcutTitle} description={translations.shortcutDescription} />
          <McpShortcutsGrid shortcuts={translations.shortcuts} />
        </section>

        <section className="space-y-4">
          <SectionTitle icon={TerminalSquare} title={translations.connectTitle} description={translations.connectDescription} />
          <CommandBlock title={translations.cursorTitle} description={translations.cursorDescription} code={tokenConfig} copyLabel={copyLabel} copiedLabel={copiedLabel} />
          <CommandBlock title={translations.claudeTitle} code={claudeCommand} copyLabel={copyLabel} copiedLabel={copiedLabel} />
          <div className="border border-black p-5 dark:border-border">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{translations.chatgptTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-black/58 dark:text-foreground/58">{translations.chatgptBody}</p>
            <code className="mt-3 block font-mono text-sm text-black dark:text-foreground">{mcpUrl}</code>
          </div>
        </section>

        <SignedIn>
          <McpAuthCards translations={translations} tokenConfig={tokenConfig} />
        </SignedIn>
      </div>
    </div>
  )
}
