/**
 * ============================================================================
 * وحدة التحقق الصارم من البريد الإلكتروني، قوة كلمة المرور، ورمز التحقق الثنائي (2FA PIN)
 * Strict Email, Password Strength Checklist & 2FA PIN Validation Module
 * ============================================================================
 *
 * ملاحظة أمنية مهمة / Security Note:
 * - تُستخدم هذه القواعد في الواجهة الأمامية والخادم معاً لضمان تطابق التحقق.
 * - لا تُخزَّن كلمات المرور أو رموز الـ PIN السرية في localStorage أو كود المتصفح إطلاقاً.
 */

export const BLUEPRINT_CONSTRAINTS = {
  id: {
    minLength: 1,
    maxLength: 128,
    pattern: /^[a-zA-Z0-9_-]+$/,
  },
  displayName: {
    minLength: 2,
    maxLength: 80,
  },
  email: {
    minLength: 5,
    maxLength: 254,
    // Strict RFC-aligned email regex: valid local part, @, real domain labels, alphabetic TLD (2-24 chars)
    pattern:
      /^[a-zA-Z0-9](?:[a-zA-Z0-9._%+-]{0,62}[a-zA-Z0-9])?@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,24}$/,
  },
  school: {
    minLength: 0,
    maxLength: 120,
  },
  password: {
    minLength: 8,
    recommendedLength: 12,
    maxLength: 128,
  },
  securityPin: {
    length: 6,
    pattern: /^\d{6}$/,
  },
  noteSubject: {
    minLength: 1,
    maxLength: 60,
  },
  noteTitle: {
    minLength: 2,
    maxLength: 120,
  },
  noteContent: {
    minLength: 1,
    maxLength: 2000,
  },
} as const;

/**
 * قائمة نطاقات البريد الإلكتروني المؤقتة والوهمية المحظورة
 * Blocked Disposable & Fake Placeholder Email Domains
 */
export const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  '10minutemail.com',
  '10minutemail.net',
  'guerrillamail.com',
  'guerrillamail.org',
  'guerrillamail.net',
  'guerrillamailblock.com',
  'sharklasers.com',
  'grr.la',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'trashmail.com',
  'trashmail.net',
  'throwawaymail.com',
  'fakeinbox.com',
  'getnada.com',
  'nada.email',
  'dispostable.com',
  'mohmal.com',
  'maildrop.cc',
  'mintemail.com',
  'mytemp.email',
  'emailondeck.com',
  'burnermail.io',
  'mailnesia.com',
  'getairmail.com',
  'tempinbox.com',
  'dropmail.me',
  'harakirimail.com',
  'crazymailing.com',
  'tempr.email',
  'discard.email',
  'spamgourmet.com',
  'mailcatch.com',
  'inboxkitten.com',
]);

const FAKE_PLACEHOLDER_DOMAINS: ReadonlySet<string> = new Set([
  'test.com',
  'test.net',
  'test.org',
  'test.test',
  'example.com',
  'example.net',
  'example.org',
  'fake.com',
  'fake.net',
  'invalid.com',
  'asdf.com',
  'qwerty.com',
  'none.com',
  'noemail.com',
  'localhost.com',
]);

export interface LoginInput {
  email: string;
  password: string;
}

export interface SignUpInput {
  displayName: string;
  email: string;
  school?: string;
  password: string;
  confirmPassword: string;
  securityPin: string;
  confirmSecurityPin: string;
}

export interface ValidationErrors {
  displayName?: string;
  email?: string;
  school?: string;
  password?: string;
  confirmPassword?: string;
  securityPin?: string;
  confirmSecurityPin?: string;
}

export type PasswordStrengthLevel = 'empty' | 'weak' | 'medium' | 'strong';

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4 | 5;
  level: PasswordStrengthLevel;
  labelAr: string;
  labelEn: string;
  isAcceptable: boolean;
  checks: {
    minLength: boolean;
    recommendedLength: boolean;
    hasUppercase: boolean;
    hasLowercase: boolean;
    hasNumber: boolean;
    hasSpecial: boolean;
  };
}

export interface StudyNoteInput {
  subject: string;
  title: string;
  content: string;
}

