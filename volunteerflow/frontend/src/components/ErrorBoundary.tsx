import { Component, ReactNode } from 'react';

// Wire this up to your error tracking service (e.g. Sentry) at app startup:
//   import { setErrorReporter } from '@/components/ErrorBoundary';
//   import * as Sentry from '@sentry/nextjs';
//   setErrorReporter((error, ctx) => Sentry.captureException(error, { extra: ctx }));
let _reporter: (error: Error, context: { componentStack: string }) => void = () => {};
export function setErrorReporter(fn: (error: Error, context: { componentStack: string }) => void) {
  _reporter = fn;
}

interface Props {
  children: ReactNode;
  /** Pass a ReactNode for a static fallback, or a function to receive a reset callback. */
  fallback?: ReactNode | ((reset: () => void) => ReactNode);
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    _reporter(error, info);
    console.error('[ErrorBoundary] Caught error:', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        const { fallback } = this.props;
        if (typeof fallback === 'function') {
          return fallback(this.handleReset);
        }
        return fallback;
      }

      return (
        <div className="min-h-[200px] flex items-center justify-center p-8">
          <div className="text-center max-w-md">
            <div className="text-4xl mb-4">⚠️</div>
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-2">
              Something went wrong
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">
              An unexpected error occurred. Try refreshing the page.
            </p>
            <button
              onClick={this.handleReset}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
