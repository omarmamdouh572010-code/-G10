import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthStore, AuthStoreError, MAX_TWO_FACTOR_ATTEMPTS } from './authStore';

test('signUp requires email verification, rejects disposable emails, and enforces mandatory 2FA PIN login', async () => {
  const store = new AuthStore(':memory:');
  try {
    // Reject disposable email on server
    await assert.rejects(
      () =>
        store.signUp({
          displayName: 'طالب تجريبي',
          email: 'temp@mailinator.com',
          password: 'StemPassword@2026',
          securityPin: '482915',
        }),
      (err: unknown) => err instanceof AuthStoreError && err.code === 'INVALID_EMAIL',
    );

    // Reject weak password missing special char on server
    await assert.rejects(
      () =>
        store.signUp({
          displayName: 'عمر ممدوح',
          email: 'omar@stem.edu.eg',
          password: 'StemPassword2026',
          securityPin: '482915',
        }),
      (err: unknown) => err instanceof AuthStoreError && err.code === 'WEAK_PASSWORD',
    );

    // Valid signup returns pending email verification token (no session yet)
    const created = await store.signUp({
      displayName: 'عمر ممدوح',
      email: 'Omar@Stem.edu.eg',
      school: 'STEM El-Arish',
      password: 'StemPassword@2026',
      securityPin: '482915',
    });

    assert.equal(created.requiresEmailVerification, true);
    assert.equal(created.email, 'omar@stem.edu.eg');
    assert.ok(created.verificationToken.length >= 32);

    // Login before email verification must be blocked with 403 EMAIL_NOT_VERIFIED
    await assert.rejects(
      () => store.login({ email: 'omar@stem.edu.eg', password: 'StemPassword@2026' }),
      (err: unknown) => err instanceof AuthStoreError && err.status === 403 && err.code === 'EMAIL_NOT_VERIFIED',
    );

    // Verify email using direct verification token
    const verified = store.verifyEmail(created.verificationToken);
    assert.equal(verified.verified, true);
    assert.equal(verified.email, 'omar@stem.edu.eg');

    // Step 1 Login succeeds and issues a 2FA challenge (no session yet)
    const challenge = await store.login({ email: 'OMAR@stem.edu.eg', password: 'StemPassword@2026' });
    assert.equal(challenge.requiresTwoFactor, true);
    assert.equal(challenge.mode, 'verify');
    assert.equal(challenge.maxAttempts, MAX_TWO_FACTOR_ATTEMPTS);
    assert.equal(challenge.remainingAttempts, 3);

    // Step 2 2FA with correct PIN issues real authenticated session
    const completed = await store.verifyTwoFactor({
      challengeToken: challenge.challengeToken,
      securityPin: '482915',
    });
    assert.equal(completed.user.email, 'omar@stem.edu.eg');
    assert.deepEqual(store.getUserBySessionToken(completed.sessionToken), completed.user);

    // Reusing the consumed 2FA challenge token must fail
    await assert.rejects(
      () =>
        store.verifyTwoFactor({
          challengeToken: challenge.challengeToken,
          securityPin: '482915',
        }),
      (err: unknown) => err instanceof AuthStoreError && err.status === 401,
    );

    // Logout revokes session immediately
    store.revokeSession(completed.sessionToken);
    assert.equal(store.getUserBySessionToken(completed.sessionToken), null);
  } finally {
    store.close();
  }
});

test('2FA locks account temporarily after 3 wrong PIN attempts', async () => {
  const store = new AuthStore(':memory:');
  try {
    const created = await store.signUp({
      displayName: 'ندى أحمد',
      email: 'nada@stem.edu.eg',
      password: 'NadaPassword@2026',
      securityPin: '917364',
    });
    store.verifyEmail(created.verificationToken);

    const challenge = await store.login({ email: 'nada@stem.edu.eg', password: 'NadaPassword@2026' });

    // Attempt 1 wrong -> 2 remaining
    await assert.rejects(
      () => store.verifyTwoFactor({ challengeToken: challenge.challengeToken, securityPin: '111222' }),
      (err: unknown) =>
        err instanceof AuthStoreError &&
        err.code === 'INVALID_TWO_FACTOR_PIN' &&
        err.details?.remainingAttempts === 2,
    );

    // Attempt 2 wrong -> 1 remaining
    await assert.rejects(
      () => store.verifyTwoFactor({ challengeToken: challenge.challengeToken, securityPin: '222333' }),
      (err: unknown) =>
        err instanceof AuthStoreError &&
        err.code === 'INVALID_TWO_FACTOR_PIN' &&
        err.details?.remainingAttempts === 1,
    );

    // Attempt 3 wrong -> 423 TWO_FACTOR_LOCKED
    await assert.rejects(
      () => store.verifyTwoFactor({ challengeToken: challenge.challengeToken, securityPin: '333444' }),
      (err: unknown) =>
        err instanceof AuthStoreError &&
        err.status === 423 &&
        err.code === 'TWO_FACTOR_LOCKED' &&
        Number(err.details?.remainingSeconds) > 0,
    );

    // Subsequent login attempt while locked must also be rejected with 423
    await assert.rejects(
      () => store.login({ email: 'nada@stem.edu.eg', password: 'NadaPassword@2026' }),
      (err: unknown) => err instanceof AuthStoreError && err.status === 423 && err.code === 'TWO_FACTOR_LOCKED',
    );
  } finally {
    store.close();
  }
});

