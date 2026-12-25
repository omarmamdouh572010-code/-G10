import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR_GRADIENTS,
  PERFORMANCE_TITLES,
  calculateProfileXpAndLevel,
  getAvatarGradientById,
  isSafeAvatarDataUrl,
  resolvePerformanceTitles,
  sanitizeUsername,
  validateAvatarFile,
} from './profileGamification';

test('AVATAR_GRADIENTS provides 8 unique swatches matching the profile palette', () => {
  assert.equal(AVATAR_GRADIENTS.length, 8);
  const ids = new Set(AVATAR_GRADIENTS.map((g) => g.id));
  assert.equal(ids.size, 8);
  assert.equal(getAvatarGradientById('emerald').id, 'emerald');
  assert.equal(getAvatarGradientById('unknown').id, 'violet');
});

test('validateAvatarFile enforces safe image MIME types and 5 MB limit', () => {
  assert.equal(validateAvatarFile({ type: 'image/png', size: 1024 * 200 }), null);
  assert.equal(validateAvatarFile({ type: 'image/jpeg', size: 1024 * 1024 }), null);
  assert.equal(validateAvatarFile({ type: 'image/webp', size: 50_000 }), null);
  assert.ok(validateAvatarFile({ type: 'image/svg+xml', size: 2048 }));
  assert.ok(validateAvatarFile({ type: 'application/pdf', size: 2048 }));
  assert.ok(validateAvatarFile({ type: 'image/png', size: 6 * 1024 * 1024 }));
  assert.ok(validateAvatarFile({ type: 'image/png', size: 0 }));
});

test('isSafeAvatarDataUrl accepts valid base64 raster images and rejects unsafe payloads', () => {
  const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal(isSafeAvatarDataUrl(samplePng), true);
  assert.equal(isSafeAvatarDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false);
  assert.equal(isSafeAvatarDataUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAvatarDataUrl('https://evil.example/avatar.png'), false);
  assert.equal(isSafeAvatarDataUrl(null), false);
});

test('sanitizeUsername normalizes handles cleanly and falls back to email or stem_student', () => {
  assert.equal(sanitizeUsername('@STEM_Hero 2026!'), 'stem_hero_2026');
  assert.equal(sanitizeUsername('   ', 'omar.mamdouh@stem.edu.eg'), 'omar.mamdouh');
  assert.equal(sanitizeUsername('!!!', ''), 'stem_student');
});

test('calculateProfileXpAndLevel starts at 0 XP Level 1 and scales across activity sources', () => {
  const empty = calculateProfileXpAndLevel({
    examScoresPercent: [],
    completedNotesCount: 0,
    progressSnapshot: null,
  });
  assert.equal(empty.xp, 0);
  assert.equal(empty.level, 1);

  const active = calculateProfileXpAndLevel({
    examScoresPercent: [100, 80], // (30+150) + (30+120) = 330
    completedNotesCount: 2, // 50
    progressSnapshot: {
      checklistDeadline: '2027-01-01',
      completedLOs: ['PH.1.01', 'PH.1.02', 'CH.1.01'], // 120
      practicedLOs: ['PH.1.01', 'BI.1.01'], // 30
      writtenSubjectsViewed: ['physics'], // 20
      videoSubjectsViewed: ['chemistry'], // 20
      bestScoresBySubject: { physics: 100 },
    },
  });
  // Total = 330 + 50 + 120 + 30 + 40 = 570 XP => Level 3 (floor(570/250)+1)
  assert.equal(active.xp, 570);
  assert.equal(active.level, 3);
  assert.equal(active.xpInCurrentLevel, 70);
});

test('resolvePerformanceTitles enforces XP thresholds and falls back to STEM Explorer when locked', () => {
  assert.equal(PERFORMANCE_TITLES.length, 4);

  const starter = resolvePerformanceTitles(0, 'lo_master');
  assert.equal(starter[0].id, 'stem_explorer');
  assert.equal(starter[0].unlocked, true);
  assert.equal(starter[0].equipped, true);
  assert.equal(starter[1].unlocked, false);
  assert.equal(starter[1].remainingXp, 500);
  assert.equal(starter[2].unlocked, false);
  assert.equal(starter[3].unlocked, false);

  const unlockedArchitect = resolvePerformanceTitles(620, 'concept_architect');
  assert.equal(unlockedArchitect[0].equipped, false);
  assert.equal(unlockedArchitect[1].unlocked, true);
  assert.equal(unlockedArchitect[1].equipped, true);
  assert.equal(unlockedArchitect[2].remainingXp, 580);

  const legend = resolvePerformanceTitles(2600, 'stem_legend');
  assert.equal(legend.every((t) => t.unlocked), true);
  assert.equal(legend[3].equipped, true);
});
