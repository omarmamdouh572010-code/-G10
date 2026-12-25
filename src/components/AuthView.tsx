import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { motion } from 'framer-motion';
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
import { BUTTON_TAP } from '../utils/motion';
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
import { useAppLanguage } from '../hooks/useAppLanguage';
import { LanguageToggleButton } from './LanguageToggleButton';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { ResetPasswordActionModal } from './ResetPasswordActionModal';

type AuthMode = 'login' | 'signup';
type AuthStep = 'credentials' | 'verify-email' | 'two-factor';

interface AuthViewProps {
  theme: AppTheme;
  onToggleTheme: () => void;
  onServerAuthSuccess: (user: ServerAuthUser) => void;
  initialMode?: 'login' | 'signup';
  onBackToLanding?: () => void;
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
  initialMode = 'login',
  onBackToLanding,
}) => {
  const { lang, t } = useAppLanguage();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [step, setStep] = useState<AuthStep>('credentials');
  const [transitionDir, setTransitionDir] = useState<'none' | 'forward' | 'backward'>('none');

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
  const [forgotModalOpen, setForgotModalOpen] = useState(false);
  const [firebaseResetOobCode, setFirebaseResetOobCode] = useState<string | null>(null);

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
        setStatusMessage(
          t(
            `Email address (${res.email}) verified successfully. You can now sign in.`,
            `تم تأكيد البريد الإلكتروني (${res.email}) بنجاح. يمكنك الآن تسجيل الدخول.`,
          ),
        );
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setAuthError(
          err instanceof Error
            ? err.message
            : t('Verification link is invalid or expired.', 'رابط التفعيل غير صالح أو منتهي الصلاحية.'),
        );
      })
      .finally(() => {
        if (!cancelled) setVerifyingEmail(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Handle Firebase password reset action link (?mode=resetPassword&oobCode=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const actionMode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (actionMode === 'resetPassword' && oobCode) {
      setFirebaseResetOobCode(oobCode);
    }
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
    if (nextMode === mode && step === 'credentials') {
      return;
    }
    setTransitionDir(nextMode === 'signup' ? 'forward' : 'backward');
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
    setTransitionDir('backward');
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
      setAuthError(
        error instanceof Error
          ? error.message
          : t('Unable to complete the request. Please try again.', 'تعذّر إتمام الطلب. يرجى المحاولة مرة أخرى.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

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
      setStatusMessage(
        t(
          `Your email (${res.email}) has been verified. You can now sign in.`,
          `تم تأكيد بريدك الإلكتروني (${res.email}) بنجاح. يمكنك الآن تسجيل الدخول.`,
        ),
      );
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : t('Unable to activate account.', 'تعذّر تفعيل الحساب.'),
      );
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
      setStatusMessage(
        t(
          'A new verification link has been sent to your email address.',
          'تم إنشاء رابط تفعيل جديد وإرساله إلى بريدك الإلكتروني.',
        ),
      );
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : t('Unable to resend verification link.', 'تعذّر إعادة إرسال رابط التفعيل.'),
      );
    } finally {
      setResendingVerify(false);
    }
  };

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
        setAuthError(t('Security PINs do not match.', 'رمزا الأمان غير متطابقين.'));
        return;
      }
    } else if (!/^\d{6}$/.test(twoFactorPin.trim())) {
      setAuthError(t('Enter your 6-digit Security PIN.', 'أدخل رمز الأمان المكون من 6 أرقام.'));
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
      setAuthError(
        error instanceof Error
          ? error.message
          : t('Incorrect Security PIN.', 'رمز الأمان غير صحيح.'),
      );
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
      setAuthError(mapFirebaseAuthError(error, lang));
    } finally {
      setGoogleLoading(false);
    }
  };

  const checklistItems = [
    {
      id: 'length',
      passed: passwordStrength.checks.minLength,
      text: t('At least 8 characters (12+ recommended)', '8 أحرف على الأقل (يُفضل 12 حرفاً لأمان أعلى)'),
    },
    {
      id: 'upper',
      passed: passwordStrength.checks.hasUppercase,
      text: t('At least one uppercase letter (A-Z)', 'حرف إنجليزي كبير واحد على الأقل (A-Z)'),
    },
    {
      id: 'lower',
      passed: passwordStrength.checks.hasLowercase,
      text: t('At least one lowercase letter (a-z)', 'حرف إنجليزي صغير واحد على الأقل (a-z)'),
    },
    {
      id: 'number',
      passed: passwordStrength.checks.hasNumber,
      text: t('At least one number (0-9)', 'رقم واحد على الأقل (0-9)'),
    },
    {
      id: 'special',
      passed: passwordStrength.checks.hasSpecial,
      text: t('At least one special character (! @ # $ % & *)', 'رمز خاص واحد على الأقل (! @ # $ % & *)'),
    },
  ];

  const strengthLabel =
    passwordStrength.level === 'strong'
      ? t('Strong', 'قوية')
      : passwordStrength.level === 'medium'
        ? t('Medium', 'متوسطة')
        : passwordStrength.level === 'weak'
          ? t('Weak', 'ضعيفة')
          : t('Enter password', 'أدخل كلمة المرور');

  const displayEmailError = fieldErrors.email || liveEmailError;

  const isRtl = lang === 'ar';
  const modeTransitionClass =
    transitionDir === 'none'
      ? ''
      : transitionDir === 'forward'
        ? isRtl
          ? 'auth-slide-fade-left'
          : 'auth-slide-fade-right'
        : isRtl
          ? 'auth-slide-fade-right'
          : 'auth-slide-fade-left';

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Crisp Architectural Top Bar with STEM Chromatic Spectrum Ribbon */}
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-xs sticky top-0 z-30">
        <div className="h-1 w-full stem-spectrum-bar" aria-hidden="true" />
        <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {onBackToLanding ? (
            <button
              type="button"
              onClick={onBackToLanding}
              data-testid="auth-back-to-landing"
              aria-label={t('Back to STEMate welcome page', 'العودة للصفحة الترحيبية')}
              className="flex items-center gap-2.5 shrink-0 text-start cursor-pointer group"
            >
              <img src="/icon.svg" alt="" className="w-8 h-8 rounded-xl shadow-xs shrink-0" aria-hidden="true" />
              <div className="flex flex-col leading-none">
                <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors whitespace-nowrap">
                  STEMate
                </span>
                <span className="hidden sm:inline text-[10px] font-semibold text-[var(--ink-muted)] tracking-tight" dir="ltr">
                  Your Smart Companion for STEM Grade 10
                </span>
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-2.5 shrink-0">
              <img src="/icon.svg" alt="" className="w-8 h-8 rounded-xl shadow-xs shrink-0" aria-hidden="true" />
              <div className="flex flex-col leading-none">
                <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[var(--ink)] whitespace-nowrap">
                  STEMate
                </span>
                <span className="hidden sm:inline text-[10px] font-semibold text-[var(--ink-muted)] tracking-tight" dir="ltr">
                  Your Smart Companion for STEM Grade 10
                </span>
              </div>
            </div>
          )}

          <nav aria-label={t('Primary Navigation', 'التنقل الرئيسي')} className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-semibold">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-1.5 border-b-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'login' && step !== 'verify-email'
                  ? 'border-[var(--accent)] text-[var(--ink)]'
                  : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              {t('Sign In', 'تسجيل الدخول')}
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
              {t('Create Account', 'إنشاء حساب')}
            </button>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageToggleButton />
            <PWAInstallButton />
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={submitting || googleLoading}
              className="hidden lg:inline-flex items-center justify-center px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--ink)] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-45 rounded-xl transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              {t('Sign in with Google', 'الدخول بحساب Google')}
            </button>
          </div>
        </div>
      </header>

      {/* Asymmetric Vibrant Split Main Area */}
      <main className="flex-1 stem-ambient-hero">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-0 items-start">
            {/* Primary Asymmetric Auth Column (7 Cols) */}
            <section
              aria-labelledby="auth-heading"
              className="min-w-0 lg:col-span-7 lg:pe-12 lg:border-e lg:border-[var(--border)]"
            >
              {statusMessage && (
                <div
                  role="status"
                  className="mb-6 p-4 rounded-xl border border-[var(--ok)]/40 bg-[var(--ok)]/5 text-[var(--ink)] text-sm flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5" strokeWidth={1.7} aria-hidden="true" />
                  <p className="font-medium leading-relaxed">{statusMessage}</p>
                </div>
              )}

              {authError && !(step === 'two-factor' && isLockedOut) && (
                <div
                  role="alert"
                  className="mb-6 p-4 rounded-xl border border-[var(--err)]/45 bg-[var(--err)]/5 text-[var(--err)] text-sm flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.7} aria-hidden="true" />
                  <p className="font-semibold leading-relaxed">{authError}</p>
                </div>
              )}

              {/* ── STEP: EMAIL VERIFICATION LINK SCREEN ── */}
              {step === 'verify-email' && (
                <div key="step-verify-email" className={`space-y-6 ${isRtl ? 'auth-slide-fade-left' : 'auth-slide-fade-right'}`}>
                  <div className="space-y-2 border-b border-[var(--border)] pb-6">
                    <h1 id="auth-heading" className="text-3xl sm:text-4xl font-bold text-[var(--ink)] leading-tight">
                      {t('Verify Your Email', 'تأكيد البريد الإلكتروني')}
                    </h1>
                    <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                      {t('We sent a verification link to ', 'أرسلنا رابط التفعيل إلى ')}
                      <bdi dir="ltr" className="font-mono font-semibold text-[var(--ink)]">
                        {pendingVerifyEmail}
                      </bdi>
                      {t('. Please confirm your email to continue.', '. يرجى تأكيد بريدك الإلكتروني للمتابعة.')}
                    </p>
                  </div>

                  {previewVerifyToken && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={handlePreviewEmailVerify}
                        disabled={verifyingEmail}
                        className="w-full py-3 px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-sm font-semibold rounded-xl transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                      >
                        {verifyingEmail ? (
                          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />
                        ) : (
                          <Check className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                        )}
                        <span>{t('Verify Email Now', 'تأكيد البريد الإلكتروني الآن')}</span>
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
                      <span>{t('Resend Verification Link', 'إعادة إرسال الرابط')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-sec)] hover:text-[var(--ink)] transition-colors duration-150 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.6} aria-hidden="true" />
                      <span>{t('Back to Sign In', 'العودة إلى تسجيل الدخول')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* ── STEP 2: MANDATORY NON-OTP 2FA SECRET PIN SCREEN ── */}
              {step === 'two-factor' && twoFactorChallenge && (
                <div key="step-two-factor" className={`space-y-6 ${isRtl ? 'auth-slide-fade-left' : 'auth-slide-fade-right'}`}>
                  <div className="space-y-2 border-b border-[var(--border)] pb-5">
                    <h1 id="auth-heading" className="text-3xl sm:text-4xl font-bold text-[var(--ink)] leading-tight">
                      {twoFactorChallenge.mode === 'setup'
                        ? t('Set Up Security PIN', 'إعداد رمز الأمان')
                        : t('Verify Identity', 'تأكيد الهوية')}
                    </h1>
                    <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                      {t('Welcome, ', 'مرحباً ')}
                      <strong className="text-[var(--ink)]">{twoFactorChallenge.displayName}</strong>.{' '}
                      {twoFactorChallenge.mode === 'setup'
                        ? t('Choose a 6-digit Security PIN to continue.', 'اختر رمز أمان من 6 أرقام للمتابعة.')
                        : t('Enter your 6-digit Security PIN to continue.', 'أدخل رمز الأمان المكون من 6 أرقام للمتابعة.')}
                    </p>
                  </div>

                  {isLockedOut ? (
                    <div
                      role="alert"
                      className="p-5 rounded-xl border border-[var(--err)] bg-[var(--err)]/5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-sm font-bold text-[var(--err)]">
                          {t('Too many attempts — temporarily locked', 'تم إيقاف المحاولات مؤقتاً')}
                        </span>
                        <span dir="ltr" className="font-mono text-lg font-bold text-[var(--err)] tabular-nums">
                          {formatCountdown(lockoutSecondsLeft)}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                        {t(
                          'Please wait for the timer to expire before trying again.',
                          'يرجى الانتظار حتى انتهاء الوقت قبل المحاولة مجدداً.',
                        )}
                      </p>
                    </div>
                  ) : (
                    twoFactorChallenge.mode === 'verify' && (
                      <div className="flex items-center justify-between px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--subtle)]/50 text-xs">
                        <span className="text-[var(--ink-sec)] font-medium">
                          {t('Remaining attempts', 'المحاولات المتبقية')}
                        </span>
                        <span className="font-bold text-[var(--ink)] tabular-nums">
                          {t(
                            `${remainingAttempts} of ${twoFactorChallenge.maxAttempts}`,
                            `${remainingAttempts} من ${twoFactorChallenge.maxAttempts}`,
                          )}
                        </span>
                      </div>
                    )
                  )}

                  <form onSubmit={handleTwoFactorSubmit} noValidate className="space-y-4">
                    <div>
                      <label htmlFor="auth-2fa-pin" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                        {twoFactorChallenge.mode === 'setup'
                          ? t('Security PIN (6 digits)', 'رمز الأمان (6 أرقام)')
                          : t('Security PIN', 'رمز الأمان')}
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
                          className="w-full ps-4 pe-11 py-3 text-lg font-mono tracking-[0.4em] text-left bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--accent)] rounded-xl disabled:opacity-45 transition-colors duration-150"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPin((p) => !p)}
                          aria-label={showPin ? t('Hide Security PIN', 'إخفاء رمز الأمان') : t('Show Security PIN', 'إظهار رمز الأمان')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          {showPin ? <EyeOff className="w-4 h-4" strokeWidth={1.6} /> : <Eye className="w-4 h-4" strokeWidth={1.6} />}
                        </button>
                      </div>
                    </div>

                    {twoFactorChallenge.mode === 'setup' && (
                      <div>
                        <label htmlFor="auth-2fa-confirm-pin" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                          {t('Confirm Security PIN', 'تأكيد رمز الأمان')}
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
                          className="w-full px-4 py-3 text-lg font-mono tracking-[0.4em] text-left bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--accent)] rounded-xl transition-colors duration-150"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isTwoFactorSubmitDisabled}
                      className="w-full py-3 px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--ink)]/25 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />
                      ) : (
                        <KeyRound className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
                      )}
                      <span>
                        {twoFactorChallenge.mode === 'setup'
                          ? t('Save & Enter STEMate', 'حفظ ودخول')
                          : t('Sign In', 'دخول')}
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
                      <span>{t('Switch Account', 'تغيير الحساب')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* ── STEP 1: LOGIN OR SIGN UP CREDENTIALS ── */}
              {step === 'credentials' && (
                <div className="space-y-6 overflow-x-clip">
                  <div key={`auth-header-${mode}`} className={`space-y-1.5 ${modeTransitionClass}`}>
                    <h1 id="auth-heading" className="text-3xl sm:text-4xl font-bold text-[var(--ink)] leading-tight">
                      {mode === 'login' ? t('Welcome back', 'أهلاً بك من جديد') : t('Create your account', 'أنشئ حسابك')}
                    </h1>
                    <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                      {mode === 'login'
                        ? t('Sign in to pick up right where you left off.', 'سجّل دخولك لتكمل مذاكرتك من حيث توقفت.')
                        : t('Join STEMate to practice Grade 10 STEM topics and track your rank.', 'انضم إلى STEMate للتدريب على منهج أولى ثانوي ستيم ومتابعة ترتيبك.')}
                    </p>
                  </div>

                  {/* Flat Architectural Mode Tabs with Smooth Gliding Indicator */}
                  <div
                    role="tablist"
                    aria-label={t('Authentication Mode', 'نوع العملية')}
                    className="relative grid grid-cols-2 border-b border-[var(--border)]"
                  >
                    <button
                      type="button"
                      role="tab"
                      id="auth-tab-login"
                      aria-selected={mode === 'login'}
                      aria-controls="auth-credentials-panel"
                      onClick={() => switchMode('login')}
                      className={`py-2.5 text-sm font-semibold transition-colors duration-200 cursor-pointer ${
                        mode === 'login'
                          ? 'text-[var(--ink)]'
                          : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {t('Sign In', 'تسجيل الدخول')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      id="auth-tab-signup"
                      aria-selected={mode === 'signup'}
                      aria-controls="auth-credentials-panel"
                      onClick={() => switchMode('signup')}
                      className={`py-2.5 text-sm font-semibold transition-colors duration-200 cursor-pointer ${
                        mode === 'signup'
                          ? 'text-[var(--ink)]'
                          : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {t('Create Account', 'إنشاء حساب')}
                    </button>
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-0 start-0 h-[2px] w-1/2 bg-[var(--accent)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        mode === 'signup'
                          ? isRtl
                            ? '-translate-x-full'
                            : 'translate-x-full'
                          : 'translate-x-0'
                      }`}
                    />
                  </div>

                  <div
                    key={`auth-panel-${mode}`}
                    id="auth-credentials-panel"
                    role="tabpanel"
                    aria-labelledby={mode === 'login' ? 'auth-tab-login' : 'auth-tab-signup'}
                    className={`space-y-6 ${modeTransitionClass}`}
                  >
                  {mode === 'login' && isLockedOut && (
                    <div
                      role="alert"
                      className="p-4 rounded-xl border border-[var(--err)] bg-[var(--err)]/5 flex items-center justify-between gap-4 text-sm"
                    >
                      <span className="font-semibold text-[var(--err)]">
                        {t('Too many attempts — temporarily locked', 'تم إيقاف المحاولات مؤقتاً')}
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
                            {t('Full Name', 'الاسم الكامل')}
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
                            placeholder={t('e.g., Omar Mamdouh', 'مثال: عمر ممدوح')}
                            aria-invalid={Boolean(fieldErrors.displayName)}
                            aria-describedby={fieldErrors.displayName ? 'err-display-name' : undefined}
                            className={`w-full px-3.5 py-2.5 text-sm bg-[var(--surface)] border rounded-xl transition-colors duration-150 ${
                              fieldErrors.displayName ? 'border-[var(--err)]' : 'border-[var(--border)] focus:border-[var(--accent)]'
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
                            {t('STEM School', 'المدرسة')}{' '}
                            <span className="text-[var(--ink-muted)] font-normal">
                              {t('(optional)', '(اختياري)')}
                            </span>
                          </label>
                          <input
                            id="auth-school"
                            name="school"
                            type="text"
                            value={school}
                            onChange={(e) => setSchool(e.target.value)}
                            placeholder={t('e.g., STEM El-Arish', 'مثال: STEM El-Arish')}
                            className="w-full px-3.5 py-2.5 text-sm bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--accent)] rounded-xl transition-colors duration-150"
                          />
                        </div>
                      </div>
                    )}

                    {/* Strict Real-Time Email Field */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="auth-email" className="block text-sm font-semibold text-[var(--ink)]">
                          {t('Email Address', 'البريد الإلكتروني')}
                        </label>
                        {email.length > 0 && isEmailValid && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ok)]">
                            <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                            <span>{t('Valid email', 'بريد صالح')}</span>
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
                        className={`w-full px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border rounded-xl transition-colors duration-150 ${
                          displayEmailError
                            ? 'border-[var(--err)]'
                            : email.length > 0 && isEmailValid
                              ? 'border-[var(--ok)]'
                              : 'border-[var(--border)] focus:border-[var(--accent)]'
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
                        {t('Password', 'كلمة المرور')}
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
                          className={`w-full ps-3.5 pe-11 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border rounded-xl transition-colors duration-150 ${
                            fieldErrors.password ? 'border-[var(--err)]' : 'border-[var(--border)] focus:border-[var(--accent)]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? t('Hide password', 'إخفاء كلمة المرور') : t('Show password', 'إظهار كلمة المرور')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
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
                      {mode === 'login' && (
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            data-testid="forgot-password-trigger"
                            onClick={() => setForgotModalOpen(true)}
                            className="text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline underline-offset-2 transition-colors cursor-pointer"
                          >
                            {t('Forgot Password?', 'نسيت كلمة المرور؟')}
                          </button>
                        </div>
                      )}

                      {mode === 'signup' && (
                        <div className="mt-3 p-4 rounded-xl border border-[var(--border)] bg-[var(--subtle)]/45 space-y-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[var(--ink-sec)]">
                                {t('Password strength', 'مستوى قوة كلمة المرور')}
                              </span>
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
                                {strengthLabel}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
                              <div
                                className={`h-1.5 rounded-full transition-colors duration-150 ${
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
                                className={`h-1.5 rounded-full transition-colors duration-150 ${
                                  passwordStrength.level === 'medium'
                                    ? 'bg-[var(--accent)]'
                                    : passwordStrength.level === 'strong'
                                      ? 'bg-[var(--ok)]'
                                      : 'bg-[var(--border)]'
                                }`}
                              />
                              <div
                                className={`h-1.5 rounded-full transition-colors duration-150 ${
                                  passwordStrength.level === 'strong' ? 'bg-[var(--ok)]' : 'bg-[var(--border)]'
                                }`}
                              />
                            </div>
                          </div>

                          <ul aria-label={t('Password requirements', 'شروط قوة كلمة المرور')} className="space-y-1.5 text-xs">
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
                            {t('Confirm Password', 'تأكيد كلمة المرور')}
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
                            placeholder={t('Re-enter your password', 'أعد كتابة كلمة المرور')}
                            aria-invalid={Boolean(fieldErrors.confirmPassword || (confirmPassword && password !== confirmPassword))}
                            className={`w-full px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border rounded-xl transition-colors duration-150 ${
                              fieldErrors.confirmPassword || (confirmPassword && password !== confirmPassword)
                                ? 'border-[var(--err)]'
                                : 'border-[var(--border)] focus:border-[var(--accent)]'
                            }`}
                          />
                          {(fieldErrors.confirmPassword || (confirmPassword && password !== confirmPassword)) && (
                            <p id="err-confirm-password" role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                              {fieldErrors.confirmPassword || t('Passwords do not match.', 'كلمتا المرور غير متطابقتين.')}
                            </p>
                          )}
                        </div>

                        <div className="pt-4 border-t border-[var(--border)] space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label htmlFor="auth-pin" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                                {t('Security PIN (6 digits)', 'رمز الأمان (6 أرقام)')}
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
                                  className={`w-full ps-3.5 pe-10 py-2.5 text-sm font-mono tracking-[0.3em] text-left bg-[var(--surface)] border rounded-xl transition-colors duration-150 ${
                                    fieldErrors.securityPin || pinValidationError
                                      ? 'border-[var(--err)]'
                                      : 'border-[var(--border)] focus:border-[var(--accent)]'
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowPin((p) => !p)}
                                  aria-label={showPin ? t('Hide Security PIN', 'إخفاء رمز الأمان') : t('Show Security PIN', 'إظهار رمز الأمان')}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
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
                                {t('Confirm Security PIN', 'تأكيد رمز الأمان')}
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
                                className={`w-full px-3.5 py-2.5 text-sm font-mono tracking-[0.3em] text-left bg-[var(--surface)] border rounded-xl transition-colors duration-150 ${
                                  fieldErrors.confirmSecurityPin ||
                                  (confirmSecurityPin && securityPin !== confirmSecurityPin)
                                    ? 'border-[var(--err)]'
                                    : 'border-[var(--border)] focus:border-[var(--accent)]'
                                }`}
                              />
                              {(fieldErrors.confirmSecurityPin ||
                                (confirmSecurityPin && securityPin !== confirmSecurityPin)) && (
                                <p role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                                  {fieldErrors.confirmSecurityPin || t('Security PINs do not match.', 'رمزا الأمان غير متطابقتين.')}
                                </p>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-[var(--ink-sec)]">
                            {t(
                              'Your Security PIN protects your account as a second verification step when signing in.',
                              'يُستخدم رمز الأمان لتأكيد هويتك عند تسجيل الدخول.',
                            )}
                          </p>
                        </div>
                      </>
                    )}

                    <motion.button
                      type="submit"
                      whileTap={BUTTON_TAP}
                      disabled={mode === 'login' ? isLoginSubmitDisabled : isSignUpSubmitDisabled}
                      className="w-full py-3 px-5 mt-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--ink)]/25 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl shadow-xs transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />}
                      <span>{mode === 'login' ? t('Continue', 'متابعة') : t('Create Account', 'إنشاء حساب')}</span>
                    </motion.button>
                  </form>

                  <div className="pt-4 border-t border-[var(--border)]">
                    <motion.button
                      type="button"
                      whileTap={BUTTON_TAP}
                      onClick={handleGoogleSignIn}
                      disabled={submitting || googleLoading}
                      className="w-full py-2.5 px-4 border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-45 text-sm font-semibold rounded-xl transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                    >
                      {googleLoading && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />}
                      <span>{t('Continue with Google', 'المتابعة بحساب Google')}</span>
                    </motion.button>
                  </div>
                  </div>
                </div>
              )}
            </section>

            {/* Secondary Asymmetric Vibrant STEM Index Column (5 Cols) */}
            <aside className="min-w-0 lg:col-span-5 lg:ps-12 space-y-7">
              <div className="border-b border-[var(--border)] pb-7 space-y-3">
                <p className="text-xs font-semibold text-[var(--accent)]" dir="ltr">
                  STEMate · Grade 10 STEM Egypt
                </p>
                <div className="flex flex-wrap items-baseline gap-3 sm:gap-4">
                  <span className="font-display text-6xl sm:text-7xl lg:text-8xl font-extrabold text-[var(--accent)] leading-none tabular-nums">
                    868
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-base font-bold text-[var(--ink)]">
                      {t('STEM Practice Questions', 'سؤالاً تدريبياً معتمداً')}
                    </p>
                    <p className="text-xs text-[var(--ink-sec)] tabular-nums">
                      {t('14 subjects + unlimited AI practice', '14 مادة + أسئلة ذكية غير محدودة')}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-[var(--ink-sec)] leading-relaxed pt-1">
                  {t(
                    'Built for Grade 10 STEM Egypt (Zumdahl, Campbell, EarthComm, SketchUp & Number Systems) with clear explanations for every answer.',
                    'مُصمّم لمنهج أولى ثانوي ستيم مصر (Zumdahl وCampbell وEarthComm وSketchUp وNumber Systems) مع شرح واضح وبسيط لكل إجابة.',
                  )}
                </p>
              </div>

              <ol className="divide-y divide-[var(--border)]">
                <li className="py-3.5 first:pt-0 space-y-1">
                  <div className="text-xs font-mono font-bold text-[#4F46E5] dark:text-[#818CF8]">01</div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">
                    {t('Unlimited Practice & Instant Feedback', 'تدريب غير محدود وشرح فوري')}
                  </h2>
                  <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                    {t(
                      'Pick a subject and LO to generate fresh STEM MCQs with step-by-step solutions.',
                      'اختر المادة والـ LO لتوليد أسئلة جديدة مع شرح مبسط خطوة بخطوة.',
                    )}
                  </p>
                </li>
                <li className="py-3.5 space-y-1">
                  <div className="text-xs font-mono font-bold text-[#10B981] dark:text-[#34D399]">02</div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">
                    {t('English & Arabic — Your Way', 'تعلّم بالإنجليزية أو العربية')}
                  </h2>
                  <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                    {t(
                      'Switch languages anytime while keeping scientific terms, equations, and LO codes in English.',
                      'بدّل اللغة في أي وقت مع الحفاظ على المصطلحات العلمية والمعادلات وأكواد الـ LO بالإنجليزية.',
                    )}
                  </p>
                </li>
                <li className="py-3.5 space-y-1">
                  <div className="text-xs font-mono font-bold text-[#F43F5E] dark:text-[#FB7185]">03</div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">
                    {t('AI Tutor, Study Plan & Ranks', 'المعلم الذكي وخطة المذاكرة والترتيب')}
                  </h2>
                  <p className="text-xs text-[var(--ink-sec)] leading-relaxed">
                    {t(
                      'Ask questions, organize your week, build streaks, and climb the Chess × STEM ladder.',
                      'اسأل المعلم الذكي، نظّم أسبوعك، حافظ على سلسلتك، وارتقِ في ألقاب Chess × STEM.',
                    )}
                  </p>
                </li>
              </ol>

              {/* Vibrant 14-Subject Bespoke Logo Showcase */}
              <div className="border-t border-[var(--border)] pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {t('Grade 10 Curriculum (14 Subjects)', 'المواد الدراسية (14 مادة)')}
                  </p>
                  <span className="text-[11px] font-mono text-[var(--ink-sec)]">STEM G10</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2">
                  {SUBJECT_BRANDS.map((subj) => (
                    <div
                      key={subj.id}
                      className="flex items-center gap-2 p-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-2xs"
                    >
                      <SubjectLogoBadge subjectKey={subj.id} size="sm" />
                      <span className="text-[11px] font-semibold text-[var(--ink)] truncate">
                        {lang === 'ar' ? subj.nameAr : subj.nameEn}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-start text-xs text-[var(--ink-sec)]">
          <span>STEMate · Your Smart Companion for STEM Grade 10</span>
          <span>
            {t(
              'Built by Omar Mamdouh & Seif El-Din — STEM School Arish',
              'تحت انشاء و تطوير عمر ممدوح و سيف الدين — مدرسة ستيم العريش',
            )}
          </span>
        </div>
      </footer>

      <ForgotPasswordModal
        isOpen={forgotModalOpen}
        initialEmail={email}
        onClose={() => setForgotModalOpen(false)}
        onEmailUsed={(usedEmail) => {
          setEmail(usedEmail);
          setEmailTouched(true);
          setFieldErrors((prev) => ({ ...prev, email: undefined }));
        }}
        onPasswordResetComplete={(resetEmail) => {
          setEmail(resetEmail);
          setPassword('');
          setMode('login');
          setStep('credentials');
          setStatusMessage(
            t(
              `Password updated for ${resetEmail}. You can now sign in with your new password.`,
              `تم تحديث كلمة المرور للحساب (${resetEmail}). يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.`,
            ),
          );
        }}
        onGoogleSignIn={() => {
          void handleGoogleSignIn();
        }}
      />

      <ResetPasswordActionModal
        oobCode={firebaseResetOobCode}
        onClose={() => {
          setFirebaseResetOobCode(null);
          const cleanUrl = window.location.pathname + window.location.hash;
          window.history.replaceState({}, document.title, cleanUrl);
        }}
        onSuccess={(resetEmail) => {
          setEmail(resetEmail);
          setPassword('');
          setMode('login');
          setStep('credentials');
          setStatusMessage(
            t(
              `Password updated for ${resetEmail}. You can now sign in with your new password.`,
              `تم تحديث كلمة المرور للحساب (${resetEmail}). يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.`,
            ),
          );
          const cleanUrl = window.location.pathname + window.location.hash;
          window.history.replaceState({}, document.title, cleanUrl);
        }}
        onRequestNewLink={() => {
          setFirebaseResetOobCode(null);
          const cleanUrl = window.location.pathname + window.location.hash;
          window.history.replaceState({}, document.title, cleanUrl);
          setForgotModalOpen(true);
        }}
        onGoogleSignIn={() => {
          void handleGoogleSignIn();
        }}
      />
    </div>
  );
};
