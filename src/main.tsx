import { Component, StrictMode } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AppProvider } from './app/AppContext';
import App from './app/App';
import './styles/global.css';
import './styles/profile-themes.css';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Birthday app error', error, info.componentStack);
  }
  render() {
    return this.state.error ? (
      <main className="not-found">
        <span className="eyebrow">LET’S TRY THAT AGAIN</span>
        <h1>A little intermission.</h1>
        <p>Your originals will be right back.</p>
        <button className="btn btn-primary" onClick={() => window.location.assign('/profiles')}>
          Return to profiles
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <MotionConfig reducedMotion="user">
          <AppProvider>
            <App />
          </AppProvider>
        </MotionConfig>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
