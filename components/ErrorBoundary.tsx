import React from 'react';
import { RotateCcw, AlertTriangle } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.'
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-[#0b0c12] text-white p-6 text-center">
          <AlertTriangle size={40} className="text-red-500 mb-4" />
          <h1 className="text-2xl font-black uppercase tracking-wider mb-2">
            Signal Interrupted
          </h1>
          <p className="text-sm text-gray-400 max-w-sm mb-6">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex items-center gap-2 bg-white text-black px-6 py-3 rounded-xl font-bold hover:bg-gray-200 transition-colors cursor-pointer"
          >
            <RotateCcw size={18} />
            Reload Game
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
