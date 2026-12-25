import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARTUP_SPLASH_MS,
  WELCOME_SPLASH_MS,
  extractFirstName,
  getSlideOffset,
  shouldBypassLandingForUrl,
} from './motion';

test('splash screen durations stay fast within 0.8s–1.2s target window', () => {
  assert.ok(STARTUP_SPLASH_MS >= 600 && STARTUP_SPLASH_MS <= 1200);
  assert.ok(WELCOME_SPLASH_MS >= 600 && WELCOME_SPLASH_MS <= 1200);
});

test('getSlideOffset mirrors horizontal direction cleanly for LTR and RTL', () => {
  assert.equal(getSlideOffset(1, false, 24), 24);
  assert.equal(getSlideOffset(-1, false, 24), -24);
  assert.equal(getSlideOffset(1, true, 24), -24);
  assert.equal(getSlideOffset(-1, true, 24), 24);
});

test('extractFirstName returns first token from display name or clean fallback from email', () => {
  assert.equal(extractFirstName('Omar Mamdouh', 'omar@stem.edu.eg'), 'Omar');
  assert.equal(extractFirstName('  عمر ممدوح  ', 'omar@stem.edu.eg'), 'عمر');
  assert.equal(extractFirstName('', 'salma.hassan@stem.edu.eg'), 'Salma');
  assert.equal(extractFirstName('', ''), '');
});

test('shouldBypassLandingForUrl bypasses landing for auth deep links and autostart', () => {
  assert.equal(shouldBypassLandingForUrl(''), false);
  assert.equal(shouldBypassLandingForUrl('?foo=bar'), false);
  assert.equal(shouldBypassLandingForUrl('?verify_email=abc123'), true);
  assert.equal(shouldBypassLandingForUrl('?mode=resetPassword&oobCode=xyz'), true);
  assert.equal(shouldBypassLandingForUrl('?mode=resetPassword'), false);
  assert.equal(shouldBypassLandingForUrl('?autostart=1'), true);
  assert.equal(shouldBypassLandingForUrl('?auth=signup'), true);
});
