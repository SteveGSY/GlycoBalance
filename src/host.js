/**
 * Where is this copy of the app being served from, and can it sync?
 *
 * The app runs in three kinds of place:
 *   netlify  — static files plus functions: sync and recovery work
 *   pages    — GitHub Pages: static files only, so no sync and no recovery
 *   local    — file:// or a local dev server (npm start)
 *
 * Detection happens once at start-up and the result decides whether the sync
 * UI is shown at all. Nothing here trusts the host name blindly: a Pages URL
 * is recognised by its *.github.io host, and everything else that is not
 * local is treated as "possibly Netlify" but still probed at runtime, because
 * a custom domain can point anywhere.
 */

/** The deployed API. Sync from GitHub Pages needs to know where it lives. */
export const DEFAULT_API_ORIGIN = 'https://glycobal.netlify.app';

/** The sync endpoint, given a host kind. */
export function defaultEndpoint(kind) {
  return kind === 'netlify' ? '/api/sync' : `${DEFAULT_API_ORIGIN}/api/sync`;
}

/**
 * Classify a page URL.
 * @param {string} href  e.g. location.href
 * @returns {{kind:'netlify'|'pages'|'local', host:string, label:string, canSync:boolean, needsApiOrigin:boolean, offlineOnly:boolean}}
 */
export function detectHost(href) {
  let url;
  try {
    url = new URL(String(href));
  } catch {
    return {
      kind: 'local',
      host: 'unknown',
      label: 'Unknown host',
      canSync: true,
      needsApiOrigin: false,
      offlineOnly: false
    };
  }

  const host = url.hostname;
  const local = url.protocol === 'file:' || isLoopback(host) || /\.local$/.test(host);

  if (local) {
    return {
      kind: 'local',
      host: url.protocol === 'file:' ? 'file' : host,
      label: 'Running locally',
      canSync: true,
      needsApiOrigin: false,
      offlineOnly: false
    };
  }

  if (/(^|\.)github\.io$/i.test(host)) {
    return {
      kind: 'pages',
      host,
      label: 'GitHub Pages',
      canSync: true,
      needsApiOrigin: true,
      offlineOnly: false
    };
  }

  return {
    kind: 'netlify',
    host,
    label: host,
    canSync: true,
    needsApiOrigin: false,
    offlineOnly: false
  };
}

function isLoopback(host) {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    /^127\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host)
  );
}

/**
 * Does this copy have the server side of the app?
 *
 * A static-only host has no functions, so /api/sync answers with the host's
 * own 404/405 HTML page. That is the check: a JSON answer means functions are
 * running; HTML or a 404/405 means they are not.
 *
 * @param {(url:string, init?:object)=>Promise<Response>} [fetchImpl]
 * @param {string} endpoint
 * @param {number} [timeoutMs]
 * @returns {Promise<{available:boolean, checked:boolean, reason:string}>}
 */
export async function probeServer(fetchImpl, endpoint, timeoutMs = 6000) {
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return { available: false, checked: false, reason: 'No fetch available in this browser' };
  }
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller && controller.abort(), timeoutMs);
  try {
    const res = await doFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'health' }),
      signal: controller ? controller.signal : undefined
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!data) {
      return { available: false, checked: true, reason: 'This copy is served as static files only' };
    }
    if (data.ok === true && data.server) {
      return { available: true, checked: true, reason: data.database === 'ready' ? 'Sync server ready' : 'Sync server reachable' };
    }
    return { available: false, checked: true, reason: data.error || 'Sync server not available' };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { available: false, checked: true, reason: 'The sync server did not answer in time' };
    }
    return { available: false, checked: true, reason: 'Could not reach the sync server' };
  } finally {
    clearTimeout(timer);
  }
}
