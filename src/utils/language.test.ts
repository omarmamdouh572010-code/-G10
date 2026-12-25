import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDirectionForLanguage,
  getNextLanguage,
  isLanguageChangeMessage,
  LANGUAGE_MESSAGE_TYPE,
  normalizeLanguage,
  pickCopy,
} from './language';

test('normalizeLanguage defaults to English (en) and accepts Arabic (ar)', () => {
  assert.equal(normalizeLanguage(null), 'en');
  assert.equal(normalizeLanguage(undefined), 'en');
  assert.equal(normalizeLanguage('fr'), 'en');
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(normalizeLanguage('ar'), 'ar');
});

test('getNextLanguage and getDirectionForLanguage toggle LTR and RTL cleanly', () => {
  assert.equal(getNextLanguage('en'), 'ar');
  assert.equal(getNextLanguage('ar'), 'en');
  assert.equal(getDirectionForLanguage('en'), 'ltr');
  assert.equal(getDirectionForLanguage('ar'), 'rtl');
});

test('isLanguageChangeMessage validates cross-frame sync payloads strictly', () => {
  assert.equal(isLanguageChangeMessage({ type: LANGUAGE_MESSAGE_TYPE, lang: 'en' }), true);
  assert.equal(isLanguageChangeMessage({ type: LANGUAGE_MESSAGE_TYPE, lang: 'ar' }), true);
  assert.equal(isLanguageChangeMessage({ type: LANGUAGE_MESSAGE_TYPE, lang: 'de' }), false);
  assert.equal(isLanguageChangeMessage({ type: 'OTHER', lang: 'en' }), false);
  assert.equal(isLanguageChangeMessage(null), false);
});

test('pickCopy returns English copy by default and Arabic copy when lang is ar', () => {
  assert.equal(pickCopy('en', 'Generate Practice Questions', 'توليد أسئلة تدريبية'), 'Generate Practice Questions');
  assert.equal(pickCopy('ar', 'Generate Practice Questions', 'توليد أسئلة تدريبية'), 'توليد أسئلة تدريبية');
});
