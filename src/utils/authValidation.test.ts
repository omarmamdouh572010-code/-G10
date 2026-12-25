import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUEPRINT_CONSTRAINTS,
  evaluatePasswordStrength,
  hasValidationErrors,
  isDisposableEmailDomain,
  mapChangePasswordError,
  mapFirebaseAuthError,
  mapPasswordResetError,
  validateEmail,
  validateLoginInput,
  validatePasswordResetEmail,
  validateSecurityPin,
  validateSignUpInput,
  validateStudyNoteInput,
} from './authValidation';

test('validateEmail rejects malformed, spaced, fake, and disposable emails while allowing real ones', () => {
  assert.ok(validateEmail(''));
  assert.ok(validateEmail('   '));
  assert.ok(validateEmail('student-without-at.com'));
  assert.ok(validateEmail('test@test'));
  assert.ok(validateEmail('omar @stem.edu.eg'));
  assert.ok(validateEmail('omar..test@stem.edu.eg'));
  assert.ok(validateEmail('user@mailinator.com'));
  assert.ok(validateEmail('user@sub.tempmail.com'));
  assert.ok(validateEmail('user@test.com'));
  assert.ok(validateEmail('user@12345.com'));
  assert.ok(validateEmail(`${'a'.repeat(250)}@stem.eg`));

  assert.equal(isDisposableEmailDomain('yopmail.com'), true);
  assert.equal(isDisposableEmailDomain('stem.edu.eg'), false);

  assert.equal(validateEmail('omar@stem.edu.eg'), undefined);
  assert.equal(validateEmail('student.g10@gmail.com'), undefined);
});

test('evaluatePasswordStrength enforces all 5 core security criteria accurately', () => {
  const empty = evaluatePasswordStrength('');
  assert.equal(empty.level, 'empty');
  assert.equal(empty.isAcceptable, false);

  const weak = evaluatePasswordStrength('abc123');
  assert.equal(weak.level, 'weak');
  assert.equal(weak.isAcceptable, false);

  // Missing special character -> medium, not acceptable
  const medium = evaluatePasswordStrength('StemPass2026');
  assert.equal(medium.level, 'medium');
  assert.equal(medium.checks.minLength, true);
  assert.equal(medium.checks.hasUppercase, true);
  assert.equal(medium.checks.hasLowercase, true);
  assert.equal(medium.checks.hasNumber, true);
  assert.equal(medium.checks.hasSpecial, false);
  assert.equal(medium.isAcceptable, false);

  // All 5 criteria met (8-11 chars) -> strong
  const strong = evaluatePasswordStrength('Stem@2026');
  assert.equal(strong.level, 'strong');
  assert.equal(strong.score, 5);
  assert.equal(strong.isAcceptable, true);
  assert.equal(strong.checks.recommendedLength, false);

  // 12+ chars with all 5 criteria -> very strong
  const veryStrong = evaluatePasswordStrength('StemG10@2026!');
  assert.equal(veryStrong.level, 'strong');
  assert.equal(veryStrong.checks.recommendedLength, true);
  assert.equal(veryStrong.isAcceptable, true);
});

test('validateSecurityPin enforces 6 digits and rejects trivial repeated digits', () => {
  assert.ok(validateSecurityPin(''));
  assert.ok(validateSecurityPin('12345'));
  assert.ok(validateSecurityPin('1234567'));
  assert.ok(validateSecurityPin('12ab56'));
  assert.ok(validateSecurityPin('000000'));
  assert.ok(validateSecurityPin('777777'));
  assert.equal(validateSecurityPin('482915'), undefined);
});

test('validateLoginInput flags invalid email and short password', () => {
  const emptyErrors = validateLoginInput({ email: '', password: '' });
  assert.equal(hasValidationErrors(emptyErrors), true);
  assert.ok(emptyErrors.email);
  assert.ok(emptyErrors.password);

  const disposableErrors = validateLoginInput({ email: 'temp@mailinator.com', password: 'Stem@2026!' });
  assert.ok(disposableErrors.email);

  const validErrors = validateLoginInput({ email: 'omar@stem.edu.eg', password: 'Stem@2026!' });
  assert.equal(hasValidationErrors(validErrors), false);
});

