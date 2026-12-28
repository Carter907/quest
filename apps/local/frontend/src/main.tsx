import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import LibraryPage from './LibraryPage';
import './style.css';

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <LibraryPage />
  </StrictMode>
);
