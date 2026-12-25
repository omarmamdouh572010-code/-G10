import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * حدود التقاط الأخطاء (Error Boundary) لمعالجة أخطاء التشغيل وأخطاء الصلاحيات بلطف
 * React Error Boundary to gracefully catch runtime & Firestore permission errors
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const isAr = typeof document !== 'undefined' && document.documentElement.lang === 'ar';
    let friendly = isAr
      ? 'حدث خطأ غير متوقع أثناء تشغيل التطبيق.'
      : 'An unexpected error occurred while running STEMate.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        if (parsed.error.toLowerCase().includes('permission')) {
          friendly = isAr
            ? 'لا تملك صلاحية تنفيذ هذه العملية. تأكد من تسجيل الدخول بحسابك.'
            : 'You do not have permission to perform this action. Please make sure you are signed in.';
        } else {
          friendly = isAr
            ? 'تعذّر إتمام الطلب في الوقت الحالي. يرجى المحاولة مجدداً.'
            : 'Unable to complete the request right now. Please try again.';
        }
      }
    } catch {
      if (error.message) {
        friendly = error.message;
      }
    }
    return { hasError: true, errorMessage: friendly };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info.componentStack);
  }

  handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      const isAr = typeof document !== 'undefined' && document.documentElement.lang === 'ar';
      return (
        <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 sm:p-10 space-y-5 shadow-xs">
            <AlertTriangle className="w-6 h-6 text-[var(--accent)]" strokeWidth={1.6} aria-hidden="true" />
            <div className="space-y-2">
              <h1 className="text-2xl font-bold text-[var(--ink)]">
                {isAr ? 'تعذّر إتمام الطلب' : 'Something Went Wrong'}
              </h1>
              <p className="text-sm text-[var(--ink-sec)] leading-relaxed">{this.state.errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[var(--ink)] hover:bg-[var(--accent)] text-[var(--bg)] hover:text-white text-sm font-semibold rounded-xl transition-colors duration-150 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
              <span>{isAr ? 'إعادة المحاولة' : 'Try Again'}</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