export interface StudyNoteErrors {
  subject?: string;
  title?: string;
  content?: string;
}

/**
 * هل النطاق ضمن قائمة البريد المؤقت؟
 * Check whether an email domain (or parent domain) is disposable
 */
export function isDisposableEmailDomain(domain: string): boolean {
  const normalized = domain.toLowerCase();
  if (DISPOSABLE_EMAIL_DOMAINS.has(normalized)) {
    return true;
  }
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (normalized.endsWith(`.${blocked}`)) {
      return true;
    }
  }
  return false;
}

/**
 * التحقق الصارم والفوري من صحة البريد الإلكتروني
 * Strict Email Validation: Regex, TLD, Whitespace, Fake & Disposable Domain Checks
 */
export function validateEmail(rawEmail: string): string | undefined {
  if (!rawEmail || !rawEmail.trim()) {
    return 'يرجى إدخال البريد الإلكتروني.';
  }
  if (/\s/.test(rawEmail)) {
    return 'البريد الإلكتروني لا يجب أن يحتوي على مسافات.';
  }

  const email = rawEmail.trim();
  if (email.length < BLUEPRINT_CONSTRAINTS.email.minLength || email.length > BLUEPRINT_CONSTRAINTS.email.maxLength) {
    return 'طول البريد الإلكتروني غير صالح.';
  }

  const atParts = email.split('@');
  if (atParts.length !== 2) {
    return 'يجب أن يحتوي البريد الإلكتروني على علامة @ واحدة فقط (مثل: name@gmail.com).';
  }

  const [localPart, domainPart] = atParts;
  if (!localPart || localPart.length > 64 || localPart.includes('..')) {
    return 'اسم المستخدم قبل علامة @ غير صالح.';
  }

  if (!domainPart || !domainPart.includes('.') || domainPart.includes('..')) {
    return 'النطاق غير مكتمل — يجب وجود امتداد حقيقي مثل .com أو .net أو .edu.eg';
  }

  if (!BLUEPRINT_CONSTRAINTS.email.pattern.test(email)) {
    return 'صيغة البريد الإلكتروني غير صحيحة؛ تأكد من كتابة نطاق وامتداد صالحين بدون رموز غير مسموحة.';
  }

  const lowerDomain = domainPart.toLowerCase();
  if (isDisposableEmailDomain(lowerDomain)) {
    return 'عذراً، نطاقات البريد الإلكتروني المؤقتة غير مسموح بها. استخدم بريدك الحقيقي.';
  }

  if (FAKE_PLACEHOLDER_DOMAINS.has(lowerDomain)) {
    return 'يرجى إدخال بريد إلكتروني حقيقي وليس نطاقاً تجريبياً أو وهمياً.';
  }

  // Reject single-char domain label like a@b.com or gibberish numeric-only domain like a@12345.com
  const domainLabels = lowerDomain.split('.');
  const primaryLabel = domainLabels[0] ?? '';
  if (primaryLabel.length < 2 || /^\d+$/.test(primaryLabel)) {
    return 'اسم النطاق في البريد الإلكتروني يبدو غير حقيقي؛ يرجى إدخال بريد صحيح.';
  }

  return undefined;
}

/**
 * تقييم قوة كلمة المرور والتحقق اللحظي من الشروط الخمسة
 * Evaluate Password Strength & Live 5-Rule Security Checklist
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= BLUEPRINT_CONSTRAINTS.password.minLength,
    recommendedLength: password.length >= BLUEPRINT_CONSTRAINTS.password.recommendedLength,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecial: /[!@#$%^&*()_\-+=[\]{};':"\\|,.<>/?~`]/.test(password),
  };

  const coreChecks = [
    checks.minLength,
    checks.hasUppercase,
    checks.hasLowercase,
    checks.hasNumber,
    checks.hasSpecial,
  ];
  const score = coreChecks.filter(Boolean).length as 0 | 1 | 2 | 3 | 4 | 5;
  const isAcceptable = score === 5;

  if (password.length === 0) {
    return {
      score: 0,
      level: 'empty',
      labelAr: 'أدخل كلمة مرور',
      labelEn: 'Enter a password',
      isAcceptable: false,
      checks,
    };
  }

  if (!checks.minLength || score <= 2) {
    return {
      score,
      level: 'weak',
      labelAr: 'ضعيفة',
      labelEn: 'Weak',
      isAcceptable: false,
      checks,
    };
  }

  if (score < 5) {
    return {
      score,
      level: 'medium',
      labelAr: 'متوسطة',
      labelEn: 'Medium',
      isAcceptable: false,
      checks,
    };
  }

  return {
    score: 5,
    level: 'strong',
    labelAr: checks.recommendedLength ? 'قوية جداً' : 'قوية',
    labelEn: checks.recommendedLength ? 'Very Strong' : 'Strong',
    isAcceptable: true,
    checks,
  };
}

/**
 * التحقق من رمز الـ PIN السري الثنائي (6 أرقام بدون تكرار كامل)
 * Validate Mandatory Non-OTP 2FA Secret Security PIN (6 digits)
 */
