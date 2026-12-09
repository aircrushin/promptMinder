'use client';

import PromptGallery from '@/components/gallery/PromptGallery';

const CATEGORIES = [
  { id: 'portrait', label: 'Portrait' },
  { id: 'poster', label: 'Poster' },
  { id: 'illustration', label: 'Illustration' },
  { id: 'typography', label: 'Typography' },
];

const DEFAULTS = {
  badge: 'GPT Image 2 Prompt Library',
  title: 'GPT Image 2 Prompts',
  description: 'A curated GPT Image 2 prompt gallery with sample images and full prompts for quick filtering, reuse, and import.',
  featuredSample: 'Featured sample',
  fallbackAlt: 'GPT Image 2',
  fallbackTitle: 'GPT Image 2',
  importSuccessDescription: 'Prompt imported to your library',
};

export default function GptImage2Gallery({ prompts }) {
  return (
    <PromptGallery
      prompts={prompts}
      copyKey="gptImage2Page"
      categories={CATEGORIES}
      defaults={DEFAULTS}
    />
  );
}
