import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectInstallPlatform,
  getNextTheme,
  getThemeMetaColor,
  isThemeChangeMessage,
  normalizeTheme,
  THEME_MESSAGE_TYPE,
} from './theme';

test('normalizeTheme defaults safely to light and accepts dark', () => {
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme(''), 'light');
  assert.equal(normalizeTheme(null), 'light');
  assert.equal(normalizeTheme(undefined), 'light');
});

test('getNextTheme toggles between light and dark and returns matching meta color', () => {
  assert.equal(getNextTheme('light'), 'dark');
  assert.equal(getNextTheme('dark'), 'light');
  assert.equal(getThemeMetaColor('light'), '#F5F7FC');
  assert.equal(getThemeMetaColor('dark'), '#0B1120');
});

test('isThemeChangeMessage validates cross-frame theme sync payloads strictly', () => {
  assert.equal(isThemeChangeMessage({ type: THEME_MESSAGE_TYPE, theme: 'dark' }), true);
  assert.equal(isThemeChangeMessage({ type: THEME_MESSAGE_TYPE, theme: 'light' }), true);
  assert.equal(isThemeChangeMessage({ type: THEME_MESSAGE_TYPE, theme: 'blue' }), false);
  assert.equal(isThemeChangeMessage({ type: 'OTHER', theme: 'dark' }), false);
  assert.equal(isThemeChangeMessage(null), false);
});

test('detectInstallPlatform identifies iOS, Android, Windows, and generic desktop', () => {
  assert.equal(detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'ios');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'android');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)'), 'desktop');
});