test('validateSignUpInput enforces strict email, 5-rule password, confirmation match, and 2FA PIN', () => {
  const missingSpecial = validateSignUpInput({
    displayName: 'عمر ممدوح',
    email: 'omar@stem.edu.eg',
    school: 'STEM El-Arish',
    password: 'StemPassword1',
    confirmPassword: 'StemPassword1',
    securityPin: '482915',
    confirmSecurityPin: '482915',
  });
  assert.ok(missingSpecial.password);

  const pinMismatch = validateSignUpInput({
    displayName: 'عمر ممدوح',
    email: 'omar@stem.edu.eg',
    school: 'STEM El-Arish',
    password: 'StemPassword@1',
    confirmPassword: 'StemPassword@1',
    securityPin: '482915',
    confirmSecurityPin: '123456',
  });
  assert.ok(pinMismatch.confirmSecurityPin);

  const tooLongName = validateSignUpInput({
    displayName: 'أ'.repeat(BLUEPRINT_CONSTRAINTS.displayName.maxLength + 1),
    email: 'omar@stem.edu.eg',
    password: 'StemPassword@1',
    confirmPassword: 'StemPassword@1',
    securityPin: '482915',
    confirmSecurityPin: '482915',
  });
  assert.ok(tooLongName.displayName);

  const valid = validateSignUpInput({
    displayName: 'سيف الدين',
    email: 'saif@stem.edu.eg',
    school: 'STEM El-Arish',
    password: 'StemPassword@1',
    confirmPassword: 'StemPassword@1',
    securityPin: '482915',
    confirmSecurityPin: '482915',
  });
  assert.equal(hasValidationErrors(valid), false);
});

test('validateStudyNoteInput enforces blueprint limits', () => {
  const invalid = validateStudyNoteInput({ subject: '', title: 'a', content: '' });
  assert.equal(hasValidationErrors(invalid), true);
  assert.ok(invalid.subject);
  assert.ok(invalid.title);
  assert.ok(invalid.content);

  const valid = validateStudyNoteInput({
    subject: 'Chemistry',
    title: 'ملخص المول والكتلة المولية',
    content: 'عدد المولات = الكتلة بالجرام / الكتلة المولية.',
  });
  assert.equal(hasValidationErrors(valid), false);
});

test('mapFirebaseAuthError translates known and unknown Firebase codes into Arabic', () => {
  assert.match(mapFirebaseAuthError({ code: 'auth/invalid-credential' }), /البريد الإلكتروني أو كلمة المرور/);
  assert.match(mapFirebaseAuthError({ code: 'auth/email-already-in-use' }), /مسجل بالفعل/);
  assert.match(mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }), /غير متاحة حالياً/);
  assert.match(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }), /إغلاق نافذة/);
  assert.match(mapFirebaseAuthError(new Error('unknown')), /تعذّر تسجيل الدخول/);
});

test('validatePasswordResetEmail returns localized English and Arabic messages and accepts valid emails', () => {
  // English messages
  assert.match(validatePasswordResetEmail('', 'en') ?? '', /enter your email/i);
  assert.match(validatePasswordResetEmail('omar @stem.edu.eg', 'en') ?? '', /spaces/i);
  assert.match(validatePasswordResetEmail('not-an-email', 'en') ?? '', /@/);
  assert.match(validatePasswordResetEmail('user@mailinator.com', 'en') ?? '', /Temporary email/i);
  assert.match(validatePasswordResetEmail('user@example.com', 'en') ?? '', /placeholder/i);
  assert.equal(validatePasswordResetEmail('student@stem.edu.eg', 'en'), undefined);

  // Arabic messages
  assert.match(validatePasswordResetEmail('', 'ar') ?? '', /بريدك الإلكتروني/);
  assert.match(validatePasswordResetEmail('omar @stem.edu.eg', 'ar') ?? '', /مسافات/);
  assert.match(validatePasswordResetEmail('user@mailinator.com', 'ar') ?? '', /المؤقت/);
  assert.equal(validatePasswordResetEmail('student@stem.edu.eg', 'ar'), undefined);
});