export function validateSecurityPin(rawPin: string): string | undefined {
  const pin = rawPin.trim();
  if (!pin) {
    return 'يرجى إدخال رمز الأمان (6 أرقام).';
  }
  if (!BLUEPRINT_CONSTRAINTS.securityPin.pattern.test(pin)) {
    return 'رمز الأمان يجب أن يتكون من 6 أرقام بالضبط (0-9).';
  }
  if (/^(\d)\1{5}$/.test(pin)) {
    return 'لا يمكن استخدام 6 أرقام متطابقة (مثل 000000). اختر رمزاً أكثر أماناً.';
  }
  return undefined;
}

/**
 * التحقق من مدخلات نموذج تسجيل الدخول (الخطوة الأولى)
 * Validate Login Step 1 form fields
 */
export function validateLoginInput(input: LoginInput): ValidationErrors {
  const errors: ValidationErrors = {};

  const emailError = validateEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }

  if (!input.password) {
    errors.password = 'يرجى إدخال كلمة المرور.';
  } else if (input.password.length < 6) {
    errors.password = 'كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.';
  } else if (input.password.length > BLUEPRINT_CONSTRAINTS.password.maxLength) {
    errors.password = 'كلمة المرور تتجاوز الحد الأقصى المسموح به.';
  }

  return errors;
}

/**
 * التحقق من مدخلات نموذج إنشاء حساب جديد (يشمل البريد الصارم + كلمة المرور القوية + رمز 2FA PIN)
 * Validate Sign Up form fields with strict email, all 5 password criteria, and 2FA PIN
 */
export function validateSignUpInput(input: SignUpInput): ValidationErrors {
  const errors: ValidationErrors = {};
  const displayName = input.displayName.trim();
  const school = (input.school ?? '').trim();

  if (!displayName) {
    errors.displayName = 'يرجى إدخال الاسم الكامل.';
  } else if (displayName.length < BLUEPRINT_CONSTRAINTS.displayName.minLength) {
    errors.displayName = 'الاسم يجب أن يتكون من حرفين على الأقل.';
  } else if (displayName.length > BLUEPRINT_CONSTRAINTS.displayName.maxLength) {
    errors.displayName = `الاسم يجب ألا يتجاوز ${BLUEPRINT_CONSTRAINTS.displayName.maxLength} حرفاً.`;
  }

  const emailError = validateEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }

  if (school.length > BLUEPRINT_CONSTRAINTS.school.maxLength) {
    errors.school = `اسم المدرسة يجب ألا يتجاوز ${BLUEPRINT_CONSTRAINTS.school.maxLength} حرفاً.`;
  }

  if (!input.password) {
    errors.password = 'يرجى إدخال كلمة المرور.';
  } else if (input.password.length > BLUEPRINT_CONSTRAINTS.password.maxLength) {
    errors.password = 'كلمة المرور طويلة جداً.';
  } else {
    const strength = evaluatePasswordStrength(input.password);
    if (!strength.isAcceptable) {
      errors.password = 'يرجى استيفاء جميع شروط كلمة المرور الأساسية الموضحة أدناه.';
    }
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = 'يرجى تأكيد كلمة المرور.';
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'كلمتا المرور غير متطابقتين.';
  }

  const pinError = validateSecurityPin(input.securityPin);
  if (pinError) {
    errors.securityPin = pinError;
  }

  if (!input.confirmSecurityPin) {
    errors.confirmSecurityPin = 'يرجى تأكيد رمز الأمان.';
  } else if (input.securityPin.trim() !== input.confirmSecurityPin.trim()) {
    errors.confirmSecurityPin = 'رمزا الأمان غير متطابقين.';
  }

  return errors;
}

