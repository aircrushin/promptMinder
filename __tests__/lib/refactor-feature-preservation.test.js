import { validateVariableValue } from '@/lib/promptVariables.js';
import en from '@/messages/en.json';
import zh from '@/messages/zh.json';

describe('Refactor feature preservation', () => {
  test.each([
    ['name', '', 'text'],
    ['email', 'not-an-email', 'email'],
    ['website', 'not-a-url', 'url'],
    ['age', 'abc', 'number'],
  ])('rejects invalid %s values', (name, value, type) => {
    expect(validateVariableValue(name, value, type).isValid).toBe(false);
  });

  test.each([
    ['name', 'Ada', 'text'],
    ['email', 'ada@example.com', 'email'],
    ['website', 'https://example.com', 'url'],
    ['age', '0', 'number'],
  ])('accepts valid %s values', (name, value, type) => {
    expect(validateVariableValue(name, value, type).isValid).toBe(true);
  });

  test.each([['en', en], ['zh', zh]])('%s legal pages retain headings and introductory text', (_locale, messages) => {
    const documents = [
      [messages.privacyPolicy, ['introduction', 'collection', 'usage', 'sharing', 'security', 'cookies', 'rights', 'updates', 'contact'], ['introduction', 'updates']],
      [messages.termsOfService, ['acceptance', 'serviceDescription', 'userResponsibilities', 'intellectualProperty', 'serviceChanges', 'disclaimer', 'disputeResolution', 'termsModification', 'contact'], ['acceptance', 'termsModification']],
    ];
    for (const [doc, sections, contentSections] of documents) {
      for (const key of sections) {
        expect(doc[key + 'Title']).toEqual(expect.any(String));
        expect(doc[key + 'Title'].trim()).not.toBe('');
        const body = doc[key + (contentSections.includes(key) ? 'Content' : 'Intro')];
        expect(body).toEqual(expect.any(String));
        expect(body.trim()).not.toBe('');
      }
    }
  });
});
