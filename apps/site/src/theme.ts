const THEME_STORAGE_KEY = 'qst_theme';

export function initThemeToggle(): void {
  const toggleBtn = document.getElementById('theme-toggle');
  if (!toggleBtn) return;

  const applyTheme = (theme: 'dark' | 'light') => {
    if (theme === 'light') {
      document.documentElement.dataset.theme = 'light';
      document.documentElement.style.colorScheme = 'light';
    } else {
      delete document.documentElement.dataset.theme;
      document.documentElement.style.colorScheme = 'dark';
    }
    toggleBtn.setAttribute('aria-pressed', String(theme === 'light'));
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors in restricted contexts.
    }
  };

  const currentTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  toggleBtn.setAttribute('aria-pressed', String(currentTheme === 'light'));

  toggleBtn.addEventListener('click', () => {
    const isLight = document.documentElement.dataset.theme === 'light';
    applyTheme(isLight ? 'dark' : 'light');
  });
}
