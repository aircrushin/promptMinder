'use client';
import { LegalDocumentPage } from '@/components/legal/LegalDocumentPage';

const SECTIONS = [
  { key: 'acceptance', contentKey: 'acceptanceContent' },
  { key: 'serviceDescription', itemsKey: 'serviceDescriptionItems' },
  { key: 'userResponsibilities', itemsKey: 'userResponsibilitiesItems' },
  { key: 'intellectualProperty', itemsKey: 'intellectualPropertyItems' },
  { key: 'serviceChanges', itemsKey: 'serviceChangesItems' },
  { key: 'disclaimer', itemsKey: 'disclaimerItems' },
  { key: 'disputeResolution', itemsKey: 'disputeResolutionItems' },
  { key: 'termsModification', contentKey: 'termsModificationContent' },
  { key: 'contact', itemsKey: 'contactItems' },
];

export default function TermsOfService() {
  return <LegalDocumentPage sectionKey="termsOfService" sections={SECTIONS} />;
}
