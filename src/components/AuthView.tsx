import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { SUBJECT_BRANDS } from '../utils/subjects';
import { SubjectLogoBadge } from './SubjectLogoBadge';
import {
  evaluatePasswordStrength,
  hasValidationErrors,
  mapFirebaseAuthError,
  validateEmail,
  validateLoginInput,
  validateSecurityPin,
  validateSignUpInput,
  type ValidationErrors,
} from '../utils/authValidation';
import {
  ApiRequestError,
  loginWithEmailPassword,
  resendVerificationEmail,
  setupTwoFactorPin,
  signUpWithEmailPassword,
  verifyEmailAddress,
  verifyTwoFactorPin,
  type ServerAuthUser,
  type TwoFactorChallengeResponse,
} from '../utils/sessionApi';
import type { AppTheme } from '../utils/theme';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';

type AuthMode = 'login' | 'signup';
type AuthStep = 'credentials' | 'verify-email' | 'two-factor';

interface AuthViewProps {
  theme: AppTheme;
  onToggleTheme: () => void;
  onServerAuthSuccess: (user: ServerAuthUser) => void;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * بوابة المصادقة الاحترافية لمنصة STEM G10
 * Hand-Designed Editorial Auth Portal:
 * - Strict real-time email validation & disposable domain blocklist
 * - Email verification link flow with Preview direct activation
 * - Live 5-criteria password checklist & strength bar
 * - Mandatory Non-OTP 2FA Secret Security PIN with 3-attempt temporary lockout
 */
export const AuthView: React.FC<AuthViewProps> = ({
  theme,
  onToggleTheme,
  onServerAuthSuccess,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [step, setStep] = useState<AuthStep>('credentials');

  // Form fields (in-memory React state only — never stored in localStorage)
  const [displayName, setDisplayName] = useState('');
  const [school, setSchool] = useState('');
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [securityPin, setSecurityPin] = useState('');
  const [confirmSecurityPin, setConfirmSecurityPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);

  // Email verification flow state
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');
  const [previewVerifyToken, setPreviewVerifyToken] = useState('');
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Mandatory 2FA Step 2 state
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<TwoFactorChallengeResponse | null>(null);
  const [twoFactorPin, setTwoFactorPin] = useState('');
  const [twoFactorConfirmPin, setTwoFactorConfirmPin] = useState('');
  const [remainingAttempts, setRemainingAttempts] = useState<number>(3);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [lockoutSecondsLeft, setLockoutSecondsLeft] = useState<number>(0);

  // Errors & submit loading states
  const [fieldErrors, setFieldErrors] = useState<ValidationErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Live email & password evaluation
  const liveEmailError = email.length > 0 || emailTouched ? validateEmail(email) : undefined;
  const isEmailValid = validateEmail(email) === undefined;
  const passwordStrength = evaluatePasswordStrength(password);
  const pinValidationError = securityPin.length > 0 ? validateSecurityPin(securityPin) : undefined;

  // Handle direct email verification link in URL (?verify_email=<token>)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenFromUrl = params.get('verify_email');
    if (!tokenFromUrl) return;

    let cancelled = false;
    setVerifyingEmail(true);
    setAuthError(null);
    verifyEmailAddress(tokenFromUrl)
      .then((res) => {
        if (cancelled) return;
        setEmail(res.email);
        setMode('login');
        setStep('credentials');
        setStatusMessage(`تم تأكيد البريد الإلكتروني (${res.email}) بنجاح. يمكنك الآن تسجيل الدخول.`);
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setAuthError(err instanceof Error ? err.message : 'رابط التفعيل غير صالح أو منتهي الصلاحية.');
      })
      .finally(() => {
        if (!cancelled) setVerifyingEmail(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Always start Email Verification and 2FA Step 2 cleanly at top of viewport
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [step]);

  // Live 1-second countdown timer when account is temporarily locked after 3 failed 2FA attempts
  useEffect(() => {
    if (!lockoutUntil) {
      setLockoutSecondsLeft(0);
      return;
    }

    const tick = (): void => {
      const diffSec = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (diffSec <= 0) {
        setLockoutUntil(0);
        setLockoutSecondsLeft(0);
        setRemainingAttempts(3);
      } else {
        setLockoutSecondsLeft(diffSec);
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutUntil]);

  const isLockedOut = lockoutSecondsLeft > 0;

  // Determine whether Step 1 submit button should be disabled (strict requirement)
  const isLoginSubmitDisabled =
    submitting ||
    googleLoading ||
    !isEmailValid ||
    password.length < 6 ||
    isLockedOut;

  const isSignUpSubmitDisabled =
    submitting ||
    googleLoading ||
    !isEmailValid ||
    displayName.trim().length < 2 ||
    !passwordStrength.isAcceptable ||
    password !== confirmPassword ||
    validateSecurityPin(securityPin) !== undefined ||
    securityPin.trim() !== confirmSecurityPin.trim();

  const isTwoFactorSubmitDisabled =
    submitting ||
    isLockedOut ||
    (twoFactorChallenge?.mode === 'setup'
      ? validateSecurityPin(twoFactorPin) !== undefined || twoFactorPin.trim() !== twoFactorConfirmPin.trim()
      : !/^\d{6}$/.test(twoFactorPin.trim()));

  const switchMode = (nextMode: AuthMode): void => {
    setMode(nextMode);
    setStep('credentials');
    setFieldErrors({});
    setAuthError(null);
    setStatusMessage(null);
    setPassword('');
    setConfirmPassword('');
    setSecurityPin('');
    setConfirmSecurityPin('');
    setTwoFactorChallenge(null);
    setTwoFactorPin('');
    setTwoFactorConfirmPin('');
  };

  const resetToLogin = (): void => {
    setStep('credentials');
    setMode('login');
    setTwoFactorChallenge(null);
    setTwoFactorPin('');
    setTwoFactorConfirmPin('');
    setPassword('');
    setAuthError(null);
  };

  /**
   * إرسال الخطوة الأولى: إنشاء حساب (يتطلب تفعيل البريد) أو تسجيل الدخول (ينتقل تلقائياً للخطوة الثانية 2FA)
   */
  const handleCredentialsSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setAuthError(null);
    setStatusMessage(null);
    setEmailTouched(true);

    const errors =
      mode === 'login'
        ? validateLoginInput({ email, password })
        : validateSignUpInput({
            displayName,
            school,
            email,
            password,
            confirmPassword,
            securityPin,
            confirmSecurityPin,
          });

    setFieldErrors(errors);
    if (hasValidationErrors(errors)) {
      return;
    }

    setSubmitting(true);
    try {
      const cleanEmail = email.trim();
      if (mode === 'signup') {
        const result = await signUpWithEmailPassword({
          displayName: displayName.trim(),
          school: school.trim(),
          email: cleanEmail,
          password,
          securityPin: securityPin.trim(),
        });

        setPassword('');
        setConfirmPassword('');
        setSecurityPin('');
        setConfirmSecurityPin('');
        setPendingVerifyEmail(result.email);
        setPreviewVerifyToken(result.previewVerificationToken);
        setStep('verify-email');
      } else {
        const challenge = await loginWithEmailPassword({
          email: cleanEmail,
          password,
        });

        // Clear password immediately and advance automatically to mandatory Step 2 (2FA PIN)
        setPassword('');
        setTwoFactorChallenge(challenge);
        setRemainingAttempts(challenge.remainingAttempts);
        setTwoFactorPin('');
        setTwoFactorConfirmPin('');
        setStep('two-factor');
      }
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.code === 'EMAIL_NOT_VERIFIED' && error.previewVerificationToken) {
          setPendingVerifyEmail(error.email || email.trim());
          setPreviewVerifyToken(error.previewVerificationToken);
          setAuthError(error.message);
          setStep('verify-email');
          return;
        }
        if (error.code === 'TWO_FACTOR_LOCKED' && error.lockedUntil) {
          setLockoutUntil(error.lockedUntil);
          setRemainingAttempts(0);
        }
      }
      setAuthError(error instanceof Error ? error.message : 'تعذّر إتمام الطلب. يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * تأكيد البريد الإلكتروني (عبر زر المعاينة التجريبي المحاكي للرابط المباشر)
   */
  const handlePreviewEmailVerify = async (): Promise<void> => {
    if (!previewVerifyToken) return;
    setVerifyingEmail(true);
    setAuthError(null);
    try {
      const res = await verifyEmailAddress(previewVerifyToken);
      setEmail(res.email);
      setPreviewVerifyToken('');
      setPendingVerifyEmail('');
      setMode('login');
      setStep('credentials');
      setStatusMessage(`تم تأكيد بريدك الإلكتروني (${res.email}) بنجاح. يمكنك الآن تسجيل الدخول.`);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'تعذّر تفعيل الحساب.');
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleResendVerification = async (): Promise<void> => {
    if (!pendingVerifyEmail) return;
    setResendingVerify(true);
    setAuthError(null);
    try {
      const res = await resendVerificationEmail(pendingVerifyEmail);
      setPreviewVerifyToken(res.previewVerificationToken);
      setStatusMessage('تم إنشاء رابط تفعيل جديد وإرساله إلى بريدك الإلكتروني.');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'تعذّر إعادة إرسال رابط التفعيل.');
    } finally {
      setResendingVerify(false);
    }
  };

  /**
   * إرسال الخطوة الثانية الإجبارية (التحقق الثنائي برمز PIN سري بدون OTP)
   */
  const handleTwoFactorSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!twoFactorChallenge || isLockedOut) return;
    setAuthError(null);

    if (twoFactorChallenge.mode === 'setup') {
      const pinErr = validateSecurityPin(twoFactorPin);
      if (pinErr) {
        setAuthError(pinErr);
        return;
      }
      if (twoFactorPin.trim() !== twoFactorConfirmPin.trim()) {
        setAuthError('رمزا الأمان غير متطابقين.');
        return;
      }
    } else if (!/^\d{6}$/.test(twoFactorPin.trim())) {
      setAuthError('أدخل رمز الأمان المكون من 6 أرقام.');
      return;
    }

    setSubmitting(true);
    try {
      const authenticatedUser =
        twoFactorChallenge.mode === 'setup'
          ? await setupTwoFactorPin({
              challengeToken: twoFactorChallenge.challengeToken,
              securityPin: twoFactorPin.trim(),
            })
          : await verifyTwoFactorPin({
              challengeToken: twoFactorChallenge.challengeToken,
              securityPin: twoFactorPin.trim(),
            });

      setTwoFactorPin('');
      setTwoFactorConfirmPin('');
      setTwoFactorChallenge(null);
      onServerAuthSuccess(authenticatedUser);
    } catch (error) {
      setTwoFactorPin('');
      if (error instanceof ApiRequestError) {
        if (typeof error.remainingAttempts === 'number') {
          setRemainingAttempts(error.remainingAttempts);
        }
        if (error.code === 'TWO_FACTOR_LOCKED' && error.lockedUntil) {
          setLockoutUntil(error.lockedUntil);
          setRemainingAttempts(0);
        }
      }
      setAuthError(error instanceof Error ? error.message : 'رمز الأمان غير صحيح.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async (): Promise<void> => {
    setAuthError(null);
    setFieldErrors({});
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
    } finally {
      setGoogleLoading(false);
    }
  };

  const checklistItems = [
    {
      id: 'length',
      passed: passwordStrength.checks.minLength,
      text: '8 أحرف على الأقل (يُفضل 12 حرفاً لأمان أعلى)',
    },
    {
      id: 'upper',
      passed: passwordStrength.checks.hasUppercase,
      text: 'حرف إنجليزي كبير واحد على الأقل (A-Z)',
    },
    {
      id: 'lower',
      passed: passwordStrength.checks.hasLowercase,
      text: 'حرف إنجليزي صغير واحد على الأقل (a-z)',
    },
    {
      id: 'number',
      passed: passwordStrength.checks.hasNumber,
      text: 'رقم واحد على الأقل (0-9)',
    },
    {
      id: 'special',
      passed: passwordStrength.checks.hasSpecial,
      text: 'رمز خاص واحد على الأقل (! @ # $ % & *)',
    },
  ];

  const displayEmailError = fieldErrors.email || liveEmailError;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Crisp Architectural Top Bar with STEM Chromatic Spectrum Ribbon */}
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-xs sticky top-0 z-30">
        <div className="h-1 w-full stem-spectrum-bar" aria-hidden="true" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <span className="font-display text-2xl font-bold tracking-tight text-[var(--ink)] whitespace-nowrap shrink-0">
            منصة STEM G10
          </span>

          <nav aria-label="التنقل الرئيسي" className="hidden sm:flex items-center gap-8 text-sm font-semibold">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-1.5 border-b-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'login' && step !== 'verify-email'
                  ? 'border-[var(--accent)] text-[var(--ink)]'
                  : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`py-1.5 border-b-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'signup'
                  ? 'border-[var(--accent)] text-[var(--ink)]'
                  : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              إنشاء حساب
            </button>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <PWAInstallButton />
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={submitting || googleLoading}
              className="hidden sm:inline-flex items-center justify-center px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--ink)] border border-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-45 rounded-[2px] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              الدخول بحساب Google
            </button>
          </div>
        </div>
      </header>

      {/* Asymmetric Vibrant Split Main Area */}
      <main className="flex-1 stem-ambient-hero">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-0 items-start">
            {/* Primary Asymmetric Auth Column (7 Cols) */}
            <section
              aria-labelledby="auth-heading"
              className="lg:col-span-7 lg:pl-12 lg:border-l lg:border-[var(--border)]"
            >
              {/* Status banner (e.g., email verified confirmation) */}
              {statusMessage && (
                <div
                  role="status"
                  className="mb-6 p-4 border border-[var(--ok)]/40 bg-[var(--ok)]/5 text-[var(--ink)] text-sm flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5" strokeWidth={1.7} aria-hidden="true" />
                  <p className="font-medium leading-relaxed">{statusMessage}</p>
                </div>
              )}

              {/* Server / Validation Error Banner (suppressed when dedicated 2FA lockout box is visible) */}
              {authError && !(step === 'two-factor' && isLockedOut) && (
                <div
                  role="alert"
                  className="mb-6 p-4 border border-[var(--err)]/45 bg-[var(--err)]/5 text-[var(--err)] text-sm flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.7} aria-hidden="true" />
                  <p className="font-semibold leading-relaxed">{authError}</p>
                </div>
              )}

              {/* ── STEP: EMAIL VERIFICATION LINK SCREEN ── */}
              {step === 'verify-email' && (
                <div className="space-y-6">
                  <div className="space-y-2 border-b border-[var(--border)] pb-6">
                    <h1 id="auth-heading" className="text-3xl sm:text-4xl font-bold text-[var(--ink)] leading-tight">
                      تأكيد البريد الإلكتروني
                    </h1>
                    <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                      أرسلنا رابط التفعيل إلى{' '}
                      <bdi dir="ltr" className="font-mono font-semibold text-[var(--ink)]">
                        {pendingVerifyEmail}
                      </bdi>
                      . يرجى تأكيد بريدك الإلكتروني للمتابعة.
                    </p>
                  </div>

                  {previewVerifyToken && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={handlePreviewEmailVerify}
                        disabled={verifyingEmail}
                        className="w-full py-3 px-5 bg-[var(--ink)] hover:bg-[var(--accent)] hover:text-[#FDFCF9] disabled:opacity-45 text-[var(--bg)] text-sm font-semibold rounded-[2px] transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {verifyingEmail ? (
                          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />
                        ) : (
                          <Check className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                        )}
                        <span>تأكيد البريد الإلكتروني الآن</span>
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[var(--border)]">
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={resendingVerify}
                      className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)] hover:text-[var(--accent)] transition-colors duration-150 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${resendingVerify ? 'animate-spin' : ''}`} strokeWidth={1.6} aria-hidden="true" />
                      <span>إعادة إرسال الرابط</span>
                    </button>

                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-sec)] hover:text-[var(--ink)] transition-colors duration-150 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.6} aria-hidden="true" />
                      <span>العودة إلى تسجيل الدخول</span>
                    </button>
                  </div>
                </div>
              )}

              {/* ── STEP 2: MANDATORY NON-OTP 2FA SECRET PIN SCREEN ── */}
              {step === 'two-factor' && twoFactorChallenge && (
                <div className="space-y-6">
                  <div className="space-y-2 border-b border-[var(--border)] pb-5">
                    <h1 id="auth-heading" className="text-3xl sm:text-4xl font-bold text-[var(--ink)] leading-tight">
                      {twoFactorChallenge.mode === 'setup' ? 'إعداد رمز الأمان' : 'تأكيد الهوية'}
                    </h1>
                    <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                      مرحباً <strong className="text-[var(--ink)]">{twoFactorChallenge.displayName}</strong>.{' '}
                      {twoFactorChallenge.mode === 'setup'
                        ? 'اختر رمز أمان من 6 أرقام للمتابعة.'
                        : 'أدخل رمز الأمان المكون من 6 أرقام للمتابعة.'}
                    </p>
                  </div>

                  {/* Lockout countdown panel or Remaining attempts indicator */}
                  {isLockedOut ? (
                    <div
                      role="alert"
                      className="p-5 border border-[var(--err)] bg-[var(--err)]/5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-sm font-bold text-[var(--err)]">
                          تم إيقاف المحاولات مؤقتاً
                        </span>
                        <span
                          dir="ltr"
                          className="font-mono text-lg font-bold text-[var(--err)] tabular-nums"
                        >
                          {formatCountdown(lockoutSecondsLeft)}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                        يرجى الانتظار حتى انتهاء الوقت قبل المحاولة مجدداً.
                      </p>
                    </div>
                  ) : (
                    twoFactorChallenge.mode === 'verify' && (
                      <div className="flex items-center justify-between px-4 py-3 border border-[var(--border)] bg-[var(--subtle)]/50 text-xs">
                        <span className="text-[var(--ink-sec)] font-medium">المحاولات المتبقية</span>
                        <span className="font-bold text-[var(--ink)] tabular-nums">
                          {remainingAttempts} من {twoFactorChallenge.maxAttempts}
                        </span>
                      </div>
                    )
                  )}

                  <form onSubmit={handleTwoFactorSubmit} noValidate className="space-y-4">
                    <div>
                      <label htmlFor="auth-2fa-pin" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                        {twoFactorChallenge.mode === 'setup' ? 'رمز الأمان (6 أرقام)' : 'رمز الأمان'}
                      </label>
                      <div className="relative">
                        <input
                          id="auth-2fa-pin"
                          name="twoFactorPin"
                          type={showPin ? 'text' : 'password'}
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={6}
                          dir="ltr"
                          autoFocus
                          disabled={isLockedOut || submitting}
                          value={twoFactorPin}
                          onChange={(e) => {
                            const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                            setTwoFactorPin(digitsOnly);
                            if (authError) setAuthError(null);
                          }}
                          placeholder="••••••"
                          className="w-full pl-11 pr-4 py-3 text-lg font-mono tracking-[0.4em] text-left bg-[var(--surface)] border border-[var(--ink)]/30 focus:border-[var(--accent)] rounded-[2px] disabled:opacity-45 transition-colors duration-150"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPin((p) => !p)}
                          aria-label={showPin ? 'إخفاء رمز الأمان' : 'إظهار رمز الأمان'}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          {showPin ? <EyeOff className="w-4 h-4" strokeWidth={1.6} /> : <Eye className="w-4 h-4" strokeWidth={1.6} />}
                        </button>
                      </div>
                    </div>

                    {twoFactorChallenge.mode === 'setup' && (
                      <div>
                        <label htmlFor="auth-2fa-confirm-pin" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                          تأكيد رمز الأمان
                        </label>
                        <input
                          id="auth-2fa-confirm-pin"
                          name="twoFactorConfirmPin"
                          type={showPin ? 'text' : 'password'}
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={6}
                          dir="ltr"
                          disabled={submitting}
                          value={twoFactorConfirmPin}
                          onChange={(e) => {
                            const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                            setTwoFactorConfirmPin(digitsOnly);
                          }}
                          placeholder="••••••"
                          className="w-full px-4 py-3 text-lg font-mono tracking-[0.4em] text-left bg-[var(--surface)] border border-[var(--ink)]/30 focus:border-[var(--accent)] rounded-[2px] transition-colors duration-150"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isTwoFactorSubmitDisabled}
                      className="w-full py-3 px-5 bg-[var(--ink)] hover:bg-[var(--accent)] hover:text-[#FDFCF9] disabled:bg-[var(--ink)]/35 disabled:cursor-not-allowed text-[var(--bg)] text-sm font-semibold rounded-[2px] transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />
                      ) : (
                        <KeyRound className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
                      )}
                      <span>
                        {twoFactorChallenge.mode === 'setup' ? 'حفظ ودخول' : 'دخول'}
                      </span>
                    </button>
                  </form>

                  <div className="pt-4 border-t border-[var(--border)]">
                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-sec)] hover:text-[var(--ink)] transition-colors duration-150 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.6} aria-hidden="true" />
                      <span>تغيير الحساب</span>
                    </button>
                  </div>
                </div>
              )}

              {/* ── STEP 1: LOGIN OR SIGN UP CREDENTIALS ── */}
              {step === 'credentials' && (
                <div className="space-y-6">
                  <div className="space-y-1.5">
                    <h1 id="auth-heading" className="text-3xl sm:text-4xl font-bold text-[var(--ink)] leading-tight">
                      {mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب'}
                    </h1>
                    <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                      {mode === 'login' ? 'أدخل بيانات حسابك للمتابعة.' : 'أدخل بياناتك لبدء الدراسة.'}
                    </p>
                  </div>

                  {/* Flat Architectural Mode Tabs */}
                  <div
                    role="tablist"
                    aria-label="نوع العملية"
                    className="grid grid-cols-2 border-b border-[var(--border)]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'login'}
                      onClick={() => switchMode('login')}
                      className={`py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors duration-150 cursor-pointer ${
                        mode === 'login'
                          ? 'border-[var(--accent)] text-[var(--ink)]'
                          : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
                      }`}
                    >
                      تسجيل الدخول
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signup'}
                      onClick={() => switchMode('signup')}
                      className={`py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors duration-150 cursor-pointer ${
                        mode === 'signup'
                          ? 'border-[var(--accent)] text-[var(--ink)]'
                          : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
                      }`}
                    >
                      إنشاء حساب
                    </button>
                  </div>

                  {/* Lockout notice on Login Step 1 if account is currently locked */}
                  {mode === 'login' && isLockedOut && (
                    <div
                      role="alert"
                      className="p-4 border border-[var(--err)] bg-[var(--err)]/5 flex items-center justify-between gap-4 text-sm"
                    >
                      <span className="font-semibold text-[var(--err)]">
                        تم إيقاف المحاولات مؤقتاً
                      </span>
                      <span dir="ltr" className="font-mono font-bold text-[var(--err)] tabular-nums">
                        {formatCountdown(lockoutSecondsLeft)}
                      </span>
                    </div>
                  )}

                  <form onSubmit={handleCredentialsSubmit} noValidate className="space-y-4">
                    {mode === 'signup' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="auth-display-name" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                            الاسم الكامل
                          </label>
                          <input
                            id="auth-display-name"
                            name="displayName"
                            type="text"
                            autoComplete="name"
                            value={displayName}
                            onChange={(e) => {
                              setDisplayName(e.target.value);
                              if (fieldErrors.displayName) {
                                setFieldErrors((prev) => ({ ...prev, displayName: undefined }));
                              }
                            }}
                            placeholder="مثال: عمر ممدوح"
                            aria-invalid={Boolean(fieldErrors.displayName)}
                            aria-describedby={fieldErrors.displayName ? 'err-display-name' : undefined}
                            className={`w-full px-3.5 py-2.5 text-sm bg-[var(--surface)] border rounded-[2px] transition-colors duration-150 ${
                              fieldErrors.displayName ? 'border-[var(--err)]' : 'border-[var(--ink)]/25 focus:border-[var(--accent)]'
                            }`}
                          />
                          {fieldErrors.displayName && (
                            <p id="err-display-name" role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                              {fieldErrors.displayName}
                            </p>
                          )}
                        </div>

                        <div>
                          <label htmlFor="auth-school" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                            المدرسة <span className="text-[var(--ink-muted)] font-normal">(اختياري)</span>
                          </label>
                          <input
                            id="auth-school"
                            name="school"
                            type="text"
                            value={school}
                            onChange={(e) => setSchool(e.target.value)}
                            placeholder="مثال: STEM El-Arish"
                            className="w-full px-3.5 py-2.5 text-sm bg-[var(--surface)] border border-[var(--ink)]/25 focus:border-[var(--accent)] rounded-[2px] transition-colors duration-150"
                          />
                        </div>
                      </div>
                    )}

                    {/* Strict Real-Time Email Field */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="auth-email" className="block text-sm font-semibold text-[var(--ink)]">
                          البريد الإلكتروني
                        </label>
                        {email.length > 0 && isEmailValid && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ok)]">
                            <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                            <span>بريد صالح</span>
                          </span>
                        )}
                      </div>
                      <input
                        id="auth-email"
                        name="email"
                        type="email"
                        dir="ltr"
                        autoComplete="email"
                        value={email}
                        onBlur={() => setEmailTouched(true)}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setEmailTouched(true);
                          if (fieldErrors.email) {
                            setFieldErrors((prev) => ({ ...prev, email: undefined }));
                          }
                        }}
                        placeholder="student@stem.edu.eg"
                        aria-invalid={Boolean(displayEmailError)}
                        aria-describedby={displayEmailError ? 'err-email' : undefined}
                        className={`w-full px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border rounded-[2px] transition-colors duration-150 ${
                          displayEmailError
                            ? 'border-[var(--err)]'
                            : email.length > 0 && isEmailValid
                              ? 'border-[var(--ok)]'
                              : 'border-[var(--ink)]/25 focus:border-[var(--accent)]'
                        }`}
                      />
                      {displayEmailError && (
                        <p id="err-email" role="alert" className="mt-1.5 text-xs font-semibold text-[var(--err)]">
                          {displayEmailError}
                        </p>
                      )}
                    </div>

                    {/* Password Field + Toggle + Live Strength Bar & 5-Point Checklist */}
                    <div>
                      <label htmlFor="auth-password" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                        كلمة المرور
                      </label>
                      <div className="relative">
                        <input
                          id="auth-password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          dir="ltr"
                          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (fieldErrors.password) {
                              setFieldErrors((prev) => ({ ...prev, password: undefined }));
                            }
                          }}
                          placeholder="••••••••••••"
                          aria-invalid={Boolean(fieldErrors.password)}
                          aria-describedby={fieldErrors.password ? 'err-password' : undefined}
                          className={`w-full pl-11 pr-3.5 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border rounded-[2px] transition-colors duration-150 ${
                            fieldErrors.password ? 'border-[var(--err)]' : 'border-[var(--ink)]/25 focus:border-[var(--accent)]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                          className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {fieldErrors.password && (
                        <p id="err-password" role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                          {fieldErrors.password}
                        </p>
                      )}

                      {/* Live Password Strength Bar & Interactive 5-Item Checklist (Sign Up) */}
                      {mode === 'signup' && (
                        <div className="mt-3 p-4 border border-[var(--border)] bg-[var(--subtle)]/45 space-y-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[var(--ink-sec)]">مستوى قوة كلمة المرور</span>
                              <span
                                data-testid="password-strength-label"
                                className={`font-bold ${
                                  passwordStrength.level === 'empty'
                                    ? 'text-[var(--ink-muted)]'
                                    : passwordStrength.level === 'weak'
                                      ? 'text-[var(--err)]'
                                      : passwordStrength.level === 'medium'
                                        ? 'text-[var(--accent)]'
                                        : 'text-[var(--ok)]'
                                }`}
                              >
                                {passwordStrength.labelAr}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
                              <div
                                className={`h-1.5 transition-colors duration-150 ${
                                  passwordStrength.level === 'weak'
                                    ? 'bg-[var(--err)]'
                                    : passwordStrength.level === 'medium'
                                      ? 'bg-[var(--accent)]'
                                      : passwordStrength.level === 'strong'
                                        ? 'bg-[var(--ok)]'
                                        : 'bg-[var(--border)]'
                                }`}
                              />
                              <div
                                className={`h-1.5 transition-colors duration-150 ${
                                  passwordStrength.level === 'medium'
                                    ? 'bg-[var(--accent)]'
                                    : passwordStrength.level === 'strong'
                                      ? 'bg-[var(--ok)]'
                                      : 'bg-[var(--border)]'
                                }`}
                              />
                              <div
                                className={`h-1.5 transition-colors duration-150 ${
                                  passwordStrength.level === 'strong' ? 'bg-[var(--ok)]' : 'bg-[var(--border)]'
                                }`}
                              />
                            </div>
                          </div>

                          <ul aria-label="شروط قوة كلمة المرور" className="space-y-1.5 text-xs">
                            {checklistItems.map((item) => (
                              <li
                                key={item.id}
                                className={`flex items-center gap-2 transition-colors duration-150 ${
                                  item.passed ? 'text-[var(--ok)] font-semibold' : 'text-[var(--ink-sec)]'
                                }`}
                              >
                                {item.passed ? (
                                  <Check className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" strokeWidth={2.2} aria-hidden="true" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" strokeWidth={1.6} aria-hidden="true" />
                                )}
                                <span>{item.text}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {mode === 'signup' && (
                      <>
                        <div>
                          <label htmlFor="auth-confirm-password" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                            تأكيد كلمة المرور
                          </label>
                          <input
                            id="auth-confirm-password"
                            name="confirmPassword"
                            type={showPassword ? 'text' : 'password'}
                            dir="ltr"
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => {
                              setConfirmPassword(e.target.value);
                              if (fieldErrors.confirmPassword) {
                                setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                              }
                            }}
                            placeholder="أعد كتابة كلمة المرور"
                            aria-invalid={Boolean(fieldErrors.confirmPassword || (confirmPassword && password !== confirmPassword))}
                            className={`w-full px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border rounded-[2px] transition-colors duration-150 ${
                              fieldErrors.confirmPassword || (confirmPassword && password !== confirmPassword)
                                ? 'border-[var(--err)]'
                                : 'border-[var(--ink)]/25 focus:border-[var(--accent)]'
                            }`}
                          />
                          {(fieldErrors.confirmPassword || (confirmPassword && password !== confirmPassword)) && (
                            <p id="err-confirm-password" role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                              {fieldErrors.confirmPassword || 'كلمتا المرور غير متطابقتين.'}
                            </p>
                          )}
                        </div>

                        {/* Security PIN Setup on Sign Up */}
                        <div className="pt-4 border-t border-[var(--border)] space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label htmlFor="auth-pin" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                                رمز الأمان (6 أرقام)
                              </label>
                              <div className="relative">
                                <input
                                  id="auth-pin"
                                  name="securityPin"
                                  type={showPin ? 'text' : 'password'}
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  maxLength={6}
                                  dir="ltr"
                                  value={securityPin}
                                  onChange={(e) => {
                                    setSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                                    if (fieldErrors.securityPin) {
                                      setFieldErrors((prev) => ({ ...prev, securityPin: undefined }));
                                    }
                                  }}
                                  placeholder="••••••"
                                  aria-invalid={Boolean(fieldErrors.securityPin || pinValidationError)}
                                  className={`w-full pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-[0.3em] text-left bg-[var(--surface)] border rounded-[2px] transition-colors duration-150 ${
                                    fieldErrors.securityPin || pinValidationError
                                      ? 'border-[var(--err)]'
                                      : 'border-[var(--ink)]/25 focus:border-[var(--accent)]'
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowPin((p) => !p)}
                                  aria-label={showPin ? 'إخفاء رمز الأمان' : 'إظهار رمز الأمان'}
                                  className="absolute left-2 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
                                >
                                  {showPin ? <EyeOff className="w-3.5 h-3.5" strokeWidth={1.6} /> : <Eye className="w-3.5 h-3.5" strokeWidth={1.6} />}
                                </button>
                              </div>
                              {(fieldErrors.securityPin || pinValidationError) && (
                                <p role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                                  {fieldErrors.securityPin || pinValidationError}
                                </p>
                              )}
                            </div>

                            <div>
                              <label htmlFor="auth-confirm-pin" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                                تأكيد رمز الأمان
                              </label>
                              <input
                                id="auth-confirm-pin"
                                name="confirmSecurityPin"
                                type={showPin ? 'text' : 'password'}
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={6}
                                dir="ltr"
                                value={confirmSecurityPin}
                                onChange={(e) => {
                                  setConfirmSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                                  if (fieldErrors.confirmSecurityPin) {
                                    setFieldErrors((prev) => ({ ...prev, confirmSecurityPin: undefined }));
                                  }
                                }}
                                placeholder="••••••"
                                aria-invalid={Boolean(
                                  fieldErrors.confirmSecurityPin ||
                                    (confirmSecurityPin && securityPin !== confirmSecurityPin),
                                )}
                                className={`w-full px-3.5 py-2.5 text-sm font-mono tracking-[0.3em] text-left bg-[var(--surface)] border rounded-[2px] transition-colors duration-150 ${
                                  fieldErrors.confirmSecurityPin ||
                                  (confirmSecurityPin && securityPin !== confirmSecurityPin)
                                    ? 'border-[var(--err)]'
                                    : 'border-[var(--ink)]/25 focus:border-[var(--accent)]'
                                }`}
                              />
                              {(fieldErrors.confirmSecurityPin ||
                                (confirmSecurityPin && securityPin !== confirmSecurityPin)) && (
                                <p role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                                  {fieldErrors.confirmSecurityPin || 'رمزا الأمان غير متطابقين.'}
                                </p>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-[var(--ink-sec)]">
                            يُستخدم رمز الأمان لتأكيد هويتك عند تسجيل الدخول.
                          </p>
                        </div>
                      </>
                    )}

                    {/* Unified Primary Submit Button — Strictly Disabled Until Validation Passes */}
                    <button
                      type="submit"
                      disabled={mode === 'login' ? isLoginSubmitDisabled : isSignUpSubmitDisabled}
                      className="w-full py-3 px-5 mt-2 bg-[var(--accent)] hover:bg-[#1D4ED8] disabled:bg-[var(--ink)]/25 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg shadow-xs transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />}
                      <span>{mode === 'login' ? 'متابعة' : 'إنشاء حساب'}</span>
                    </button>
                  </form>

                  {/* Secondary Google Option */}
                  <div className="pt-4 border-t border-[var(--border)]">
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={submitting || googleLoading}
                      className="w-full py-2.5 px-4 border border-[var(--ink)] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-45 text-sm font-semibold rounded-[2px] transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {googleLoading && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />}
                      <span>المتابعة بحساب Google</span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Secondary Asymmetric Vibrant STEM Index Column (5 Cols) */}
            <aside className="lg:col-span-5 lg:pr-12 space-y-7">
              {/* Single Eye-Drawing Typographic Focal Anchor */}
              <div className="border-b border-[var(--border)] pb-7 space-y-3">
                <p className="text-xs font-semibold text-[var(--accent)]">منهج الصف الأول الثانوي · الفصل الدراسي الأول</p>
                <div className="flex items-baseline gap-4">
                  <span className="font-display text-7xl sm:text-8xl font-bold text-[var(--accent)] leading-none tabular-nums">
                    828
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-base font-bold text-[var(--ink)]">سؤالاً تفاعلياً</p>
                    <p className="text-xs text-[var(--ink-sec)] tabular-nums">في 13 مادة دراسية كاملة</p>
                  </div>
                </div>
                <p className="text-sm text-[var(--ink-sec)] leading-relaxed pt-1">
                  بنك امتحانات مقسّم إلى 4 مراحل لكل مادة مع الشرح الثنائي، تحدي قواعد اللغة الإنجليزية C1 (44 سؤالاً)، ولوحة المتصدرين.
                </p>
              </div>

              {/* Colorful Editorial Study Index */}
              <ol className="divide-y divide-[var(--border)]">
                <li className="py-3.5 first:pt-0 space-y-1">
                  <div className="text-xs font-mono font-bold text-[#2563EB] dark:text-[#60A5FA]">01</div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">امتحانات مقسّمة إلى 4 مراحل</h2>
                  <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                    محاكاة لامتحان الفاينل بوقت محدد أو تدريب فوري مع شرح مفصل لكل سؤال.
                  </p>
                </li>
                <li className="py-3.5 space-y-1">
                  <div className="text-xs font-mono font-bold text-[#059669] dark:text-[#34D399]">02</div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">الشرح الثنائي وخطة المذاكرة</h2>
                  <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                    ملخصات منظمة حسب نواتج التعلم (LOs) ومكتبة فيديوهات شاملة لكل درس.
                  </p>
                </li>
                <li className="py-3.5 space-y-1">
                  <div className="text-xs font-mono font-bold text-[#EA580C] dark:text-[#FB923C]">03</div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">لوحة المتصدرين</h2>
                  <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                    تابع متوسط درجاتك وترتيبك بين الطلاب بعد كل امتحان تُنهيه داخل المنصة.
                  </p>
                </li>
              </ol>

              {/* Vibrant 13-Subject Bespoke Logo Showcase */}
              <div className="border-t border-[var(--border)] pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[var(--ink)]">المواد الدراسية (13 مادة)</p>
                  <span className="text-[11px] font-mono text-[var(--ink-sec)]">STEM G10</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2">
                  {SUBJECT_BRANDS.map((subj) => (
                    <div
                      key={subj.id}
                      className="flex items-center gap-2 p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)]"
                    >
                      <SubjectLogoBadge subjectKey={subj.id} size="sm" />
                      <span className="text-[11px] font-semibold text-[var(--ink)] truncate">{subj.nameAr}</span>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--ink-sec)]">
          <span>منصة STEM G10 الدراسية · الصف الأول الثانوي</span>
          <span>تحت انشاء و تطوير عمر ممدوح و سيف الدين — مدرسة ستيم العريش</span>
        </div>
      </footer>
    </div>
  );
};
