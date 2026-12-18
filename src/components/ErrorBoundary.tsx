import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  declare readonly props: Readonly<ErrorBoundaryProps>;
  state: ErrorBoundaryState = { hasError: false };

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('Unhandled UI error caught by ErrorBoundary:', error.message);
  }

  private handleReload = () => {
    window.location.hash = '#home';
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B1026] text-[#E2E8F5] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#151D38] border border-[#20284A] p-6 sm:p-8 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[#FF873B]/15 border border-[#FF873B]/40 flex items-center justify-center text-[#FF873B] mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-white font-bengali">
              একটি অপ্রত্যাশিত সমস্যা হয়েছে
            </h1>
            <p className="text-sm text-[#E2E8F5]/75 font-bengali leading-relaxed">
              চিন্তা করবেন না—আপনার কোনো তথ্য নষ্ট হয়নি। পেজটি রিলোড করে আবার চেষ্টা করুন।
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#283E86] hover:bg-[#324db0] text-white font-semibold text-sm border border-[#42D8D5]/40 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4 text-[#42D8D5]" />
              <span>পেজ রিলোড করুন</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
