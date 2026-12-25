import React, { useEffect, useRef, useState } from 'react';
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { useAppLanguage } from '../hooks/useAppLanguage';
import {
  evaluatePasswordStrength,
  mapPasswordResetError,
} from '../utils/authValidation';
import { BACKDROP_TRANSITION, MODAL_TRANSITION } from '../utils/motion';

interface ResetPasswordActionModalProps {
  oobCode: string | null;
  onClose: () => void;
  onSuccess: (email: string) => void;
  onRequestNewLink: () => void;
  onGoogleSignIn?: () => void;
}

type ActionPhase = 'verifying' | 'form' | 'invalid' | 'success';
type LocalValidationError = 'weak' | 'mismatch' | null;

export const ResetPasswordActionModal: React.FC<ResetPasswordActionModalProps> = ({
  oobCode,
  onClose,
  onSuccess,
  onRequestNewLink,
  onGoogleSignIn,
}) => {
  const { lang, t } = useAppLanguage();
  const [phase, setPhase] = useState<ActionPhase>('verifying');
  const [accountEmail, setAccountEmail] = useState('');
  const [errorCode, setErrorCode] = useState<string>('');
  const [hasServerError, setHasServerError] = useState(false);
  const [localValidationError, setLocalValidationError] = useState<LocalValidationError>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Guard against React StrictMode double-invocation and language toggles
  const verifiedCodeRef = useRef<string | null>(null);
  const activeCodeRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!oobCode) {
      verifiedCodeRef.current = null;
      activeCodeRef.current = null;
      return;
    }

    activeCodeRef.current = oobCode;

    // Never invoke verifyPasswordResetCode twice for the same oobCode
    if (verifiedCodeRef.current === oobCode) {
      return;
    }
    verifiedCodeRef.current = oobCode;

    setPhase('verifying');
    setErrorCode('');
    setHasServerError(false);
    setLocalValidationError(null);
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);

    verifyPasswordResetCode(auth, oobCode)
      .then((email) => {
        if (!isMountedRef.current || activeCodeRef.current !== oobCode) return;
        setAccountEmail(email);
        setPhase('form');
      })
      .catch((err) => {
        if (!isMountedRef.current || activeCodeRef.current !== oobCode) return;
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        setErrorCode(code);
        setHasServerError(true);
        setPhase('invalid');
      });
  }, [oobCode]);

  useEffect(() => {
    if (!oobCode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [oobCode, submitting, onClose]);

  const strength = evaluatePasswordStrength(newPassword);
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;
  const canSubmit = !submitting && strength.isAcceptable && passwordsMatch;

  const errorMessage: string | null =
    localValidationError === 'weak'
      ? t(
          'Please meet all password strength requirements below.',
          'يرجى استيفاء جميع شروط قوة كلمة المرور بالأسفل.',
        )
      : localValidationError === 'mismatch'
        ? t('Passwords do not match.', 'كلمتا المرور غير متطابقتين.')
        : hasServerError
          ? mapPasswordResetError(errorCode ? { code: errorCode } : null, lang)
          : null;

  const checklistItems = [
    { id: 'len', passed: strength.checks.minLength, text: t('At least 8 characters', '8 أحرف على الأقل') },
    { id: 'upper', passed: strength.checks.hasUppercase, text: t('Uppercase letter (A-Z)', 'حرف كبير (A-Z)') },
    { id: 'lower', passed: strength.checks.hasLowercase, text: t('Lowercase letter (a-z)', 'حرف صغير (a-z)') },
    { id: 'num', passed: strength.checks.hasNumber, text: t('At least one number (0-9)', 'رقم واحد على الأقل (0-9)') },
    { id: 'sym', passed: strength.checks.hasSpecial, text: t('Special character (!@#$%)', 'رمز خاص (!@#$%)') },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oobCode) return;
    setLocalValidationError(null);
    setHasServerError(false);
    setErrorCode('');

    if (!strength.isAcceptable) {
      setLocalValidationError('weak');
      return;
    }

    if (newPassword !== confirmPassword) {
      setLocalValidationError('mismatch');
      return;
    }

    setSubmitting(true);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setPhase('success');
      onSuccess(accountEmail);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      setErrorCode(code);
      setHasServerError(true);
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        setPhase('invalid');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {oobCode && (
        <motion.div
          key="reset-action-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-action-title"
          data-testid="reset-action-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={BACKDROP_TRANSITION}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={() => {
            if (!submitting) onClose();
          }}
        >
          <motion.div
            key="reset-action-panel"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={MODAL_TRANSITION}
            className="relative w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
        <div
          className="h-1.5 w-full"
          style={{
            background:
              phase === 'success'
                ? 'var(--ok)'
                : phase === 'invalid'
                  ? 'var(--err)'
                  : 'linear-gradient(90deg, #4F46E5 0%, #06B6D4 100%)',
          }}
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label={t('Close', 'إغلاق')}
          className="absolute top-4 end-4 p-2 rounded-xl text-[var(--ink-sec)] hover:text-[var(--ink)] hover:bg-[var(--subtle)] disabled:opacity-40 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="p-6 sm:p-7">
          {phase === 'verifying' && (
            <div className="py-8 flex flex-col items-center text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-[var(--accent)]" aria-hidden="true" />
              <h2 id="reset-action-title" className="font-display text-xl font-extrabold text-[var(--ink)]">
                {t('Verifying your reset link...', 'جارٍ التحقق من رابط إعادة التعيين...')}
              </h2>
              <p className="text-sm text-[var(--ink-sec)]">
                {t('Just a moment while we confirm your request.', 'لحظة واحدة بينما نتأكد من صلاحية الرابط.')}
              </p>
            </div>
          )}

          {phase === 'invalid' && (
            <div data-testid="reset-action-invalid" className="space-y-5">
              <div className="flex flex-col items-center text-center space-y-3 pt-1">
                <div className="w-14 h-14 rounded-2xl bg-[var(--err)]/10 border border-[var(--err)]/25 text-[var(--err)] flex items-center justify-center">
                  <AlertCircle className="w-7 h-7" strokeWidth={1.8} aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 id="reset-action-title" className="font-display text-2xl font-extrabold text-[var(--ink)]">
                    {errorCode === 'auth/operation-not-allowed'
                      ? t('Password reset unavailable', 'إعادة التعيين غير مفعّلة')
                      : t('Reset link expired or used', 'الرابط منتهي الصلاحية أو مستخدم')}
                  </h2>
                  <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                    {errorMessage ||
                      t(
                        'This password reset link has expired or was already used. Request a fresh link and open only the newest email.',
                        'انتهت صلاحية رابط إعادة التعيين أو تم استخدامه من قبل. اطلب رابطاً جديداً وافتح أحدث رسالة فقط.',
                      )}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[var(--subtle)] border border-[var(--border)] p-4 text-xs sm:text-sm text-[var(--ink-sec)] leading-relaxed space-y-1.5">
                <p className="font-semibold text-[var(--ink)]">
                  {t('Why does this happen?', 'لماذا يحدث هذا؟')}
                </p>
                <ul className="list-disc ps-5 space-y-1">
                  <li>
                    {t(
                      'Each new reset request automatically cancels older links.',
                      'كل طلب رابط جديد يُلغي الروابط السابقة تلقائياً.',
                    )}
                  </li>
                  <li>
                    {t(
                      'Reset links expire after 1 hour or after being opened once.',
                      'تنتهي صلاحية الرابط بعد ساعة أو بعد استخدامه مرة واحدة.',
                    )}
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={onRequestNewLink}
                  data-testid="reset-action-request-new"
                  className="w-full py-3 px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  <span>{t('Request a New Reset Link', 'طلب رابط جديد')}</span>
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
                    {t('Continue with Google instead', 'المتابعة بحساب Google بدلاً من ذلك')}
                  </button>
                )}
              </div>
            </div>
          )}

          {phase === 'form' && (
            <div className="space-y-5">
              <div className="space-y-2 pe-7">
                <div className="w-11 h-11 rounded-2xl bg-[var(--accent)]/12 border border-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center mb-3">
                  <KeyRound className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
                </div>
                <h2 id="reset-action-title" className="font-display text-2xl font-extrabold text-[var(--ink)]">
                  {t('Choose a new password', 'اختر كلمة مرور جديدة')}
                </h2>
                <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                  {t('Setting a new password for', 'تعيين كلمة مرور جديدة للحساب')}{' '}
                  <bdi dir="ltr" className="font-mono font-semibold text-[var(--ink)]">
                    {accountEmail}
                  </bdi>
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl border border-[var(--err)]/35 bg-[var(--err)]/8 text-xs sm:text-sm font-semibold text-[var(--err)] flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.8} aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div>
                  <label htmlFor="oob-new-password" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                    {t('New Password', 'كلمة المرور الجديدة')}
                  </label>
                  <div className="relative">
                    <input
                      id="oob-new-password"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={newPassword}
                      disabled={submitting}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full ps-3.5 pe-11 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--accent)] rounded-xl transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('Hide password', 'إخفاء كلمة المرور') : t('Show password', 'إظهار كلمة المرور')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <ul className="mt-2.5 p-3 rounded-xl border border-[var(--border)] bg-[var(--subtle)]/45 space-y-1 text-xs">
                    {checklistItems.map((item) => (
                      <li
                        key={item.id}
                        className={`flex items-center gap-2 ${
                          item.passed ? 'text-[var(--ok)] font-semibold' : 'text-[var(--ink-sec)]'
                        }`}
                      >
                        {item.passed ? (
                          <Check className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" strokeWidth={2.2} />
                        ) : (
                          <Circle className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" strokeWidth={1.6} />
                        )}
                        <span>{item.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <label htmlFor="oob-confirm-password" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                    {t('Confirm New Password', 'تأكيد كلمة المرور الجديدة')}
                  </label>
                  <input
                    id="oob-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="new-password"
                    value={confirmPassword}
                    disabled={submitting}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t('Re-enter your new password', 'أعد كتابة كلمة المرور الجديدة')}
                    className={`w-full px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--surface)] border rounded-xl transition-colors ${
                      confirmPassword && !passwordsMatch
                        ? 'border-[var(--err)]'
                        : 'border-[var(--border)] focus:border-[var(--accent)]'
                    }`}
                  />
                  {confirmPassword && !passwordsMatch && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                      {t('Passwords do not match.', 'كلمتا المرور غير متطابقتين.')}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="w-full py-3 px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>{submitting ? t('Saving...', 'جارٍ الحفظ...') : t('Save New Password', 'حفظ كلمة المرور الجديدة')}</span>
                </button>
              </form>
            </div>
          )}

          {phase === 'success' && (
            <div data-testid="reset-action-success" className="space-y-5 text-center">
              <div className="flex flex-col items-center space-y-3 pt-1">
                <div className="w-14 h-14 rounded-2xl bg-[var(--ok)]/12 border border-[var(--ok)]/25 text-[var(--ok)] flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7" strokeWidth={1.8} aria-hidden="true" />
                </div>
                <h2 id="reset-action-title" className="font-display text-2xl font-extrabold text-[var(--ink)]">
                  {t('Password updated!', 'تم تحديث كلمة المرور!')}
                </h2>
                <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                  {t(
                    'Your password has been changed successfully. You can now sign in with your new password.',
                    'تم تغيير كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer"
              >
                {t('Back to Sign In', 'العودة لتسجيل الدخول')}
              </button>
            </div>
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
