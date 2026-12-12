import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Chess Review encountered a render error.', error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <main
          role="alert"
          className="flex min-h-screen items-center justify-center bg-[#060911] p-6 text-zinc-100"
        >
          <section className="w-full max-w-xl rounded-2xl border border-rose-400/35 bg-[#0b1222] p-6 shadow-[0_0_32px_rgba(244,63,94,0.12)]">
            <p className="text-xs font-semibold tracking-widest text-rose-300 uppercase">Application error</p>
            <h1 className="mt-2 text-lg font-bold text-zinc-100">Chess Review could not render this view.</h1>
            <p className="mt-2 break-words text-sm text-zinc-300">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/25"
            >
              Reload application
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
