import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRankedLeaderboard,
  calculateAverageScore,
  calculateExamScoresXp,
  validateExamAttemptInput,
} from './leaderboard';

test('calculateAverageScore computes mean rounded to 1 decimal place', () => {
  assert.equal(calculateAverageScore([]), 0);
  assert.equal(calculateAverageScore([90]), 90);
  assert.equal(calculateAverageScore([80, 90, 100]), 90);
  assert.equal(calculateAverageScore([95, 88, 92]), 91.7);
});

test('calculateExamScoresXp computes deterministic XP across attempts', () => {
  assert.equal(calculateExamScoresXp([]), 0);
  assert.equal(calculateExamScoresXp([50]), 105);
  assert.equal(calculateExamScoresXp([100, 80]), 330);
});

test('buildRankedLeaderboard sorts strictly from highest to lowest by average exam score and computes totalXp', () => {
  const ranked = buildRankedLeaderboard([
    { userId: 'u1', displayName: 'سيف', school: 'STEM El-Arish', scores: [70, 80], lastExamAt: 1000 },
    { userId: 'u2', displayName: 'عمر', school: 'STEM El-Arish', scores: [96, 94, 98], lastExamAt: 2000 },
    { userId: 'u3', displayName: 'أحمد', school: 'STEM October', scores: [85, 95], lastExamAt: 1500 },
    { userId: 'u4', displayName: 'ندى', school: 'STEM Maadi', scores: [90, 90, 90], lastExamAt: 1800 },
    { userId: 'u5', displayName: 'خالي', school: '', scores: [], lastExamAt: 0 },
  ]);

  // Empty-score student is excluded
  assert.equal(ranked.length, 4);

  // Strict descending order by averageScore
  assert.equal(ranked[0].userId, 'u2');
  assert.equal(ranked[0].averageScore, 96);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].totalXp, calculateExamScoresXp([96, 94, 98]));

  // Tie on averageScore (90): u4 has 3 exams vs u3 has 2 exams -> u4 ranks higher
  assert.equal(ranked[1].userId, 'u4');
  assert.equal(ranked[1].averageScore, 90);
  assert.equal(ranked[1].rank, 2);

  assert.equal(ranked[2].userId, 'u3');
  assert.equal(ranked[2].averageScore, 90);
  assert.equal(ranked[2].rank, 3);

  assert.equal(ranked[3].userId, 'u1');
  assert.equal(ranked[3].averageScore, 75);
  assert.equal(ranked[3].rank, 4);
});

test('validateExamAttemptInput rejects out-of-range scores and empty subjects', () => {
  assert.ok(validateExamAttemptInput({ subject: '', scorePercent: 85 }).subject);
  assert.ok(validateExamAttemptInput({ subject: 'Physics', scorePercent: -5 }).scorePercent);
  assert.ok(validateExamAttemptInput({ subject: 'Physics', scorePercent: 105 }).scorePercent);
  assert.ok(validateExamAttemptInput({ subject: 'Physics', scorePercent: Number.NaN }).scorePercent);

  const valid = validateExamAttemptInput({ subject: 'Mathematics', scorePercent: 92.5, examLabel: 'Stage 1' });
  assert.equal(Object.keys(valid).length, 0);
});
