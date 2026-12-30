import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import Root from './Root.tsx';
import {ErrorBoundary} from './ErrorBoundary.tsx';
import './index.css';
import {IS_TV} from './tv.ts';

// Wider layout so both decks and the mixer fit side by side
if (IS_TV) {
  document.documentElement.classList.add('tv');
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=1280');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);
