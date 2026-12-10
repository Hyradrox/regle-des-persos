import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { FeedbackProvider } from './ui/components/feedback';
import './styles/fonts.css';
import './styles/app.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <FeedbackProvider>
      <App />
    </FeedbackProvider>
  </StrictMode>,
);
