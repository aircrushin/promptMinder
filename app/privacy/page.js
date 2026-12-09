'use client';
import { LegalDocumentPage } from '@/components/legal/LegalDocumentPage';

const SECTIONS = [
  { key: 'introduction', contentKey: 'introductionContent' },
  { key: 'collection', itemsKey: 'collectionItems' },
  { key: 'usage', itemsKey: 'usageItems' },
  { key: 'sharing', itemsKey: 'sharingItems' },
  { key: 'security', itemsKey: 'securityItems' },
  { key: 'cookies', itemsKey: 'cookiesItems' },
  { key: 'rights', itemsKey: 'rightsItems' },
  { key: 'updates', contentKey: 'updatesContent' },
  { key: 'contact', itemsKey: 'contactItems' },
];

export default function PrivacyPolicy() {
  return <LegalDocumentPage sectionKey="privacyPolicy" sections={SECTIONS} />;
}
