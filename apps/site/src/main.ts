import { initBlueprintPreview } from './blueprintPreview';

const THEME_STORAGE_KEY = 'qst_theme';

const PREVIEW_CAPTIONS: string[] = [
  'Markdown study guides with KaTeX math, syntax highlighting, and prerequisite links.',
  'Client-side MathLive symbolic, numeric, spelling, and multiple-choice practice drills.',
  'Nested Blueprint Map organizing sub-guides into collapsible architectural frames with orthogonal prerequisite arrows.',
  'Structured curriculum units with progress tracking and bundled .materials/ handouts.'
];

interface PracticeChoice {
  correct: boolean;
  feedback: string;
}

const PRACTICE_CHOICES: Record<string, PracticeChoice> = {
  c1: {
    correct: true,
    feedback: "Correct — outer sin'(u) = cos(u), multiplied by inner (3x²)' = 6x."
  },
  c2: {
    correct: false,
    feedback: "Not quite — don't forget to multiply by the inner derivative (3x²)' = 6x."
  },
  c3: {
    correct: false,
    feedback: 'Not quite — the derivative of sin(u) is cos(u), not sin(u).'
  }
};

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

function initPreviewTabs(): void {
  const root = document.getElementById('preview-root');
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-preview-index]'));
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-preview-panel]'));
  const prevBtn = document.getElementById('preview-prev');
  const nextBtn = document.getElementById('preview-next');
  const caption = document.getElementById('preview-caption');
  const counter = document.getElementById('preview-counter');

  if (!root || tabs.length === 0 || panels.length === 0) return;

  let activeIndex = 0;

  const selectTab = (index: number) => {
    const total = tabs.length;
    activeIndex = ((index % total) + total) % total;

    for (const tab of tabs) {
      const idx = Number(tab.dataset.previewIndex);
      const isActive = idx === activeIndex;
      tab.setAttribute('aria-selected', String(isActive));
      tab.classList.toggle('is-active', isActive);
    }

    for (const panel of panels) {
      const idx = Number(panel.dataset.previewPanel);
      panel.hidden = idx !== activeIndex;
    }

    if (caption) caption.textContent = PREVIEW_CAPTIONS[activeIndex] ?? '';
    if (counter) counter.textContent = `${activeIndex + 1} / ${total}`;
  };

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const idx = Number(tab.dataset.previewIndex);
      if (!Number.isNaN(idx)) selectTab(idx);
    });
  }

  prevBtn?.addEventListener('click', () => selectTab(activeIndex - 1));
  nextBtn?.addEventListener('click', () => selectTab(activeIndex + 1));

  // Keyboard arrow navigation when focus is inside the tablist
  const tablist = root.querySelector('[role="tablist"]');
  tablist?.addEventListener('keydown', (e) => {
    const keyEvent = e as KeyboardEvent;
    if (keyEvent.key === 'ArrowLeft') {
      keyEvent.preventDefault();
      selectTab(activeIndex - 1);
      tabs[activeIndex]?.focus();
    } else if (keyEvent.key === 'ArrowRight') {
      keyEvent.preventDefault();
      selectTab(activeIndex + 1);
      tabs[activeIndex]?.focus();
    }
  });

  selectTab(0);
}

function initGuidePreview(): void {
  const chips = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-guide-prereq]'));
  const sourceRefs = Array.from(document.querySelectorAll<HTMLElement>('[data-source-ref]'));
  const status = document.getElementById('guide-prereq-status');
  if (chips.length === 0) return;

  const highlight = (targetId: string | null) => {
    for (const ref of sourceRefs) {
      ref.classList.toggle('is-highlighted', targetId !== null && ref.dataset.sourceRef === targetId);
    }
    if (status && targetId) {
      status.textContent = `Resolved link → guides/${targetId}.md`;
    }
  };

  for (const chip of chips) {
    const id = chip.dataset.guidePrereq ?? null;
    chip.addEventListener('click', () => highlight(id));
    chip.addEventListener('mouseenter', () => {
      for (const ref of sourceRefs) {
        ref.classList.toggle('is-highlighted', id !== null && ref.dataset.sourceRef === id);
      }
    });
    chip.addEventListener('mouseleave', () => {
      for (const ref of sourceRefs) {
        ref.classList.remove('is-highlighted');
      }
    });
  }
}

function initPracticePreview(): void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-practice-choice]'));
  const feedbackEl = document.getElementById('practice-feedback');
  const masteryLabel = document.getElementById('practice-mastery-label');
  const masteryFill = document.getElementById('practice-mastery-fill');
  const resetBtn = document.getElementById('practice-reset');

  if (buttons.length === 0 || !feedbackEl) return;

  const reset = () => {
    for (const btn of buttons) {
      btn.classList.remove('is-correct', 'is-wrong');
    }
    feedbackEl.classList.add('hidden');
    feedbackEl.classList.remove('practice-feedback-correct', 'practice-feedback-wrong');
    feedbackEl.textContent = '';
    if (masteryLabel) masteryLabel.textContent = 'Mastery 60%';
    if (masteryFill) masteryFill.style.width = '60%';
    resetBtn?.classList.add('hidden');
  };

  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const choiceId = btn.dataset.practiceChoice;
      if (!choiceId || !(choiceId in PRACTICE_CHOICES)) return;
      const result = PRACTICE_CHOICES[choiceId];

      for (const other of buttons) {
        other.classList.remove('is-correct', 'is-wrong');
      }
      btn.classList.add(result.correct ? 'is-correct' : 'is-wrong');

      feedbackEl.textContent = result.feedback;
      feedbackEl.classList.remove('hidden', 'practice-feedback-correct', 'practice-feedback-wrong');
      feedbackEl.classList.add(result.correct ? 'practice-feedback-correct' : 'practice-feedback-wrong');

      const pct = result.correct ? 85 : 55;
      if (masteryLabel) masteryLabel.textContent = `Mastery ${pct}%`;
      if (masteryFill) masteryFill.style.width = `${pct}%`;
      resetBtn?.classList.remove('hidden');
    });
  }

  resetBtn?.addEventListener('click', reset);
}

function initCurriculumPreview(): void {
  const rows = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-curriculum-item]'));
  const label = document.getElementById('curriculum-progress-label');
  const fill = document.getElementById('curriculum-progress-fill');
  const badge = document.getElementById('curriculum-done-badge');

  if (rows.length === 0) return;

  const updateProgress = () => {
    const total = rows.length;
    const done = rows.filter((r) => r.classList.contains('is-done')).length;
    const pct = Math.round((done / total) * 100);
    if (label) label.textContent = `${done} / ${total} (${pct}%)`;
    if (fill) fill.style.width = `${pct}%`;
    if (badge) badge.style.opacity = done === total ? '1' : '0';
  };

  for (const row of rows) {
    row.addEventListener('click', () => {
      const isDone = row.classList.toggle('is-done');
      row.setAttribute('aria-pressed', String(isDone));
      const check = row.querySelector('.curriculum-check');
      if (check) check.textContent = isDone ? '✓' : '';
      updateProgress();
    });
  }

  updateProgress();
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
initPreviewTabs();
initGuidePreview();
initPracticePreview();
initBlueprintPreview();
initCurriculumPreview();
initCopyButtons();
