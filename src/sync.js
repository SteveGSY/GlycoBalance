/**
 * Sync client. The only module that talks to the network.
 * `sync()` never throws: it resolves to a result object the UI renders.
 */

export function buildPayload(state) {
  return {
    username: state.sync.username,
    passcode: state.sync.passcode,
    settings: state.settings,
    quickFoods: state.quickCarbs,
    history: state.history,
    deletedIds: state.deletedIds
  };
}

/**
 * Merge the server's copy into local state.
 * Server wins only when its settings are strictly newer; deleted ids are
 * removed from whatever the server sends back.
 */
export function mergeResponse(state, data) {
  const deleted = new Set(state.deletedIds);
  const next = { ...state };

  if (Array.isArray(data.history)) {
    next.history = data.history.filter((item) => item && !deleted.has(item.id));
  }

  if (data.settings && typeof data.settings === 'object') {
    const localTs = Number(state.settings.settingsUpdatedAt) || 0;
    const remoteTs = Number(data.settings.settingsUpdatedAt) || 0;
    if (remoteTs > localTs) {
      next.settings = {
        ...state.settings,
        ...data.settings,
        settingsUpdatedAt: remoteTs
      };
    }
  }

  if (Array.isArray(data.quickFoods) && data.quickFoods.length) {
    next.remoteQuickCarbs = data.quickFoods;
  }

  next.deletedIds = [];
  return next;
}

/**
 * One POST to the sync API, with a timeout and a readable failure. Never throws.
 * @returns {Promise<{ok:boolean, status:string, data?:object, error?:string, retryAfter?:number}>}
 */
export async function postJson(url, body, options = {}) {
  const doFetch = options.fetchImpl || globalThis.fetch;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeout = setTimeout(() => controller && controller.abort(), options.timeoutMs ?? 15000);

  try {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined
    });
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      return { ok: false, status: 'error', error: `Server returned an unreadable response (HTTP ${res.status})` };
    }
    if (!res.ok || data.ok === false) {
      const retryAfter = Number(data.retryAfter) || Number(res.headers?.get?.('retry-after')) || 0;
      return {
        ok: false,
        status: res.status === 429 ? 'rate-limited' : 'error',
        error: data.error || `Request failed (HTTP ${res.status})`,
        ...(retryAfter ? { retryAfter } : {})
      };
    }
    return { ok: true, status: 'ok', data };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { ok: false, status: 'timeout', error: 'The server took too long to answer. Check your connection.' };
    }
    return { ok: false, status: 'offline', error: 'Could not reach the sync server.' };
  } finally {
    clearTimeout(timeout);
  }
}

/* ---------------------------------------------------------------- recovery */

/** The recover endpoint sits beside the sync one. */
export function recoveryUrl(endpoint) {
  const base = String(endpoint || '/api/sync');
  return base.replace(/\/sync(\?.*)?$/, '/recover');
}

/** Is recovery set up for this account? Never reveals whether the account exists. */
export function recoveryStatus(username, endpoint, options = {}) {
  return postJson(recoveryUrl(endpoint), { action: 'status', username }, options);
}

/** Set recovery up: needs the current passcode, returns the one-time code. */
export function setupRecovery({ username, passcode, email }, endpoint, options = {}) {
  return postJson(recoveryUrl(endpoint), { action: 'setup', username, passcode, email }, options);
}

/** Spend the code and set a new passcode; returns a fresh one-time code. */
export function resetWithRecovery({ username, email, code, newPasscode }, endpoint, options = {}) {
  return postJson(recoveryUrl(endpoint), { action: 'reset', username, email, code, newPasscode }, options);
}

/**
 * @param {object} state
 * @param {{fetchImpl?:Function, timeoutMs?:number}} [options]
 * @returns {Promise<{ok:boolean, status:string, data?:object, error?:string}>}
 */
export async function sync(state, options = {}) {
  const { username, passcode, endpoint } = state.sync || {};
  if (!username || !passcode) return { ok: false, status: 'signed-out', error: 'Not signed in' };

  const doFetch = options.fetchImpl || globalThis.fetch;
  const url = endpoint || '/api/sync';
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeout = setTimeout(() => controller && controller.abort(), options.timeoutMs ?? 15000);

  try {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(state)),
      signal: controller ? controller.signal : undefined
    });

    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      return { ok: false, status: 'error', error: `Server returned an unreadable response (HTTP ${res.status})` };
    }

    if (!res.ok || data.ok === false) {
      return { ok: false, status: 'error', error: data.error || `Request failed (HTTP ${res.status})` };
    }
    return { ok: true, status: 'ok', data };
  } catch (err) {
    const message =
      err && err.name === 'AbortError'
        ? 'Sync timed out — check your connection'
        : (err && err.message) || 'Network error';
    return { ok: false, status: 'error', error: message };
  } finally {
    clearTimeout(timeout);
  }
}
