'use client';
import { useLanguage } from '@/contexts/LanguageContext';

export function LegalDocumentPage({ sectionKey, sections }) {
  const { t } = useLanguage();
  const doc = t?.[sectionKey];
  if (!doc) return null;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-8">{doc.title}</h1>
      <div className="space-y-6">
        {sections.map(({ key, contentKey, introKey, itemsKey }) => (
          <section key={key}>
            <h2 className="text-2xl font-semibold mb-4">{doc[`${key}Title`]}</h2>
            <p className="text-gray-700 dark:text-foreground">
              {doc[contentKey || introKey || `${key}Intro`]}
            </p>
            {itemsKey && (
              <ul className="list-disc ml-6 mt-2 text-gray-700 dark:text-foreground">
                {doc[itemsKey].map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            )}
          </section>
        ))}
        <section>
          <p className="text-gray-700 mt-8 dark:text-foreground">{doc.lastUpdated}</p>
        </section>
      </div>
    </div>
  );
}
