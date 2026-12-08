'use client';

import { motion } from 'framer-motion';

const EASE = [0.25, 0.4, 0.25, 1];

export const makeContainerVariants = (staggerChildren = 0.1, delayChildren = 0.1) => ({
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren, delayChildren } },
});

export const makeFadeUpVariants = (y = 20, duration = 0.6) => ({
  hidden: { opacity: 0, y },
  visible: { opacity: 1, y: 0, transition: { duration, ease: EASE } },
});

export const containerVariants = makeContainerVariants(0.1, 0.1);
export const titleVariants = makeFadeUpVariants(20, 0.6);
export const cardVariants = makeFadeUpVariants(40, 0.6);
export const itemVariants = makeFadeUpVariants(30, 0.6);

export const GRID_BG_CLASS =
  'absolute inset-0 bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] bg-[size:32px_32px]';

export const GRADIENT_TITLE_CLASS =
  'text-4xl font-extrabold leading-tight text-slate-900 sm:text-5xl bg-gradient-to-br from-slate-900 via-indigo-900 to-slate-900 bg-clip-text text-transparent dark:text-foreground dark:bg-none';

export const GLASS_CARD_CLASS =
  'group relative flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200/60 bg-white/70 p-8 shadow-lg shadow-indigo-500/5 backdrop-blur-xl transition-all duration-300 hover:border-indigo-200/80 hover:bg-white/90 hover:shadow-2xl hover:shadow-indigo-500/15 dark:border-border/60 dark:bg-card/70 dark:hover:border-indigo-800/80 dark:hover:bg-card/90';

export const CARD_OVERLAY_CLASS =
  'absolute inset-0 bg-gradient-to-br from-indigo-50/0 via-indigo-50/0 to-indigo-100/30 opacity-0 transition-opacity duration-300 group-hover:opacity-100 dark:from-indigo-950/0 dark:via-indigo-950/0 dark:to-indigo-950/30';

export const CARD_BOTTOM_BAR_CLASS =
  'absolute bottom-0 left-0 h-1 w-0 bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-300 group-hover:w-full';
