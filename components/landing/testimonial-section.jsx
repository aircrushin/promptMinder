'use client';

import { motion } from 'framer-motion';
import Image from 'next/image';
import { MessageCircle } from 'lucide-react';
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

const AVATARS = [
  'https://api.dicebear.com/7.x/bottts/svg?seed=123',
  'https://api.dicebear.com/7.x/pixel-art/svg?seed=456',
  'https://api.dicebear.com/7.x/fun-emoji/svg?seed=789',
];

const FALLBACK = {
  title: 'Loved by Millions of Users',
  items: [
    { content: 'This is a very simple way to iterate and manage prompts.', author: 'IndieAI', title: 'AI Indie Developer' },
    { content: 'Prompt Minder is really great, simple but not simplistic.', author: 'Xiao Rui', title: 'Prompt Engineer' },
    { content: 'Prompt Minder creates a great debugging environment.', author: 'aircrushin', title: 'AI Enthusiast' },
  ],
};

export function TestimonialSection({ t }) {
  const translations = t || FALLBACK;
  const testimonials = translations.items.map((item, i) => ({ ...item, avatar: AVATARS[i % 3] }));

  return (
    <section className="relative overflow-hidden bg-slate-50/50 py-28 dark:bg-muted/50">
      <div className={GRID_BG_CLASS} />
      <div className="absolute left-1/4 top-0 -z-10 h-[400px] w-[400px] bg-indigo-500/10 blur-[100px]" />
      <div className="absolute right-1/4 bottom-0 -z-10 h-[400px] w-[400px] bg-purple-500/10 blur-[100px]" />

      <div className="relative mx-auto max-w-6xl px-6">
        <motion.div variants={containerVariants} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-100px' }} className="mx-auto mb-16 max-w-3xl text-center">
          <motion.h2 variants={titleVariants} className={GRADIENT_TITLE_CLASS}>{translations.title}</motion.h2>
        </motion.div>

        <motion.div variants={containerVariants} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-50px' }} className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {testimonials.map((testimonial, index) => (
            <motion.div key={`${testimonial.author}-${index}`} variants={cardVariants} whileHover={{ y: -8, transition: { duration: 0.3, ease: 'easeOut' } }} className={`${GLASS_CARD_CLASS} justify-between`}>
              <div className={CARD_OVERLAY_CLASS} />
              <div className="relative">
                <MessageCircle className="mb-4 h-8 w-8 text-indigo-200 transition-colors duration-300 group-hover:text-indigo-300" />
                <p className="text-lg leading-relaxed text-slate-700 font-medium dark:text-foreground">&ldquo;{testimonial.content}&rdquo;</p>
              </div>
              <div className="relative mt-8 flex items-center gap-4">
                <motion.div whileHover={{ scale: 1.05 }} transition={{ duration: 0.2 }} className="relative h-12 w-12 overflow-hidden rounded-full border-2 border-white bg-indigo-50 shadow-md dark:border-border dark:bg-indigo-950/30">
                  <Image src={testimonial.avatar} alt={testimonial.author} fill sizes="48px" className="object-cover transition-transform duration-300 group-hover:scale-110" />
                </motion.div>
                <div>
                  <p className="text-sm font-bold text-slate-900 transition-colors duration-300 group-hover:text-indigo-700 dark:text-foreground dark:group-hover:text-indigo-300">{testimonial.author}</p>
                  <p className="text-xs font-medium uppercase tracking-wide text-indigo-600/80 dark:text-indigo-300/80">{testimonial.title}</p>
                </div>
              </div>
              <div className={CARD_BOTTOM_BAR_CLASS} />
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
