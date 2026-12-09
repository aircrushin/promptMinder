'use client';

import PromptGallery from '@/components/gallery/PromptGallery';

const PHOTO_BASE = 'https://images.unsplash.com/photo-';
const PHOTO_PARAMS = '?w=800&q=80&auto=format&fit=crop';
const photo = (id) => `${PHOTO_BASE}${id}${PHOTO_PARAMS}`;

const CATEGORY_IMAGES = {
  pop: photo('1514525253161-7a46d19cd819'),
  'rnb-soul': photo('1493225457124-a3eb161ffa5f'),
  rock: photo('1498038432885-c6f3f1b912ee'),
  electronic: photo('1598488035139-bdbb2231ce04'),
  jazz: photo('1415201364774-f6f0bb35f28f'),
  classical: photo('1520523839897-bd0b52f945a0'),
  world: photo('1516450360452-9312f5e86fc7'),
  'hip-hop': photo('1571330735066-03aaa9429d89'),
  'folk-country': photo('1510915361894-db8b60106cb1'),
  'funk-disco-gospel': photo('1545128485-c35305c4cfb2'),
  'reggae-ska': photo('1506157786151-b8491531f063'),
  'chinese-singers': photo('1528360983277-13d401cdc186'),
};

const FALLBACK_IMAGE = photo('1511379938547-c1f69419868d');

const CATEGORIES = [
  { id: 'pop', label: 'Pop' },
  { id: 'rnb-soul', key: 'rnbSoul', label: 'R&B / Soul' },
  { id: 'rock', label: 'Rock' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'classical', label: 'Classical' },
  { id: 'world', label: 'World Music' },
  { id: 'hip-hop', key: 'hipHop', label: 'Hip-Hop' },
  { id: 'folk-country', key: 'folkCountry', label: 'Folk & Country' },
  { id: 'funk-disco-gospel', key: 'funkDiscoGospel', label: 'Funk / Disco / Gospel' },
  { id: 'reggae-ska', key: 'reggaeSka', label: 'Reggae / Ska' },
  { id: 'chinese-singers', key: 'chineseSingers', label: 'Chinese Singers' },
];

const DEFAULTS = {
  badge: 'Suno Prompt Library',
  title: 'Suno Music Prompt Templates',
  description: 'Filter, copy, and import Suno style prompt templates extracted from the article into your prompt library.',
  featuredSample: 'Featured prompt',
  fallbackAlt: 'Suno prompt',
  fallbackTitle: 'Suno',
  importSuccessDescription: 'Prompt imported to your prompt library',
};

function getPromptImageSrc(prompt) {
  if (prompt?.image && typeof prompt.image === 'string' && /^https?:\/\//.test(prompt.image)) {
    return prompt.image;
  }
  return CATEGORY_IMAGES[prompt?.category] || FALLBACK_IMAGE;
}

export default function SunoGallery({ prompts }) {
  return (
    <PromptGallery
      prompts={prompts}
      copyKey="sunoPage"
      categories={CATEGORIES}
      defaults={DEFAULTS}
      getImageSrc={getPromptImageSrc}
    />
  );
}
