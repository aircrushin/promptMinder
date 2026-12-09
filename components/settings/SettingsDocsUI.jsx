'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, Copy, ExternalLink, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

export const DEFAULT_ORIGIN = 'https://www.prompt-minder.com'
export const CODE_SURFACE_CLASSNAME = 'border-t border-white/10 bg-[#101216] text-[#f8fafc] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] dark:border-border/10'
export const ACTION_LINK_CLASS = 'inline-flex items-center gap-1.5 border border-black px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-wide text-black transition-colors hover:bg-black hover:text-white dark:border-border dark:hover:text-foreground dark:text-foreground'

export function useOrigin() {
  const [origin, setOrigin] = useState(DEFAULT_ORIGIN)
  useEffect(() => { setOrigin(window.location.origin) }, [])
  return origin
}

export function getCommonCopy(language, t) {
  return { ...(language === 'en' ? { copy: 'Copy', copied: 'Copied' } : { copy: '复制', copied: '已复制' }), ...(t?.common || {}) }
}

export function CopyButton({ text, label, copiedLabel, className }) {
  const [copied, setCopied] = useState(false)
  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* ignore */ }
  }, [text])

  return (
    <button
      onClick={handleCopy}
      className={cn(
        'inline-flex items-center gap-1.5 border px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-wide transition-all duration-150',
        copied
          ? 'border-black bg-black text-white dark:border-border dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90'
          : 'border-black text-black hover:bg-black hover:text-white dark:border-border dark:hover:text-foreground dark:text-foreground',
        className,
      )}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? copiedLabel : label}
    </button>
  )
}

export function CommandBlock({ title, description, commands, code, copyLabel, copiedLabel }) {
  const text = useMemo(() => (code !== undefined ? code : commands.join('\n')), [code, commands])
  return (
    <div className="border border-black dark:border-border">
      <div className="flex items-start justify-between gap-4 border-b border-black px-5 py-4 dark:border-border">
        <div className="space-y-1">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{title}</h3>
          {description && <p className="max-w-2xl text-sm leading-relaxed text-black/60 dark:text-foreground/60">{description}</p>}
        </div>
        <CopyButton text={text} label={copyLabel} copiedLabel={copiedLabel} />
      </div>
      <div className={cn('px-5 py-4', CODE_SURFACE_CLASSNAME)}>
        <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-6 text-[#f8fafc]"><code className="text-inherit">{text}</code></pre>
      </div>
    </div>
  )
}

export function SectionTitle({ icon: Icon, title, description }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {Icon && <Icon className="h-4 w-4 text-black/35 dark:text-foreground/35" />}
        <h2 className="font-mono text-sm font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{title}</h2>
      </div>
      {description && <p className="max-w-3xl text-sm leading-relaxed text-black/58 dark:text-foreground/58">{description}</p>}
    </div>
  )
}

export function SettingsHeader({ backHref, backLabel, rightHref, rightLabel, rightExternal, icon: Icon, badge, title, status, description, overviewCards }) {
  return (
    <header className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className={ACTION_LINK_CLASS}><ArrowLeft className="h-3 w-3" />{backLabel}</Link>
        {rightHref && (
          <Link href={rightHref} {...(rightExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={ACTION_LINK_CLASS}>
            {rightLabel}<ExternalLink className="h-3 w-3" />
          </Link>
        )}
      </div>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-black/35 dark:text-foreground/35" />
          <span className="font-mono text-xs uppercase tracking-[0.28em] text-black/40 dark:text-foreground/40">{badge}</span>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <h1 className="text-4xl font-bold tracking-tight text-black dark:text-foreground">{title}</h1>
          <div className="mb-1 flex items-center gap-1.5">
            <span className="block h-1.5 w-1.5 animate-pulse bg-black" />
            <span className="font-mono text-xs text-black/40 dark:text-foreground/40">{status}</span>
          </div>
        </div>
        <p className="max-w-3xl text-sm leading-relaxed text-black/58 dark:text-foreground/58">{description}</p>
      </div>
      {overviewCards && (
        <section className="border border-black dark:border-border">
          <div className="grid gap-px bg-black md:grid-cols-2">
            {overviewCards.map((card) => (
              <div key={card.title} className="space-y-2 bg-white px-5 py-5 dark:bg-card">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-black/50 dark:text-foreground/50">{card.title}</p>
                <p className="text-sm leading-relaxed text-black/72 dark:text-foreground/72">{card.body}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </header>
  )
}

export function QuickstartGrid({ steps, copyLabel, copiedLabel }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {steps.map((step) => (
        <div key={step.index} className="border border-black p-5 dark:border-border">
          <div className="mb-3 flex items-start justify-between gap-4">
            <span className="font-mono text-3xl font-bold leading-none text-black/10 dark:text-foreground/10">{step.index}</span>
            <CopyButton text={step.code} label={copyLabel} copiedLabel={copiedLabel} />
          </div>
          <div className="space-y-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{step.title}</h3>
            <p className="text-sm leading-relaxed text-black/58 dark:text-foreground/58">{step.description}</p>
            <div className={cn('px-4 py-3', CODE_SURFACE_CLASSNAME)}>
              <code className="block overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-6 text-[#f8fafc]">{step.code}</code>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function InfoCardGrid({ items }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {items.map((item) => (
        <div key={item.title} className="border border-black p-5 dark:border-border">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{item.title}</p>
          <p className="mt-2 text-sm leading-relaxed text-black/58 dark:text-foreground/58">{item.body}</p>
        </div>
      ))}
    </div>
  )
}

export function McpToolsGrid({ tools }) {
  return (
    <div className="grid gap-px bg-black md:grid-cols-3">
      {tools.map((tool) => (
        <div key={tool.name} className="space-y-2 bg-white px-5 py-5 dark:bg-card">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-black/50 dark:text-foreground/50">{tool.name}</p>
          <p className="text-sm leading-relaxed text-black/72 dark:text-foreground/72">{tool.body}</p>
        </div>
      ))}
    </div>
  )
}

export function McpShortcutsGrid({ shortcuts }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {shortcuts.map((item) => (
        <div key={item.example} className="border border-black p-5 dark:border-border">
          <code className="font-mono text-sm text-black dark:text-foreground">{item.example}</code>
          <p className="mt-2 text-sm leading-relaxed text-black/58 dark:text-foreground/58">{item.body}</p>
        </div>
      ))}
    </div>
  )
}

export function McpAuthCards({ translations, tokenConfig }) {
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <div className="border border-black p-5 dark:border-border">
        <div className="mb-3 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-black/35 dark:text-foreground/35" />
          <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{translations.clerkTitle}</h2>
        </div>
        <p className="text-sm leading-relaxed text-black/58 dark:text-foreground/58">{translations.clerkDescription}</p>
      </div>
      <div className="border border-black dark:border-border">
        <div className="flex items-start justify-between gap-4 border-b border-black px-5 py-4 dark:border-border">
          <div className="space-y-1">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.24em] text-black dark:text-foreground">{translations.tokenTitle}</h2>
            <p className="text-sm leading-relaxed text-black/58 dark:text-foreground/58">{translations.tokenDescription}</p>
          </div>
          <Link href="/settings/cli-tokens" className={ACTION_LINK_CLASS}>{translations.tokenAction}</Link>
        </div>
        <div className={cn('px-5 py-4', CODE_SURFACE_CLASSNAME)}>
          <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-6 text-[#f8fafc]"><code className="text-inherit">{tokenConfig}</code></pre>
        </div>
      </div>
    </section>
  )
}
