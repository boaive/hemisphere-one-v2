/**
 * Keeps a failure in one part (a 3D view, the walk) from blanking the whole page: that part shows a short note instead,
 * with a way back. The error still goes to the console for us.
 */
import { Component, type ReactNode } from 'react';

export default class Safe extends Component<{ children: ReactNode; what: string; onClose?: () => void; className?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(`[${this.props.what}]`, e); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={`safe ${this.props.className ?? ''}`} role="alert">
        <p><b>The {this.props.what} could not open.</b> Your design is saved. Try again, or reload the page.</p>
        <div>
          <button onClick={() => this.setState({ failed: false })}>Try again</button>
          {this.props.onClose && <button onClick={this.props.onClose}>Close</button>}
        </div>
      </div>
    );
  }
}
