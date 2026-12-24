const THEME_STORAGE_KEY = 'qst_theme';

interface GalleryItem {
  title: string;
  src: string;
  repoPath: string;
  alt: string;
  caption: string;
}

const GALLERY_ITEMS: GalleryItem[] = [
  {
    title: 'Study Guide Screenshot',
    src: '/screenshots/guide.png',
    repoPath: 'apps/site/public/screenshots/guide.png',
    alt: 'Study Guide view in Quest',
    caption: 'Markdown study guides with KaTeX math, syntax highlighting, and prerequisite links.'
  },
  {
    title: 'Practice Screenshot',
    src: '/screenshots/practice.png',
    repoPath: 'apps/site/public/screenshots/practice.png',
    alt: 'Practice and MathLive drill view in Quest',
    caption: 'Client-side MathLive symbolic, numeric, spelling, and multiple-choice practice drills.'
  },
  {
    title: 'Metro Map Screenshot',
    src: '/screenshots/metro-map.png',
    repoPath: 'apps/site/public/screenshots/metro-map.png',
    alt: 'Metro Map prerequisite dependency graph in Quest',
    caption: 'Topological Metro Map showing concept prerequisites and downstream unlocks.'
  },
  {
    title: 'Curriculum Screenshot',
    src: '/screenshots/curriculum.png',
    repoPath: 'apps/site/public/screenshots/curriculum.png',
    alt: 'Curriculum track view in Quest',
    caption: 'Structured curriculum units with progress tracking and bundled .materials/ handouts.'
  }
];

function parseSafeHttpsUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function initThemeToggle(): void {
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

function initLiveDemoLink(): void {
  const demoUrl = parseSafeHttpsUrl(import.meta.env.VITE_DEMO_GRAPH_URL);
  const openLink = document.getElementById('demo-open-link') as HTMLAnchorElement | null;
  if (demoUrl && openLink) {
    openLink.href = demoUrl;
    openLink.classList.remove('hidden');
    openLink.classList.add('inline-flex');
  }
}

function initGallery(): void {
  const root = document.getElementById('gallery-root');
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-gallery-index]'));
  const prevBtn = document.getElementById('gallery-prev');
  const nextBtn = document.getElementById('gallery-next');
  const zoomTrigger = document.getElementById('gallery-zoom-trigger');
  const img = document.getElementById('gallery-image') as HTMLImageElement | null;
  const placeholder = document.getElementById('gallery-placeholder');
  const placeholderTitle = document.getElementById('gallery-placeholder-title');
  const placeholderPath = document.getElementById('gallery-placeholder-path');
  const caption = document.getElementById('gallery-caption');
  const counter = document.getElementById('gallery-counter');

  const lightbox = document.getElementById('gallery-lightbox');
  const lightboxImg = document.getElementById('lightbox-image') as HTMLImageElement | null;
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxClose = document.getElementById('lightbox-close');

  if (!root || !img || !zoomTrigger || !placeholder) return;

  let activeIndex = 0;
  let hasLoadedCurrent = false;

  const showLoadedImage = () => {
    hasLoadedCurrent = true;
    zoomTrigger.classList.remove('hidden');
    placeholder.classList.add('hidden');
  };

  const showPlaceholder = () => {
    hasLoadedCurrent = false;
    zoomTrigger.classList.add('hidden');
    placeholder.classList.remove('hidden');
  };

  img.addEventListener('load', () => {
    if (img.naturalWidth > 0) {
      showLoadedImage();
    } else {
      showPlaceholder();
    }
  });

  img.addEventListener('error', showPlaceholder);

  const selectSlide = (index: number) => {
    const total = GALLERY_ITEMS.length;
    activeIndex = ((index % total) + total) % total;
    const item = GALLERY_ITEMS[activeIndex];

    for (const tab of tabs) {
      const idx = Number(tab.dataset.galleryIndex);
      const isActive = idx === activeIndex;
      tab.setAttribute('aria-selected', String(isActive));
      tab.classList.toggle('is-active', isActive);
    }

    if (placeholderTitle) placeholderTitle.textContent = item.title;
    if (placeholderPath) placeholderPath.textContent = item.repoPath;
    if (caption) caption.textContent = item.caption;
    if (counter) counter.textContent = `${activeIndex + 1} / ${total}`;

    showPlaceholder();
    img.alt = item.alt;
    img.src = item.src;
    if (img.complete && img.naturalWidth > 0) {
      showLoadedImage();
    }
  };

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const idx = Number(tab.dataset.galleryIndex);
      if (!Number.isNaN(idx)) selectSlide(idx);
    });
  }

  prevBtn?.addEventListener('click', () => selectSlide(activeIndex - 1));
  nextBtn?.addEventListener('click', () => selectSlide(activeIndex + 1));

  // Keyboard navigation when focus is inside the gallery or lightbox is open
  document.addEventListener('keydown', (e) => {
    const isLightboxOpen = lightbox && !lightbox.classList.contains('hidden');
    if (isLightboxOpen && e.key === 'Escape') {
      closeLightbox();
      return;
    }
    if (isLightboxOpen || root.contains(document.activeElement)) {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectSlide(activeIndex - 1);
        if (isLightboxOpen) syncLightbox();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        selectSlide(activeIndex + 1);
        if (isLightboxOpen) syncLightbox();
      }
    }
  });

  const syncLightbox = () => {
    const item = GALLERY_ITEMS[activeIndex];
    if (lightboxImg) {
      lightboxImg.src = item.src;
      lightboxImg.alt = item.alt;
    }
    if (lightboxCaption) {
      lightboxCaption.textContent = item.caption;
    }
  };

  const openLightbox = () => {
    if (!hasLoadedCurrent || !lightbox) return;
    syncLightbox();
    lightbox.classList.remove('hidden');
    lightbox.classList.add('flex');
    document.body.style.overflow = 'hidden';
  };

  const closeLightbox = () => {
    if (!lightbox) return;
    lightbox.classList.add('hidden');
    lightbox.classList.remove('flex');
    document.body.style.overflow = '';
  };

  zoomTrigger.addEventListener('click', openLightbox);
  lightboxClose?.addEventListener('click', closeLightbox);
  lightbox?.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  selectSlide(0);
}

function initCopyButtons(): void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-copy-target]'));
  for (const btn of buttons) {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.copyTarget;
      if (!targetId) return;
      const el = document.getElementById(targetId);
      if (!el) return;

      const labelEl = btn.querySelector<HTMLElement>('[data-copy-label]');
      const useEl = btn.querySelector<SVGUseElement>('[data-copy-icon] use');
      const text = (el.textContent || '').trim();

      try {
        await navigator.clipboard.writeText(text);
        const original = labelEl?.textContent || 'Copy';
        if (labelEl) labelEl.textContent = 'Copied';
        if (useEl) useEl.setAttribute('href', '#icon-check');
        window.setTimeout(() => {
          if (labelEl) labelEl.textContent = original;
          if (useEl) useEl.setAttribute('href', '#icon-copy');
        }, 1400);
      } catch {
        if (labelEl) labelEl.textContent = 'Select & Copy';
      }
    });
  }
}

initThemeToggle();
initLiveDemoLink();
initGallery();
initCopyButtons();
