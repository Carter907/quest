import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Viewer from '@qst/ui/components/viewer/Viewer';
import { isExport } from './site';
import { studio } from './state';
import './style.css';

// Free hosts can add a badge in the bottom right corner, such as Netlify's, which is 64px tall.
if (isExport) document.documentElement.style.setProperty('--corner-space', '64px');

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <Viewer store={studio} />
  </StrictMode>
);
