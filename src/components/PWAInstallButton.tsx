import React, { useState } from 'react';
import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { usePWAInstall } from '../hooks/usePWAInstall';

type GuideTab = 'android' | 'ios' | 'windows';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const { lang, t } = useAppLanguage();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<GuideTab>(() => {
    if (platform === 'ios') return 'ios';
    if (platform === 'android') return 'android';
    return 'windows';
  });

  if (isInstalled) {
    return null;
  }

  const handleClick = async (): Promise<void> => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    if (platform === 'ios') setActiveTab('ios');
    else if (platform === 'android') setActiveTab('android');
    else setActiveTab('windows');
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label={t('Install App', 'تثبيت التطبيق')}
        className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-bold text-[var(--ink)] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/60 hover:bg-[var(--subtle)] rounded-xl transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
      >
        <Download className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span className="hidden xl:inline">{t('Install App', 'تثبيت التطبيق')}</span>
        <span className="hidden sm:inline xl:hidden">{t('Install', 'تثبيت')}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] p-5 sm:p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
              <div className="space-y-1 min-w-0">
                <h2 id="pwa-install-title" className="text-xl sm:text-2xl font-bold text-[var(--ink)]">
                  {t('Install STEMate App', 'تثبيت تطبيق STEMate')}
                </h2>
                <p className="text-xs text-[var(--ink-sec)]">
                  {t(
                    'Install STEMate on your device for instant offline-ready study access.',
                    'ثبّت STEMate على جهازك للوصول السريع في أي وقت.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={t('Close', 'إغلاق')}
                className="p-1.5 text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.7} aria-hidden="true" />
              </button>
            </div>

            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) setShowGuide(false);
                }}
                className="w-full py-2.5 px-4 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold rounded-xl transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" strokeWidth={1.7} aria-hidden="true" />
                <span>{t('Install Directly Now', 'تثبيت مباشر الآن')}</span>
              </button>
            )}

            <div
              role="tablist"
              aria-label={t('Choose Operating System', 'اختر نظام التشغيل')}
              className="grid grid-cols-3 border-b border-[var(--border)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'android'}
                onClick={() => setActiveTab('android')}
                className={`py-2 px-1 text-[11px] sm:text-xs font-semibold border-b-2 -mb-px transition-colors duration-150 inline-flex items-center justify-center gap-1 cursor-pointer ${
                  activeTab === 'android'
                    ? 'border-[var(--accent)] text-[var(--ink)]'
                    : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                <span>Android</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'ios'}
                onClick={() => setActiveTab('ios')}
                className={`py-2 px-1 text-[11px] sm:text-xs font-semibold border-b-2 -mb-px transition-colors duration-150 inline-flex items-center justify-center gap-1 cursor-pointer ${
                  activeTab === 'ios'
                    ? 'border-[var(--accent)] text-[var(--ink)]'
                    : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
                }`}
              >
                <Share className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                <span>iOS</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'windows'}
                onClick={() => setActiveTab('windows')}
                className={`py-2 px-1 text-[11px] sm:text-xs font-semibold border-b-2 -mb-px transition-colors duration-150 inline-flex items-center justify-center gap-1 cursor-pointer ${
                  activeTab === 'windows'
                    ? 'border-[var(--accent)] text-[var(--ink)]'
                    : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                <span>Windows</span>
              </button>
            </div>

            {activeTab === 'android' && (
              <ol className="space-y-2.5 text-sm text-[var(--ink-sec)] leading-relaxed">
                {lang === 'ar' ? (
                  <>
                    <li><strong className="text-[var(--ink)]">1.</strong> افتح الرابط في متصفح <strong>Chrome</strong>.</li>
                    <li><strong className="text-[var(--ink)]">2.</strong> اضغط على قائمة النقاط الثلاث <strong>(⋮)</strong> أعلى المتصفح.</li>
                    <li><strong className="text-[var(--ink)]">3.</strong> اختر <strong>تثبيت التطبيق</strong> أو <strong>الإضافة إلى الشاشة الرئيسية</strong>.</li>
                  </>
                ) : (
                  <>
                    <li><strong className="text-[var(--ink)]">1.</strong> Open STEMate in <strong>Chrome</strong>.</li>
                    <li><strong className="text-[var(--ink)]">2.</strong> Tap the three-dot menu <strong>(⋮)</strong> in the top corner.</li>
                    <li><strong className="text-[var(--ink)]">3.</strong> Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                  </>
                )}
              </ol>
            )}

            {activeTab === 'ios' && (
              <ol className="space-y-2.5 text-sm text-[var(--ink-sec)] leading-relaxed">
                {lang === 'ar' ? (
                  <>
                    <li><strong className="text-[var(--ink)]">1.</strong> افتح الرابط في متصفح <strong>Safari</strong>.</li>
                    <li><strong className="text-[var(--ink)]">2.</strong> اضغط على زر المشاركة <strong>(Share)</strong> أسفل الشاشة.</li>
                    <li><strong className="text-[var(--ink)]">3.</strong> مرّر لأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong> ثم <strong>إضافة</strong>.</li>
                  </>
                ) : (
                  <>
                    <li><strong className="text-[var(--ink)]">1.</strong> Open STEMate in <strong>Safari</strong>.</li>
                    <li><strong className="text-[var(--ink)]">2.</strong> Tap the <strong>Share</strong> button at the bottom of the screen.</li>
                    <li><strong className="text-[var(--ink)]">3.</strong> Scroll down, select <strong>Add to Home Screen</strong>, and tap <strong>Add</strong>.</li>
                  </>
                )}
              </ol>
            )}

            {activeTab === 'windows' && (
              <ol className="space-y-2.5 text-sm text-[var(--ink-sec)] leading-relaxed">
                {lang === 'ar' ? (
                  <>
                    <li><strong className="text-[var(--ink)]">1.</strong> افتح الرابط في متصفح <strong>Chrome</strong> أو <strong>Microsoft Edge</strong>.</li>
                    <li><strong className="text-[var(--ink)]">2.</strong> اضغط على أيقونة التثبيت في شريط العنوان أعلى المتصفح (أو من القائمة: <strong>التطبيقات ← تثبيت STEMate</strong>).</li>
                    <li><strong className="text-[var(--ink)]">3.</strong> اضغط <strong>تثبيت (Install)</strong> ليظهر التطبيق على سطح المكتب وقائمة ابدأ.</li>
                  </>
                ) : (
                  <>
                    <li><strong className="text-[var(--ink)]">1.</strong> Open STEMate in <strong>Chrome</strong> or <strong>Microsoft Edge</strong>.</li>
                    <li><strong className="text-[var(--ink)]">2.</strong> Click the install icon in the address bar (or open menu: <strong>Apps → Install STEMate</strong>).</li>
                    <li><strong className="text-[var(--ink)]">3.</strong> Click <strong>Install</strong> to add STEMate to your desktop and Start menu.</li>
                  </>
                )}
              </ol>
            )}

            <div className="pt-3 border-t border-[var(--border)] flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-semibold text-[var(--ink)] border border-[var(--border)] hover:border-[var(--accent)] rounded-xl transition-colors duration-150 cursor-pointer"
              >
                {t('Close', 'إغلاق')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
