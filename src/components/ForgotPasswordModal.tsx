import React, { useEffect, useRef, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { useAppLanguage } from '../hooks/useAppLanguage';
import {
  mapPasswordResetError,
  validatePasswordResetEmail,
} from '../utils/authValidation';
import { BACKDROP_TRANSITION, BUTTON_TAP, MODAL_TRANSITION } from '../utils/motion';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  initialEmail: string;
  onClose: () => void;
  onEmailUsed?: (email: string) => void;
  onPasswordResetComplete?: (email: string) => void;
  onGoogleSignIn?: () => void;
}

const RESEND_COOLDOWN_SECONDS = 30;

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  initialEmail,
  onClose,
  onEmailUsed,
  onGoogleSignIn,
}) => {
  const { lang, t } = useAppLanguage();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  const [email, setEmail] = useState(initialEmail);
  const [touched, setTouched] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [firebaseError, setFirebaseError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentToEmail, setSentToEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Initialize modal state only on the false -> true open transition
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setEmail(initialEmail.trim());
    setTouched(false);
    setFieldError(null);
    setFirebaseError(null);
    setSending(false);
    setSentToEmail(null);
    setResendCooldown(0);

    const frameId = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frameId);
  }, [isOpen, initialEmail]);

  // Close on Escape key when not actively submitting
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, sending, onClose]);

  // 30-second cooldown countdown before allowing another reset request
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const liveError = touched || email.length > 0 ? validatePasswordResetEmail(email, lang) : undefined;
  const isEmailValid = validatePasswordResetEmail(email, lang) === undefined;
  const visibleFieldError = fieldError ?? liveError;

  const triggerResetEmail = async (rawAddress: string) => {
    const cleanEmail = rawAddress.trim();
    const validationError = validatePasswordResetEmail(cleanEmail, lang);
    if (validationError) {
      setFieldError(validationError);
      return;
    }

    setFieldError(null);
    setFirebaseError(null);
    setSending(true);

    try {
      auth.languageCode = lang;
      await sendPasswordResetEmail(auth, cleanEmail);
      setSentToEmail(cleanEmail);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      onEmailUsed?.(cleanEmail);
    } catch (err) {
      setFirebaseError(mapPasswordResetError(err, lang));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending || resendCooldown > 0) return;
    setTouched(true);
    await triggerResetEmail(email);
  };

  const handleResend = async () => {
    if (!sentToEmail || sending || resendCooldown > 0) return;
    await triggerResetEmail(sentToEmail);
  };

  const handleUseDifferentEmail = () => {
    setSentToEmail(null);
    setFirebaseError(null);
    setResendCooldown(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleBackdropClick = () => {
    if (!sending) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="forgot-password-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-password-title"
          data-testid="forgot-password-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={BACKDROP_TRANSITION}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={handleBackdropClick}
        >
          <motion.div
            key="forgot-password-panel"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={MODAL_TRANSITION}
            className="relative w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
        {/* Top Accent Strip */}
        <div
          className="h-1.5 w-full"
          style={{
            background: sentToEmail
              ? 'var(--ok)'
              : 'linear-gradient(90deg, #4F46E5 0%, #06B6D4 100%)',
          }}
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={onClose}
          disabled={sending}
          data-testid="forgot-password-close"
          aria-label={t('Close reset password dialog', 'إغلاق نافذة استعادة كلمة المرور')}
          className="absolute top-4 end-4 p-2 rounded-xl text-[var(--ink-sec)] hover:text-[var(--ink)] hover:bg-[var(--subtle)] disabled:opacity-40 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="p-6 sm:p-7 space-y-5">
          {/* Header */}
          <div className="space-y-2 pe-7">
            <div
              className={`w-11 h-11 rounded-2xl border flex items-center justify-center mb-3 ${
                sentToEmail
                  ? 'bg-[var(--ok)]/12 border-[var(--ok)]/25 text-[var(--ok)]'
                  : 'bg-[var(--accent)]/12 border-[var(--accent)]/20 text-[var(--accent)]'
              }`}
            >
              {sentToEmail ? (
                <CheckCircle2 className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <KeyRound className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
              )}
            </div>
            <h2
              id="forgot-password-title"
              className="font-display text-2xl font-extrabold text-[var(--ink)]"
            >
              {t('Reset Password', 'إعادة تعيين كلمة المرور')}
            </h2>
            <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
              {t(
                'Enter your email address and we will send you a Firebase password reset link.',
                'أدخل بريدك الإلكتروني وسنرسل لك رابطاً لإعادة تعيين كلمة المرور.',
              )}
            </p>
          </div>

          {/* Green Success Banner */}
          {sentToEmail && (
            <div
              role="status"
              data-testid="forgot-password-success"
              className="p-4 rounded-2xl border border-[var(--ok)]/35 bg-[var(--ok)]/10 text-xs sm:text-sm text-[var(--ink)] leading-relaxed space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <p>
                  {lang === 'ar' ? (
                    <>
                      تم إرسال رابط إعادة تعيين كلمة المرور! يُرجى التحقق من بريدك الوارد ومجلد{' '}
                      <strong className="font-bold">الرسائل غير المرغوب فيها (Spam)</strong>.
                    </>
                  ) : (
                    <>
                      Password reset link sent! Please check your inbox and{' '}
                      <strong className="font-bold">Spam/Junk</strong> folder.
                    </>
                  )}
                </p>
              </div>
              <p className="text-xs text-[var(--ink-sec)] ps-6">
                {t('Sent to:', 'تم الإرسال إلى:')}{' '}
                <bdi dir="ltr" className="font-mono font-semibold text-[var(--ink)]">
                  {sentToEmail}
                </bdi>
              </p>
            </div>
          )}

          {/* Friendly Firebase Error Banner */}
          {firebaseError && (
            <div
              role="alert"
              data-testid="forgot-password-error"
              className="p-3.5 rounded-xl border border-[var(--err)]/35 bg-[var(--err)]/8 text-xs sm:text-sm font-semibold text-[var(--err)] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.8} aria-hidden="true" />
              <span>{firebaseError}</span>
            </div>
          )}

          {sentToEmail ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleResend}
                disabled={sending || resendCooldown > 0}
                data-testid="forgot-password-resend-btn"
                className="w-full py-2.5 px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {sending
                    ? t('Sending...', 'جارٍ الإرسال...')
                    : resendCooldown > 0
                      ? lang === 'ar'
                        ? `إعادة الإرسال بعد ${resendCooldown} ثانية`
                        : `Resend link in ${resendCooldown}s`
                      : t('Send Reset Link Again', 'إعادة إرسال رابط التعيين')}
                </span>
              </button>

              {onGoogleSignIn && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoogleSignIn();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[var(--ink)] text-sm font-semibold transition-colors cursor-pointer"
                >
                  {t('Continue with Google', 'المتابعة بحساب Google')}
                </button>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  data-testid="forgot-password-back-btn"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline underline-offset-2 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" aria-hidden="true" />
                  <span>{t('Back to Login', 'العودة لتسجيل الدخول')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleUseDifferentEmail}
                  className="text-xs font-semibold text-[var(--ink-sec)] hover:text-[var(--ink)] underline underline-offset-2 transition-colors cursor-pointer"
                >
                  {t('Use another email', 'تغيير البريد الإلكتروني')}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="forgot-password-email"
                    className="block text-sm font-semibold text-[var(--ink)]"
                  >
                    {t('Email Address', 'البريد الإلكتروني')}
                  </label>
                  {email.length > 0 && isEmailValid && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ok)]">
                      <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      <span>{t('Valid email', 'بريد صالح')}</span>
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                  <input
                    ref={inputRef}
                    id="forgot-password-email"
                    name="resetEmail"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    value={email}
                    disabled={sending}
                    onBlur={() => setTouched(true)}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setTouched(true);
                      if (fieldError) setFieldError(null);
                      if (firebaseError) setFirebaseError(null);
                    }}
                    placeholder="student@stem.edu.eg"
                    aria-invalid={Boolean(visibleFieldError)}
                    aria-describedby={visibleFieldError ? 'forgot-password-email-err' : undefined}
                    className={`w-full pl-10 pr-3.5 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border rounded-xl transition-colors duration-150 ${
                      visibleFieldError
                        ? 'border-[var(--err)]'
                        : email.length > 0 && isEmailValid
                          ? 'border-[var(--ok)]'
                          : 'border-[var(--border)] focus:border-[var(--accent)]'
                    }`}
                  />
                </div>

                {visibleFieldError && (
                  <p
                    id="forgot-password-email-err"
                    role="alert"
                    data-testid="forgot-password-field-error"
                    className="mt-1.5 text-xs font-semibold text-[var(--err)]"
                  >
                    {visibleFieldError}
                  </p>
                )}
              </div>

              <motion.button
                type="submit"
                whileTap={BUTTON_TAP}
                disabled={sending || resendCooldown > 0}
                data-testid="forgot-password-submit"
                className="w-full py-3 px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {sending && (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.8} aria-hidden="true" />
                )}
                <span>
                  {sending
                    ? t('Sending...', 'جارٍ الإرسال...')
                    : t('Send Reset Link', 'إرسال رابط إعادة التعيين')}
                </span>
              </motion.button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={sending}
                  data-testid="forgot-password-back-link"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-sec)] hover:text-[var(--accent)] disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" aria-hidden="true" />
                  <span>{t('Back to Login', 'العودة لتسجيل الدخول')}</span>
                </button>
              </div>
            </form>
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