/**
 * التحقق من صحة ملاحظة المذاكرة قبل حفظها
 * Validate StudyNote fields against schema limits
 */
export function validateStudyNoteInput(input: StudyNoteInput): StudyNoteErrors {
  const errors: StudyNoteErrors = {};
  const subject = input.subject.trim();
  const title = input.title.trim();
  const content = input.content.trim();

  if (!subject) {
    errors.subject = 'يرجى اختيار المادة الدراسية.';
  } else if (subject.length > BLUEPRINT_CONSTRAINTS.noteSubject.maxLength) {
    errors.subject = 'اسم المادة يتجاوز الحد المسموح به.';
  }

  if (!title) {
    errors.title = 'يرجى كتابة عنوان الملاحظة.';
  } else if (title.length < BLUEPRINT_CONSTRAINTS.noteTitle.minLength) {
    errors.title = 'العنوان يجب أن يكون حرفين على الأقل.';
  } else if (title.length > BLUEPRINT_CONSTRAINTS.noteTitle.maxLength) {
    errors.title = `العنوان يجب ألا يتجاوز ${BLUEPRINT_CONSTRAINTS.noteTitle.maxLength} حرفاً.`;
  }

  if (!content) {
    errors.content = 'يرجى كتابة محتوى الملاحظة.';
  } else if (content.length > BLUEPRINT_CONSTRAINTS.noteContent.maxLength) {
    errors.content = `المحتوى يجب ألا يتجاوز ${BLUEPRINT_CONSTRAINTS.noteContent.maxLength} حرفاً.`;
  }

  return errors;
}

/**
 * هل توجد أي أخطاء تحقق؟
 * Check whether a validation error object contains any errors
 */
export function hasValidationErrors(errors: object): boolean {
  return Object.values(errors).some((val) => typeof val === 'string' && val.length > 0);
}

/**
 * ترجمة رموز أخطاء Firebase Auth إلى رسائل عربية واضحة
 * Map Firebase Auth error codes to clear, user-friendly Arabic error messages
 */
export function mapFirebaseAuthError(error: unknown, lang: AuthLanguage = 'ar'): string {
  const isAr = lang === 'ar';
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return isAr ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return isAr
        ? 'تم تعطيل هذا الحساب. يرجى التواصل مع مسؤول المنصة.'
        : 'This account has been disabled. Please contact your STEMate administrator.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return isAr
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        : 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return isAr
        ? 'هذا البريد الإلكتروني مسجل بالفعل. جرّب تسجيل الدخول بدلاً من ذلك.'
        : 'This email is already registered. Try signing in instead.';
    case 'auth/weak-password':
      return isAr
        ? 'كلمة المرور ضعيفة جداً. استخدم 8 أحرف على الأقل مع حروف كبيرة وصغيرة وأرقام ورمز خاص.'
        : 'Password is too weak. Use at least 8 characters with uppercase, lowercase, a number, and a symbol.';
    case 'auth/too-many-requests':
      return isAr
        ? 'تم تجاوز عدد المحاولات المسموح به مؤقتاً. انتظر قليلاً ثم أعد المحاولة.'
        : 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return isAr
        ? 'تعذّر الاتصال بالخادم. تحقق من اتصالك بالإنترنت وأعد المحاولة.'
        : 'Network error. Check your internet connection and try again.';
    case 'auth/popup-closed-by-user':
      return isAr
        ? 'تم إغلاق نافذة تسجيل الدخول بجوجل قبل إتمام العملية.'
        : 'Google sign-in popup was closed before completing sign-in.';
    case 'auth/popup-blocked':
      return isAr
        ? 'قام المتصفح بحظر النافذة المنبثقة. اسمح بالنوافذ المنبثقة ثم أعد المحاولة.'
        : 'Your browser blocked the sign-in popup. Please allow popups and try again.';
    case 'auth/unauthorized-domain':
      return isAr
        ? 'تعذّر إتمام تسجيل الدخول من هذا الرابط حالياً.'
        : 'Sign-in is not authorized from this domain right now.';
    case 'auth/operation-not-allowed':
      return isAr
        ? 'طريقة تسجيل الدخول هذه غير متاحة حالياً. يمكنك استخدام البريد وكلمة المرور أو حساب Google.'
        : 'This sign-in method is currently unavailable. Please use Email & Password or Google.';
    default:
      return isAr
        ? 'تعذّر تسجيل الدخول. تأكد من صحة البيانات وأعد المحاولة.'
        : 'Unable to sign in. Please check your details and try again.';
  }
}

