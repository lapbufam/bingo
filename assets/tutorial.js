// Tutorial interativo guiado com destaque em overlay (spotlight).

function isVisible(el) {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function createTutorialController({
  steps = [],
  isDismissed = () => false,
  setDismissed = () => {},
  getTriggerEl = () => null,
} = {}) {
  const overlay = document.getElementById('tutorial-overlay');
  const spotlight = document.getElementById('tutorial-spotlight');
  const card = document.getElementById('tutorial-card');
  const stepBadge = document.getElementById('tutorial-step-badge');
  const progressBar = document.getElementById('tutorial-progress-bar');
  const titleEl = document.getElementById('tutorial-title');
  const bodyEl = document.getElementById('tutorial-body');
  const shortcutWrap = document.getElementById('tutorial-shortcut-wrap');
  const shortcutEl = document.getElementById('tutorial-shortcut');
  const dontShowInput = document.getElementById('tutorial-dont-show');
  const btnClose = document.getElementById('btn-close-tutorial');
  const btnSkip = document.getElementById('tutorial-skip');
  const btnPrev = document.getElementById('tutorial-prev');
  const btnNext = document.getElementById('tutorial-next');

  let activeSteps = [];
  let currentIndex = 0;
  let openFlag = false;
  let returnFocusEl = null;
  let rafPending = false;

  function resolveTarget(step) {
    if (!step) return null;
    if (typeof step.getTarget === 'function') return step.getTarget();
    if (step.selector) return document.querySelector(step.selector);
    return null;
  }

  function computeActiveSteps() {
    return steps.filter((step) => {
      if (step.optional && !isVisible(resolveTarget(step))) return false;
      const el = resolveTarget(step);
      return !el ? false : isVisible(el);
    });
  }

  function positionSpotlightAndCard() {
    if (!openFlag || !overlay || !spotlight || !card) return;
    const step = activeSteps[currentIndex];
    const target = resolveTarget(step);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;

    if (!target || !isVisible(target)) {
      spotlight.classList.add('opacity-0');
      card.style.left = `${Math.max(margin, (vw - card.offsetWidth) / 2)}px`;
      card.style.top = `${Math.max(margin, (vh - card.offsetHeight) / 2)}px`;
      return;
    }

    const pad = typeof step.padding === 'number' ? step.padding : 8;
    const rect = target.getBoundingClientRect();
    const sLeft = clamp(rect.left - pad, 4, vw - 8);
    const sTop = clamp(rect.top - pad, 4, vh - 8);
    const sRight = clamp(rect.right + pad, sLeft + 24, vw - 4);
    const sBottom = clamp(rect.bottom + pad, sTop + 24, vh - 4);
    const sW = sRight - sLeft;
    const sH = sBottom - sTop;

    spotlight.classList.remove('opacity-0');
    spotlight.style.left = `${sLeft}px`;
    spotlight.style.top = `${sTop}px`;
    spotlight.style.width = `${sW}px`;
    spotlight.style.height = `${sH}px`;

    // Mede o card depois de renderizar o texto
    const cw = Math.min(card.offsetWidth || 340, vw - margin * 2);
    const ch = card.offsetHeight || 220;
    const gap = 14;

    const spaceRight = vw - sRight - margin;
    const spaceLeft = sLeft - margin;
    const spaceBottom = vh - sBottom - margin;
    const spaceTop = sTop - margin;

    let left;
    let top;

    if (step.placement === 'right' && spaceRight >= cw + gap) {
      left = sRight + gap;
      top = sTop + (sH - ch) / 2;
    } else if (step.placement === 'left' && spaceLeft >= cw + gap) {
      left = sLeft - cw - gap;
      top = sTop + (sH - ch) / 2;
    } else if (step.placement === 'bottom' && spaceBottom >= ch + gap) {
      left = sLeft + (sW - cw) / 2;
      top = sBottom + gap;
    } else if (step.placement === 'top' && spaceTop >= ch + gap) {
      left = sLeft + (sW - cw) / 2;
      top = sTop - ch - gap;
    } else if (spaceBottom >= ch + gap) {
      left = sLeft + (sW - cw) / 2;
      top = sBottom + gap;
    } else if (spaceTop >= ch + gap) {
      left = sLeft + (sW - cw) / 2;
      top = sTop - ch - gap;
    } else if (spaceLeft >= cw + gap) {
      left = sLeft - cw - gap;
      top = sTop + (sH - ch) / 2;
    } else if (spaceRight >= cw + gap) {
      left = sRight + gap;
      top = sTop + (sH - ch) / 2;
    } else {
      // Fallback: centraliza horizontalmente na parte com mais espaço
      left = (vw - cw) / 2;
      top = spaceBottom >= spaceTop ? vh - ch - margin : margin;
    }

    card.style.left = `${clamp(left, margin, Math.max(margin, vw - cw - margin))}px`;
    card.style.top = `${clamp(top, margin, Math.max(margin, vh - ch - margin))}px`;
  }

  function scheduleReposition() {
    if (!openFlag || rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      positionSpotlightAndCard();
    });
  }

  function renderStep() {
    const total = activeSteps.length;
    if (total === 0) {
      close();
      return;
    }
    const step = activeSteps[currentIndex];
    const target = resolveTarget(step);
    if (target && typeof target.scrollIntoView === 'function') {
      const rect = target.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight || rect.left < 0 || rect.right > window.innerWidth) {
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }

    if (stepBadge) stepBadge.textContent = `${currentIndex + 1} / ${total}`;
    if (progressBar) progressBar.style.width = `${Math.round(((currentIndex + 1) / total) * 100)}%`;
    if (titleEl) titleEl.textContent = step.title;
    if (bodyEl) {
      bodyEl.classList.add('whitespace-pre-line');
      bodyEl.textContent = step.body;
    }

    if (shortcutWrap && shortcutEl) {
      if (step.shortcut) {
        shortcutEl.textContent = step.shortcut;
        shortcutWrap.classList.remove('hidden');
      } else {
        shortcutWrap.classList.add('hidden');
      }
    }

    if (btnPrev) btnPrev.disabled = currentIndex === 0;
    if (btnNext) {
      const nextText = document.getElementById('tutorial-next-text') || btnNext;
      nextText.textContent = currentIndex === total - 1 ? 'Concluir' : 'Próximo';
    }

    positionSpotlightAndCard();
  }

  function open() {
    if (!overlay || !card) return;
    activeSteps = computeActiveSteps();
    if (activeSteps.length === 0) return;

    const active = document.activeElement;
    if (!overlay.contains(active)) {
      returnFocusEl = active && active !== document.body ? active : getTriggerEl();
    }

    currentIndex = 0;
    openFlag = true;
    if (dontShowInput) dontShowInput.checked = !!isDismissed();

    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
    renderStep();

    if (btnNext) btnNext.focus({ preventScroll: true });
  }

  function close() {
    if (!openFlag || !overlay) return;
    openFlag = false;
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');

    const target = returnFocusEl || getTriggerEl();
    returnFocusEl = null;
    if (target && document.contains(target) && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function next() {
    if (!openFlag) return;
    if (currentIndex < activeSteps.length - 1) {
      currentIndex += 1;
      renderStep();
    } else {
      close();
    }
  }

  function prev() {
    if (!openFlag || currentIndex <= 0) return;
    currentIndex -= 1;
    renderStep();
  }

  if (btnClose) btnClose.addEventListener('click', close);
  if (btnSkip) btnSkip.addEventListener('click', close);
  if (btnPrev) btnPrev.addEventListener('click', prev);
  if (btnNext) btnNext.addEventListener('click', next);
  if (dontShowInput) {
    dontShowInput.addEventListener('change', () => {
      setDismissed(!!dontShowInput.checked);
    });
  }

  window.addEventListener('resize', scheduleReposition);
  window.addEventListener('orientationchange', scheduleReposition);
  const asidePanel = document.querySelector('aside.glass-panel');
  if (asidePanel) asidePanel.addEventListener('scroll', scheduleReposition, { passive: true });

  return {
    open,
    close,
    next,
    prev,
    isOpen: () => openFlag,
    getOverlayEl: () => overlay,
  };
}
