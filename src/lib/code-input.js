export function formatClaimCode(value, { trailingDash = true } = {}) {
  const sanitized = String(value || '')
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
