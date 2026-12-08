'use client';

import { motion } from 'framer-motion';
import { Cpu, FolderOpen, Lightbulb, Lock, RefreshCw, Users } from 'lucide-react';
import {
  CARD_BOTTOM_BAR_CLASS,
  CARD_OVERLAY_CLASS,
  GLASS_CARD_CLASS,
  GRADIENT_TITLE_CLASS,
  GRID_BG_CLASS,
  cardVariants,
  containerVariants,
  titleVariants,
} from './shared';

const BASE_FEATURES = [
  { defaultTitle: 'Smart Category Management', defaultDescription: 'Organize prompts efficiently with intuitive categories and tags for quick access.', Icon: FolderOpen },
  { defaultTitle: 'Version Control', defaultDescription: 'Track every change. Revert to previous prompt versions easily with a single click.', Icon: RefreshCw },
  { defaultTitle: 'Team Collaboration', defaultDescription: 'Share, discuss, and refine prompts with your team in a centralized workspace.', Icon: Users },
  { defaultTitle: 'AI Model Support', defaultDescription: 'Seamlessly integrate with various AI models. Use your prompts where you need them.', Icon: Cpu },
  { defaultTitle: 'Data Security', defaultDescription: 'Enterprise-level data encryption ensures your prompts and sensitive data are always protected.', Icon: Lock },
  { defaultTitle: 'Prompt Optimization', defaultDescription: 'Leverage built-in tools and suggestions to enhance the effectiveness of your prompts.', Icon: Lightbulb },
];

export function FeatureSection({ t }) {
  const sectionTitle = t?.title || 'Powerful and Simple Features';
  const sectionDescription = t?.description || 'Providing you with a one-stop prompt management solution';
  const translatedItems = Array.isArray(t?.items) ? t.items : [];

  const features = BASE_FEATURES.map((base, i) => ({
    title: translatedItems[i]?.title || base.defaultTitle,
    description: translatedItems[i]?.description || base.defaultDescription,
    Icon: base.Icon,
  }));

  return (
    <section className="relative overflow-hidden bg-slate-50/50 py-28 dark:bg-muted/50">
      <div className={GRID_BG_CLASS} />
      <div className="absolute left-0 top-0 -z-10 h-[600px] w-[600px] bg-indigo-500/8 blur-[120px]" />
      <div className="absolute bottom-0 right-0 -z-10 h-[600px] w-[600px] bg-blue-500/8 blur-[120px]" />

      <div className="relative mx-auto max-w-6xl px-6">
        <motion.div variants={containerVariants} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-100px' }} className="mx-auto mb-16 max-w-3xl text-center">
          <motion.h2 variants={titleVariants} className={GRADIENT_TITLE_CLASS}>{sectionTitle}</motion.h2>
          <motion.p variants={titleVariants} className="mt-6 text-lg leading-relaxed text-slate-600 dark:text-muted-foreground">{sectionDescription}</motion.p>
        </motion.div>

        <motion.div variants={containerVariants} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-50px' }} className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <motion.div key={feature.title} variants={cardVariants} whileHover={{ y: -8, transition: { duration: 0.3, ease: 'easeOut' } }} className={`${GLASS_CARD_CLASS} text-left`}>
              <div className={CARD_OVERLAY_CLASS} />
              <div className="relative">
                <motion.div className="mb-6 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 transition-all duration-300 group-hover:bg-indigo-600 group-hover:text-white group-hover:shadow-lg group-hover:shadow-indigo-500/25 dark:bg-indigo-950/30 dark:text-indigo-300 dark:group-hover:text-foreground" whileHover={{ scale: 1.05, rotate: 3 }} transition={{ duration: 0.2 }}>
                  <feature.Icon className="h-7 w-7 transition-transform duration-300 group-hover:scale-110" />
                </motion.div>
                <h3 className="text-xl font-bold text-slate-900 transition-colors duration-300 group-hover:text-indigo-700 dark:text-foreground dark:group-hover:text-indigo-300">{feature.title}</h3>
                <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-muted-foreground">{feature.description}</p>
              </div>
              <div className={CARD_BOTTOM_BAR_CLASS} />
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
