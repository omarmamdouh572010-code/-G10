import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DB_LIMITS,
  sanitizeBookmarkedQuestion,
  sanitizeDocId,
  sanitizePublicLeaderboardEntry,
  sanitizeQuizAttempt,
  sanitizeSubjectProgress,
  sanitizeUserProfile,
} from './dbValidation';

test('sanitizeUserProfile clamps negative XP/Elo/Streak, normalizes grade & rankTitle, and blocks javascript: photoURL', () => {
  const clean = sanitizeUserProfile('user_123', {
    displayName: '  Omar Mamdouh  ',
    email: 'omar@stem.edu.eg',
    photoURL: 'javascript:alert(1)',
    xp: -500,
    eloRating: -100,
    streak: -5,
    language: 'ar',
  });

  assert.equal(clean.uid, 'user_123');
  assert.equal(clean.displayName, 'Omar Mamdouh');
  assert.equal(clean.grade, 'G10');
  assert.equal(clean.photoURL, '');
  assert.equal(clean.xp, 0);
  assert.equal(clean.eloRating, 0);
  assert.equal(clean.streak, 0);
  assert.equal(clean.rankTitle, 'Lab Pawn');
  assert.equal(clean.language, 'ar');
});

test('sanitizePublicLeaderboardEntry NEVER leaks email or unknown shadow fields', () => {
  const pub = sanitizePublicLeaderboardEntry('uid_99', {
    displayName: 'Salma Hassan',
    email: 'secret@stem.edu.eg',
    isAdmin: true,
    eloRating: 1620,
    xp: 1800,
    streak: 9,
    averageScore: 93.456,
  } as Record<string, unknown>);

  assert.equal('email' in pub, false);
  assert.equal('isAdmin' in pub, false);
  assert.equal(pub.rankTitle, 'Capstone Queen');
  assert.equal(pub.eloRating, 1620);
  assert.equal(pub.averageScore, 93.5);
  assert.equal(pub.streak, 9);
});

test('sanitizeSubjectProgress enforces correctSolved <= totalSolved and bounds completedLOs', () => {
  const manyLOs = Array.from({ length: 200 }, (_, i) => `PH.1.${String(i).padStart(2, '0')}`);
  const prog = sanitizeSubjectProgress('uid_1', 'physics', {
    completedLOs: manyLOs,
    totalSolved: 10,
    correctSolved: 50,
  });

  assert.equal(prog.completedLOs.length, DB_LIMITS.maxCompletedLOs);
  assert.equal(prog.correctSolved, 10);
  assert.equal(prog.accuracyRate, 100);
});

test('sanitizeQuizAttempt handles null/malformed payloads safely without crashing', () => {
  const attempt = sanitizeQuizAttempt('uid_1', 'bad/id with spaces', {
    subject: 'Chemistry',
    score: 99,
    totalQuestions: 5,
    xpEarned: -10,
    eloEarned: 45,
    answers: [{ questionId: 'q1', selectedIndex: 1, correctIndex: 1, isCorrect: true }],
  });

  assert.equal(attempt.id, 'bad_id_with_spaces');
  assert.equal(attempt.score, 5);
  assert.equal(attempt.accuracyPercent, 100);
  assert.equal(attempt.xpEarned, 0);
  assert.equal(attempt.eloEarned, 45);
});

test('sanitizeBookmarkedQuestion strips correct_index from distractor_analysis and enforces 4 options', () => {
  const bm = sanitizeBookmarkedQuestion('uid_1', 'bm_1', {
    subject: 'Biology',
    lo_code: 'BI.1.02',
    difficulty: 'Hard',
    question: 'Which organelle synthesizes ATP?',
    options: ['Nucleus', 'Mitochondria', 'Ribosome', 'Golgi'],
    correct_index: 1,
    explanation: 'Mitochondria perform oxidative phosphorylation.',
    distractor_analysis: {
      '0': 'Stores DNA',
      '1': 'Should be stripped because index 1 is correct',
      '2': 'Synthesizes proteins',
    },
  });

  assert.equal(bm.correct_index, 1);
  assert.equal(bm.distractor_analysis['1'], undefined);
  assert.equal(bm.distractor_analysis['0'], 'Stores DNA');
  assert.equal(bm.options.length, 4);
  assert.equal(sanitizeDocId('valid-id_123'), 'valid-id_123');
});
