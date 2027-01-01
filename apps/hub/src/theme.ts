import { useState } from 'react';

/** The same name as in public/assets/theme-init.js, which sets the theme before the page shows. */
const THEME_KEY = 'qst_theme';

/** Whether the light theme is on, and a function that switches themes and remembers the choice. */
export function useTheme(): [light: boolean, toggle: () => void] {
  const [light, setLight] = useState(() => document.documentElement.dataset.theme === 'light');
  const toggle = () => {
    const root = document.documentElement;
    if (light) delete root.dataset.theme;
    else root.dataset.theme = 'light';
    root.style.colorScheme = light ? 'dark' : 'light';
    setLight(!light);
    try {
      window.localStorage.setItem(THEME_KEY, light ? 'dark' : 'light');
    } catch {
      // The browser doesn't allow storage, so the choice lasts until the page closes.
    }
  };
  return [light, toggle];
}
