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

function initDemoShowcase(): void {
  const demoUrl = parseSafeHttpsUrl(import.meta.env.VITE_DEMO_GRAPH_URL);
  const livePanel = document.getElementById('demo-live-panel');
  const previewPanel = document.getElementById('demo-preview-panel');
  const modeSwitcher = document.getElementById('demo-mode-switcher');
  const openLink = document.getElementById('demo-open-link') as HTMLAnchorElement | null;
  const iframe = document.getElementById('demo-iframe') as HTMLIFrameElement | null;
  const urlLabel = document.getElementById('demo-url-label');
  const btnLive = document.getElementById('btn-mode-live');
  const btnPreview = document.getElementById('btn-mode-preview');

  if (demoUrl && livePanel && previewPanel && iframe) {
    iframe.src = demoUrl;
    if (urlLabel) {
      urlLabel.textContent = demoUrl;
    }
    if (openLink) {
      openLink.href = demoUrl;
      openLink.classList.remove('hidden');
      openLink.classList.add('inline-flex');
    }
    if (modeSwitcher) {
      modeSwitcher.classList.remove('hidden');
      modeSwitcher.classList.add('inline-flex');
    }

    const setMode = (mode: 'live' | 'preview') => {
      const isLive = mode === 'live';
      livePanel.classList.toggle('hidden', !isLive);
      previewPanel.classList.toggle('hidden', isLive);
      btnLive?.setAttribute('aria-pressed', String(isLive));
      btnPreview?.setAttribute('aria-pressed', String(!isLive));
    };

    btnLive?.addEventListener('click', () => setMode('live'));
    btnPreview?.addEventListener('click', () => setMode('preview'));
    setMode('live');
  }
}

function initPreviewTabs(): void {
  const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-demo-tab]'));
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-demo-panel]'));

  const activateTab = (target: string) => {
    for (const btn of tabButtons) {
      if (btn.getAttribute('role') === 'tab') {
        btn.setAttribute('aria-selected', String(btn.dataset.demoTab === target));
      }
    }
    for (const panel of panels) {
      panel.classList.toggle('hidden', panel.dataset.demoPanel !== target);
    }
  };

  for (const btn of tabButtons) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.demoTab;
      if (target) activateTab(target);
    });
  }
}

function normalizeMathAnswer(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, '').replace(/\*/g, '');
}

function initSampleQuiz(): void {
  const form = document.getElementById('sample-quiz-form') as HTMLFormElement | null;
  const input = document.getElementById('sample-quiz-input') as HTMLInputElement | null;
  const feedback = document.getElementById('sample-quiz-feedback');
  const fillButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-fill-answer]'));

  if (!form || !input || !feedback) return;

  const accepted = new Set(['18x+6', '6+18x', '6(3x+1)', '2(3x+1)(3)', '2(3x+1)3', '3(2)(3x+1)']);

  const evaluate = () => {
    const normalized = normalizeMathAnswer(input.value);
    feedback.classList.remove(
      'hidden',
      'border-success/40',
      'bg-success/10',
      'text-success',
      'border-danger/40',
      'bg-danger/10',
      'text-danger'
    );

    if (!normalized) {
      feedback.classList.add('border-danger/40', 'bg-danger/10', 'text-danger');
      feedback.textContent = 'Enter an expression first (for example, 18x + 6 or 6(3x + 1)).';
      return;
    }

    if (accepted.has(normalized)) {
      feedback.classList.add('border-success/40', 'bg-success/10', 'text-success');
      feedback.textContent = 'Correct! By the chain rule, d/dx[(3x + 1)²] = 2(3x + 1) · 3 = 6(3x + 1) = 18x + 6.';
    } else {
      feedback.classList.add('border-danger/40', 'bg-danger/10', 'text-danger');
      feedback.textContent = 'Not quite — remember to multiply by the derivative of the inner function (3x + 1), which is 3.';
    }
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    evaluate();
  });

  for (const btn of fillButtons) {
    btn.addEventListener('click', () => {
      input.value = btn.dataset.fillAnswer || '';
      evaluate();
    });
  }
}

function initCopyButtons(): void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-copy-target]'));
  for (const btn of buttons) {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.copyTarget;
      if (!targetId) return;
      const el = document.getElementById(targetId);
      if (!el) return;

      const text = (el.textContent || '').trim();
      try {
        await navigator.clipboard.writeText(text);
        const original = btn.textContent || 'Copy';
        btn.textContent = 'Copied';
        window.setTimeout(() => {
          btn.textContent = original;
        }, 1400);
      } catch {
        btn.textContent = 'Select & Copy';
      }
    });
  }
}

initDemoShowcase();
initPreviewTabs();
initSampleQuiz();
initCopyButtons();
