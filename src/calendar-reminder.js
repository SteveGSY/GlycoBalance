/**
 * Add-to-Calendar recheck reminder (.ics with an alarm).
 *
 * This is the reliable no-server way to be reminded outside the
 * app: the phone's own Calendar fires the alarm even when
 * GlycoBalance is closed. A web app cannot guarantee scheduled
 * local notifications when closed (especially on iOS) without a
 * push server, and GlycoBalance deliberately has no server — the
 * UI says exactly that and never promises otherwise.
 */

const pad = (n) => String(n).padStart(2, '0');

export function icsUtcStamp(ms) {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

function escapeIcsText(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Build a one-off calendar event at the recheck time with an alarm
 * at the event time. Kind is 'high' or 'hypo' for wording only —
 * no health values are put in the calendar file.
 */
export function buildRecheckIcs({ dueAt, kind = 'high', now = Date.now() } = {}) {
  const due = Number(dueAt);
  if (!Number.isFinite(due) || due <= 0) return null;
  const hypo = kind === 'hypo';
  const summary = hypo
    ? 'Check glucose again — hypo recheck'
    : 'Check glucose again — high recheck';
  const description = hypo
    ? 'GlycoBalance reminder: 15 minutes since hypo treatment. Tell a grown-up and check glucose again. Follow your grown-up plan — it may differ.'
    : 'GlycoBalance reminder: check glucose again and tell a grown-up. Follow your grown-up plan — it may differ. No extra insulin unless your plan says so.';
  const uid = `glycobalance-recheck-${hypo ? 'hypo' : 'high'}-${due}@glycobalance`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GlycoBalance//Recheck reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${icsUtcStamp(now)}`,
    `DTSTART:${icsUtcStamp(due)}`,
    `DTEND:${icsUtcStamp(due + 5 * 60 * 1000)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    'TRIGGER:-PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  return lines.join('\r\n') + '\r\n';
}

export function recheckIcsFilename(kind = 'high') {
  return kind === 'hypo'
    ? 'glycobalance-hypo-recheck.ics'
    : 'glycobalance-check-again.ics';
}
