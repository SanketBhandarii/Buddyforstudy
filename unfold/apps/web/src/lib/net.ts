// A request that never reached the server (no signal, the phone went offline, the connection dropped) fails in the
// browser with "Failed to fetch" (Chrome), "Load failed" (Safari) or "NetworkError..." (Firefox). Many screens show an
// error's message as it is, so the message is made readable here, once, for every request the app makes. It is still
// a TypeError, so code that checks for one keeps working; a cancelled request (AbortError) is passed on untouched.
export const OFFLINE = 'You are offline. Connect to the internet and try again.';
export const UNREACHABLE = 'We could not reach Unfold. Check the connection and try again.';

if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
  const raw = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => raw(input, init).catch((e: unknown) => {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    if (!(e instanceof TypeError)) throw e;
    throw new TypeError(navigator.onLine === false ? OFFLINE : UNREACHABLE);
  });
}
