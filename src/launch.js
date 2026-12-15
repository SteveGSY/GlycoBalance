/**
 * Launch behaviour: every fresh opening starts at the top of the
 * Calculator, never restored to a previous tab or scroll position.
 * Pure: no DOM — ui.js applies the plan.
 */

/**
 * @param {object} signals
 * @param {boolean} signals.hasShareTarget  a message was shared into
 *   the app (Android share target) — an explicit incoming action that
 *   opens the Sync preview instead of the Calculator.
 * @param {boolean} signals.hasInvite  a family invite link was opened
 *   — also an explicit incoming action; land on Sync with the invite
 *   banner instead of the Calculator.
 * @returns {{tab:string, scrollTop:boolean, focusTop:boolean}}
 */
export function launchPlan({ hasShareTarget = false, hasInvite = false } = {}) {
  if (hasShareTarget || hasInvite) {
    return { tab: 'sync', scrollTop: true, focusTop: false };
  }
  return { tab: 'calc', scrollTop: true, focusTop: true };
}

/**
 * Returning to the foreground without a reload: reset to the top of
 * the Calculator only when nothing is in progress, so a half-typed
 * dose entry, an open overlay, or a pending merge preview is never
 * yanked away from the user. Typed values are never cleared either
 * way.
 */
export function resumePlan({
  hasTypedEntry = false,
  overlayOpen = false,
  previewPending = false
} = {}) {
  if (hasTypedEntry || overlayOpen || previewPending) {
    return { reset: false, tab: null, scrollTop: false };
  }
  return { reset: true, tab: 'calc', scrollTop: true };
}
