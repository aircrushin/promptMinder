'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Sparkles, CheckCircle2, Lock, Users, Clock } from 'lucide-react';
import enMessages from '@/messages/en.json';
import { GRID_BG_CLASS, makeContainerVariants, makeFadeUpVariants } from './shared';

const containerVariants = makeContainerVariants(0.12, 0.15);
const itemVariants = makeFadeUpVariants(24, 0.6);
const floatAnimation = (delay = 0) => ({
  y: [0, -8, 0],
  transition: { duration: 4, repeat: Infinity, repeatType: 'mirror', ease: 'easeInOut', delay },
});
const cardEntrance = (x, y, rotate, delay) => ({
  hidden: { opacity: 0, x, y, rotate: 0, scale: 0.92 },
  visible: { opacity: 1, x: 0, y: 0, rotate, scale: 1, transition: { duration: 0.8, delay, ease: [0.25, 0.4, 0.25, 1] } },
});

const CLI_FEATURES = [
  { title: 'Install once', desc: '全局安装后即可在本地脚本、终端会话和 agent 环境中调用。', cls: 'border-b border-slate-200 py-5 md:border-b-0 md:border-r dark:border-border', pr: 'pr-6' },
  { title: 'Team-aware', desc: '内置 team 作用域，适合多人共享提示词库和协作维护。', cls: 'border-b border-slate-200 py-5 md:border-b-0 md:border-r md:px-6 dark:border-border' },
  { title: 'Agent-ready', desc: '适合脚本、CI/CD 和 AI agent pipeline，减少手工重复操作。', cls: 'py-5 md:pl-6' },
];
const CLI_COMMANDS = [
  { cmd: 'npm i -g @aircrushin/promptminder-cli', cls: 'mt-4 text-sky-300' },
  { cmd: 'promptminder auth login --token <YOUR_TOKEN>', cls: 'mt-3 text-slate-100 dark:text-muted-foreground' },
  { cmd: 'promptminder team list', cls: 'mt-3 text-slate-400 dark:text-muted-foreground' },
];
const CLI_STEPS = [
  { step: 'step 01', title: 'Auth', desc: '使用 token 登录，适合本地环境和自动化执行。' },
  { step: 'step 02', title: 'Scope', desc: '查看并切换团队，确保命令始终落在正确 workspace。' },
];
const SPARKLE_DOTS = [
  { opacity: 0.4, delay: 1, cls: 'left-[18%] top-[30%] h-2 w-2 bg-blue-400' },
  { opacity: 0.3, delay: 1.2, cls: 'right-[20%] top-[38%] h-1.5 w-1.5 bg-indigo-400' },
  { opacity: 0.35, delay: 1.4, cls: 'left-[30%] bottom-[22%] h-2 w-2 bg-emerald-400' },
  { opacity: 0.3, delay: 1.1, cls: 'right-[28%] bottom-[28%] h-1.5 w-1.5 bg-amber-400' },
  { opacity: 0.25, delay: 1.3, cls: 'left-[12%] bottom-[40%] h-1 w-1 bg-rose-400' },
  { opacity: 0.3, delay: 1.5, cls: 'right-[14%] top-[22%] h-1 w-1 bg-sky-400' },
];
const ACTIVE_PROMPTS = [
  { letter: 'A', name: 'Blog writer v3', pct: '78%', badge: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/30 dark:text-indigo-300', bar: 'w-[78%] bg-indigo-400' },
  { letter: 'B', name: 'Code reviewer', pct: '54%', badge: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-300', bar: 'w-[54%] bg-emerald-400' },
];
const HERO_TAGS = [
  { label: 'GPT-4', color: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-300' },
  { label: 'Writing', color: 'bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-300' },
  { label: 'Code', color: 'bg-purple-50 text-purple-600 dark:bg-purple-950/30 dark:text-purple-300' },
  { label: 'Marketing', color: 'bg-amber-50 text-amber-600 dark:bg-amber-950/30 dark:text-amber-300' },
  { label: 'Research', color: 'bg-rose-50 text-rose-600 dark:bg-rose-950/30 dark:text-rose-300' },
  { label: 'Chat', color: 'bg-sky-50 text-sky-600 dark:bg-sky-950/30 dark:text-sky-300' },
];
const TRUST_BADGES = [
  { key: 'openSource', Icon: CheckCircle2, color: 'text-emerald-500 dark:text-emerald-300' },
  { key: 'secure', Icon: Lock, color: 'text-blue-500 dark:text-blue-300' },
  { key: 'teamReady', Icon: Users, color: 'text-purple-500 dark:text-purple-300' },
];

function CliIntroModal({ isOpen, onClose }) {
  if (!isOpen) return null;
  return (
    <AnimatePresence>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
      <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }} className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="relative max-h-[90vh] w-full max-w-5xl overflow-auto rounded-[2rem] border border-slate-200/80 bg-[linear-gradient(180deg,rgba(255,255,255,0.98),rgba(246,248,251,0.98))] shadow-[0_32px_120px_rgba(15,23,42,0.22)] dark:border-border/80 dark:bg-none dark:bg-card">
          <button onClick={onClose} className="absolute right-5 top-5 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-500 shadow-[0_10px_30px_rgba(15,23,42,0.10)] transition-all duration-200 hover:-translate-y-0.5 hover:text-slate-900 dark:border-border/80 dark:bg-card/90 dark:text-muted-foreground dark:hover:text-foreground">
            <X size={18} />
          </button>
          <div className="grid gap-10 p-7 sm:p-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] lg:gap-12 lg:p-12">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[0.82rem] font-semibold tracking-[0.01em] text-blue-700 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-300">
                <Sparkles size={14} />PromptMinder CLI
              </div>
              <div className="mt-8 max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400 dark:text-muted-foreground">Terminal-native prompt workflow</p>
                <h2 className="mt-4 text-[clamp(2.4rem,5vw,4.4rem)] font-black leading-[0.95] tracking-[-0.05em] text-slate-950 dark:text-foreground">在终端里<br />直接管理你的 prompts</h2>
                <p className="mt-6 max-w-xl text-[1.05rem] leading-8 text-slate-600 dark:text-muted-foreground">用更少的界面切换完成登录、团队选择、提示词管理与自动化接入。这不是一个宣传页按钮，而是 PromptMinder 工作流进入终端的直接入口。</p>
              </div>
              <div className="mt-10 border-t border-slate-200 dark:border-border">
                <div className="grid gap-0 md:grid-cols-3">
                  {CLI_FEATURES.map(({ title, desc, cls, pr }) => (
                    <div key={title} className={cls}>
                      <p className="text-sm font-semibold text-slate-950 dark:text-foreground">{title}</p>
                      <p className={`mt-2 ${pr || ''} text-sm leading-6 text-slate-500 dark:text-muted-foreground`}>{desc}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link href="/settings/cli-tokens/docs" className="inline-flex h-12 items-center justify-center rounded-full bg-slate-950 px-6 text-sm font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-slate-800">查看接入文档</Link>
                <Link href="https://www.npmjs.com/package/@aircrushin/promptminder-cli" target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center justify-center rounded-full border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-700 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-400 hover:text-slate-950 dark:border-border dark:bg-card dark:text-foreground">NPM 安装入口</Link>
                <Link href="https://github.com/aircrushin/promptMinder/tree/main/packages/promptminder-cli" target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-muted-foreground dark:hover:text-foreground">查看源码</Link>
              </div>
            </div>

            <div className="relative min-w-0 lg:pt-16">
              <div className="absolute left-5 top-0 hidden h-16 w-16 rounded-full bg-blue-100/80 blur-2xl lg:block dark:bg-blue-950/80" />
              <div className="relative overflow-hidden rounded-[1.75rem] border border-slate-200 bg-[linear-gradient(180deg,rgba(248,250,252,0.92),rgba(255,255,255,1))] p-4 shadow-[0_20px_60px_rgba(15,23,42,0.12)] sm:p-5 dark:border-border dark:bg-none dark:bg-card">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-border">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400 dark:text-muted-foreground">Quick Start</p>
                    <p className="mt-1 text-sm font-medium text-slate-600 dark:text-muted-foreground">从安装到登录，30 秒内完成首个连接。</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                  </div>
                </div>
                <div className="mt-4 rounded-[1.35rem] bg-[#0d1321] p-4 text-left text-[0.95rem] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:p-5">
                  <p className="text-[0.72rem] font-semibold uppercase tracking-[0.30em] text-slate-500 dark:text-muted-foreground">shell</p>
                  {CLI_COMMANDS.map(({ cmd, cls }) => <code key={cmd} className={`block overflow-x-auto whitespace-nowrap text-[0.98rem] ${cls}`}>{cmd}</code>)}
                </div>
                <div className="mt-4 grid gap-3">
                  {CLI_STEPS.map(({ step, title, desc }) => (
                    <div key={step} className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-border dark:bg-card">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-foreground">{title}</p>
                        <p className="mt-1 text-sm leading-6 text-slate-500 dark:text-muted-foreground">{desc}</p>
                      </div>
                      <span className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-blue-700 dark:text-blue-300">{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

function FloatingCard({ entrance, floatDelay, className, children }) {
  return (
    <motion.div variants={cardEntrance(...entrance)} initial="hidden" animate="visible" className={`absolute z-20 hidden lg:block ${className}`}>
      <motion.div animate={floatAnimation(floatDelay)}>{children}</motion.div>
    </motion.div>
  );
}

export function HeroSection({ t }) {
  const { isSignedIn } = useAuth();
  const router = useRouter();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const heroCopy = { ...enMessages.hero, ...(t || {}) };
  const badges = heroCopy.trustBadges || enMessages.hero.trustBadges;
  const avatarCls = 'flex h-8 w-8 items-center justify-center rounded-full bg-white ring-2 ring-white shadow-sm dark:bg-card dark:ring-border';
  const trustBadgeCls = 'inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-500 shadow-sm dark:border-border dark:bg-card dark:text-muted-foreground';

  return (
    <section className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center overflow-hidden bg-slate-50/50 dark:bg-muted/50">
      <div className={`pointer-events-none ${GRID_BG_CLASS}`} />

      <motion.div variants={containerVariants} initial="hidden" animate="visible" className="relative z-10 flex translate-y-6 flex-col items-center px-6 py-24 text-center lg:translate-y-8">
        <motion.div variants={itemVariants} className="mb-6">
          <button onClick={() => setIsModalOpen(true)} className="group inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/80 px-4 py-2 text-sm font-medium text-blue-600 backdrop-blur-sm transition-all duration-200 hover:border-blue-300 hover:bg-blue-100 hover:text-blue-700 dark:border-blue-800 dark:bg-blue-950/80 dark:text-blue-300 dark:hover:bg-blue-950/30">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-white"><Sparkles size={12} /></span>
            <span>认识 PromptMinder CLI</span>
            <span className="text-blue-400">·</span>
            <span className="text-blue-500 transition-colors group-hover:text-blue-700 dark:text-blue-300">终端工作流 →</span>
          </button>
        </motion.div>

        <motion.div variants={itemVariants} className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-white shadow-md dark:bg-card">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-500 dark:text-blue-300">
            <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
          </svg>
        </motion.div>

        <h1 className="max-w-2xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
          <span className="block text-gray-900 dark:text-foreground">{heroCopy.headingLine1}</span>
          <span className="block font-medium text-gray-400 dark:text-muted-foreground">{heroCopy.headingLine2}</span>
        </h1>
        <p className="hero-description mt-5 max-w-lg text-base leading-relaxed text-gray-500 sm:text-lg dark:text-muted-foreground">{heroCopy.description}</p>

        <motion.div variants={itemVariants} className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:gap-4">
          <button onClick={() => router.push(isSignedIn ? '/prompts' : '/sign-up')} className="inline-flex h-12 items-center justify-center rounded-lg bg-blue-500 px-8 text-base font-semibold text-white shadow-lg shadow-blue-500/25 transition-all duration-200 hover:bg-blue-600 hover:shadow-xl hover:shadow-blue-600/30 hover:-translate-y-0.5 active:translate-y-0">
            {isSignedIn ? heroCopy.ctaButtonLoggedIn : heroCopy.ctaButton}
          </button>
          <Link href="/public" className="inline-flex h-12 items-center justify-center rounded-lg border border-gray-300 bg-white px-8 text-base font-semibold text-gray-700 transition-all duration-200 hover:border-gray-400 hover:text-gray-900 hover:-translate-y-0.5 active:translate-y-0 dark:border-border dark:bg-card dark:text-foreground">
            {heroCopy.secondaryCta}
          </Link>
        </motion.div>

        <motion.div variants={itemVariants} className="mt-8 flex flex-col items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="flex -space-x-2">
              <div className={avatarCls}><svg width="16" height="16" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg></div>
              <div className={avatarCls}><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="text-black dark:text-foreground"><path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L18.29 2.21c-.42-.326-.98-.7-2.055-.607L3.01 2.72c-.466.046-.56.28-.374.466l1.823 1.022zm.793 3.358v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.84-.046.933-.56.933-1.167V6.63c0-.606-.233-.933-.746-.886l-15.177.886c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.886l-.7.14v10.264c-.606.327-1.166.514-1.633.514-.746 0-.933-.234-1.493-.933l-4.571-7.177v6.944l1.446.327s0 .84-1.166.84l-3.218.187c-.093-.187 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.451-.233 4.758 7.27V9.481l-1.213-.14c-.094-.514.28-.886.747-.933l3.218-.187z"/></svg></div>
              <div className={avatarCls}><svg width="14" height="14" viewBox="0 0 24 24"><path d="M5.042 15.165a2.528 2.528 0 01-2.52 2.523A2.528 2.528 0 010 15.165a2.527 2.527 0 012.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 012.521-2.52 2.527 2.527 0 012.521 2.52v6.313A2.528 2.528 0 018.834 24a2.528 2.528 0 01-2.521-2.522v-6.313z" fill="#E01E5A"/><path d="M8.834 5.042a2.528 2.528 0 01-2.521-2.52A2.528 2.528 0 018.834 0a2.528 2.528 0 012.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 012.521 2.521 2.528 2.528 0 01-2.521 2.521H2.522A2.528 2.528 0 010 8.834a2.528 2.528 0 012.522-2.521h6.312z" fill="#36C5F0"/><path d="M18.956 8.834a2.528 2.528 0 012.522-2.521A2.528 2.528 0 0124 8.834a2.528 2.528 0 01-2.522 2.521h-2.522V8.834zm-1.271 0a2.528 2.528 0 01-2.521 2.521 2.528 2.528 0 01-2.521-2.521V2.522A2.528 2.528 0 0115.164 0a2.528 2.528 0 012.521 2.522v6.312z" fill="#2EB67D"/><path d="M15.164 18.956a2.528 2.528 0 012.521 2.522A2.528 2.528 0 0115.164 24a2.528 2.528 0 01-2.521-2.522v-2.522h2.521zm0-1.271a2.528 2.528 0 01-2.521-2.521 2.528 2.528 0 012.521-2.521h6.314A2.528 2.528 0 0124 15.164a2.528 2.528 0 01-2.522 2.521h-6.314z" fill="#ECB22E"/></svg></div>
              <div className={avatarCls}><svg width="12" height="16" viewBox="0 0 38 57"><path d="M19 28.5a9.5 9.5 0 119.5 9.5A9.5 9.5 0 0119 28.5z" fill="#1ABCFE"/><path d="M0 47.5A9.5 9.5 0 019.5 38H19v9.5a9.5 9.5 0 11-19 0z" fill="#0ACF83"/><path d="M19 0v19h9.5a9.5 9.5 0 000-19H19z" fill="#FF7262"/><path d="M0 9.5A9.5 9.5 0 009.5 19H19V0H9.5A9.5 9.5 0 000 9.5z" fill="#F24E1E"/><path d="M0 28.5A9.5 9.5 0 009.5 38H19V19H9.5A9.5 9.5 0 000 28.5z" fill="#A259FF"/></svg></div>
              <div className={avatarCls}><svg width="14" height="12" viewBox="0 0 76 65" fill="currentColor" className="text-black dark:text-foreground"><path d="M37.5274 0L75.0548 65H0L37.5274 0Z"/></svg></div>
            </div>
            <span className="text-sm text-gray-500 dark:text-muted-foreground">{heroCopy.trustText}</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {TRUST_BADGES.map(({ key, Icon, color }) => (
              <span key={key} className={trustBadgeCls}>
                <Icon className={`h-3 w-3 ${color}`} />
                {badges[key] || enMessages.hero.trustBadges[key]}
              </span>
            ))}
          </div>
        </motion.div>
      </motion.div>

      <div className="pointer-events-none absolute inset-0 hidden lg:block">
        {SPARKLE_DOTS.map(({ opacity, delay, cls }) => (
          <motion.div key={cls} initial={{ opacity: 0 }} animate={{ opacity }} transition={{ delay }} className={`absolute rounded-full ${cls}`} />
        ))}
      </div>

      <FloatingCard entrance={[-40, 30, -3, 0.4]} floatDelay={0} className="left-[4%] top-[12%] w-60 xl:left-[8%]">
        <div className="relative rounded-2xl bg-amber-100 p-5 shadow-lg rotate-[-3deg] dark:bg-amber-950/30">
          <span className="absolute -top-2 left-6 text-lg">📌</span>
          <p className="font-medium leading-snug text-amber-900/80 dark:text-amber-300/80" style={{ fontFamily: "'Georgia', serif" }}>
            &ldquo;Organize your prompts, track versions, and collaborate with your team effortlessly.&rdquo;
          </p>
        </div>
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.2, type: 'spring', stiffness: 400, damping: 15 }} className="absolute -bottom-3 -right-3 flex h-8 w-8 items-center justify-center rounded-full bg-green-500 text-sm text-white shadow-md">✓</motion.span>
      </FloatingCard>

      <FloatingCard entrance={[40, 30, 2, 0.55]} floatDelay={0.6} className="right-[4%] top-[10%] w-56 xl:right-[8%]">
        <div className="rounded-2xl bg-white p-5 shadow-lg rotate-[2deg] dark:bg-card">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-500 dark:bg-blue-950/30 dark:text-blue-300"><Clock className="h-4 w-4" /></span>
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-muted-foreground">Latest Version</span>
          </div>
          <p className="text-sm font-bold text-gray-900 dark:text-foreground">v2.4 — Optimized prompt</p>
          <p className="mt-1 text-xs text-gray-400 dark:text-muted-foreground">Updated 2h ago</p>
        </div>
      </FloatingCard>

      <FloatingCard entrance={[-40, -20, 2, 0.7]} floatDelay={1.2} className="bottom-[10%] left-[3%] w-64 xl:left-[6%]">
        <div className="rounded-2xl bg-white p-5 shadow-lg rotate-[2deg] dark:bg-card">
          <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-muted-foreground">Active Prompts</p>
          <div className="space-y-3">
            {ACTIVE_PROMPTS.map(({ letter, name, pct, badge, bar }) => (
              <div key={name} className="flex items-center gap-3">
                <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${badge}`}>{letter}</div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-800 dark:text-foreground">{name}</p>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-muted"><div className={`h-full rounded-full ${bar}`} /></div>
                </div>
                <span className="text-[11px] font-medium text-gray-400 dark:text-muted-foreground">{pct}</span>
              </div>
            ))}
          </div>
        </div>
      </FloatingCard>

      <FloatingCard entrance={[40, -20, -2, 0.85]} floatDelay={1.8} className="bottom-[8%] right-[3%] w-56 xl:right-[7%]">
        <div className="rounded-2xl bg-white p-5 shadow-lg rotate-[-2deg] dark:bg-card">
          <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-muted-foreground">AI Models</p>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 shadow-sm dark:bg-emerald-950/30" title="GPT"><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M22.282 9.821a5.985 5.985 0 00-.516-4.91 6.046 6.046 0 00-6.51-2.9A6.065 6.065 0 0011.708.2a6.046 6.046 0 00-5.764 4.162 5.985 5.985 0 00-4.006 2.903 6.046 6.046 0 00.749 7.091 5.985 5.985 0 00.516 4.911 6.046 6.046 0 006.51 2.9A6.065 6.065 0 0013.292 23.8a6.046 6.046 0 005.764-4.162 5.985 5.985 0 004.006-2.903 6.046 6.046 0 00-.749-7.091z" fill="#10a37f" fillOpacity="0.15" stroke="#10a37f" strokeWidth="1.2"/></svg></div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 shadow-sm dark:bg-orange-950/30" title="Claude"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="#d97706" fillOpacity="0.15" stroke="#d97706" strokeWidth="1.5"/><path d="M8 12h8M12 8v8" stroke="#d97706" strokeWidth="1.5" strokeLinecap="round"/></svg></div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 shadow-sm dark:bg-blue-950/30" title="Gemini"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2L4 7v10l8 5 8-5V7l-8-5z" fill="#4285f4" fillOpacity="0.15" stroke="#4285f4" strokeWidth="1.5" strokeLinejoin="round"/><circle cx="12" cy="12" r="3" fill="#4285f4" fillOpacity="0.3" stroke="#4285f4" strokeWidth="1"/></svg></div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-50 text-xs font-bold text-gray-400 shadow-sm dark:bg-muted dark:text-muted-foreground">+5</div>
          </div>
        </div>
      </FloatingCard>

      <FloatingCard entrance={[-30, 0, -1.5, 0.95]} floatDelay={2.2} className="left-[2%] top-[48%] w-52 xl:left-[5%]">
        <div className="rounded-2xl bg-white p-4 shadow-lg rotate-[-1.5deg] dark:bg-card">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-muted-foreground">Diff Preview</p>
          <div className="space-y-1 rounded-lg bg-gray-50 p-3 font-mono text-[11px] dark:bg-muted">
            <p className="text-red-400 line-through">- Write a blog post about AI</p>
            <p className="text-emerald-500 dark:text-emerald-300">+ Write a detailed, SEO-optimized blog post about AI trends in 2025</p>
          </div>
        </div>
      </FloatingCard>

      <FloatingCard entrance={[30, 0, 1.5, 1.0]} floatDelay={2.6} className="right-[2%] top-[52%] w-48 xl:right-[5%]">
        <div className="rounded-2xl bg-white p-4 shadow-lg rotate-[1.5deg] dark:bg-card">
          <p className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-muted-foreground">Tags</p>
          <div className="flex flex-wrap gap-1.5">
            {HERO_TAGS.map((tag) => <span key={tag.label} className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${tag.color}`}>{tag.label}</span>)}
          </div>
        </div>
      </FloatingCard>

      <CliIntroModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </section>
  );
}
