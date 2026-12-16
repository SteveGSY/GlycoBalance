/**
 * Optional grown-up tap-to-call contact for Child mode.
 *
 * Privacy decision: this is deliberately LOCAL ONLY. A parent/carer
 * phone number is personal data, so it never travels in family
 * cloud sync, family share messages, backups or exports — each
 * phone's grown-up adds it there, behind the parent PIN in Child
 * mode. It IS visible on the serious low/high/ketone screen by
 * design (that is the point: the child can tap to call), and the
 * Settings wording warns the grown-up of exactly that. Clear all
 * data wipes it.
 */

export const GROWNUP_CONTACT_KEY = 'glycobalance_grownup_contact_v1';
export const GROWNUP_CONTACT_MAX_LABEL = 40;

/**
 * Validate a UK or international telephone number.
 * Accepts spaces, hyphens and brackets as typed; a leading 00 is
 * read as +. UK numbers must be 10–11 digits starting 0; international
 * numbers + followed by 7–15 digits, first digit non-zero (E.164).
 * Letters/extensions are refused rather than guessed at.
 *
 * @returns {{ok:true, display:string, dial:string}|{ok:false, error:string}}
 */
export function validateGrownupPhone(raw) {
  const typed = String(raw ?? '').trim();
  if (!typed) return { ok: false, error: 'Enter a telephone number, or leave both boxes empty and tap Remove.' };
  if (/[A-Za-z]/.test(typed)) {
    return { ok: false, error: 'That number has letters in it — check it and try again.' };
  }
  let compact = typed.replace(/[\s().-]/g, '');
  if (compact.startsWith('00')) compact = '+' + compact.slice(2);
  if (compact.startsWith('+')) {
    const digits = compact.slice(1);
    if (!/^[1-9]\d{6,14}$/.test(digits)) {
      return { ok: false, error: 'That does not look like a complete international number — check it and try again.' };
    }
    return { ok: true, display: typed, dial: compact };
  }
  if (!/^0\d{9,10}$/.test(compact)) {
    return {
      ok: false,
      error: 'That does not look like a complete UK number — UK numbers start with 0 and have 10 or 11 digits. For another country, start with + and the country code.'
    };
  }
  // Dial in international form so the call works wherever the phone is.
  return { ok: true, display: typed, dial: '+44' + compact.slice(1) };
}

/** Clean a contact label ("Mum", "Dad", "Carer — Sam"). */
export function normalizeGrownupLabel(raw) {
  const label = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, GROWNUP_CONTACT_MAX_LABEL);
  return label || 'a grown-up';
}

/**
 * Validate the pair from Settings. Both empty means "no contact"
 * only via Remove; Save with a number but no label defaults the
 * label, Save with a label but no number is an error.
 */
export function validateGrownupContact(labelRaw, phoneRaw) {
  const phone = validateGrownupPhone(phoneRaw);
  if (!phone.ok) return phone;
  return {
    ok: true,
    contact: {
      label: normalizeGrownupLabel(labelRaw),
      display: phone.display,
      dial: phone.dial
    }
  };
}

/** Re-validate anything read back from storage; never trust it. */
export function normalizeGrownupContact(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const checked = validateGrownupContact(raw.label, raw.display ?? raw.dial);
  return checked.ok ? checked.contact : null;
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadGrownupContact(storage = defaultStorage()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(GROWNUP_CONTACT_KEY);
    return raw ? normalizeGrownupContact(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveGrownupContact(contact, storage = defaultStorage()) {
  const clean = normalizeGrownupContact(contact);
  if (!storage || !clean) return null;
  try {
    storage.setItem(GROWNUP_CONTACT_KEY, JSON.stringify(clean));
    return clean;
  } catch {
    return null;
  }
}

export function clearGrownupContact(storage = defaultStorage()) {
  if (!storage) return;
  try {
    storage.removeItem(GROWNUP_CONTACT_KEY);
  } catch {
    /* storage unavailable: nothing else to do */
  }
}

/** Serious Pip states: hypo or ketone-check high (>14). */
export function isSeriousDotState(cls) {
  return cls === 'hypo' || cls === 'ketone'; // amber high (>10) is not serious-red
}
