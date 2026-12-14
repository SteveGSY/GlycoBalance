/**
 * Disclaimer wording and acknowledgement decision. Pure: no DOM, no
 * storage — ui.js paints this text in first-use setup, the one-time
 * upgrade prompt and Settings → About, and state.js persists the
 * acknowledgement flag locally (never exported or shared).
 */

export const DISCLAIMER_SHORT =
  'Guidance only — not a medical device. Always check all settings and every dosage yourself.';

export const DISCLAIMER_PARAGRAPHS = [
  'GlycoBalance is for guidance and information only. It is not a medical device and does not provide medical advice, diagnosis or treatment.',
  'Every calculation is only an estimate based on the settings and values entered. Always check all settings and every dosage yourself before acting. Follow the plan agreed with your diabetes team, and seek medical advice promptly if you are unwell or unsure. In an emergency, call 999.',
  'You are responsible for decisions you make using this app, and you use it entirely at your own risk. To the fullest extent permitted by law, the author of GlycoBalance and the app itself accept no responsibility or liability for any decision, action, loss, injury or other outcome arising from its use. Nothing in this disclaimer removes any liability that cannot lawfully be excluded.'
];

const validTime = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/** True until the disclaimer has been acknowledged on this device. */
export function needsDisclaimerAcknowledgement({ disclaimerAcknowledgedAt = null } = {}) {
  return validTime(disclaimerAcknowledgedAt) === null;
}