test('notes enforce strict per-user ownership isolation', async () => {
  const store = new AuthStore(':memory:');
  try {
    const createdA = await store.signUp({
      displayName: 'الطالب الأول',
      email: 'studenta@stem.edu.eg',
      password: 'Password@123',
      securityPin: '135790',
    });
    store.verifyEmail(createdA.verificationToken);
    const chA = await store.login({ email: 'studenta@stem.edu.eg', password: 'Password@123' });
    const userA = await store.verifyTwoFactor({ challengeToken: chA.challengeToken, securityPin: '135790' });

    const createdB = await store.signUp({
      displayName: 'الطالب الثاني',
      email: 'studentb@stem.edu.eg',
      password: 'Password@123',
      securityPin: '246801',
    });
    store.verifyEmail(createdB.verificationToken);
    const chB = await store.login({ email: 'studentb@stem.edu.eg', password: 'Password@123' });
    const userB = await store.verifyTwoFactor({ challengeToken: chB.challengeToken, securityPin: '246801' });

    const note = store.createNote(userA.user.id, {
      subject: 'Physics',
      title: 'قوانين نيوتن',
      content: 'مراجعة المسائل الفصل الثاني',
    });

    assert.equal(store.listNotes(userA.user.id).length, 1);
    assert.equal(store.listNotes(userB.user.id).length, 0);

    // User B cannot complete or delete User A's note
    assert.throws(
      () => store.completeNote(userB.user.id, note.id),
      (err: unknown) => err instanceof AuthStoreError && err.status === 404,
    );
    assert.throws(
      () => store.deleteNote(userB.user.id, note.id),
      (err: unknown) => err instanceof AuthStoreError && err.status === 404,
    );

    // User A can complete and delete their own note
    store.completeNote(userA.user.id, note.id);
    assert.equal(store.listNotes(userA.user.id)[0].status, 'completed');
    store.deleteNote(userA.user.id, note.id);
    assert.equal(store.listNotes(userA.user.id).length, 0);
  } finally {
    store.close();
  }
});

test('leaderboard ranks students highest-to-lowest by average score and enforces attempt ownership', async () => {
  const store = new AuthStore(':memory:');
  try {
    const att1 = store.recordExamAttempt(
      { userId: 'u_low', displayName: 'سيف', school: 'STEM El-Arish' },
      { subject: 'Physics', scorePercent: 72, examLabel: 'Stage 1' },
    );
    store.recordExamAttempt(
      { userId: 'u_high', displayName: 'عمر', school: 'STEM El-Arish' },
      { subject: 'Physics', scorePercent: 98, examLabel: 'Stage 1' },
    );
    store.recordExamAttempt(
      { userId: 'u_high', displayName: 'عمر', school: 'STEM El-Arish' },
      { subject: 'Chemistry', scorePercent: 92, examLabel: 'Full Exam' },
    );
    store.recordExamAttempt(
      { userId: 'u_mid', displayName: 'ندى', school: 'STEM Maadi' },
      { subject: 'Physics', scorePercent: 86, examLabel: 'Stage 1' },
    );

    const overall = store.getLeaderboard();
    assert.equal(overall.length, 3);
    assert.equal(overall[0].userId, 'u_high');
    assert.equal(overall[0].averageScore, 95);
    assert.equal(overall[0].rank, 1);
    assert.equal(overall[1].userId, 'u_mid');
    assert.equal(overall[1].averageScore, 86);
    assert.equal(overall[2].userId, 'u_low');
    assert.equal(overall[2].averageScore, 72);

    // Subject filter
    const chemOnly = store.getLeaderboard('Chemistry');
    assert.equal(chemOnly.length, 1);
    assert.equal(chemOnly[0].userId, 'u_high');
    assert.equal(chemOnly[0].averageScore, 92);

    // Ownership isolation on attempt deletion
    assert.throws(
      () => store.deleteExamAttempt('u_high', att1.id),
      (err: unknown) => err instanceof AuthStoreError && err.status === 404,
    );
    store.deleteExamAttempt('u_low', att1.id);
    assert.equal(store.getLeaderboard().length, 2);
  } finally {
    store.close();
  }
});

