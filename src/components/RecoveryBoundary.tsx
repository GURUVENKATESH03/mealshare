import { Component, type ReactNode } from 'react';

export class RecoveryBoundary extends Component<{ message: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="my-4 rounded-xl border border-ivory-border bg-white p-4">
      <p role="alert">{this.props.message}</p>
      <button type="button" onClick={() => this.setState({ failed: false })} className="mt-2 font-semibold text-basil underline">Try again</button>
    </section>;
  }
}
