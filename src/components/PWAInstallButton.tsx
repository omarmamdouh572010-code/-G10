import React, { useState } from 'react';
import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

type GuideTab = 'android' | 'ios' | 'windows';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<GuideTab>(() => {
    if (platform === 'ios') return 'ios';
    if (platform === 'android') return 'android';
    return 'windows';
  });

  // Hide install button when already running as an installed standalone app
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
        aria-label="تثبيت التطبيق"
        className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-[var(--ink)] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--ink)] rounded-[2px] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} aria-hidden="true" />
        <span className="hidden md:inline">تثبيت التطبيق</span>
        <span className="md:hidden">تثبيت</span>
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
          <div className="w-full max-w-md border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
              <div className="space-y-1">
                <h2 id="pwa-install-title" className="text-2xl font-bold text-[var(--ink)]">
                  تثبيت منصة STEM G10
                </h2>
                <p className="text-xs text-[var(--ink-sec)]">
                  ثبّت المنصة كتطبيق على جهازك للوصول السريع في أي وقت.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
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
                className="w-full py-2.5 px-4 bg-[var(--ink)] hover:bg-[var(--accent)] text-[var(--bg)] hover:text-[#FDFCF9] text-sm font-semibold rounded-[2px] transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" strokeWidth={1.7} aria-hidden="true" />
                <span>تثبيت مباشر الآن</span>
              </button>
            )}

            {/* Platform Tabs: Android / iOS / Windows */}
            <div role="tablist" aria-label="اختر نظام التشغيل" className="grid grid-cols-3 border-b border-[var(--border)]">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'android'}
                onClick={() => setActiveTab('android')}
                className={`py-2 text-xs font-semibold border-b-2 -mb-px transition-colors duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'android'
                    ? 'border-[var(--accent)] text-[var(--ink)]'
                    : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" strokeWidth={1.6} aria-hidden="true" />
                <span>Android</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'ios'}
                onClick={() => setActiveTab('ios')}
                className={`py-2 text-xs font-semibold border-b-2 -mb-px transition-colors duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'ios'
                    ? 'border-[var(--accent)] text-[var(--ink)]'
                    : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
                }`}
              >
                <Share className="w-3.5 h-3.5" strokeWidth={1.6} aria-hidden="true" />
                <span>iOS (iPhone)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'windows'}
                onClick={() => setActiveTab('windows')}
                className={`py-2 text-xs font-semibold border-b-2 -mb-px transition-colors duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'windows'
                    ? 'border-[var(--accent)] text-[var(--ink)]'
                    : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" strokeWidth={1.6} aria-hidden="true" />
                <span>Windows</span>
              </button>
            </div>

            {activeTab === 'android' && (
              <ol className="space-y-2.5 text-sm text-[var(--ink-sec)] leading-relaxed">
                <li>
                  <strong className="text-[var(--ink)]">1.</strong> افتح الرابط في متصفح <strong>Chrome</strong>.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">2.</strong> اضغط على قائمة النقاط الثلاث <strong>(⋮)</strong> أعلى المتصفح.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">3.</strong> اختر <strong>تثبيت التطبيق</strong> أو <strong>الإضافة إلى الشاشة الرئيسية</strong>.
                </li>
              </ol>
            )}

            {activeTab === 'ios' && (
              <ol className="space-y-2.5 text-sm text-[var(--ink-sec)] leading-relaxed">
                <li>
                  <strong className="text-[var(--ink)]">1.</strong> افتح الرابط في متصفح <strong>Safari</strong>.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">2.</strong> اضغط على زر المشاركة <strong>(Share)</strong> أسفل الشاشة.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">3.</strong> مرّر لأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong> ثم <strong>إضافة</strong>.
                </li>
              </ol>
            )}

            {activeTab === 'windows' && (
              <ol className="space-y-2.5 text-sm text-[var(--ink-sec)] leading-relaxed">
                <li>
                  <strong className="text-[var(--ink)]">1.</strong> افتح الرابط في متصفح <strong>Chrome</strong> أو <strong>Microsoft Edge</strong>.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">2.</strong> اضغط على أيقونة التثبيت في شريط العنوان أعلى المتصفح (أو من القائمة: <strong>التطبيقات ← تثبيت منصة STEM G10</strong>).
                </li>
                <li>
                  <strong className="text-[var(--ink)]">3.</strong> اضغط <strong>تثبيت (Install)</strong> ليظهر التطبيق على سطح المكتب وقائمة ابدأ.
                </li>
              </ol>
            )}

            <div className="pt-3 border-t border-[var(--border)] flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-semibold text-[var(--ink)] border border-[var(--border)] hover:border-[var(--ink)] rounded-[2px] transition-colors duration-150 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
