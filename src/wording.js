/**
 * Age wording: Child (under 18) plain words vs Adult (18+) standard
 * terms. Per-phone preference only — a parent phone can stay Adult
 * while the child's phone is Child — so it lives in its own
 * localStorage key, never in settings, family sync or backups.
 */
export const AGE_MODE_KEY = 'glycobalance_age_mode';

export function normalizeAgeMode(value) {
  return value === 'child' ? 'child' : 'adult';
}

export function loadAgePrefs(storage = globalThis.localStorage) {
  const base = { mode: 'adult', dob: null, keepSimple: false, prompted13: false, prompted18: false };
  try {
    const raw = storage && storage.getItem(AGE_MODE_KEY);
    if (!raw) return base;
    if (raw === 'child' || raw === 'adult') return { ...base, mode: raw };
    const parsed = JSON.parse(raw);
    return {
      mode: normalizeAgeMode(parsed.mode),
      dob: validDob(parsed.dob) ? parsed.dob : null,
      keepSimple: parsed.keepSimple === true,
      prompted13: parsed.prompted13 === true,
      prompted18: parsed.prompted18 === true
    };
  } catch {
    return base;
  }
}

export function saveAgePrefs(prefs, storage = globalThis.localStorage) {
  const clean = {
    mode: normalizeAgeMode(prefs && prefs.mode),
    dob: validDob(prefs && prefs.dob) ? prefs.dob : null,
    keepSimple: Boolean(prefs && prefs.keepSimple),
    prompted13: Boolean(prefs && prefs.prompted13),
    prompted18: Boolean(prefs && prefs.prompted18)
  };
  try { storage.setItem(AGE_MODE_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
  return clean;
}

export function loadAgeMode(storage = globalThis.localStorage) {
  return loadAgePrefs(storage).mode;
}

export function saveAgeMode(mode, storage = globalThis.localStorage) {
  const prefs = loadAgePrefs(storage);
  prefs.mode = normalizeAgeMode(mode);
  return saveAgePrefs(prefs, storage).mode;
}

export function validDob(dob) {
  if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return false;
  const d = new Date(`${dob}T12:00:00`);
  return !Number.isNaN(d.getTime()) && d <= new Date() && d.getFullYear() > 1900;
}

/** Whole years old on a date, or null without a valid DOB. */
export function ageYears(dob, now = new Date()) {
  if (!validDob(dob)) return null;
  const birth = new Date(`${dob}T12:00:00`);
  let age = now.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    now.getMonth() < birth.getMonth() ||
    (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/**
 * One-time offers at 13 (adult wording available) and 18 (turn
 * Child mode off). Never auto-switches; keepSimple override
 * (simple wording for any age) silences both offers.
 */
export function agePrompt(prefs, now = new Date()) {
  if (!prefs || prefs.keepSimple || prefs.mode !== 'child') return null;
  const age = ageYears(prefs.dob, now);
  if (age === null) return null;
  if (age >= 18 && !prefs.prompted18) return 'adult-18';
  if (age >= 13 && !prefs.prompted13) return 'adult-13';
  return null;
}

/** Longest first so phrases win over single words inside them. */
export const CHILD_REPLACEMENTS = Object.freeze([
  ['insulin still on board', 'insulin still working'],
  ['insulin on board', 'insulin still working'],
  ['Insulin on board', 'Insulin still working'],
  ['active insulin', 'insulin still working'],
  ['Active insulin', 'Insulin still working'],
  ['negative correction', 'no insulin taken off for low glucose'],
  ['correction ratio (ISF)', 'extra-insulin ratio (ISF)'],
  ['Correction ratio (ISF)', 'Extra-insulin ratio (ISF)'],
  ['correction units', 'extra insulin units'],
  ['Meal bolus only', 'Meal insulin only'],
  ['meal bolus', 'meal insulin dose'],
  ['Meal bolus', 'Meal insulin dose'],
  ['boluses', 'insulin doses'],
  ['bolus', 'meal insulin dose'],
  ['Bolus', 'Meal insulin dose'],
  ['stacking warning', 'insulin building up warning'],
  ['Stacking warning', 'Insulin building up warning'],
  ['stacking check', 'insulin building up check'],
  ['Stacking check', 'Insulin building up check'],
  ['stack up', 'build up'],
  ['stacking', 'insulin building up'],
  ['Stacking', 'Insulin building up'],
  ['family passphrase', 'family password'],
  ['Family passphrase', 'Family password'],
  ['passphrase', 'family password'],
  ['Passphrase', 'Family password'],
  ['check before adding', 'check before adding'],
  ['merge preview', 'check before adding'],
  ['Merge preview', 'Check before adding'],
  ['merging', 'adding'],
  ['merged', 'added'],
  ['merge', 'check before adding'],
  ['Merge', 'Check before adding'],
  ['changes stay queued', 'changes are waiting to sync — saved safely on this phone'],
  ['queued', 'waiting to sync'],
  ['Queued', 'Waiting to sync'],
  ['Hypo fix', 'Hypo treatment'],
  ['hypo fix', 'hypo treatment'],
  ['Juice / tabs', 'Juice / glucose tablets'],
  ['juice / tabs', 'juice / glucose tablets'],
  ['quick-carb presets', 'quick carb buttons'],
  ['quick carb presets', 'quick carb buttons'],
  ['quick-carb preset', 'quick carb button'],
  ['quick carb preset', 'quick carb button'],
  ['presets', 'quick carb buttons'],
  ['Presets', 'Quick carb buttons'],
  ['preset', 'quick carb button'],
  ['Preset', 'Quick carb button'],
  ['meal window', 'meal time'],
  ['Meal window', 'Meal time'],
  ['time slot', 'meal time'],
  ['Time slot', 'Meal time'],
  ['time slots', 'meal times'],
  ['slots', 'meal times'],
  ['slot', 'meal time'],
  ['on this device', 'on this phone'],
  ['this device', 'this phone'],
  ['another device', 'another phone'],
  ['the device', 'the phone'],
  ['correction', 'extra insulin for high glucose'],
  ['Correction', 'Extra insulin for high glucose'],
  ['re-test', 'test again'],
  ['retest', 'test again'],
  ['Retest', 'Test again']
]);

export function plainText(text, mode) {
  if (normalizeAgeMode(mode) !== 'child' || typeof text !== 'string') return text;
  let out = text;
  for (const [from, to] of CHILD_REPLACEMENTS) {
    if (from !== to) out = out.split(from).join(to);
  }
  return out;
}

export function safetyLead(mode) {
  return normalizeAgeMode(mode) === 'child' ? 'Hey — you need to tell a grown-up. ' : '';
}

export function exampleConfirmLabel(mode) {
  return normalizeAgeMode(mode) === 'child'
    ? 'A grown-up has checked these settings'
    : 'These are my settings';
}

const originals = new WeakMap();

/**
 * Apply wording to a DOM subtree. Original text is remembered so
 * switching back to Adult restores standard terms exactly.
 * Inputs' values are never touched; placeholders/labels are.
 */
export function applyWording(root, mode) {
  if (!root || typeof document === 'undefined') return;
  const child = normalizeAgeMode(mode) === 'child';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script,style,textarea')) return NodeFilter.FILTER_REJECT;
      return node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (!originals.has(node)) originals.set(node, node.nodeValue);
    let original = originals.get(node);
    // App re-rendered this node with fresh text: adopt it as original.
    if (node.nodeValue !== original && node.nodeValue !== plainText(original, 'child')) {
      original = node.nodeValue;
      originals.set(node, original);
    }
    const next = child ? plainText(original, 'child') : original;
    if (node.nodeValue !== next) node.nodeValue = next;
  }
  root.querySelectorAll?.('[placeholder],[aria-label],[title]').forEach((el) => {
    for (const attr of ['placeholder', 'aria-label', 'title']) {
      const value = el.getAttribute(attr);
      if (!value) continue;
      const key = attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase()) + 'Original';
      if (!el.dataset[key]) el.dataset[key] = value;
      const next = child ? plainText(el.dataset[key], 'child') : el.dataset[key];
      if (value !== next) el.setAttribute(attr, next);
    }
  });
}
