import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildXpLeaderboardRows,
  formatAccuracyPercent,
  resolveEntryXp,
} from './leaderboardHelpers.ts';
import type { LeaderboardEntryDto } from './sessionApi.ts';

test('resolveEntryXp uses server totalXp when present and falls back deterministically', () => {
  const withServerXp: LeaderboardEntryDto = {
    rank: 1,
    userId: 'u1',
    displayName: 'Omar',
    school: 'STEM October',
    examsCount: 1,
    averageScore: 50,
    bestScore: 50,
    totalXp: 155,
    lastExamAt: 1000,
  };
  assert.equal(resolveEntryXp(withServerXp), 155);

  const withoutServerXp: LeaderboardEntryDto = {
    ...withServerXp,
    totalXp: undefined,
  };
  assert.equal(resolveEntryXp(withoutServerXp), 105);
});

test('buildXpLeaderboardRows ranks highest XP first and marks current user', () => {
  const entries: LeaderboardEntryDto[] = [
    {
      rank: 1,
      userId: 'u-high-avg',
      displayName: 'Sara',
      school: 'STEM Maadi',
      examsCount: 1,
      averageScore: 95,
      bestScore: 95,
      totalXp: 173,
      lastExamAt: 1000,
    },
    {
      rank: 2,
      userId: 'u-high-xp',
      displayName: 'Omar',
      school: 'STEM October',
      examsCount: 4,
      averageScore: 80,
      bestScore: 90,
      totalXp: 600,
      lastExamAt: 2000,
    },
  ];

  const rows = buildXpLeaderboardRows(entries, 'u-high-xp');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].userId, 'u-high-xp');
  assert.equal(rows[0].xpRank, 1);
  assert.equal(rows[0].isCurrentUser, true);
  assert.equal(rows[0].resolvedXp, 600);
  assert.equal(rows[1].userId, 'u-high-avg');
  assert.equal(rows[1].xpRank, 2);
  assert.equal(rows[1].isCurrentUser, false);
});

test('buildXpLeaderboardRows provides a real 0-XP starter row on empty overall board only', () => {
  const overall = buildXpLeaderboardRows([], 'u1', {
    subjectFilter: 'all',
    fallbackCurrentStudent: { userId: 'u1', displayName: 'New Student', school: 'STEM' },
  });
  assert.equal(overall.length, 1);
  assert.equal(overall[0].xpRank, 1);
  assert.equal(overall[0].examsCount, 0);
  assert.equal(overall[0].averageScore, 0);
  assert.equal(overall[0].resolvedXp, 0);
  assert.equal(overall[0].isStarterRow, true);
  assert.equal(overall[0].isCurrentUser, true);

  const filtered = buildXpLeaderboardRows([], 'u1', {
    subjectFilter: 'Physics',
    fallbackCurrentStudent: { userId: 'u1', displayName: 'New Student' },
  });
  assert.equal(filtered.length, 0);
});

test('formatAccuracyPercent rounds safely between 0% and 100%', () => {
  assert.equal(formatAccuracyPercent(50), '50%');
  assert.equal(formatAccuracyPercent(87.6), '88%');
  assert.equal(formatAccuracyPercent(0), '0%');
  assert.equal(formatAccuracyPercent(-5), '0%');
  assert.equal(formatAccuracyPercent(120), '100%');
});
