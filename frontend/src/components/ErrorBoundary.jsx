import { Component } from 'react';

/**
 * Catches render-time errors in any screen and shows a recoverable fallback
 * instead of white-screening the whole app. Resets when the route changes
 * (keyed by location in Layout).
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[ui] screen error:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel panel-pad max-w-lg mx-auto mt-10 text-center">
        <h1 className="section-title">This page stopped working</h1>
        <p className="mt-1.5 text-sm text-graphite">Your token and the queue are not affected. Try again, or go back to the start.</p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <button onClick={() => this.setState({ error: null })} className="btn-primary">Try again</button>
          <a href="/" className="btn-secondary">Go home</a>
        </div>
      </div>
    );
  }
}
