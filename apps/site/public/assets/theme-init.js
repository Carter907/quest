try {
  if (window.localStorage.getItem('qst_theme') === 'light') {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.style.colorScheme = 'light';
  } else {
    document.documentElement.style.colorScheme = 'dark';
  }
} catch (_e) {
  // Ignore storage access errors in restricted contexts.
}
