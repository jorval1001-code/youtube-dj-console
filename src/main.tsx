import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './ErrorBoundary.tsx';
import './index.css';

// Inside the Android TV app (android-tv/): wider layout so both decks and the mixer fit side by side
if (navigator.userAgent.includes('DJConsoleTV')) {
  document.documentElement.classList.add('tv');
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=1280');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
