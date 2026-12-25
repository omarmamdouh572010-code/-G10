import React, { useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useAppLanguage } from '../hooks/useAppLanguage';
import {
  evaluatePasswordStrength,
  mapChangePasswordError,
} from '../utils/authValidation';
import { changeServerPassword } from '../utils/sessionApi';

export type ProfileAuthMode = 'google-only' | 'firebase-password' | 'server-password';

interface ChangePasswordCardProps {
  authMode: ProfileAuthMode;
  firebaseUser: User | null;
  userEmail: string;
}

export const ChangePasswordCard: React.FC<ChangePasswordCardProps> = ({
  authMode,
  firebaseUser,
  userEmail,
}) => {
  const { lang, t } = useAppLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (authMode === 'google-only') {
    return (
      <section
        aria-labelledby="security-heading"
        data-testid="security-google-info"
        className="w-full min-w-0 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-7 space-y-4 shadow-xs"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h2 id="security-heading" className="font-display text-lg sm:text-xl font-extrabold text-[var(--ink)]">
              {t('Protected by Google Sign-In', 'حسابك محمي بتسجيل الدخول عبر Google')}
            </h2>
            <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
              {t(
                'You signed in with your Google account, so STEMate does not store a separate password for you. To update your password or 2-Step Verification, manage it directly in your Google Account security settings.',
                'أنت تستخدم حساب Google لتسجيل الدخول، لذا لا يحتفظ STEMate بكلمة مرور منفصلة لحسابك. لتغيير كلمة المرور أو إعدادات التحقق بخطوتين، يمكنك إدارتها مباشرة من إعدادات أمان حساب Google الخاص بك.',
              )}
            </p>
            {userEmail && (
              <p className="text-xs font-mono text-[var(--ink-muted)] pt-1" dir="ltr">
                {userEmail}
              </p>
            )}
          </div>
        </div>
      </section>
    );
  }

  const strength = evaluatePasswordStrength(newPassword);
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;
  const isSameAsCurrent = currentPassword.length > 0 && newPassword.length > 0 && currentPassword === newPassword;
  const canSubmit =
    !submitting &&
    currentPassword.length >= 6 &&
    strength.isAcceptable &&
    passwordsMatch &&
    !isSameAsCurrent;

  const checklistItems = [
    { id: 'len', passed: strength.checks.minLength, text: t('At least 8 characters', '8 أحرف على الأقل') },
    { id: 'upper', passed: strength.checks.hasUppercase, text: t('Uppercase letter (A-Z)', 'حرف كبير (A-Z)') },
    { id: 'lower', passed: strength.checks.hasLowercase, text: t('Lowercase letter (a-z)', 'حرف صغير (a-z)') },
    { id: 'num', passed: strength.checks.hasNumber, text: t('At least one number (0-9)', 'رقم واحد على الأقل (0-9)') },
    { id: 'sym', passed: strength.checks.hasSpecial, text: t('Special character (!@#$%)', 'رمز خاص (!@#$%)') },
  ];

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!currentPassword) {
      setErrorMessage(t('Please enter your current password.', 'يرجى إدخال كلمة المرور الحالية.'));
      return;
    }

    if (!strength.isAcceptable) {
      setErrorMessage(
        t(
          'Please meet all password strength requirements below.',
          'يرجى استيفاء جميع شروط قوة كلمة المرور بالأسفل.',
        ),
      );
      return;
    }

    if (currentPassword === newPassword) {
      setErrorMessage(
        t(
          'Your new password must be different from your current password.',
          'يجب أن تكون كلمة المرور الجديدة مختلفة عن الحالية.',
        ),
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage(t('New passwords do not match.', 'كلمتا المرور الجديدتان غير متطابقتين.'));
      return;
    }

    setSubmitting(true);
    try {
      if (authMode === 'firebase-password') {
        if (!firebaseUser || !firebaseUser.email) {
          setErrorMessage(
            t(
              'Please sign in again before changing your password.',
              'يرجى تسجيل الدخول مرة أخرى قبل تغيير كلمة المرور.',
            ),
          );
          return;
        }
        const credential = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
        await reauthenticateWithCredential(firebaseUser, credential);
        await updatePassword(firebaseUser, newPassword);
      } else {
        await changeServerPassword({ currentPassword, newPassword });
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setSuccessMessage(
        t(
          'Password updated successfully! Use your new password next time you sign in.',
          'تم تحديث كلمة المرور بنجاح! استخدم كلمة المرور الجديدة في المرة القادمة التي تسجل فيها الدخول.',
        ),
      );
    } catch (error) {
      setErrorMessage(mapChangePasswordError(error, lang));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="security-heading"
      className="w-full min-w-0 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-7 space-y-5 shadow-xs"
    >
      <div className="flex items-start gap-3 border-b border-[var(--border)] pb-4">
        <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/12 border border-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center shrink-0">
          <KeyRound className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
        </div>
        <div className="space-y-1 min-w-0">
          <h2 id="security-heading" className="font-display text-lg sm:text-xl font-extrabold text-[var(--ink)]">
            {t('Change Password', 'تغيير كلمة المرور')}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--ink-sec)] leading-relaxed">
            {t(
              'Verify your current password and choose a strong new password to keep your STEMate account secure.',
              'أكّد كلمة المرور الحالية ثم اختر كلمة مرور جديدة قوية لحماية حسابك على STEMate.',
            )}
          </p>
        </div>
      </div>

      {successMessage && (
        <div
          role="status"
          data-testid="change-password-success"
          className="p-3.5 rounded-xl border border-[var(--ok)]/35 bg-[var(--ok)]/8 text-xs sm:text-sm font-semibold text-[var(--ok)] flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          data-testid="change-password-error"
          className="p-3.5 rounded-xl border border-[var(--err)]/35 bg-[var(--err)]/8 text-xs sm:text-sm font-semibold text-[var(--err)] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        data-testid="change-password-form"
        className="space-y-4 max-w-xl"
      >
        <div>
          <label htmlFor="sec-current-password" className="block text-xs sm:text-sm font-semibold text-[var(--ink-sec)] mb-1.5">
            {t('Current Password', 'كلمة المرور الحالية')}
          </label>
          <div className="relative">
            <input
              id="sec-current-password"
              type={showCurrent ? 'text' : 'password'}
              dir="ltr"
              autoComplete="current-password"
              value={currentPassword}
              disabled={submitting}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="••••••••••••"
              className="w-full min-w-0 ps-3.5 pe-11 py-2.5 text-sm font-mono text-left bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)] focus:border-[var(--accent)] rounded-xl transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((prev) => !prev)}
              aria-label={showCurrent ? t('Hide password', 'إخفاء كلمة المرور') : t('Show password', 'إظهار كلمة المرور')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
            >
              {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="sec-new-password" className="block text-xs sm:text-sm font-semibold text-[var(--ink-sec)] mb-1.5">
            {t('New Password', 'كلمة المرور الجديدة')}
          </label>
          <div className="relative">
            <input
              id="sec-new-password"
              type={showNew ? 'text' : 'password'}
              dir="ltr"
              autoComplete="new-password"
              value={newPassword}
              disabled={submitting}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="••••••••••••"
              className="w-full min-w-0 ps-3.5 pe-11 py-2.5 text-sm font-mono text-left bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)] focus:border-[var(--accent)] rounded-xl transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowNew((prev) => !prev)}
              aria-label={showNew ? t('Hide password', 'إخفاء كلمة المرور') : t('Show password', 'إظهار كلمة المرور')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
            >
              {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {isSameAsCurrent && (
            <p role="alert" className="mt-1.5 text-xs font-semibold text-[var(--err)]">
              {t(
                'New password must be different from your current password.',
                'يجب أن تكون كلمة المرور الجديدة مختلفة عن الحالية.',
              )}
            </p>
          )}

          <ul className="mt-2.5 p-3 rounded-xl border border-[var(--border)] bg-[var(--subtle)]/50 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
            {checklistItems.map((item) => (
              <li
                key={item.id}
                className={`flex items-center gap-2 ${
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

        <div>
          <label htmlFor="sec-confirm-password" className="block text-xs sm:text-sm font-semibold text-[var(--ink-sec)] mb-1.5">
            {t('Confirm New Password', 'تأكيد كلمة المرور الجديدة')}
          </label>
          <input
            id="sec-confirm-password"
            type={showNew ? 'text' : 'password'}
            dir="ltr"
            autoComplete="new-password"
            value={confirmPassword}
            disabled={submitting}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            placeholder={t('Re-enter your new password', 'أعد كتابة كلمة المرور الجديدة')}
            className={`w-full min-w-0 px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--subtle)] text-[var(--ink)] border rounded-xl transition-colors ${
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
          data-testid="change-password-submit"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>{submitting ? t('Updating...', 'جارٍ التحديث...') : t('Update Password', 'تحديث كلمة المرور')}</span>
        </button>
      </form>
    </section>
  );
};
