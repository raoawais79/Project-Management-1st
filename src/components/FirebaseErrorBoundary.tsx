import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class FirebaseErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let formatted = this.state.errorMessage;
    try {
      const parsed = JSON.parse(this.state.errorMessage) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed.error && parsed.operationType) {
        formatted = `Firestore ${parsed.operationType} failed on ${parsed.path || 'database'}: ${parsed.error}`;
      }
    } catch {
      // plain error string
    }

    return (
      <div className="min-h-screen w-screen flex items-center justify-center p-6 bg-slate-200 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <div className="max-w-lg w-full rounded-2xl glass-card p-6 space-y-4">
          <div className="flex items-center gap-3 text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h1 className="text-base font-semibold">Something went wrong</h1>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 break-words leading-relaxed">
            {formatted}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reload Workspace
          </button>
        </div>
      </div>
    );
  }
}
