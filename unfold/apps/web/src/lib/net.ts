// A request that never reached the server (no signal, the phone went offline, the connection dropped) fails in the
// browser with "Failed to fetch" (Chrome), "Load failed" (Safari) or "NetworkError..." (Firefox). Many screens show an
// error's message as it is, so the message is made readable here, once, for every request the app makes. It is still
// a TypeError, so code that checks for one keeps working; a cancelled request (AbortError) is passed on untouched.
export const OFFLINE = 'You are offline. Connect to the internet and try again.';
export const UNREACHABLE = 'We could not reach Unfold. Check the connection and try again.';

export const API_ORIGIN = ((import.meta as any).env?.VITE_API_ORIGIN || '').replace(/\/+$/, '');
const needsApiOrigin = (url: string) => Boolean(API_ORIGIN) && /^\/(?:api|v1|sdk)(?:\/|$)/.test(url);
export const apiUrl = (url: string) => (needsApiOrigin(url) ? `${API_ORIGIN}${url}` : url);
export const wsUrl = (path: string) => {
  if (API_ORIGIN) return `${API_ORIGIN.replace(/^http/i, 'ws')}${path}`;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}${path}`;
};

if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
  const raw = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const rewritten = typeof input === 'string' && needsApiOrigin(input) ? `${API_ORIGIN}${input}` : input;
    return raw(rewritten, init).catch((e: unknown) => {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      if (!(e instanceof TypeError)) throw e;
      throw new TypeError(navigator.onLine === false ? OFFLINE : UNREACHABLE);
    });
  };
}
