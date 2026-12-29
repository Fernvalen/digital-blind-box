export function formatClaimCode(value, { trailingDash = true } = {}) {
  const sanitized = value
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-/, '');

  const parts = sanitized.split('-');

  // If the user/paste already provided 3+ segments (e.g. BOX-EVA-57621A), preserve them
  if (parts.length >= 3) {
    const prefix = parts[0].slice(0, 3);
    const tag = parts[1].slice(0, 8);
    const suffix = parts.slice(2).join('').slice(0, 8);
    if (!suffix) {
      return trailingDash ? `${prefix}-${tag}-` : `${prefix}-${tag}`;
    }
    return `${prefix}-${tag}-${suffix}`;
  }

  // Otherwise auto-format raw input (3-4-N) while respecting an explicit first dash
  const clean = sanitized.replace(/-/g, '').slice(0, 16);
  if (clean.length < 3) return clean;
  if (clean.length === 3) return trailingDash ? `${clean}-` : clean;
  if (clean.length < 7) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  if (clean.length === 7) {
    const base = `${clean.slice(0, 3)}-${clean.slice(3)}`;
    return trailingDash ? `${base}-` : base;
  }
  return `${clean.slice(0, 3)}-${clean.slice(3, 7)}-${clean.slice(7)}`;
}

export function initCodeInput(codeInput, claimBtn, onSubmit) {
  function applyFormattedCode(rawValue, cleanCharsBeforeCursor) {
    const formatted = formatClaimCode(rawValue, { trailingDash: true });
    codeInput.value = formatted;

    let seen = 0;
    let nextPos = formatted.length;
    for (let i = 0; i < formatted.length; i++) {
      if (seen >= cleanCharsBeforeCursor) {
        nextPos = i;
        break;
      }
      if (formatted[i] !== '-') seen++;
    }
    if (formatted[nextPos] === '-') {
      nextPos++;
    }
    codeInput.setSelectionRange(nextPos, nextPos);
  }

  codeInput.addEventListener('input', () => {
    const cursorPos = codeInput.selectionStart ?? codeInput.value.length;
    const cleanCharsBeforeCursor = codeInput.value
      .slice(0, cursorPos)
      .replace(/[^a-zA-Z0-9]/g, '').length;
    applyFormattedCode(codeInput.value, cleanCharsBeforeCursor);
  });

  codeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !claimBtn.disabled) {
      onSubmit();
      return;
    }

    // Allow Backspace right after a dash to delete the preceding character + dash smoothly
    if (
      event.key === 'Backspace' &&
      codeInput.selectionStart === codeInput.selectionEnd &&
      codeInput.selectionStart > 0 &&
      codeInput.value[codeInput.selectionStart - 1] === '-'
    ) {
      event.preventDefault();
      const pos = codeInput.selectionStart;
      const rawBefore = codeInput.value.slice(0, pos - 1);
      const rawAfter = codeInput.value.slice(pos);
      const updated = rawBefore.slice(0, -1) + rawAfter;
      const cleanCountBefore = rawBefore.slice(0, -1).replace(/[^a-zA-Z0-9]/g, '').length;
      applyFormattedCode(updated, cleanCountBefore);
    }
  });
}