export type AuthLanguage = 'en' | 'ar';

/**
 * Bilingual email validation tailored for the Forgot Password reset flow
 */
export function validatePasswordResetEmail(
  rawEmail: string,
  lang: AuthLanguage = 'en',
): string | undefined {
  const isAr = lang === 'ar';

  if (!rawEmail || !rawEmail.trim()) {
    return isAr ? 'يرجى إدخال بريدك الإلكتروني.' : 'Please enter your email address.';
  }
  if (/\s/.test(rawEmail)) {
    return isAr
      ? 'البريد الإلكتروني لا يجب أن يحتوي على مسافات.'
      : 'Email address cannot contain spaces.';
  }

  const email = rawEmail.trim();
  if (
    email.length < BLUEPRINT_CONSTRAINTS.email.minLength ||
    email.length > BLUEPRINT_CONSTRAINTS.email.maxLength
  ) {
    return isAr ? 'طول البريد الإلكتروني غير صالح.' : 'Please enter a valid email address.';
  }

  const atParts = email.split('@');
  if (atParts.length !== 2) {
    return isAr
      ? 'أدخل بريداً إلكترونياً صحيحاً يحتوي على علامة @ (مثل: name@stem.edu.eg).'
      : 'Enter a valid email address with @ (e.g., student@stem.edu.eg).';
  }

  const [localPart, domainPart] = atParts;
  if (!localPart || localPart.length > 64 || localPart.includes('..')) {
    return isAr
      ? 'الجزء قبل علامة @ غير صالح.'
      : 'The username before @ looks invalid.';
  }

  if (!domainPart || !domainPart.includes('.') || domainPart.includes('..')) {
    return isAr
      ? 'أضف نطاقاً صحيحاً للبريد الإلكتروني مثل .com أو .edu.eg.'
      : 'Include a complete domain like .com or .edu.eg.';
  }

  if (!BLUEPRINT_CONSTRAINTS.email.pattern.test(email)) {
    return isAr
      ? 'صيغة البريد الإلكتروني غير صحيحة؛ تأكد من كتابته بشكل سليم.'
      : 'This email format looks invalid. Double-check for typos.';
  }

  const lowerDomain = domainPart.toLowerCase();
  if (isDisposableEmailDomain(lowerDomain)) {
    return isAr
      ? 'البريد الإلكتروني المؤقت غير مدعوم. استخدم بريدك الحقيقي.'
      : 'Temporary email domains are not supported. Use your real email address.';
  }

  if (FAKE_PLACEHOLDER_DOMAINS.has(lowerDomain)) {
    return isAr
      ? 'يرجى إدخال بريد إلكتروني حقيقي وليس نطاقاً تجريبياً.'
      : 'Please enter a real email address instead of a placeholder domain.';
  }

  const domainLabels = lowerDomain.split('.');
  const primaryLabel = domainLabels[0] ?? '';
  if (primaryLabel.length < 2 || /^\d+$/.test(primaryLabel)) {
    return isAr
      ? 'نطاق البريد الإلكتروني غير صالح؛ يرجى التحقق منه.'
      : 'This email domain looks invalid. Please double-check it.';
  }

  return undefined;
}

/**
 * Bilingual Firebase sendPasswordResetEmail error mapper (English + Arabic)
 */