test('server-side password reset verifies Security PIN, updates scrypt password, revokes sessions, and consumes token once', async () => {
  const store = new AuthStore(':memory:');
  try {
    // Unknown email returns firebase_or_unknown cleanly
    const unknownInit = store.requestPasswordReset('external.student@gmail.com');
    assert.equal(unknownInit.accountType, 'firebase_or_unknown');

    // Registered STEMate account
    const created = await store.signUp({
      displayName: 'عمر ممدوح',
      email: 'omar.reset@stem.edu.eg',
      school: 'STEM El-Arish',
      password: 'OldPassword@2026',
      securityPin: '592841',
    });
    store.verifyEmail(created.verificationToken);

    // Create active session before reset
    const loginCh = await store.login({ email: 'omar.reset@stem.edu.eg', password: 'OldPassword@2026' });
    const activeSession = await store.verifyTwoFactor({
      challengeToken: loginCh.challengeToken,
      securityPin: '592841',
    });
    assert.ok(store.getUserBySessionToken(activeSession.sessionToken));

    // Request password reset
    const resetInit = store.requestPasswordReset('omar.reset@stem.edu.eg');
    assert.equal(resetInit.accountType, 'stemate_password');
    if (resetInit.accountType !== 'stemate_password') throw new Error('Expected stemate_password');
    assert.equal(resetInit.requiresSecurityPin, true);

    // Wrong PIN is rejected
    await assert.rejects(
      () =>
        store.confirmPasswordReset({
          resetToken: resetInit.resetToken,
          securityPin: '111222',
          newPassword: 'NewPassword@2026!',
        }),
      (err: unknown) => err instanceof AuthStoreError && err.code === 'INVALID_SECURITY_PIN',
    );

    // Valid PIN + strong password succeeds
    const done = await store.confirmPasswordReset({
      resetToken: resetInit.resetToken,
      securityPin: '592841',
      newPassword: 'NewPassword@2026!',
    });
    assert.equal(done.reset, true);
    assert.equal(done.email, 'omar.reset@stem.edu.eg');

    // Old session revoked, old password rejected, new password accepted
    assert.equal(store.getUserBySessionToken(activeSession.sessionToken), null);
    await assert.rejects(
      () => store.login({ email: 'omar.reset@stem.edu.eg', password: 'OldPassword@2026' }),
      (err: unknown) => err instanceof AuthStoreError && err.status === 401,
    );
    const newLoginCh = await store.login({ email: 'omar.reset@stem.edu.eg', password: 'NewPassword@2026!' });
    assert.equal(newLoginCh.requiresTwoFactor, true);

    // Reusing consumed token fails with EXPIRED_RESET_TOKEN
    await assert.rejects(
      () =>
        store.confirmPasswordReset({
          resetToken: resetInit.resetToken,
          securityPin: '592841',
          newPassword: 'AnotherPass@2026!',
        }),
      (err: unknown) => err instanceof AuthStoreError && err.code === 'EXPIRED_RESET_TOKEN',
    );
  } finally {
    store.close();
  }
});

test('changePassword verifies current password, rejects same/weak passwords, rotates session, and allows login with new password', async () => {
  const store = new AuthStore(':memory:');
  try {
    const created = await store.signUp({
      displayName: 'سلمى حسام',
      email: 'salma.change@stem.edu.eg',
      school: 'STEM Maadi',
      password: 'OldPassword@2026',
      securityPin: '384729',
    });
    store.verifyEmail(created.verificationToken);

    const loginCh = await store.login({ email: 'salma.change@stem.edu.eg', password: 'OldPassword@2026' });
    const session = await store.verifyTwoFactor({
      challengeToken: loginCh.challengeToken,
      securityPin: '384729',
    });

    // Wrong current password rejected
    await assert.rejects(
      () =>
        store.changePassword(session.user.id, {
          currentPassword: 'WrongPassword@2026',
          newPassword: 'NewPassword@2027!',
        }),
      (err: unknown) => err instanceof AuthStoreError && err.code === 'WRONG_CURRENT_PASSWORD',
    );

    // Same password rejected
    await assert.rejects(
      () =>
        store.changePassword(session.user.id, {
          currentPassword: 'OldPassword@2026',
          newPassword: 'OldPassword@2026',
        }),
      (err: unknown) => err instanceof AuthStoreError && err.code === 'SAME_PASSWORD',
    );

    // Weak new password rejected
    await assert.rejects(
      () =>
        store.changePassword(session.user.id, {
          currentPassword: 'OldPassword@2026',
          newPassword: 'weak',
        }),
      (err: unknown) => err instanceof AuthStoreError && err.code === 'WEAK_PASSWORD',
    );

    // Valid change succeeds, revokes old session, issues new valid session
    const rotated = await store.changePassword(session.user.id, {
      currentPassword: 'OldPassword@2026',
      newPassword: 'NewPassword@2027!',
    });
    assert.equal(store.getUserBySessionToken(session.sessionToken), null);
    assert.equal(store.getUserBySessionToken(rotated.sessionToken)?.email, 'salma.change@stem.edu.eg');

    // Old password no longer works; new password works
    await assert.rejects(
      () => store.login({ email: 'salma.change@stem.edu.eg', password: 'OldPassword@2026' }),
      (err: unknown) => err instanceof AuthStoreError && err.status === 401,
    );
    const nextLogin = await store.login({ email: 'salma.change@stem.edu.eg', password: 'NewPassword@2027!' });
    assert.equal(nextLogin.requiresTwoFactor, true);
  } finally {
    store.close();
  }
});

