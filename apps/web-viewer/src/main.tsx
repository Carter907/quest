import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Viewer from '@qst/ui/components/viewer/Viewer';
import { studio } from './state';
import './style.css';

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <Viewer store={studio} />
  </StrictMode>
);
