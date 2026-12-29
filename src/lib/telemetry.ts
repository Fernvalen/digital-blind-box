export interface ClientErrorPayload {
  type: string;
  itemId?: string;
  media?: string;
  code?: string;
  [key: string]: unknown;
}

export function reportClientError(payload: ClientErrorPayload): void {
  console.warn('Client media error:', payload);
  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon('/api/client-error', blob)) return;
    }
    fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true
    }).catch(() => {});
  } catch {
    // Ignore background telemetry errors
  }
}