test('mapPasswordResetError translates Firebase password reset errors in English and Arabic', () => {
  // English
  assert.equal(
    mapPasswordResetError({ code: 'auth/invalid-email' }, 'en'),
    'Please enter a valid email address.',
  );
  assert.match(mapPasswordResetError({ code: 'auth/missing-email' }, 'en'), /enter your email/i);
  assert.equal(
    mapPasswordResetError({ code: 'auth/user-not-found' }, 'en'),
    'No account found with this email address.',
  );
  assert.match(mapPasswordResetError({ code: 'auth/user-disabled' }, 'en'), /disabled/i);
  assert.equal(
    mapPasswordResetError({ code: 'auth/too-many-requests' }, 'en'),
    'Too many attempts. Please wait a few minutes and try again.',
  );
  assert.match(mapPasswordResetError({ code: 'auth/network-request-failed' }, 'en'), /Network error/i);
  assert.match(mapPasswordResetError({ code: 'auth/operation-not-allowed' }, 'en'), /not enabled/i);
  assert.match(mapPasswordResetError({ code: 'auth/expired-action-code' }, 'en'), /expired or was already used/i);
  assert.match(mapPasswordResetError({ code: 'auth/invalid-action-code' }, 'en'), /expired or was already used/i);
  assert.match(mapPasswordResetError({ code: 'auth/weak-password' }, 'en'), /too weak/i);
  assert.match(mapPasswordResetError(new Error('unexpected'), 'en'), /try again/i);

  // Arabic
  assert.match(mapPasswordResetError({ code: 'auth/invalid-email' }, 'ar'), /بريد إلكتروني صحيح/);
  assert.match(mapPasswordResetError({ code: 'auth/user-not-found' }, 'ar'), /لا يوجد حساب/);
  assert.match(mapPasswordResetError({ code: 'auth/too-many-requests' }, 'ar'), /بضع دقائق/);
  assert.match(mapPasswordResetError({ code: 'auth/network-request-failed' }, 'ar'), /الإنترنت/);
  assert.match(mapPasswordResetError({ code: 'auth/operation-not-allowed' }, 'ar'), /غير مفعّلة/);
  assert.match(mapPasswordResetError({ code: 'auth/expired-action-code' }, 'ar'), /انتهت صلاحية رابط/);
  assert.match(mapPasswordResetError({ code: 'auth/weak-password' }, 'ar'), /ضعيفة جداً/);
  assert.match(mapPasswordResetError(new Error('unexpected'), 'ar'), /تعذّر إرسال/);
});

test('mapFirebaseAuthError supports English and mapChangePasswordError translates Firebase and server codes', () => {
  assert.match(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }, 'en'), /popup was closed/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/network-request-failed' }, 'en'), /Network error/i);
  assert.match(mapFirebaseAuthError(new Error('unknown'), 'en'), /Unable to sign in/i);

  assert.match(mapChangePasswordError({ code: 'auth/wrong-password' }, 'en'), /current password is incorrect/i);
  assert.match(mapChangePasswordError({ code: 'WRONG_CURRENT_PASSWORD' }, 'en'), /current password is incorrect/i);
  assert.match(mapChangePasswordError({ code: 'auth/requires-recent-login' }, 'en'), /sign out and sign back in/i);
  assert.match(mapChangePasswordError({ code: 'SAME_PASSWORD' }, 'en'), /different from your current/i);
  assert.match(mapChangePasswordError({ code: 'auth/weak-password' }, 'en'), /too weak/i);

  assert.match(mapChangePasswordError({ code: 'auth/wrong-password' }, 'ar'), /كلمة المرور الحالية غير صحيحة/);
  assert.match(mapChangePasswordError({ code: 'auth/requires-recent-login' }, 'ar'), /تسجيل الخروج/);
  assert.match(mapChangePasswordError({ code: 'SAME_PASSWORD' }, 'ar'), /تختلف عن كلمة المرور الحالية/);
});