export function mapPasswordResetError(error: unknown, lang: AuthLanguage = 'en'): string {
  const isAr = lang === 'ar';
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return isAr
        ? 'يرجى إدخال بريد إلكتروني صحيح.'
        : 'Please enter a valid email address.';
    case 'auth/missing-email':
      return isAr
        ? 'يرجى إدخال بريدك الإلكتروني أولاً.'
        : 'Please enter your email address first.';
    case 'auth/user-not-found':
      return isAr
        ? 'لا يوجد حساب مسجل بهذا البريد الإلكتروني.'
        : 'No account found with this email address.';
    case 'auth/user-disabled':
      return isAr
        ? 'تم تعطيل هذا الحساب. يرجى التواصل مع مسؤول المنصة.'
        : 'This account has been disabled. Please contact your STEMate administrator.';
    case 'auth/too-many-requests':
      return isAr
        ? 'تم إرسال محاولات كثيرة. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.'
        : 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return isAr
        ? 'تعذّر الاتصال بالإنترنت. تحقق من الشبكة وأعد المحاولة.'
        : 'Network error. Check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return isAr
        ? 'إعادة تعيين كلمة المرور عبر البريد غير مفعّلة حالياً في إعدادات Firebase. يمكنك تسجيل الدخول بحساب Google.'
        : 'Email password reset is not enabled yet in Firebase Authentication. You can still sign in with Google.';
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code':
      return isAr
        ? 'انتهت صلاحية رابط إعادة التعيين أو تم استخدامه من قبل. اطلب رابطاً جديداً وافتح أحدث رسالة فقط.'
        : 'This password reset link has expired or was already used. Request a fresh link and open only the newest email.';
    case 'auth/weak-password':
      return isAr
        ? 'كلمة المرور ضعيفة جداً. استخدم 8 أحرف على الأقل مع حروف كبيرة وصغيرة وأرقام ورمز خاص.'
        : 'Password is too weak. Use at least 8 characters with uppercase, lowercase, a number, and a symbol.';
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
    case 'auth/missing-continue-uri':
      return isAr
        ? 'تعذّر إنشاء رابط إعادة التعيين حالياً. يرجى المحاولة مرة أخرى.'
        : 'Could not prepare the password reset link right now. Please try again.';
    default:
      return isAr
        ? 'تعذّر إرسال رابط إعادة تعيين كلمة المرور. يرجى المحاولة مرة أخرى.'
        : 'Something went wrong while sending the reset link. Please try again.';
  }
}

/**
 * Bilingual error mapper for Profile Change Password (Firebase reauthenticateWithCredential/updatePassword & Server AuthStore)
 */
export function mapChangePasswordError(error: unknown, lang: AuthLanguage = 'en'): string {
  const isAr = lang === 'ar';
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'WRONG_CURRENT_PASSWORD':
      return isAr
        ? 'كلمة المرور الحالية غير صحيحة. يرجى التأكد وإعادة المحاولة.'
        : 'Your current password is incorrect. Please check and try again.';
    case 'auth/weak-password':
    case 'WEAK_PASSWORD':
      return isAr
        ? 'كلمة المرور الجديدة ضعيفة جداً. استوفِ جميع شروط القوة الخمسة بالأسفل.'
        : 'Your new password is too weak. Please meet all 5 strength requirements below.';
    case 'SAME_PASSWORD':
      return isAr
        ? 'كلمة المرور الجديدة يجب أن تختلف عن كلمة المرور الحالية.'
        : 'Your new password must be different from your current password.';
    case 'auth/requires-recent-login':
      return isAr
        ? 'لأمان حسابك، يرجى تسجيل الخروج ثم تسجيل الدخول مجدداً قبل تغيير كلمة المرور.'
        : 'For your security, please sign out and sign back in before changing your password.';
    case 'auth/too-many-requests':
      return isAr
        ? 'تم تجاوز عدد المحاولات المسموح به. انتظر بضع دقائق ثم أعد المحاولة.'
        : 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return isAr
        ? 'تعذّر الاتصال بالإنترنت. تحقق من الشبكة وأعد المحاولة.'
        : 'Network error. Check your internet connection and try again.';
    default:
      return isAr
        ? 'تعذّر تحديث كلمة المرور حالياً. يرجى المحاولة مرة أخرى.'
        : 'Could not update your password right now. Please try again.';
  }
}


