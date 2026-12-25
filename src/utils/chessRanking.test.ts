import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHESS_STEM_TIERS,
  QUIZ_HIGH_ACCURACY_ELO_BONUS,
  calculateAnswerReward,
  calculateQuizCompletionReward,
  detectRankPromotion,
  getChessRankForElo,
  getEloProgressSummary,
} from './chessRanking';

test('CHESS_STEM_TIERS defines all 7 exact tiers with contiguous Elo thresholds', () => {
  assert.equal(CHESS_STEM_TIERS.length, 7);
  assert.equal(getChessRankForElo(0).titleEn, 'Lab Pawn');
  assert.equal(getChessRankForElo(299).titleEn, 'Lab Pawn');
  assert.equal(getChessRankForElo(300).titleEn, 'Vector Knight');
  assert.equal(getChessRankForElo(599).titleEn, 'Vector Knight');
  assert.equal(getChessRankForElo(600).titleEn, 'Quantum Bishop');
  assert.equal(getChessRankForElo(999).titleEn, 'Quantum Bishop');
  assert.equal(getChessRankForElo(1000).titleEn, 'Circuit Rook');
  assert.equal(getChessRankForElo(1499).titleEn, 'Circuit Rook');
  assert.equal(getChessRankForElo(1500).titleEn, 'Capstone Queen');
  assert.equal(getChessRankForElo(2199).titleEn, 'Capstone Queen');
  assert.equal(getChessRankForElo(2200).titleEn, 'Grandmaster of LOs');
  assert.equal(getChessRankForElo(2999).titleEn, 'Grandmaster of LOs');
  assert.equal(getChessRankForElo(3000).titleEn, 'STEMate Grandmaster');
  assert.equal(getChessRankForElo(9999).titleEn, 'STEMate Grandmaster');
  // Negative or NaN Elo clamps safely to Lab Pawn
  assert.equal(getChessRankForElo(-50).titleEn, 'Lab Pawn');
  assert.equal(getChessRankForElo(Number.NaN).titleEn, 'Lab Pawn');
});

test('calculateAnswerReward awards +10 Easy, +20 Medium, +35 Hard XP and 0 for wrong answers', () => {
  assert.deepEqual(calculateAnswerReward('Easy', true), { xpDelta: 10, eloDelta: 10 });
  assert.deepEqual(calculateAnswerReward('Medium', true), { xpDelta: 20, eloDelta: 20 });
  assert.deepEqual(calculateAnswerReward('Hard', true), { xpDelta: 35, eloDelta: 35 });
  assert.deepEqual(calculateAnswerReward('Hard', false), { xpDelta: 0, eloDelta: 0 });
});

test('calculateQuizCompletionReward awards +25 Elo bonus at >= 80% accuracy', () => {
  const high = calculateQuizCompletionReward({
    correctCount: 4,
    totalQuestions: 5,
    difficulty: 'Medium',
    includePerQuestionXp: true,
  });
  assert.equal(high.accuracyPercent, 80);
  assert.equal(high.highAccuracyBonusApplied, true);
  assert.equal(high.xpDelta, 80);
  assert.equal(high.eloDelta, 80 + QUIZ_HIGH_ACCURACY_ELO_BONUS);

  const bonusOnly = calculateQuizCompletionReward({
    correctCount: 5,
    totalQuestions: 5,
    difficulty: 'Hard',
    includePerQuestionXp: false,
  });
  assert.equal(bonusOnly.highAccuracyBonusApplied, true);
  assert.equal(bonusOnly.xpDelta, 0);
  assert.equal(bonusOnly.eloDelta, 25);

  const below = calculateQuizCompletionReward({
    correctCount: 3,
    totalQuestions: 5,
    difficulty: 'Medium',
    includePerQuestionXp: true,
  });
  assert.equal(below.accuracyPercent, 60);
  assert.equal(below.highAccuracyBonusApplied, false);
  assert.equal(below.eloDelta, 60);
});

test('detectRankPromotion fires only when crossing into a higher Chess × STEM tier', () => {
  const noPromo = detectRankPromotion(120, 290);
  assert.equal(noPromo.promoted, false);
  assert.equal(noPromo.fromTier.id, 'lab_pawn');
  assert.equal(noPromo.toTier.id, 'lab_pawn');

  const promo = detectRankPromotion(285, 310);
  assert.equal(promo.promoted, true);
  assert.equal(promo.fromTier.titleEn, 'Lab Pawn');
  assert.equal(promo.toTier.titleEn, 'Vector Knight');
});

test('getEloProgressSummary calculates exact points remaining and max-tier saturation', () => {
  const mid = getEloProgressSummary(450);
  assert.equal(mid.currentTier.titleEn, 'Vector Knight');
  assert.equal(mid.nextTier?.titleEn, 'Quantum Bishop');
  assert.equal(mid.pointsToNextPromotion, 150);
  assert.equal(mid.progressPercent, 50);
  assert.equal(mid.isMaxTier, false);

  const gm = getEloProgressSummary(3400);
  assert.equal(gm.currentTier.titleEn, 'STEMate Grandmaster');
  assert.equal(gm.nextTier, null);
  assert.equal(gm.pointsToNextPromotion, 0);
  assert.equal(gm.progressPercent, 100);
  assert.equal(gm.isMaxTier, true);
});
