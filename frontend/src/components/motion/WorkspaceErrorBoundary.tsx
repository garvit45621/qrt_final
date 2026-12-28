import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export class WorkspaceErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Workspace rendering failed', error, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="workspace-error" role="alert">
      <AlertTriangle size={28} aria-hidden="true"/>
      <h2>This workspace could not load</h2>
      <p>Try again, or choose another workspace from the navigation.</p>
      <button type="button" onClick={() => this.setState({ failed: false })}><RefreshCw size={16} aria-hidden="true"/> Try again</button>
    </section>;
  }
}
