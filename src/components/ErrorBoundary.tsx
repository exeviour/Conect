import React from 'react';
import { RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = 'Something went wrong loading Conect.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed.error?.includes('Quota exceeded')) {
        readable = 'Daily cloud quota reached. It resets at midnight Pacific.';
      } else if (parsed.error?.includes('permission') || parsed.error?.includes('PERMISSION_DENIED')) {
        readable = 'Cloud permission error. Please sign out and sign back in.';
      }
    } catch {
      if (error.message && error.message.length < 180) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error): void {
    console.error('Conect ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-[var(--c-canvas)] text-[var(--c-text)] flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-[var(--c-surface)] border border-[var(--c-line)] rounded-2xl p-6 text-center space-y-4">
            <h1 className="text-xl font-extrabold text-[var(--c-accent-text)]">Conect</h1>
            <p className="text-sm text-[#c8ccd0]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
