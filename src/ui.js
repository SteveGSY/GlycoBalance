/**
 * UI layer: the only module that touches the DOM.
 * All arithmetic lives in calc.js, all persistence in state.js.
 */

import {
  DEFAULT_SLOTS,
  LIMITS,
  calculateBolus,
  findOverlappingSlots,
  findSlotGaps,
  formatDurationMs,
  iobBreakdown,
  isRecentDuplicateDose,
  MEAL_ICONS,
  autoMealLine,
  mealWindowDisplay,
  minutesToTime,
  newSlotWindow,
  normalizeMealIcon,
  normalizeSlots,
  normalizeStackingThreshold,
  num,
  stackingDecision,
  stackingStatus,
  stackingThresholdLabel,
  stepInputValue,
  summarize,
  validateClinicalSettings
} from './calc.js';
import { alertForResult } from './alert.js';
import { HYPO_TREATMENT_CARBS_G, clearHypoTimer, createHypoTimer, formatHypoCountdown, hypoTimerState, loadHypoTimer, saveHypoTimer, shouldShowHypoBox } from './hypo-timer.js';
import {
  KETONE_BAND_LABELS,
  KETONE_MAX,
  clearKetoneRequirementForEntry,
  KETONE_CALM_NOTE,
  ketoneCheckPrompt,
  ketonePromptLevel,
  ketoneCheckRequired,
  ketoneGuidance,
  satisfyKetoneCheck,
  shouldShowKetoneLog,
  syncKetoneRequirement,
  validateKetoneInput
} from './ketone.js';
import {
  applySharedSettings,
  buildSyncShareMessage,
  clipboardImportAction,
  diffSharedSettings,
  extractShareTargetText,
  parseSyncShareMessage,
  settingsSharePending,
  sharedSettingsHash,
  stripShareTargetParams,
  planSyncMerge,
  shareReminderAction,
  unsyncedEntries,
  unsyncedTombstones
} from './familyshare.js';
import { buildLogSummary } from './share.js';
import {
  CLOUD_GLUCOSE_FILE_NAME,
  CLOUD_LEGACY_MAIN_FILE_NAME,
  CLOUD_MAIN_FILE_NAME,
  mergeCloudGlucose,
  CloudToken,
  cloudTokenRenewalDelayMs,
  loadCloudDiag,
  saveCloudDiag,
  clearCloudDiag,
  cloudDiagText,
  DriveClient,
  GOOGLE_API_KEY,
  GOOGLE_APP_ID,
  GOOGLE_CLIENT_ID,
  GOOGLE_SCOPE,
  b64urlEncode,
  buildCloudGlucosePlaintext,
  buildCloudMainPlaintext,
  clearCloudState,
  cloudDexcomControl,
  cloudStatusText,
  createCloudFiles,
  decideCloudStart,
  decryptCloudEnvelope,
  deriveMasterSecret,
  driveFileLink,
  encryptCloudEnvelope,
  findExistingCloudFiles,
  FORGOT_PASSPHRASE_GUIDANCE,
  googleSignInErrorInfo,
  joinedCloudState,
  loadCloudState,
  newFamilySalt,
  parseCloudEnvelopeText,
  passphraseStrength,
  previewCloudJoin,
  resetCloudSyncFiles,
  runGoogleConnectionTest,
  saveCloudState,
  shareCloudFilesWithEmail,
  syncCloudOnce,
  tokenResponseGrantsDriveScope,
  validateCloudGlucosePlaintext,
  withCloudTimeout
} from './cloudsync.js';
import {
  appContextGuidance,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_SNOOZE_MS,
  buildVersionCheckUrl,
  detectInstallPlatform,
  installInstructions,
  isStandaloneDisplay,
  manualUpdateCheckResult,
  shouldShowFirstRunInstall,
  shouldShowInstallReminder,
  updateBannerDecision,
  updatePillState
} from './install.js';
import { APP_VERSION } from './version.js';
import {
  doseCardState,
  doseLogState,
  exampleChartSvg,
  familySyncStatusText,
  updateFlowPlan,
  filterLogEntries,
  googleSignInMessage,
  installButtonState,
  lastSyncLine,
  loadSettingsConfirmed,
  loadTextSize,
  logTodaySummary,
  normalizeTextSize,
  normalizeThemePref,
  saveSettingsConfirmed,
  saveTextSize,
  settingsLookLikeExamples,
  sharingInUse,
  syncReminderText,
  whatsNewText,
  warmGreeting,
  childProgress
} from './ui-helpers.js';
import {
  DISCLAIMER_PARAGRAPHS,
  needsDisclaimerAcknowledgement
} from './disclaimer.js';
import { launchPlan, resumePlan } from './launch.js';
import {
  buildInviteLink,
  encodeInviteCode,
  identifyInvitedFiles,
  inviteFromHash,
  inviteJoinDecision,
  invitePickerFileIds,
  canShowInvitePanel,
  canManageFamilySync,
  inviteQrSvg,
  makeInvite,
  parseInviteInput,
  validateInviteEmail
} from './invite.js';
import {
  DEXCOM_PASSPHRASE_MIN,
  buildDexcomShareBlock,
  clearDexcomLogin,
  decryptDexcomLogin,
  dexcomStatusText,
  encryptDexcomLogin,
  extractDexcomShareBlock,
  fetchGlucoseHistory,
  fetchLatestGlucose,
  isStaleReading,
  loadDexcomLogin,
  normalizeDexcomRegion,
  saveDexcomLogin
} from './dexcom.js';
import {
  ageMinutesText,
  buildDexcomComparison,
  comparisonBand,
  comparisonBandText,
  dexcomComparisonFromEntry,
  dexcomComparisonNote
} from './dexcom-accuracy.js';
import {
  bestWorstDays,
  chartGeometry,
  clearGlucoseHistory,
  glucoseStats,
  gmiReliability,
  hypoEpisodes,
  loadGlucoseHistory,
  logbookAverages,
  logbookGlucoseEstimate,
  markersInWindow,
  mergeReadings,
  overnightStats,
  readingsInWindow,
  glucoseGaps,
  saveGlucoseHistory
} from './glucose-data.js';
import {
  agpProfile,
  dailyOverlay,
  dawnRise,
  dayBars,
  hourlyStats,
  hypoEpisodeDetails,
  insulinCarbSummary,
  logEventsInWindow,
  mealRatioGuidance,
  selfLevelCheck,
  postMealRise,
  timeBlockStats,
  weekdayHourHeatmap,
  weekdayWeekendStats,
  weeklyTrend
} from './glucose-insights.js';
import {
  applyGlookoImport,
  glookoImportPreview,
  parseGlookoFiles,
  readZipCsvFiles
} from './glooko-import.js';
import {
  buildSetupSettings,
  needsFirstSetup,
  setupDefaults,
  setupRestoredBySyncedSettings,
  validateSetupMeal
} from './setup.js';
import {
  DEFAULT_QUICK_CARBS,
  buildExport,
  clearInstallState,
  clearSyncState,
  defaultInstallState,
  defaultSyncState,
  hasStoredState,
  loadInstallState,
  loadState,
  loadSyncState,
  loadTheme,
  markShared,
  mergeHistoryEntries,
  nextEntryIdentity,
  normalizeQuickCarbs,
  recordTombstone,
  removeHistoryEntry,
  restoreHistoryEntry,
  saveInstallState,
  saveSyncState,
  softDeleteHistoryEntry,
  saveState,
  saveTheme
} from './state.js';
import { agePrompt, ageYears, applyWording, exampleConfirmLabel, loadAgeMode, loadAgePrefs, normalizeAgeMode, plainText, safetyLead, saveAgeMode, saveAgePrefs } from './wording.js';
import {
  clearGrownupContact,
  isSeriousDotState,
  loadGrownupContact,
  saveGrownupContact,
  validateGrownupContact
} from './grownup-contact.js';
import {
  DOT_VOICE_TEXT,
  clearDotVoiceEnabled,
  clearRecheckReminder,
  createRecheckReminder,
  loadDotVoiceEnabled,
  loadRecheckReminder,
  recheckReminderState,
  saveDotVoiceEnabled,
  saveRecheckReminder
} from './recheck-reminder.js';
import { buildRecheckIcs, recheckIcsFilename } from './calendar-reminder.js';
import {
  clearAdultDotEnabled,
  dotVisible,
  loadAdultDotEnabled,
  saveAdultDotEnabled
} from './dot-preference.js';
import { FORGOT_PIN_TEXT, adultPinOptedIn, hasPin, pinRequired, setAdultPinOptIn, setPin, validPin, verifyPin } from './parentlock.js';
import { installId, verifyRecoveryCode } from './recovery.js';
import { biometricAvailable, enrolBiometric, hasBiometric, unlockWithBiometric } from './biometric.js';
import { clinicReport, repeatLastMeal, todayStrip } from './top5.js';
import { freshness, recentEvents, carerSummary, failClosedCheck } from './family-view.js';
import { activeModeIds, clearModeProfiles, effectiveSettings, loadModeLog, loadModeProfiles, modeLogLabel, modeProfileSummary, normalizeModeProfiles, recordModeLog, saveModeLog, saveModeProfiles } from './modes.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, children = []) => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const child of [].concat(children)) {
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
};

// Captured before loadState()/init's re-save: distinguishes a
// genuinely new device (first-use setup) from an existing user
// upgrading (never forced through setup). See src/setup.js.
const hadStoredStateAtLoad = hasStoredState();
let state = loadState();
let modeProfiles = loadModeProfiles();
let modeLog = loadModeLog();
let draftSlots = [];
let draftCarbs = [];
let toastTimer = null;
let deferredInstall = null;
let lastSuggestion = '';
let lastToast = { message: '', kind: 'info' };
let currentTab = 'calc';
let agePrefs = loadAgePrefs();
let ageMode = agePrefs.mode;
let parentUnlockedUntil = 0;
function parentGateNeeded(tab){ return ageMode==='child' && hasPin() && (tab==='settings'||tab==='sync') && Date.now()>parentUnlockedUntil; }
function askPinDialog({ title, body, okLabel, mode = 'verify', extendUnlock = true } = {}) {
  return new Promise((resolve) => {
    const d = $('pinDialog');
    if (!d || typeof d.showModal !== 'function') { resolve(false); return; }
    let currentMode = mode;
    let recoveryKind = null;
    let entered = '';
    let firstPin = '';
    const renderDots = () => {
      const dots = $('pinDots');
      dots.textContent = entered ? '●'.repeat(entered.length) : '○ ○ ○ ○';
      dots.setAttribute('aria-label', entered ? `${entered.length} digits entered` : 'No digits entered');
      $('pinOk').disabled = entered.length < 4;
    };
    const resetEntry = (stage) => {
      entered = '';
      setText('pinStage', stage);
      setText('pinError', '');
      renderDots();
    };
    const showSetMode = (heading, text) => {
      currentMode = 'set'; firstPin = '';
      setText('pinTitle', heading); setText('pinBody', text); setText('pinOk', 'Continue');
      $('pinRecovery').hidden = true; $('pinForgotBtn').hidden = true; $('pinBiometricBtn').hidden = true;
      resetEntry('Choose a PIN (4–8 digits)');
    };
    setText('pinTitle', title || 'Parent PIN');
    setText('pinBody', body || 'Settings and Sync are locked in Child mode. A grown-up should enter the parent PIN.');
    setText('pinOk', mode === 'set' ? 'Continue' : (okLabel || 'Unlock'));
    $('pinRecovery').hidden = true; $('pinRecoverySecretWrap').hidden = true;
    $('pinRecoveryVerifyBtn').hidden = true; $('pinRecoveryCode').value = '';
    setText('pinInstallId', installId()); setText('pinForgot', '');
    const bioBtn = $('pinBiometricBtn'); if (bioBtn) bioBtn.hidden = mode !== 'verify' || !hasBiometric();
    const forgotBtn = $('pinForgotBtn'); if (forgotBtn) forgotBtn.hidden = mode !== 'verify';
    resetEntry(mode === 'set' ? 'Choose a PIN (4–8 digits)' : 'Enter PIN');
    const done = (v) => {
      entered = ''; firstPin = ''; d.close();
      for (const id of ['pinOk','pinCancel','pinBiometricBtn','pinForgotBtn',
        'pinRecoverGoogleBtn','pinRecoverPassphraseBtn','pinRecoverDexcomBtn',
        'pinRecoveryVerifyBtn','pinRecoverCodeBtn']) { const b=$(id); if(b)b.onclick=null; }
      document.querySelectorAll('[data-pin-key]').forEach((b)=>{b.onclick=null;});
      resolve(v);
    };
    document.querySelectorAll('[data-pin-key]').forEach((b)=>{ b.onclick=()=>{
      const key=b.dataset.pinKey;
      if(key==='clear') entered='';
      else if(key==='back') entered=entered.slice(0,-1);
      else if(entered.length<8) entered+=key;
      setText('pinError',''); renderDots();
    };});
    if (bioBtn) bioBtn.onclick = async () => {
      if (await unlockWithBiometric()) { if(extendUnlock)parentUnlockedUntil=Date.now()+5*60*1000; done(true); }
      else setText('pinError', 'Biometric unlock did not work — enter the PIN.');
    };
    $('pinCancel').onclick = () => done(false);
    if (forgotBtn) forgotBtn.onclick = () => {
      setText('pinForgot', FORGOT_PIN_TEXT); $('pinRecovery').hidden=false;
      $('pinRecovery')?.scrollIntoView({behavior:'smooth',block:'nearest'});
    };
    const recovered=()=>showSetMode('Set a new PIN','Grown-up check passed. Choose a new PIN, then enter it again. Your log and settings are untouched.');
    $('pinRecoverGoogleBtn').onclick=async()=>{
      setText('pinError','Opening Google sign-in…');
      try{ cloudToken.clear(); await requestGoogleToken({interactive:true,selectAccount:true});
        const about=await cloudDrive().getAbout(); const email=about&&about.emailAddress;
        if(cloudState.accountHint&&email&&email.toLowerCase()!==cloudState.accountHint.toLowerCase()){
          setText('pinError',`That Google account (${email}) is not the family sync account (${cloudState.accountHint}). Sign in with the family account, or use another check below.`);return;}
        if(email)captureAccountHint(); recovered();
      }catch{setText('pinError','Google sign-in did not finish, so the PIN was not reset. Try again, or use another check below.');}
    };
    const askSecret=(kind,label)=>{recoveryKind=kind;setText('pinRecoverySecretLabel',label);$('pinRecoverySecret').value='';$('pinRecoverySecretWrap').hidden=false;$('pinRecoveryVerifyBtn').hidden=false;$('pinRecoverySecret')?.focus();};
    $('pinRecoverPassphraseBtn').onclick=()=>{
      if(!cloudState.enabled||!cloudState.familySalt||!cloudState.masterKey){setText('pinError','Family cloud sync is not set up on this phone, so there is no family passphrase to check. Use Google sign-in or a recovery code.');return;}
      askSecret('passphrase','Family passphrase');};
    $('pinRecoverDexcomBtn').onclick=()=>{
      if(!dexcomLogin){setText('pinError','Dexcom is not connected on this phone, so there is no Dexcom password to check. Use Google sign-in or a recovery code.');return;}
      askSecret('dexcom','Dexcom password');};
    $('pinRecoveryVerifyBtn').onclick=async()=>{
      const secret=$('pinRecoverySecret').value;
      if(!secret){setText('pinError','Type it first, then tap Check.');return;}
      setText('pinError','Checking…');
      try{
        if(recoveryKind==='passphrase'){
          const master=await deriveMasterSecret(secret,cloudState.familySalt);
          if(b64urlEncode(master)!==cloudState.masterKey){setText('pinError','That family passphrase did not match. Check it and try again, or use Google sign-in.');return;}
        }else await fetchLatestGlucose({...dexcomLogin,password:secret});
        recovered();
      }catch{setText('pinError',recoveryKind==='dexcom'?'Dexcom did not accept that password (or there is no connection). Check it and try again, or use Google sign-in.':'That check did not work. Try again, or use Google sign-in.');}
    };
    $('pinRecoverCodeBtn').onclick=async()=>{
      const result=await verifyRecoveryCode($('pinRecoveryCode').value,{purpose:'pin-reset'});
      if(result.ok)recovered();else setText('pinError',result.error);
    };
    $('pinOk').onclick=async()=>{
      const pin=entered;
      if(currentMode==='set'){
        if(!validPin(pin)){setText('pinError','PIN must be 4–8 digits.');return;}
        if(!firstPin){firstPin=pin;setText('pinOk','Set PIN');resetEntry('Enter the same PIN again');return;}
        if(pin!==firstPin){firstPin='';setText('pinOk','Continue');resetEntry('Choose a PIN (4–8 digits)');setText('pinError','The two PINs did not match. Nothing was saved — start again.');return;}
        if(await setPin(pin))done(true);else setText('pinError','This phone could not save the PIN — try again.');
        return;
      }
      if(await verifyPin(pin)){if(extendUnlock)parentUnlockedUntil=Date.now()+5*60*1000;done(true);}
      else{entered='';renderDots();setText('pinError','Wrong PIN — try again, or tap Forgot PIN? below. Nothing is lost.');}
    };
    d.showModal();
  });
}
function askParentPin() { return askPinDialog({}); }
/**
 * Fresh PIN/biometric before destructive actions in Child mode, and
 * on adult phones only when opted in. The 5-minute unlock never counts. If no PIN
 * exists yet, one must be set first (then re-entered to prove it is
 * remembered) before anything can be deleted, cleared, reset,
 * disconnected, forgotten or overwritten by a backup import.
 */
async function requireDestructivePin(actionLabel) {
  if (!pinRequired(ageMode)) return true;
  const action = actionLabel || 'This destructive action';
  if (!hasPin()) {
    const set = await askPinDialog({
      title: 'Set a PIN first',
      body: `${action} needs a PIN. No PIN is set on this phone yet, so set a 4–8 digit ${ageMode === 'child' ? 'parent ' : ''}PIN now. You will be asked to enter it again before anything is deleted.`,
      okLabel: 'Set PIN',
      mode: 'set',
      extendUnlock: false
    });
    if (!set) {
      toast('Nothing was deleted — a PIN is needed first', 'error');
      return false;
    }
    renderAgeSettings();
    toast('PIN set — enter it again to confirm');
  }
  const ok = await askPinDialog({
    title: 'Confirm with PIN',
    body: `${action} needs your ${ageMode === 'child' ? 'parent ' : ''}PIN or biometric check, fresh every time. Nothing happens until you confirm, and you will still see exactly what will happen next.`,
    okLabel: 'Confirm with PIN',
    extendUnlock: false
  });
  if (!ok) toast('Nothing was changed — PIN confirmation cancelled', 'error');
  return ok;
}
let wordingObserver = null;
function refreshWording() {
  document.documentElement.dataset.ageMode = ageMode;
  document.querySelectorAll('button[data-age-mode]').forEach((n)=>n.setAttribute('aria-pressed', String(n.dataset.ageMode===ageMode)));
  const confirmBtn=$('exampleSettingsConfirmBtn'); if(confirmBtn) confirmBtn.textContent=exampleConfirmLabel(ageMode);
  const showDot = dotVisible(ageMode, adultDotEnabled);
  document.documentElement.dataset.dot = showDot ? 'on' : 'off';
  const dotBtn=$('balanceBandDot');
  if (dotBtn) {
    dotBtn.tabIndex = showDot ? 0 : -1;
    dotBtn.setAttribute('aria-hidden', String(!showDot));
    dotBtn.setAttribute('aria-label', showDot ? 'Pip — tap for a wiggle' : 'Pip');
  }
  const adultDotToggle=$('adultDotToggle');
  if (adultDotToggle) adultDotToggle.checked = adultDotEnabled;
  applyWording(document.body, ageMode);
  if (typeof renderHypoTimer === 'function') renderHypoTimer();
}
function setAgeMode(mode){ ageMode=saveAgeMode(normalizeAgeMode(mode)); agePrefs=loadAgePrefs(); refreshWording(); if (typeof recalculate === 'function') recalculate(); }
function gentleTapFeedback() {
  if (ageMode !== 'child') return;
  try { navigator.vibrate?.(12); } catch { /* haptics are optional */ }
}
let grownupContact = loadGrownupContact();
let adultDotEnabled = loadAdultDotEnabled();
function updateDotRoutine() {
  const routine = $('dotHighRoutine');
  if (!routine || routine.hidden) return;
  const boxes = [...routine.querySelectorAll('input[data-dot-step]')]
    .filter((box) => !box.closest('li')?.hidden);
  const done = boxes.filter((box) => box.checked).length;
  const total = Math.max(1, boxes.length);
  const dot = $('dotStepsDot');
  if (dot) {
    const progress = done / total;
    dot.style.left = `${8 + progress * 72}%`;
    dot.style.top = `${2 + progress * 38}px`;
  }
  const doneNote = $('dotRoutineDone');
  if (doneNote) doneNote.hidden = done < total;
}
function bindDotRoutine() {
  const routine = $('dotHighRoutine');
  if (!routine || routine.dataset.dotRoutineBound) return;
  routine.dataset.dotRoutineBound = '1';
  routine.addEventListener('change', (event) => {
    if (event.target?.matches?.('input[data-dot-step]')) {
      gentleTapFeedback();
      updateDotRoutine();
    }
  });
}
function renderDotSeriousPanel(cls) {
  const panel = $('dotSeriousPanel');
  if (!panel) return;
  const show = ageMode === 'child' && (isSeriousDotState(cls) || cls === 'high');
  panel.classList.toggle('is-amber', cls === 'high');
  panel.hidden = !show;
  if (!show) {
    document.querySelectorAll('#dotHighRoutine input[data-dot-step]')
      .forEach((box) => { box.checked = false; });
    return;
  }
  const routine = $('dotHighRoutine');
  if (routine) {
    routine.hidden = !(cls === 'high' || cls === 'ketone');
    const ketoneRow = $('dotRoutineKetoneRow');
    if (ketoneRow) ketoneRow.hidden = cls !== 'ketone';
    if (!routine.hidden) updateDotRoutine();
  }
  const call = $('grownupCallBtn');
  if (call) {
    if (grownupContact) {
      call.hidden = false;
      call.href = `tel:${grownupContact.dial}`;
      call.textContent = `📞 Call ${grownupContact.label} · ${grownupContact.display}`;
      call.setAttribute('aria-label', `Call ${grownupContact.label} on ${grownupContact.display}`);
    } else {
      call.hidden = true;
      call.removeAttribute('href');
      call.textContent = '';
    }
  }
  setText('dotSeriousSub', grownupContact
    ? 'Get help nearby, or tap to call.'
    : 'Get help from a grown-up nearby.');
}
function bindDotTap() {
  const dot = $('balanceBandDot');
  if (!dot || dot.dataset.dotTapBound) return;
  dot.dataset.dotTapBound = '1';
  dot.addEventListener('click', () => {
    if (!dotVisible(ageMode, adultDotEnabled)) return;
    // A wiggle and a gentle buzz only — tapping Pip never delays,
    // hides or changes safety wording, doses or guidance.
    gentleTapFeedback();
    const band = $('balanceBand');
    if (!band) return;
    band.classList.remove('is-wiggling');
    void band.offsetWidth; // restart the animation on repeat taps
    band.classList.add('is-wiggling');
    clearTimeout(bindDotTap.timer);
    bindDotTap.timer = setTimeout(() => band.classList.remove('is-wiggling'), 650);
  });
}
let recheckReminder = loadRecheckReminder();
let recheckReminderInterval = null;
let dotVoiceEnabled = loadDotVoiceEnabled();
function speakDot() {
  if (ageMode !== 'child' || !dotVoiceEnabled) return;
  try {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      toast('Pip voice is not available on this phone — the words are on screen');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(DOT_VOICE_TEXT);
    utterance.lang = 'en-GB';
    utterance.rate = 1.05;
    utterance.pitch = 1.7; // squeaky Pip voice
    window.speechSynthesis.speak(utterance);
  } catch {
    toast('Pip voice could not play — the words are on screen');
  }
}
function notificationStatusText() {
  if (!('Notification' in window)) return 'Notifications are not available in this browser/app copy. Use Add reminder to Calendar for an outside reminder.';
  if (Notification.permission === 'granted') return 'Notifications allowed. Pipsteady will try to notify at check-again time while the installed app/service worker is alive — it cannot guarantee it when closed. Calendar is the reliable outside reminder.';
  if (Notification.permission === 'denied') return 'Notifications are blocked for Pipsteady. You can change that in phone/browser settings, or use Add reminder to Calendar.';
  return 'Notifications not allowed yet. Tap Allow notifications if you want Pipsteady to try while the installed app is alive.';
}
function renderNotificationSettings() {
  setText('notificationStatus', notificationStatusText());
  const btn = $('recheckNotifyBtn');
  if (btn) btn.hidden = !('Notification' in window) || Notification.permission !== 'default';
}
async function requestNotificationOptIn() {
  if (!('Notification' in window)) {
    toast('Notifications are not available here — use Add reminder to Calendar', 'error');
    renderNotificationSettings();
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    toast(permission === 'granted'
      ? 'Notifications allowed — Calendar is still the reliable outside reminder'
      : 'Notifications not allowed — Add reminder to Calendar still works');
  } catch {
    toast('Notification permission could not be asked here — use Add reminder to Calendar', 'error');
  }
  renderNotificationSettings();
}
async function showRecheckNotification() {
  const title = 'Hey — time to check again';
  const options = {
    body: 'Tell a grown-up and check your glucose. Follow your grown-up plan.',
    tag: 'glycobalance-check-again',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png'
  };
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.ready;
      if (registration?.showNotification) {
        await registration.showNotification(title, options);
        return;
      }
    }
  } catch { /* fall through to page notification */ }
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, options);
    }
  } catch { /* notification is best-effort only */ }
}
function scheduleServiceWorkerReminder() {
  try {
    const worker = navigator.serviceWorker?.controller;
    if (!worker) return;
    if (!recheckReminder) {
      worker.postMessage({ type: 'glycobalance-cancel-recheck' });
      return;
    }
    worker.postMessage({
      type: 'glycobalance-schedule-recheck',
      dueAt: recheckReminder.dueAt,
      title: 'Hey — time to check again',
      body: 'Tell a grown-up and check your glucose. Follow your grown-up plan.'
    });
  } catch { /* service worker reminder is best-effort only */ }
}
function renderRecheckReminder() {
  const panel = $('recheckReminderPanel');
  if (!panel) return;
  const stateNow = recheckReminderState(recheckReminder);
  recheckReminder = stateNow.reminder;
  panel.hidden = stateNow.status === 'none';
  const voiceBtn = $('recheckVoiceBtn');
  if (voiceBtn) voiceBtn.hidden = !(ageMode === 'child' && dotVoiceEnabled);
  const routineVoice = $('dotVoiceBtn');
  if (routineVoice) routineVoice.hidden = !(ageMode === 'child' && dotVoiceEnabled);
  renderNotificationSettings();
  if (stateNow.status === 'none') {
    if (recheckReminderInterval) { clearInterval(recheckReminderInterval); recheckReminderInterval = null; }
    return;
  }
  const dueTime = new Date(recheckReminder.dueAt)
    .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (stateNow.status === 'counting') {
    setText('recheckReminderTitle', '⏰ Check again reminder');
    setText('recheckReminderText',
      `Check glucose again at ${dueTime} (${formatHypoCountdown(stateNow.remainingMs)} to go). ` +
      'Tell a grown-up. Your grown-up plan may say a different time.');
    const checkBtn = $('recheckCheckNowBtn');
    if (checkBtn) checkBtn.hidden = true;
  } else {
    setText('recheckReminderTitle', 'Hey — time to check again');
    setText('recheckReminderText',
      'Tell a grown-up and check your glucose now. Follow your grown-up plan.');
    const checkBtn = $('recheckCheckNowBtn');
    if (checkBtn) checkBtn.hidden = false;
    if (!recheckReminder.notified) {
      recheckReminder = saveRecheckReminder({ ...recheckReminder, notified: true });
      try { navigator.vibrate?.([80, 60, 80]); } catch { /* optional */ }
      if ('Notification' in window && Notification.permission === 'granted') {
        showRecheckNotification();
      }
      toast('Hey — time to check again. Tell a grown-up and check your glucose.', 'error');
    }
  }
  if (!recheckReminderInterval) {
    recheckReminderInterval = setInterval(renderRecheckReminder, 1000);
  }
}
function startRecheckReminder(source = 'routine') {
  recheckReminder = saveRecheckReminder(createRecheckReminder(Date.now(), source));
  scheduleServiceWorkerReminder();
  renderRecheckReminder();
  toast('Reminder added for 15 minutes — grown-up plan may differ.');
}
async function addRecheckToCalendar(kind, dueAt) {
  const ics = buildRecheckIcs({ dueAt, kind });
  if (!ics) {
    toast('Set the check-again reminder first, then add it to Calendar', 'error');
    return;
  }
  const filename = recheckIcsFilename(kind);
  try {
    const file = new File([ics], filename, { type: 'text/calendar' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Check glucose again reminder' });
      toast('Open the calendar file and save it so your phone reminds you outside the app');
      return;
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      toast('Reminder is set in the app — calendar file was not saved');
      return;
    }
    // Sharing unavailable (common on Android browsers): download below,
    // then the file can be opened with Calendar.
  }
  try {
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(installPlatform() === 'android'
      ? 'Calendar reminder downloaded — open it with Calendar and save it so Android reminds you outside the app'
      : 'Calendar reminder downloaded — open it and save it so your phone reminds you outside the app');
  } catch {
    toast('Calendar reminder could not be made here — set your phone Clock/Reminders for the check time', 'error');
  }
}
function bindRecheckReminder() {
  $('dotReminderStartBtn')?.addEventListener('click', async () => { startRecheckReminder('routine'); await addRecheckToCalendar('high', recheckReminder.dueAt); });
  $('dotVoiceBtn')?.addEventListener('click', speakDot);
  $('recheckVoiceBtn')?.addEventListener('click', speakDot);
  $('recheckNotifyBtn')?.addEventListener('click', requestNotificationOptIn);
  $('notificationOptInBtn')?.addEventListener('click', requestNotificationOptIn);
  $('recheckCalendarBtn')?.addEventListener('click', () => {
    if (recheckReminder) addRecheckToCalendar('high', recheckReminder.dueAt);
  });
  $('hypoCalendarBtn')?.addEventListener('click', () => {
    const dueAt = hypoTimer?.dueAt || Date.now() + 15 * 60 * 1000;
    addRecheckToCalendar('hypo', dueAt);
  });
  $('recheckDismissBtn')?.addEventListener('click', () => {
    recheckReminder = clearRecheckReminder();
    scheduleServiceWorkerReminder();
    renderRecheckReminder();
    toast('Check-again reminder dismissed');
  });
  $('recheckCheckNowBtn')?.addEventListener('click', () => {
    if (recheckReminder) {
      recheckReminder = saveRecheckReminder({ ...recheckReminder, acknowledged: true });
    }
    switchTab('calc');
    $('bgInput')?.focus({ preventScroll: false });
    $('bgInput')?.select?.();
  });
  $('dotVoiceToggle')?.addEventListener('change', (event) => {
    dotVoiceEnabled = saveDotVoiceEnabled(event.target.checked);
    if (!dotVoiceEnabled) {
      try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    }
    renderRecheckReminder();
    toast(dotVoiceEnabled ? 'Pip voice on — tap Hear Pip to hear it' : 'Pip voice off');
  });
}
function renderWarmGreeting(result, hasGlucose, hasCarbs) {
  const greeting = warmGreeting({ mealName: result?.slot?.name, ageMode });
  setText('warmGreetingTitle', greeting.title);
  setText('warmGreetingSub', greeting.sub);
  const panel = $('childProgress');
  if (!panel) return;
  const child = ageMode === 'child';
  panel.hidden = !child || ['hypo','high','ketone'].includes(result?.status);
  if (panel.hidden) return;
  const progress = childProgress({ hasGlucose, hasCarbs, status: result?.status });
  const list = $('childProgressSteps');
  if (list) {
    list.replaceChildren(...progress.steps.map((step) => {
      const li = el('li', { className: step.done ? 'is-done' : '' });
      li.append(
        el('span', { className: 'child-progress-mark', textContent: step.done ? '✓' : '○' }),
        document.createTextNode(step.label)
      );
      return li;
    }));
  }
  setText('childProgressMessage', progress.message);
  $('warmGreeting')?.classList.toggle('is-steady', progress.celebrate);
}
function renderGrownupContactSettings(message) {
  const label = $('grownupContactLabel');
  const phone = $('grownupContactPhone');
  if (label) label.value = grownupContact?.label || '';
  if (phone) phone.value = grownupContact?.display || '';
  setText('grownupContactStatus', message ?? (grownupContact
    ? `Saved on this phone only: ${grownupContact.label} · ${grownupContact.display}. It shows under Pip on low/high/ketone screens.`
    : 'No grown-up contact saved on this phone.'));
}
function renderAgeSettings(){ renderGrownupContactSettings();
  const voiceToggle=$('dotVoiceToggle'); if(voiceToggle) voiceToggle.checked=dotVoiceEnabled;
  renderNotificationSettings(); const d=$('ageDob'); if(d) d.value=agePrefs.dob||''; const k=$('keepSimpleToggle'); if(k) k.checked=agePrefs.keepSimple;
  const age=ageYears(agePrefs.dob); setText('ageDobNote', age===null?'':`Age ${age}.`);
  const adultOpt=$('adultPinOptInToggle'); if(adultOpt) adultOpt.checked=adultPinOptedIn(); setText('parentPinStatus', hasPin()?(ageMode==='child'?'Parent PIN is set for Child mode.':adultPinOptedIn()?'PIN is set and adult delete protection is on.':'PIN is saved for Child mode. This adult phone will not ask for it.'):'No PIN set. Parent and adult phones do not need one.');
  biometricAvailable().then((available)=>{ const b=$('parentBiometricBtn'); const n=$('parentBiometricNote');
    if(b){ b.hidden=!available; b.textContent=hasBiometric()?'Biometric unlock is on — tap to set up again':'Use Face ID / fingerprint to unlock'; }
    if(n) n.hidden=!available; }).catch(()=>{}); }
async function maybeAgePrompt(){ const kind=agePrompt(agePrefs); if(!kind) return;
  const adult=await confirmAction({title:kind==='adult-18'?'Turn Child mode off?':'Try adult wording?',
   body:kind==='adult-18'?'You are 18 or over. Switch this phone to Adult wording? You can change back anytime in Settings, or keep simple wording.':'You are 13 or over. Adult wording is available. Switch now, or keep simple Child wording? You can change anytime in Settings.',
   okLabel:'Switch to Adult'});
  if(kind==='adult-18') agePrefs.prompted18=true; else agePrefs.prompted13=true;
  agePrefs=saveAgePrefs(agePrefs);
  if(adult) setAgeMode('adult'); }
let undoTimer = null;
let hypoTimer = loadHypoTimer();
let hypoTimerInterval = null;
let lastLoggedId = null;
let logGuardUntil = 0;
// Forced ketone check (glucose over 14): null until ketones are logged
// or the check is explicitly declined for the exact glucose reading on
// screen. See the pure state machine in src/ketone.js.
let ketoneRequirement = null;
// Family-sync bookkeeping for this device (device ID, sequence,
// shared-entry versions, tombstones, last sync). Merged entries go
// into state.history as one continuous log; this only tracks what
// still needs sharing.
let syncState = loadSyncState();
// A checked-but-not-yet-merged import, awaiting preview confirmation.
let pendingSyncImport = null;
// Share reminder after every log: the entry it belongs to, a queued
// entry waiting behind ketone guidance/prompt, and its auto-dismiss.
let shareReminderEntryId = null;
let pendingShareReminderEntryId = null;
let shareReminderTimer = null;
// Install guidance / one-time notice / update-banner snooze flags.
// Local to this browser, never exported (see state.js).
let installState = loadInstallState();
// Dexcom Share login: remembered on this phone only, under its own
// storage key — never part of state/settings, so it cannot travel in
// family shares, backups or exports. See src/dexcom.js.
let dexcomLogin = loadDexcomLogin();
let dexcomReading = null;
let dexcomBusy = false;
let lastDexcomPullAt = 0;
let lastDexcomHistoryFetchAt = 0;
let dexcomAuthFailures = 0; // consecutive refused sign-ins
let dexcomAuthBackoffUntil = 0; // auto-pull pause after repeats
let dexcomEditingAccount = false;
// Finger-prick vs Dexcom: source decides everything. A value filled
// by Get from Dexcom is taken as-is with no comparison. Typing or
// stepping away from it switches source to manual; the original
// Dexcom reading is retained only as the comparison candidate and
// never replaces the manual value or drives the dose.
let glucoseSource = null; // 'manual' | 'dexcom' | null
let lastDexcomReading = null;
let dexcomCompareState = { status: 'hidden', manualMmol: null, comparison: null, message: '' };
let dexcomCompareTimer = null;
let dexcomCompareSeq = 0;
let dexcomCompareFailedKey = '';
let dexcomCompareFailedAt = 0;
let dexcomManualConfirmedKey = '';
let dexcomCompareDismissedKey = '';
// Glucose history for the Data tab: readings, SMBG and imported
// markers on this device only, under their own storage key — never
// in state, family shares, backups or exports.
let glucoseHistory = loadGlucoseHistory();
{
  const stored = glucoseHistory.readings[glucoseHistory.readings.length - 1];
  if (stored) {
    lastDexcomReading = {
      mmol: stored.mmol,
      mmolText: stored.mmol.toFixed(1),
      timestamp: stored.timestamp,
      trendLabel: 'trend unknown'
    };
  }
}
let logSearch = { query: '', date: '', doseBand: 'any' };
let dataChartHours = 24;
let dataStatsDays = 1;
let insightsDays = 14;
let pendingGlookoImport = null;
// Family cloud sync (optional, off by default): remembered derived
// key + file IDs under their own storage key. The short-lived
// Google token is kept on this device until it expires (only while
// cloud sync is enabled) so reopening/updating within the hour
// syncs without another sign-in tap.
let cloudState = loadCloudState();
let cloudToken = new CloudToken(undefined, { persist: cloudState.enabled });
let cloudBusy = false;
let cloudError = null;
let cloudErrorDetail = null;
// Set from the first paint: enabled with no valid token means the
// pill calmly says sign-in needed straight away, instead of first
// claiming synced, then syncing, then sign-in (opening flicker).
let cloudSignInNeeded = false;
let cloudCheckingSignIn = cloudState.enabled && !cloudToken.get();
let cloudDiag = loadCloudDiag();
let cloudGestureRenewalAt = 0;
let cloudJoinPreview = null;
let cloudFoundFiles = null; // existing files visible to signed-in account
let cloudAccountChoice = null; // 'existing' (restore) | 'new' (first family setup)
let pendingInvite = null; // family invite from link/code, awaiting Join tap
let inviteBannerMessage = null; // plain no-op explanation (already joined etc.)
let cloudJoinRecovery = null; // { invite, email } after an empty/cancelled Picker
let cloudJoinAccountEmail = null; // Google account used for the current join
let dexcomLockKey = null; // last rendered owner-lock state
let cloudSyncTimer = null;
let cloudTokenRenewalTimer = null;
let cloudTokenExpiryTimer = null;
let lastForcedCloudSyncAt = 0;
let cloudSyncQueuedAfterBusy = false;
let cloudSilentRenewalBlockedUntil = 0;
let cloudSettingsRenderedHash = null;
let googleTokenClient = null;
let googleTokenResolver = null;
let googleForceConsentNext = false;
let cloudTestRunning = false;
let cloudTestSteps = null;
const googleScriptPromises = {};
// First-use setup: pending only on a genuinely new device; deferred
// while the user imports a family share instead (settings arrive
// with the share, which completes setup).
let setupPending = false;
let setupDeferredForImport = false;
let setupSlots = [];
let setupMealIndex = 0;
let setupMealsDone = false;
let setupQuickCarbs = [];
let setupStep = 1;
let shareChoice = null;
// Service worker registration, kept so the update banner can ask it
// to check for a new worker before reloading.
let swRegistration = null;
// A newer version found while ketone guidance was open: the banner
// waits until the guidance is dismissed, never covering it.
let pendingUpdateVersion = null;
// Disclaimer acknowledgement owed but queued behind urgent ketone
// guidance/prompt or another overlay, so it never covers them.
let pendingDisclaimer = false;
let disclaimerReturnFocus = null;
let installReturnFocus = null;
// Last manual/automatic update-check outcome, shown in Settings so a
// check is never a silent no-op. The timestamp persists in install
// state; the outcome itself is session-only.
let lastUpdateCheck = null;
let updateCheckInFlight = false;
let updateCheckRetryTimer = null;

/* ------------------------------------------------------------------ toast */

function toast(message, kind = 'info') {
  const node = $('toast');
  if (!node) return;
  lastToast = { message, kind };
  const text = $('toastText');
  if (text) text.textContent = message;
  else node.textContent = message;
  const dismiss = $('toastDismissBtn');
  // Error messages stay until dismissed, so they can be read and
  // screenshotted; success/info messages still fade by themselves.
  const persistent = kind === 'error';
  if (dismiss) dismiss.hidden = !persistent;
  node.setAttribute('role', persistent ? 'alert' : 'status');
  node.setAttribute('aria-live', persistent ? 'assertive' : 'polite');
  node.className = 'toast show' + (persistent ? ' error persistent' : '');
  clearTimeout(toastTimer);
  if (!persistent) {
    toastTimer = setTimeout(hideToast, 3000);
  }
}

function hideToast() {
  clearTimeout(toastTimer);
  const node = $('toast');
  if (node) node.className = 'toast';
  const dismiss = $('toastDismissBtn');
  if (dismiss) dismiss.hidden = true;
}

/** Re-show the most recent message (used after the toast has faded). */
function refreshToast() {
  if (lastToast.message) toast(lastToast.message, lastToast.kind);
}

function confirmAction({ title, body, okLabel = 'Confirm', cancelLabel = 'Cancel' }) {
  const dialog = $('confirmDialog');
  if (!dialog || typeof dialog.showModal !== 'function') {
    return Promise.resolve(window.confirm(body));
  }
  $('confirmTitle').textContent = title;
  $('confirmBody').textContent = body;
  $('confirmOk').textContent = okLabel;
  $('confirmCancel').textContent = cancelLabel;
  return new Promise((resolve) => {
    const done = (value) => {
      dialog.close();
      $('confirmOk').removeEventListener('click', onOk);
      $('confirmCancel').removeEventListener('click', onCancel);
      dialog.removeEventListener('cancel', onCancel);
      resolve(value);
    };
    const onOk = () => done(true);
    const onCancel = (e) => {
      e.preventDefault();
      done(false);
    };
    $('confirmOk').addEventListener('click', onOk);
    $('confirmCancel').addEventListener('click', onCancel);
    dialog.addEventListener('cancel', onCancel);
    dialog.showModal();
  });
}

/* --------------------------------------------------------- share reminder */

/**
 * After every dose / ketone / decline log, remind to share an update
 * with family. Non-blocking and dismissible, auto-dismisses, never
 * stacks (a newer log replaces it), and queues behind the ketone
 * guidance / forced-check prompt so urgent advice is never covered.
 */
function queueShareReminder(entry) {
  if (!entry) return;
  // With cloud sync on, the log uploads by itself — no WhatsApp
  // reminder needed for this entry.
  if (cloudState.enabled) {
    scheduleCloudSync();
    return;
  }
  // No reminder until sharing is actually in use (a previous share,
  // merge or cloud sync). The log is saved on this phone either way.
  if (!sharingInUse({
    cloudEnabled: cloudState.enabled,
    lastShareAt: syncState.lastShareAt,
    lastSyncAt: syncState.lastSync ? syncState.lastSync.at : null,
    sharedCount: Object.keys(syncState.shared || {}).length
  })) return;
  const action = shareReminderAction({
    entryType: entry.type,
    guidanceOpen: guidanceIsOpen(),
    promptOpen: ketonePromptIsOpen()
  });
  if (action === 'none') return;
  if (action === 'queue') {
    pendingShareReminderEntryId = entry.id;
    return;
  }
  showShareReminder(entry.id);
}

function showShareReminder(entryId) {
  const bar = $('shareReminder');
  if (!bar) return;
  shareReminderEntryId = entryId;
  pendingShareReminderEntryId = null;
  setText('shareReminderText', 'Share this update with family?');
  bar.hidden = false;
  clearTimeout(shareReminderTimer);
  shareReminderTimer = setTimeout(hideShareReminder, 30000);
}

function hideShareReminder() {
  clearTimeout(shareReminderTimer);
  shareReminderEntryId = null;
  const bar = $('shareReminder');
  if (bar) bar.hidden = true;
}

/** Show a queued reminder once guidance/prompt has been dismissed. */
function flushPendingShareReminder() {
  if (!pendingShareReminderEntryId) return;
  if (guidanceIsOpen() || ketonePromptIsOpen()) return;
  // Only if the entry still exists (not undone/deleted meanwhile).
  const entry = state.history.find((h) => h.id === pendingShareReminderEntryId);
  pendingShareReminderEntryId = null;
  if (entry) showShareReminder(entry.id);
}

/** Undoing/deleting the logged entry cancels its reminder. */
function cancelShareReminderForEntry(entryId) {
  if (pendingShareReminderEntryId === entryId) pendingShareReminderEntryId = null;
  if (shareReminderEntryId === entryId) hideShareReminder();
}

/* ----------------------------------------------------------------- theme */

/** theme: 'light'/'dark' pin it; null/'system' matches the phone. */
function applyTheme(theme) {
  const pref = normalizeThemePref(theme);
  if (pref === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = pref;
  const dark = pref === 'system'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : pref === 'dark';
  const btn = $('themeToggle');
  if (btn) {
    btn.setAttribute(
      'aria-label',
      pref === 'system'
        ? `Theme matches system (${dark ? 'dark' : 'light'}) — switch to ${dark ? 'light' : 'dark'} theme`
        : dark ? 'Switch to light theme' : 'Switch to dark theme'
    );
    btn.title = pref === 'system' ? 'Theme: match system' : `Theme: ${pref}`;
  }
  document.querySelectorAll('[data-theme-pref]').forEach((node) => {
    node.setAttribute('aria-pressed', String(node.dataset.themePref === pref));
  });
}

function setThemePref(pref) {
  const normalized = normalizeThemePref(pref);
  applyTheme(normalized);
  saveTheme(normalized === 'system' ? null : normalized);
}

function cycleTheme() {
  const current = normalizeThemePref(document.documentElement.dataset.theme);
  const isDark = current === 'system'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : current === 'dark';
  setThemePref(isDark ? 'light' : 'dark');
}

function applyTextSize(size) {
  const normalized = normalizeTextSize(size);
  if (normalized === 'standard') delete document.documentElement.dataset.textSize;
  else document.documentElement.dataset.textSize = normalized;
  document.querySelectorAll('[data-text-size]').forEach((node) => {
    node.setAttribute('aria-pressed', String(node.dataset.textSize === normalized));
  });
  return normalized;
}

function setTextSize(size) {
  applyTextSize(saveTextSize(size));
}

/* Settings home menu: grouped rows open one section screen at a
 * time, with a back row. No sideways scrolling. Child PIN gating is
 * unchanged — the whole Settings tab is gated before this shows. */
const SETTINGS_SECTION_IDS = [
  'settings-clinical', 'settings-ratios', 'settings-presets', 'settings-modes',
  'settings-appearance', 'settings-dexcom', 'settings-sharing', 'settings-data',
  'settings-install', 'settings-about', 'settings-updates',
  'settings-danger'
];
const SETTINGS_SECTION_TITLES = {
  'settings-clinical': 'Dose settings',
  'settings-ratios': 'Meal ratios & icons',
  'settings-presets': 'Favourite meals',
  'settings-modes': 'Period, exercise & sick days',
  'settings-appearance': 'Appearance, Pip & grown-up contact',
  'settings-dexcom': 'Dexcom',
  'settings-sharing': 'Backup sharing',
  'settings-data': 'Backup & data',
  'settings-install': 'Install app',
  'settings-about': 'About & disclaimer',
  'settings-updates': 'Updates',
  'settings-danger': 'Delete data'
};
let openSettingsSectionId = null;
function settingsMenuSummaries() {
  const slots = normalizeSlots(state.settings.slots);
  const theme = normalizeThemePref(document.documentElement.dataset.theme);
  return {
    'settings-clinical':
      `Range ${Number(state.settings.targetLow ?? 3.9).toFixed(1)}–${Number(state.settings.targetHigh ?? 10).toFixed(1)} · target ${Number(state.settings.targetBg).toFixed(1)} mmol/L · insulin action ${Number(state.settings.dia).toFixed(1)} h · ${state.settings.roundStep} U steps`,
    'settings-ratios': state.settings.scheduleMode === '24h'
      ? `Same ratios all day · ICR ${state.settings.flatIcr} g/U · ISF ${state.settings.flatIsf} mmol/L/U`
      : `${slots.map((slot) => `${slot.icon} ${slot.name}`).join(' · ')}`,
    'settings-presets':
      state.quickCarbs.map((q) => `${q.label} ${q.carbs}g`).join(' · ') || 'No quick carb buttons',
    'settings-modes': (() => { const on = activeModeIds(modeProfiles); const enabled = ['period','exercise','sick'].filter((id) => modeProfiles[id].enabled); return on.length ? `${on.map((id) => id === 'sick' ? 'Sick day' : id === 'exercise' ? 'Exercise' : 'Period').join(' + ')} on now · this phone only` : enabled.length ? 'Set up · off now · this phone only' : 'Optional private profiles, this phone only'; })(),
    'settings-appearance':
      `${ageMode === 'child' ? 'Child' : 'Adult'} wording · ${theme === 'system' ? 'match phone theme' : theme + ' theme'} · Pip ${dotVisible(ageMode, adultDotEnabled) ? 'on' : 'off'}${grownupContact ? ` · call ${grownupContact.label}` : ''}`,
    'settings-dexcom': dexcomLogin
      ? 'Logged in and syncing'
      : 'Not connected',
    'settings-sharing': cloudState.enabled ? 'Google sync is on' : 'Google, WhatsApp or this phone only',
    'settings-data': `${state.history.length} log ${state.history.length === 1 ? 'entry' : 'entries'} on this phone`,
    'settings-install': isStandaloneDisplay() ? 'Installed as an app' : 'Add to Home Screen',
    'settings-about': `Pipsteady v${APP_VERSION} · privacy & disclaimer`,
    'settings-updates': `Current version v${APP_VERSION}`,
    'settings-danger': 'Clear everything on this phone'
  };
}

function renderModeCard() {
  const card = $('modeCard');
  if (!card) return;
  const anyEnabled = modeProfiles.period.enabled || modeProfiles.exercise.enabled || modeProfiles.sick.enabled;
  card.hidden = !anyEnabled;
  for (const [id, suffix] of [['period', 'Period'], ['exercise', 'Exercise'], ['sick', 'Sick']]) {
    const row = $(`modeToggle${suffix}`);
    if (row) row.hidden = !modeProfiles[id].enabled;
    const toggle = $(`modeActive${suffix}`);
    if (toggle) toggle.checked = Boolean(modeProfiles[id].active);
    setText(`modeSummary${suffix}`, modeProfiles[id].active
      ? `On now: ${modeProfileSummary(modeProfiles[id])}.${modeProfiles[id].planNote ? ` Plan: ${modeProfiles[id].planNote}` : ''}`
      : 'Off now: usual target and ratios apply.');
  }
  const sick = $('sickDayGuidance');
  if (sick) sick.hidden = !modeProfiles.sick.active;
  const period = $('periodGuidance');
  if (period) period.hidden = !modeProfiles.period.active;
  const exercise = $('exerciseGuidance');
  if (exercise) exercise.hidden = !modeProfiles.exercise.active;
}
function renderModeSettings() {
  for (const [id, suffix] of [['period', 'Period'], ['exercise', 'Exercise'], ['sick', 'Sick']]) {
    const profile = modeProfiles[id];
    const set = (field, value) => { const node = $(field); if (node) node.value = value === null || value === undefined ? '' : String(value); };
    const enabled = $(`modeEnabled${suffix}`);
    if (enabled) enabled.checked = profile.enabled;
    const active = $(`modeSettingsActive${suffix}`);
    if (active) active.checked = profile.active;
    set(`modeTarget${suffix}`, profile.targetBg);
    set(`modeLow${suffix}`, profile.targetLow);
    set(`modeHigh${suffix}`, profile.targetHigh);
    set(`modeIcr${suffix}`, profile.icr);
    set(`modeIsf${suffix}`, profile.isf);
    set(`modePlan${suffix}`, profile.planNote);
  }
}
function readModeSettings() {
  const read = (suffix) => ({
    enabled: Boolean($(`modeEnabled${suffix}`)?.checked),
    active: Boolean($(`modeSettingsActive${suffix}`)?.checked),
    targetBg: num($(`modeTarget${suffix}`)?.value),
    targetLow: num($(`modeLow${suffix}`)?.value),
    targetHigh: num($(`modeHigh${suffix}`)?.value),
    icr: num($(`modeIcr${suffix}`)?.value),
    isf: num($(`modeIsf${suffix}`)?.value),
    planNote: $(`modePlan${suffix}`)?.value || ''
  });
  return normalizeModeProfiles({ period: read('Period'), exercise: read('Exercise'), sick: read('Sick') });
}
function saveModeSettingsFromInputs() {
  const raw = {
    period: { targetLow: num($('modeLowPeriod')?.value), targetHigh: num($('modeHighPeriod')?.value) },
    exercise: { targetLow: num($('modeLowExercise')?.value), targetHigh: num($('modeHighExercise')?.value) },
    sick: { targetLow: num($('modeLowSick')?.value), targetHigh: num($('modeHighSick')?.value) }
  };
  for (const [id, label] of [['period', 'Period'], ['exercise', 'Exercise'], ['sick', 'Sick-day']]) {
    const { targetLow, targetHigh } = raw[id];
    if (targetLow !== null && targetHigh !== null && targetHigh < targetLow + 0.5) {
      setText('modeSettingsError', `${label} range high must be at least 0.5 mmol/L above range low. Nothing saved.`);
      return false;
    }
  }
  setText('modeSettingsError', '');
  modeProfiles = saveModeProfiles(readModeSettings());
  renderModeCard();
  renderSettingsMenu();
  recalculate();
  setText('modeSaveStatus', 'Saved on this phone only. Not shared, synced or backed up.');
  toast('Period, exercise & sick-day profiles saved on this phone only');
  return true;
}
function bindModes() {
  for (const [id, suffix] of [['period', 'Period'], ['exercise', 'Exercise'], ['sick', 'Sick']]) {
    $(`modeActive${suffix}`)?.addEventListener('change', (event) => {
      modeProfiles = saveModeProfiles({
        ...modeProfiles,
        [id]: { ...modeProfiles[id], active: event.target.checked }
      });
      renderModeCard();
      renderSettingsMenu();
      recalculate();
      toast(event.target.checked
        ? `${id === 'sick' ? 'Sick-day' : id === 'exercise' ? 'Exercise' : 'Period'} mode on. Only values you entered are used.`
        : `${id === 'sick' ? 'Sick-day' : id === 'exercise' ? 'Exercise' : 'Period'} mode off. Usual settings apply.`);
    });
  }
  $('modeSettingsBtn')?.addEventListener('click', () => jumpToSettingsSection('settings-modes'));
  $('modeSaveBtn')?.addEventListener('click', saveModeSettingsFromInputs);
  renderModeCard();
}
function recordModeForEntry(entry) {
  if (!entry || !entry.id) return;
  const note = $('modeLogNote')?.value || '';
  const before = JSON.stringify(modeLog[entry.id] || null);
  modeLog = saveModeLog(recordModeLog(modeLog, entry.id, modeProfiles, note));
  if (JSON.stringify(modeLog[entry.id] || null) !== before && $('modeLogNote')) $('modeLogNote').value = '';
}
function renderSettingsMenu() {
  const summaries = settingsMenuSummaries();
  document.querySelectorAll('[data-summary-for]').forEach((node) => {
    const summary = summaries[node.dataset.summaryFor];
    if (summary) node.textContent = summary;
  });
  const menu = $('settingsMenu');
  const bar = $('settingsSectionBar');
  if (menu) menu.hidden = Boolean(openSettingsSectionId);
  if (bar) bar.hidden = !openSettingsSectionId;
  setText('settingsSectionTitle', SETTINGS_SECTION_TITLES[openSettingsSectionId] || '');
  for (const id of SETTINGS_SECTION_IDS) {
    const card = $(id);
    if (card) card.hidden = openSettingsSectionId !== id;
  }
}
function openSettingsSection(id) {
  if (!SETTINGS_SECTION_IDS.includes(id)) id = 'settings-clinical';
  openSettingsSectionId = id;
  renderSettingsMenu();
  // iOS can keep the old menu scroll position when the page shrinks;
  // force the section to start at the top, again after layout.
  window.scrollTo(0, 0);
  requestAnimationFrame(() => window.scrollTo(0, 0));
  $('settingsBackBtn')?.focus({ preventScroll: true });
}
function closeSettingsSection() {
  // Back saves like leaving Settings does; invalid settings stay put
  // with the error showing instead of being lost or clamped.
  if (settingsDirty() && !saveSettings()) return false;
  openSettingsSectionId = null;
  renderSettingsMenu();
  window.scrollTo(0, 0);
  requestAnimationFrame(() => window.scrollTo(0, 0));
  $('settingsSearch')?.focus({ preventScroll: true });
  return true;
}
function filterSettingsMenu(query) {
  const needle = String(query || '').trim().toLowerCase();
  let anyVisible = false;
  document.querySelectorAll('[data-settings-group]').forEach((group) => {
    let groupVisible = false;
    group.querySelectorAll('[data-settings-open]').forEach((row) => {
      const haystack = `${row.textContent} ${row.dataset.search || ''}`.toLowerCase();
      const show = !needle || haystack.includes(needle);
      row.hidden = !show;
      groupVisible = groupVisible || show;
    });
    group.hidden = !groupVisible;
    anyVisible = anyVisible || groupVisible;
  });
  const empty = $('settingsSearchEmpty');
  if (empty) empty.hidden = anyVisible;
}
function bindSettingsMenu() {
  document.querySelectorAll('[data-settings-open]').forEach((row) => {
    row.addEventListener('click', () => openSettingsSection(row.dataset.settingsOpen));
  });
  $('settingsBackBtn')?.addEventListener('click', closeSettingsSection);
  $('settingsSearch')?.addEventListener('input', (event) => {
    filterSettingsMenu(event.target.value);
  });
  $('adultDotToggle')?.addEventListener('change', (event) => {
    adultDotEnabled = saveAdultDotEnabled(event.target.checked);
    refreshWording();
    renderSettingsMenu();
    recalculate();
    toast(adultDotEnabled
      ? 'Pip is on in Adult mode on this phone'
      : 'Pip is off in Adult mode — Child mode always shows Pip');
  });
  renderSettingsMenu();
}
/** Jump to a Settings section (buttons, so the tab hash is untouched). */
function jumpToSettingsSection(id) {
  if (currentTab !== 'settings') switchTab('settings');
  openSettingsSection(id);
}

/* ------------------------------------------------------------------- tabs */

const TABS = ['calc', 'data', 'insights', 'log', 'sync', 'settings'];

async function switchTab(tab) {
  if (!TABS.includes(tab)) tab = 'calc';
  if (parentGateNeeded(tab) && tab!==currentTab) {
    if (!(await askParentPin())) { toast('Locked — a grown-up PIN is needed for Settings and Sync in Child mode'); return; }
  }
  // First-use setup deferred for a family import: Sync/Settings stay
  // reachable (import routes), but the calculator waits for setup.
  if (tab === 'calc' && setupPending && setupDeferredForImport) {
    setupDeferredForImport = false;
    showSetupOverlay();
    return;
  }
  // Leaving Settings auto-saves — but invalid clinical settings are
  // rejected with an explanation and the user stays on Settings to fix
  // them, rather than the values being silently clamped or lost.
  if (currentTab === 'settings' && tab !== 'settings' && settingsDirty()) {
    if (!saveSettings()) {
      history.replaceState(null, '', '#settings');
      $('tab-settings')?.focus();
      return;
    }
  }
  if (tab === 'settings' && currentTab !== 'settings') {
    openSettingsSectionId = null;
    renderSettingsMenu();
  }
  currentTab = tab;
  const bigLog = $('bigLogBtn'); if (bigLog) bigLog.hidden = tab === 'calc';
  for (const name of TABS) {
    const view = $('view-' + name);
    const btn = $('tab-' + name);
    const active = name === tab;
    if (view) view.hidden = !active;
    if (btn) {
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
    }
  }
  if (location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);
  window.scrollTo(0, 0);
  updateBackToTop();

  if (tab === 'calc') recalculate();
  if (tab === 'data') {
    renderDataTab();
    maybeAutoRefreshData('data');
  }
  if (tab === 'insights') {
    renderInsightsTab();
    maybeAutoRefreshData('insights');
  }
  if (tab === 'log') {
    // Log is the log alone, with the slim sync reminder on top;
    // renderSyncStatus keeps that reminder's count current.
    renderSyncStatus();
    renderHistory();
  }
  if (tab === 'sync') { renderSyncStatus(); renderCloudSync(); preloadGoogleSignIn(); preloadGooglePicker(); }
  if (tab === 'settings') renderSettings();
}

function updateBackToTop() {
  const btn = $('backToTopBtn');
  if (!btn) return;
  btn.hidden = window.scrollY < 600 || anyOverlayOpen();
}

function bindBackToTop() {
  const btn = $('backToTopBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  });
  window.addEventListener('scroll', updateBackToTop, { passive: true });
  updateBackToTop();
}

function bindTabs() {
  const buttons = TABS.map((t) => $('tab-' + t));
  buttons.forEach((btn, i) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    btn.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = buttons[(i + step + buttons.length) % buttons.length];
      next.focus();
      switchTab(next.dataset.tab);
    });
  });
}

/* -------------------------------------------------------------- calculator */

function setText(id, text) {
  const node = $(id);
  if (node) node.textContent = text;
}

/**
 * Paint "a · b · c" text as unbreakable segments, so a value never
 * splits from its unit and a line never starts with the separator:
 * each segment (with its trailing separator) wraps as one tidy unit.
 * The visible text is identical to the plain string.
 */
function segmentedNodes(text) {
  const parts = String(text).split(' · ');
  if (parts.length < 2) return [document.createTextNode(String(text))];
  return parts.map((part, i) => {
    const span = document.createElement('span');
    span.className = 'seg';
    span.textContent = i < parts.length - 1 ? `${part} ·` : part;
    return span;
  });
}

function setSegmentedText(id, text) {
  const node = $(id);
  if (node) node.replaceChildren(...segmentedNodes(text));
}

function renderSlotOptions() {
  // Home is Auto only (Stephen): meal time follows Settings by the
  // clock, no selection icons. The hidden select stays as the
  // calculation input, always Auto (or All day).
  const sel = $('slotSelect');
  if (!sel) return;
  sel.replaceChildren();
  const flat = state.settings.scheduleMode === '24h';
  sel.append(el('option', { value: flat ? '24h' : 'auto', textContent: flat ? 'All day' : 'Auto' }));
  sel.value = flat ? '24h' : 'auto';
  sel.hidden = true;
  sel.disabled = flat;
}

/**
 * Clear resets the calculator to neutral: blood glucose, carbohydrates
 * and the dose-actually-taken override all go, field errors clear, the
 * status banner/hero return to neutral, the ketone card hides, and any
 * forced-ketone/stacking state for that reading resets (recalculate()
 * re-syncs the ketone requirement against the now-blank glucose).
 * Focus returns to the glucose field, ready for the next reading.
 */
/* ------------------------------------------------------------ Dexcom */

/** Latest Dexcom reading + arrow + age, always under the glucose
 *  input while Dexcom is connected. */
function renderDexcomLatest() {
  const node = $('dexcomLatest');
  if (!node) return;
  if (!dexcomLogin) { node.hidden = true; node.textContent = ''; return; }
  const reading = lastDexcomReading || dexcomReading;
  node.hidden = false;
  if (!reading) {
    node.textContent = 'Dexcom connected — tap Get from Dexcom for the latest reading.';
    node.classList.remove('dexcom-stale');
    return;
  }
  const withText = reading.mmolText ? reading : { ...reading, mmolText: reading.mmol.toFixed(1) };
  node.textContent = dexcomStatusText(withText);
  node.classList.toggle('dexcom-stale', isStaleReading(withText));
}

/** Transient Dexcom message (errors) under the button. */
function renderDexcomStatus(message = null) {
  const node = $('dexcomStatus');
  if (!node) return;
  renderDexcomLatest();
  if (message !== null) {
    node.textContent = message;
    node.classList.remove('dexcom-stale');
    node.hidden = !message;
    return;
  }
  node.textContent = '';
  node.hidden = true;
}

/** Manual glucose edits override Dexcom: the badge no longer applies. */
function clearDexcomBadge() {
  // Keep lastDexcomReading: editing away from a Dexcom-filled value
  // compares the manual finger-prick against that original reading.
  dexcomReading = null;
  renderDexcomStatus();
  renderDexcomLatest();
}

function rememberDexcomReading(reading) {
  if (!reading || !Number.isFinite(reading.mmol) ||
      !Number.isFinite(reading.timestamp)) return;
  if (!lastDexcomReading || reading.timestamp >= lastDexcomReading.timestamp) {
    lastDexcomReading = reading;
  }
  renderDexcomLatest();
}

/** Repeated refused sign-ins: prompt once to check the login
 *  details are correct, and pause auto-pulls so a wrong saved
 *  password cannot keep erroring (or lock the Dexcom account).
 *  Manual Get from Dexcom still works. Returns the prompt to show,
 *  or null. */
function noteDexcomFailure(error) {
  if (!error || error.code !== 'dexcom-auth') return null;
  dexcomAuthFailures += 1;
  if (dexcomAuthFailures < 2) return null;
  dexcomAuthBackoffUntil = Date.now() + 15 * 60 * 1000;
  return 'Dexcom keeps refusing the sign-in. Check your login details ' +
    'are correct in Settings → Dexcom: main publisher account, password ' +
    'and region. Pipsteady will stop retrying automatically for 15 ' +
    'minutes so the account does not lock. Manual glucose entry works ' +
    'as normal.';
}
function noteDexcomSuccess() {
  dexcomAuthFailures = 0;
  dexcomAuthBackoffUntil = 0;
}

/** Stephen: pull Dexcom on every app open / return to foreground so
 *  the trend line under glucose is current. Never fills the glucose
 *  box, never blocks, calm offline failure. In-flight guard plus a
 *  short gap stops rapid foreground flips hammering Dexcom logins. */
async function pullDexcomOnOpen(reason = 'open') {
  if (!dexcomLogin || dexcomBusy) return;
  if (Date.now() < dexcomAuthBackoffUntil) return;
  if (reason !== 'open' && Date.now() - lastDexcomPullAt < 45 * 1000) return;
  lastDexcomPullAt = Date.now();
  dexcomBusy = true;
  try {
    const reading = await fetchLatestGlucose(dexcomLogin);
    noteDexcomSuccess();
    rememberDexcomReading(reading);
    storeFetchedReadings([reading]);
    renderDexcomLatest();
    if (glucoseSource === 'manual') scheduleDexcomComparison(0);
  } catch (error) {
    const prompt = noteDexcomFailure(error);
    if (prompt) {
      renderDexcomStatus(prompt);
      toast('Dexcom sign-in refused — check your login details are correct', 'error');
    }
    const node = $('dexcomLatest');
    if (node && dexcomLogin) {
      node.hidden = false;
      if (!lastDexcomReading && !dexcomReading) {
        node.textContent = 'Dexcom connected — could not check just now (offline?). Tap Get from Dexcom to retry.';
      }
      node.classList.add('dexcom-stale');
    }
  } finally {
    dexcomBusy = false;
  }
}

function manualGlucoseValue() {
  const value = num($('bgInput')?.value);
  return value !== null && value >= LIMITS.bg.min && value <= LIMITS.bg.max
    ? Number(value.toFixed(1))
    : null;
}

function resetDexcomComparison() {
  glucoseSource = null;
  dexcomCompareSeq += 1;
  clearTimeout(dexcomCompareTimer);
  dexcomCompareTimer = null;
  dexcomCompareState = { status: 'hidden', manualMmol: null, comparison: null, message: '' };
  dexcomManualConfirmedKey = '';
  renderDexcomComparison();
}

function dexcomCompareWarningHtml(check) {
  const lead = ageMode === 'child'
    ? 'Tell a grown-up now. '
    : '';
  return `<strong>${lead}Check Dexcom is working properly.</strong> ` +
    'This is outside the Dexcom 20/20 reliable range for this finger-prick. ' +
    'It does not block your dose — your finger-prick is the value being used.' +
    '<ul>' +
    '<li>First check the finger-prick number was typed correctly — no typo or wrong entry.</li>' +
    '<li>Wash and dry hands, then repeat the finger-prick.</li>' +
    '<li>Check the sensor site, expiry, trend arrow and whether glucose is rising or falling fast (lag is bigger then).</li>' +
    '<li>Check the Dexcom app status and whether the sensor is still uploading.</li>' +
    '<li>Only calibrate if Dexcom guidance for your sensor and your diabetes team say to — do not calibrate just because one check differs.</li>' +
    (ageMode === 'child' ? '<li>Tell a grown-up before changing sensor settings.</li>' : '') +
    '</ul>';
}

function renderDexcomComparison() {
  const card = $('dexcomCompare');
  if (!card) return;
  const manual = manualGlucoseValue();
  const dismissKey = dexcomCompareState.comparison
    ? `${manual}|${dexcomCompareState.comparison.dexcomAt}|${dexcomCompareState.status}`
    : `${manual}|${dexcomCompareState.status}`;
  const show = glucoseSource === 'manual' && manual !== null && Boolean(dexcomLogin) &&
    dexcomCompareState.status !== 'hidden' &&
    dexcomCompareState.manualMmol === manual &&
    dismissKey !== dexcomCompareDismissedKey;
  card.hidden = !show;
  if (!show) return;
  const check = dexcomCompareState.comparison;
  const band = check ? comparisonBand(check) : dexcomCompareState.status;
  card.className = 'dexcom-compare' +
    (band === 'large' ? ' is-large' : '') +
    (band === 'stale' ? ' is-stale' : '') +
    (dexcomCompareState.status === 'unavailable' ? ' is-unavailable' : '');
  setText('dexcomCompareBadge',
    dexcomCompareState.status === 'checking'
      ? 'Checking…'
      : dexcomCompareState.status === 'unavailable'
        ? 'Check unavailable'
        : comparisonBandText(check));
  if (dexcomCompareState.status === 'checking') {
    setText('dexcomCompareMain',
      `Finger-prick ${manual.toFixed(1)} mmol/L is being used for the dose. Checking Dexcom…`);
    setText('dexcomCompareDetail',
      'Dexcom will not replace your finger-prick, and logging is not blocked while this checks.');
  } else if (dexcomCompareState.status === 'unavailable' || !check) {
    setText('dexcomCompareMain',
      `Finger-prick ${manual.toFixed(1)} mmol/L is being used for the dose.`);
    setText('dexcomCompareDetail', dexcomCompareState.message ||
      'Dexcom check unavailable just now. Carry on with your finger-prick — nothing is blocked.');
  } else {
    // Rebuild at render time so age/verdict stay honest as minutes pass.
    const current = buildDexcomComparison({
      manualMmol: manual,
      reading: {
        mmol: check.dexcomMmol,
        timestamp: check.dexcomAt,
        trendLabel: check.trendLabel
      },
      checkedAt: Date.now()
    }) || check;
    dexcomCompareState.comparison = current;
    const range = current.reliableRange;
    setText('dexcomCompareMain',
      `Finger-prick ${current.manualMmol.toFixed(1)} · Dexcom ${current.dexcomMmol.toFixed(1)} mmol/L ` +
      `(${current.trendLabel}, ${ageMinutesText(current.ageMinutes)}) · ` +
      `difference ${current.differenceMmol > 0 ? '+' : ''}${current.differenceMmol.toFixed(1)} mmol/L ` +
      `(${current.differencePercent > 0 ? '+' : ''}${Math.round(current.differencePercent)}%)`);
    setText('dexcomCompareDetail',
      current.stale
        ? 'That Dexcom reading is over 15 minutes old — too old to judge. Your finger-prick is being used.'
        : current.withinReliableRange
          ? `Within the 20/20 reliable range (${range.min.toFixed(1)}–${range.max.toFixed(1)} mmol/L for this finger-prick)` +
            `${current.steadyArrow ? ' with a steady arrow — a fair comparison.' : '.'} Finger-prick used for the dose.`
          : current.verdict === 'lag-explains'
            ? `Outside the 20/20 range (${range.min.toFixed(1)}–${range.max.toFixed(1)} mmol/L), but glucose is ` +
              `${current.trendLabel} and sensor lag averages about 4 minutes, so lag may explain it. ` +
              'Compare again when the arrow is steady. Finger-prick used for the dose.'
            : `Outside the 20/20 reliable range (${range.min.toFixed(1)}–${range.max.toFixed(1)} mmol/L for this finger-prick)` +
              `${current.steadyArrow ? ' with a steady arrow.' : '.'} Finger-prick used for the dose.`);
    const warning = $('dexcomCompareWarning');
    if (warning) {
      warning.hidden = !current.checkSensor;
      warning.innerHTML = current.checkSensor ? dexcomCompareWarningHtml(current) : '';
      const calRow = $('dexcomCalibratedRow');
      if (calRow) calRow.hidden = !current.largeDifference;
    }
    return;
  }
  const warning = $('dexcomCompareWarning');
  if (warning) { warning.hidden = true; warning.innerHTML = ''; }
}

function setDexcomComparisonFromReading(manual, reading, message = '') {
  const comparison = buildDexcomComparison({ manualMmol: manual, reading });
  dexcomCompareState = comparison
    ? { status: 'ready', manualMmol: manual, comparison, message }
    : {
        status: 'unavailable',
        manualMmol: manual,
        comparison: null,
        message: message || 'Dexcom sent no usable reading to compare. Carry on with your finger-prick — nothing is blocked.'
      };
  renderDexcomComparison();
  return comparison;
}

async function refreshDexcomComparison(seq, manual) {
  if (seq !== dexcomCompareSeq || glucoseSource !== 'manual' ||
      manualGlucoseValue() !== manual || !dexcomLogin) return;
  const candidate = lastDexcomReading;
  const candidateAge = candidate ? Date.now() - candidate.timestamp : Infinity;
  // Fresh cached reading is enough; do not sign in to Dexcom for
  // every keystroke (repeated logins can lock the account).
  if (candidate && candidateAge <= 10 * 60 * 1000) {
    setDexcomComparisonFromReading(manual, candidate);
    return;
  }
  if (dexcomBusy) {
    dexcomCompareTimer = setTimeout(() => refreshDexcomComparison(seq, manual), 1000);
    return;
  }
  const failKey = `${manual}|${candidate ? candidate.timestamp : 'none'}`;
  if (failKey === dexcomCompareFailedKey &&
      Date.now() - dexcomCompareFailedAt < 5 * 60 * 1000) {
    if (candidate && candidateAge <= 15 * 60 * 1000) {
      setDexcomComparisonFromReading(manual, candidate);
    } else if (candidate) {
      setDexcomComparisonFromReading(manual, candidate);
    } else {
      dexcomCompareState = {
        status: 'unavailable', manualMmol: manual, comparison: null,
        message: 'Dexcom check unavailable just now. Carry on with your finger-prick — nothing is blocked.'
      };
      renderDexcomComparison();
    }
    return;
  }
  dexcomBusy = true;
  const fetchBtn = $('dexcomFetchBtn');
  if (fetchBtn) fetchBtn.disabled = true;
  try {
    const reading = await fetchLatestGlucose(dexcomLogin);
    rememberDexcomReading(reading);
    storeFetchedReadings([reading]);
    if (seq !== dexcomCompareSeq || glucoseSource !== 'manual' ||
        manualGlucoseValue() !== manual) return;
    // Comparison only: never write the Dexcom value into bgInput.
    setDexcomComparisonFromReading(manual, reading);
  } catch (error) {
    dexcomCompareFailedKey = failKey;
    dexcomCompareFailedAt = Date.now();
    if (seq !== dexcomCompareSeq || glucoseSource !== 'manual' ||
        manualGlucoseValue() !== manual) return;
    if (candidate) {
      setDexcomComparisonFromReading(manual, candidate);
    } else {
      dexcomCompareState = {
        status: 'unavailable',
        manualMmol: manual,
        comparison: null,
        message: 'Dexcom check unavailable just now (offline or Dexcom did not answer). ' +
          'Carry on with your finger-prick — the dose and logging are not blocked.'
      };
      renderDexcomComparison();
    }
  } finally {
    dexcomBusy = false;
    if (fetchBtn) fetchBtn.disabled = false;
    renderDexcomSettingsKeepStatus();
  }
}

function scheduleDexcomComparison(delayMs = 900) {
  clearTimeout(dexcomCompareTimer);
  const manual = manualGlucoseValue();
  if (glucoseSource !== 'manual' || manual === null || !dexcomLogin) {
    dexcomCompareState = { status: 'hidden', manualMmol: null, comparison: null, message: '' };
    renderDexcomComparison();
    return;
  }
  const seq = ++dexcomCompareSeq;
  // Show a cached comparison straight away when we have one; the
  // debounced refresh then decides whether a fetch is needed.
  if (lastDexcomReading) {
    setDexcomComparisonFromReading(manual, lastDexcomReading);
  } else {
    dexcomCompareState = { status: 'checking', manualMmol: manual, comparison: null, message: '' };
    renderDexcomComparison();
  }
  dexcomCompareTimer = setTimeout(() => refreshDexcomComparison(seq, manual), delayMs);
}

function markManualGlucose() {
  glucoseSource = 'manual';
  dexcomManualConfirmedKey = '';
  scheduleDexcomComparison();
}

/** Comparison metadata to attach to a log entry, or {} when none. */
function dexcomCheckFieldsForLog(bg, now = Date.now()) {
  if (glucoseSource !== 'manual' || bg === null || bg === undefined || !dexcomLogin) {
    return {};
  }
  const manual = Number(Number(bg).toFixed(1));
  if (manualGlucoseValue() !== manual) return {};
  let comparison = dexcomCompareState.manualMmol === manual
    ? dexcomCompareState.comparison
    : null;
  if (!comparison && lastDexcomReading) {
    comparison = buildDexcomComparison({
      manualMmol: manual,
      reading: lastDexcomReading,
      checkedAt: now
    });
  } else if (comparison) {
    // Stamp the log time as checkedAt while keeping the original
    // Dexcom reading/time/trend that was compared.
    comparison = buildDexcomComparison({
      manualMmol: manual,
      reading: {
        mmol: comparison.dexcomMmol,
        timestamp: comparison.dexcomAt,
        trendLabel: comparison.trendLabel
      },
      checkedAt: now
    });
  }
  if (comparison && $('dexcomCalibratedCheck')?.checked) {
    comparison = { ...comparison, calibrated: true };
  }
  return comparison ? { dexcomCheck: comparison } : {};
}

function renderDexcomSettings(statusMessage = null) {
  const region = $('dexcomRegion');
  const account = $('dexcomAccount');
  const password = $('dexcomPassword');
  const disconnect = $('dexcomDisconnectBtn');
  const connect = $('dexcomConnectBtn');
  const loginForm = $('dexcomLoginForm');
  const connectedPanel = $('dexcomConnectedPanel');
  const changeAccount = $('dexcomChangeAccountBtn');
  const cancelChange = $('dexcomCancelChangeBtn');
  const dexcomControl = cloudDexcomControl(cloudState);
  const dexcomLocked = dexcomControl.managed && !dexcomControl.canUnlink;
  if (dexcomLocked) dexcomEditingAccount = false;
  const showConnected = Boolean(dexcomLogin) && !dexcomEditingAccount;

  // A successful login is always persistent on this phone. There is
  // deliberately no unticked state: the checkmarks are set and
  // disabled, and Disconnect is the way to forget the login.
  for (const id of ['dexcomPersistentCheck', 'dexcomPersistentLoginCheck']) {
    const check = $(id);
    if (check) { check.checked = true; check.disabled = true; }
  }
  if (connectedPanel) connectedPanel.hidden = !showConnected;
  if (loginForm) loginForm.hidden = showConnected;
  if (region) region.value = dexcomLogin ? dexcomLogin.region : (region.value || 'ous');
  if (account && document.activeElement !== account) {
    // No credential fields are left behind once connected. The
    // account is shown as text in the connected panel; Change
    // account deliberately reopens the form and prefills it.
    account.value = showConnected ? '' : (dexcomLogin ? dexcomLogin.account : account.value);
  }
  if (password) {
    password.value = '';
    password.placeholder = dexcomLogin && dexcomEditingAccount
      ? 'Leave blank to keep saved password for this account'
      : '';
  }
  if (disconnect) disconnect.hidden = !dexcomLogin || dexcomLocked;
  if (changeAccount) changeAccount.hidden = dexcomLocked;
  if (cancelChange) cancelChange.hidden = !(dexcomLogin && dexcomEditingAccount);
  if (connect) {
    connect.textContent = dexcomLogin ? 'Save Dexcom account' : 'Connect Dexcom';
    connect.hidden = showConnected || dexcomLocked;
  }
  for (const field of [region, account, password]) {
    if (field) field.disabled = dexcomLocked;
  }
  const ownerNote = $('dexcomOwnerNote');
  if (ownerNote) {
    ownerNote.hidden = !dexcomLocked;
    ownerNote.textContent = dexcomLocked
      ? `${dexcomControl.reason} Dexcom is managed by the main account ` +
        'through family cloud sync, so the login cannot be changed or ' +
        'unlinked on this phone.'
      : '';
  }
  if (showConnected) {
    const reading = lastDexcomReading || dexcomReading;
    const regionText = dexcomLogin.region === 'us' ? 'US' : 'UK / outside US';
    const managedText = dexcomLocked
      ? ' Managed by the main account through family cloud sync.'
      : cloudState.enabled
        ? ' Included encrypted in family sync only if sharing is switched on below.'
        : ' Login remembered on this phone only.';
    setText(
      'dexcomConnectedStatus',
      `Connected as ${dexcomLogin.account} (${regionText}).` +
      (reading
        ? ` Last reading: ${dexcomStatusText(reading)}.`
        : ' Tap Get from Dexcom on the Calculator for the latest reading.') +
      managedText
    );
  }
  const shareToggle = $('dexcomShareToggle');
  if (shareToggle) {
    shareToggle.checked = Boolean(dexcomLogin && dexcomLogin.shareLogin);
    shareToggle.disabled = !dexcomLogin || dexcomLocked;
  }
  const shareReason = $('dexcomShareReason');
  if (shareReason) shareReason.hidden = Boolean(dexcomLogin) && !dexcomLocked;
  renderDexcomLatest();
  const fetchBtn = $('dexcomFetchBtn');
  if (fetchBtn && !dexcomBusy) {
    fetchBtn.textContent = dexcomLogin ? 'Get from Dexcom' : 'Connect Dexcom in Settings ›';
    fetchBtn.classList.toggle('dexcom-connect-link', !dexcomLogin);
  }
  if (statusMessage !== null) setText('dexcomSettingsStatus', statusMessage);
  else if (dexcomLogin) {
    setText(
      'dexcomSettingsStatus',
      dexcomLocked
        ? `Logged in and syncing as ${dexcomLogin.account} — managed by the main account through family cloud sync.`
        : cloudState.enabled
          ? `Logged in and syncing as ${dexcomLogin.account} — included encrypted in family sync only if you switch sharing on.`
          : `Logged in and syncing as ${dexcomLogin.account} — login remembered on this phone only.`
    );
  } else {
    setText('dexcomSettingsStatus', 'Not connected. Manual glucose entry works as normal.');
  }
}

async function startDexcomAccountChange() {
  const control = cloudDexcomControl(cloudState);
  if (!dexcomLogin || (control.managed && !control.canUnlink)) return;
  if (!(await requireDestructivePin('Changing the saved Dexcom account'))) return;
  dexcomEditingAccount = true;
  renderDexcomSettings('Change the Dexcom account below. Leave the password blank only if keeping the same account and its saved password.');
  $('dexcomAccount')?.focus({ preventScroll: true });
  $('dexcomAccount')?.select();
}

function cancelDexcomAccountChange() {
  dexcomEditingAccount = false;
  renderDexcomSettings();
}

async function connectDexcom() {
  if (dexcomBusy) return;
  const control = cloudDexcomControl(cloudState);
  if (control.managed && !control.canUnlink) {
    setText('dexcomSettingsStatus',
      `${control.reason} Dexcom cannot be changed on this joined phone.`);
    return;
  }
  const account = ($('dexcomAccount')?.value || '').trim();
  const typedPassword = $('dexcomPassword')?.value || '';
  const region = normalizeDexcomRegion($('dexcomRegion')?.value);
  // Reconnecting the same account can reuse the saved password; a
  // different account must type its own.
  const password = typedPassword ||
    (dexcomLogin && dexcomLogin.account === account ? dexcomLogin.password : '');
  if (!account || !password) {
    setText('dexcomSettingsStatus', 'Enter your Dexcom username and password first.');
    return;
  }
  dexcomBusy = true;
  const btn = $('dexcomConnectBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Connecting…'; }
  setText('dexcomSettingsStatus', 'Signing in to Dexcom Share…');
  try {
    const login = {
      account,
      password,
      region,
      shareLogin: Boolean(dexcomLogin && dexcomLogin.shareLogin)
    };
    const fetched = await fetchGlucoseHistory(login);
    const reading = fetched[fetched.length - 1];
    // Only a login that actually worked is remembered.
    if (!saveDexcomLogin(login)) {
      throw new Error('Dexcom worked, but this phone would not save the login.');
    }
    dexcomLogin = login;
    noteDexcomSuccess();
    dexcomEditingAccount = false;
    dexcomReading = reading;
    rememberDexcomReading(reading);
    storeFetchedReadings(fetched);
    renderDexcomSettings(
      cloudState.enabled
        ? `Logged in and syncing — ${dexcomStatusText(reading)}. The login is kept on this phone and will be included encrypted in family sync only if you switch sharing on.`
        : `Logged in and syncing — ${dexcomStatusText(reading)}. Login kept on this phone only.`
    );
    if (glucoseSource === 'manual') {
      clearDexcomBadge();
      scheduleDexcomComparison(0);
    } else {
      renderDexcomStatus();
    }
    toast('Dexcom connected');
    // Forced cloud inclusion: a newly connected login reaches the
    // encrypted cloud copy on the next sync, no tick box.
    if (cloudState.enabled) {
      cloudState.removeDexcom = false;
      persistCloud();
      scheduleCloudSync(1000);
    }
  } catch (error) {
    const prompt = noteDexcomFailure(error);
    setText(
      'dexcomSettingsStatus',
      prompt ? `${prompt} Nothing was saved.` :
      `${error && error.message ? error.message : 'Dexcom connection failed.'} ` +
        'Nothing was saved and manual glucose entry still works. Next tap: check the details above, then tap Connect Dexcom once.'
    );
    toast('Dexcom did not connect — nothing was saved. See Settings for the next step.', 'error');
  } finally {
    dexcomBusy = false;
    if (btn) btn.disabled = false;
    renderDexcomSettingsKeepStatus();
  }
}

/** Refresh button/field state without overwriting the status line. */
function renderDexcomSettingsKeepStatus() {
  const status = $('dexcomSettingsStatus')?.textContent || '';
  renderDexcomSettings(status);
}

async function disconnectDexcom() {
  if (!(await requireDestructivePin('Disconnecting Dexcom and forgetting its login'))) return;
  // Only the main account may unlink Dexcom from family cloud sync.
  // Joined phones have no button, and this guard backs that up.
  const control = cloudDexcomControl(cloudState);
  if (control.managed && !control.canUnlink) {
    setText('dexcomSettingsStatus',
      `${control.reason} Nothing was changed on this phone.`);
    toast('Only the main account can unlink Dexcom', 'error');
    return;
  }
  const ok = await confirmAction({
    title: 'Disconnect Dexcom?',
    body: cloudState.enabled
      ? 'The saved Dexcom login will be wiped from this phone and removed from family cloud sync on the next sync. Saved glucose history stays on the Data tab.'
      : 'The saved Dexcom login will be wiped from this phone. Saved glucose history stays on the Data tab.',
    okLabel: 'Disconnect Dexcom'
  });
  if (!ok) return;
  clearDexcomLogin();
  dexcomLogin = null;
  dexcomEditingAccount = false;
  dexcomReading = null;
  lastDexcomReading = null;
  resetDexcomComparison();
  renderDexcomStatus();
  if (cloudState.enabled) {
    // Owner unlink: remove the encrypted cloud copy on next sync.
    // Other family phones keep their saved copy until they sync
    // and receive the removal; a phone that reconnects Dexcom as
    // main account adds it back.
    cloudState.removeDexcom = true;
    persistCloud();
    scheduleCloudSync(1000);
    renderDexcomSettings('Disconnected — the saved Dexcom login has been wiped from this phone and will be removed from family cloud sync on the next sync. Saved glucose history stays on the Data tab.');
  } else {
    renderDexcomSettings('Disconnected — the saved Dexcom login has been wiped from this phone. Saved glucose history stays on the Data tab; Clear all data wipes it.');
  }
  toast('Dexcom disconnected');
}

function onDexcomShareToggle() {
  const toggle = $('dexcomShareToggle');
  const control = cloudDexcomControl(cloudState);
  if (control.managed && !control.canUnlink) {
    if (toggle) toggle.checked = Boolean(dexcomLogin && dexcomLogin.shareLogin);
    setText('dexcomSettingsStatus',
      `${control.reason} Dexcom sharing cannot be changed on this joined phone.`);
    return;
  }
  if (!dexcomLogin) {
    if (toggle) toggle.checked = false;
    setText('dexcomSettingsStatus', 'Connect Dexcom first, then switch this on.');
    return;
  }
  dexcomLogin = { ...dexcomLogin, shareLogin: Boolean(toggle && toggle.checked) };
  saveDexcomLogin(dexcomLogin);
  if (cloudState.enabled) scheduleCloudSync(500);
  renderDexcomSettings(
    dexcomLogin.shareLogin
      ? 'Family sync/shares will include the Dexcom login, encrypted. Anyone with the sync file/message and passphrase can sign in to that Dexcom account — only trusted family.'
      : 'Dexcom login sharing is off. It will be removed from family cloud sync on next sync.'
  );
}

/**
 * Family passphrase and parent PIN are not website credentials.
 * They use masked text inputs (discs via -webkit-text-security on
 * iPhone) with non-credential names and autocomplete off, so iOS
 * should not offer to save them as a website password. Browsers
 * without text-security support fall back to a real password field
 * for masking, still with autocomplete off.
 */
function prepareMaskedSecretInputs() {
  const supportsTextSecurity = Boolean(
    globalThis.CSS && typeof CSS.supports === 'function' &&
    CSS.supports('-webkit-text-security: disc')
  );
  document.querySelectorAll('.masked-secret').forEach((input) => {
    input.type = supportsTextSecurity ? 'text' : 'password';
    input.autocomplete = 'off';
    input.setAttribute('autocapitalize', 'none');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('data-lpignore', 'true');
    input.setAttribute('data-1p-ignore', 'true');
  });
  return supportsTextSecurity;
}

function setPassphraseVisible(visible) {
  prepareMaskedSecretInputs();
  for (const id of ['passphraseInput', 'passphraseConfirmInput']) {
    const input = $(id);
    if (!input) continue;
    input.classList.toggle('is-visible', visible);
    if (visible) input.type = 'text';
    else if (!globalThis.CSS || !CSS.supports('-webkit-text-security: disc')) {
      input.type = 'password';
    }
  }
  const button = $('passphraseVisibilityBtn');
  if (button) {
    button.setAttribute('aria-pressed', visible ? 'true' : 'false');
    button.textContent = visible ? 'Hide passphrase' : 'Show passphrase';
  }
}

/**
 * Ask for the family passphrase. It lives only in this dialog and
 * the caller's memory — never stored. `validate(passphrase)` may be
 * async and returns an error string to stay open (retry), or null
 * to accept. Resolves {action:'ok'|'skip'|'cancel', passphrase}.
 */
function promptPassphrase({ title, body, confirm = false, okLabel, skipLabel, validate }) {
  const dialog = $('passphraseDialog');
  if (!dialog || typeof dialog.showModal !== 'function') {
    return Promise.resolve({ action: 'cancel', passphrase: '' });
  }
  setText('passphraseTitle', title);
  setText('passphraseBody', body);
  setText('passphraseError', '');
  const input = $('passphraseInput');
  const confirmInput = $('passphraseConfirmInput');
  input.value = '';
  confirmInput.value = '';
  setPassphraseVisible(false);
  $('passphraseConfirmWrap').hidden = !confirm;
  $('passphraseOk').textContent = okLabel;
  const skip = $('passphraseSkip');
  skip.textContent = skipLabel;
  skip.hidden = !skipLabel;
  return new Promise((resolve) => {
    let settled = false;
    const done = (action, passphrase = '') => {
      if (settled) return;
      settled = true;
      input.value = '';
      confirmInput.value = '';
      setPassphraseVisible(false);
      $('passphraseOk').removeEventListener('click', onOk);
      skip.removeEventListener('click', onSkip);
      $('passphraseCancel').removeEventListener('click', onCancel);
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
      resolve({ action, passphrase });
    };
    const onOk = async () => {
      const passphrase = input.value;
      if (confirm && passphrase !== confirmInput.value) {
        setText('passphraseError', 'The two passphrases do not match — type the same one twice.');
        return;
      }
      const okBtn = $('passphraseOk');
      okBtn.disabled = true;
      try {
        const error = validate ? await validate(passphrase) : null;
        if (error) {
          setText('passphraseError', error);
          input.select();
          return;
        }
      } finally {
        okBtn.disabled = false;
      }
      done('ok', passphrase);
    };
    const onSkip = () => done('skip');
    const onCancel = (event) => {
      if (event) event.preventDefault();
      done('cancel');
    };
    $('passphraseOk').addEventListener('click', onOk);
    skip.addEventListener('click', onSkip);
    $('passphraseCancel').addEventListener('click', onCancel);
    dialog.addEventListener('cancel', onCancel);
    dialog.showModal();
    input.focus({ preventScroll: true });
  });
}

async function fetchDexcomGlucose() {
  if (dexcomBusy) return;
  if (!dexcomLogin) {
    switchTab('settings');
    jumpToSettingsSection('settings-dexcom');
    setText(
      'dexcomSettingsStatus',
      'Connect Dexcom here first, then use Get from Dexcom on the Calculator.'
    );
    $('dexcomAccount')?.focus({ preventScroll: true });
    return;
  }
  dexcomBusy = true;
  const btn = $('dexcomFetchBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Getting glucose…'; }
  try {
    const reading = await fetchLatestGlucose(dexcomLogin);
    noteDexcomSuccess();
    dexcomReading = reading;
    rememberDexcomReading(reading);
    storeFetchedReadings([reading]);
    // Get from Dexcom = take the glucose as-is. No comparison card
    // or log note is forced unless the person edits it manually.
    resetDexcomComparison();
    glucoseSource = 'dexcom';
    $('bgInput').value = reading.mmolText;
    resetDoseAdjustment();
    showFieldError('bgError', '');
    renderDexcomStatus();
    recalculate();
    renderDexcomSettingsKeepStatus();
    if (reading.stale) toast('Dexcom reading is over 15 minutes old — check before using', 'warn');
  } catch (error) {
    const prompt = noteDexcomFailure(error);
    renderDexcomStatus(prompt ||
      `${error && error.message ? error.message : 'Dexcom fetch failed.'} ` +
        'Your log is safe. Next tap: enter glucose manually above, or tap Get from Dexcom once more.'
    );
  } finally {
    dexcomBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = dexcomLogin ? 'Get from Dexcom' : 'Connect Dexcom in Settings'; }
  }
}

/* ------------------------------------------------------------- Data tab */

function persistGlucoseHistory() {
  const saved = saveGlucoseHistory(
    glucoseHistory.readings,
    glucoseHistory.lastFetch,
    undefined,
    Date.now(),
    { smbg: glucoseHistory.smbg, markers: glucoseHistory.markers }
  );
  glucoseHistory.readings = saved.readings;
  return saved;
}

function storeFetchedReadings(readings) {
  glucoseHistory.readings = mergeReadings(glucoseHistory.readings, readings);
  glucoseHistory.lastFetch = Date.now();
  persistGlucoseHistory();
}

function fmtDateTime(ts) {
  return new Date(ts).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
}
function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
function fmtDate(ts) {
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
const pctText = (v) => (v === null || v === undefined ? '—' : `${Math.round(v)}%`);

function latestStoredReading() {
  const rows = glucoseHistory.readings;
  return rows.length ? rows[rows.length - 1] : null;
}

function renderDataCurrent() {
  const node = $('dataCurrent');
  if (!node) return;
  const latest = latestStoredReading();
  if (!latest) {
    node.textContent = dexcomLogin
      ? 'No readings saved yet — tap Refresh from Dexcom.'
      : 'No Dexcom readings saved yet.';
    return;
  }
  const trend = dexcomReading &&
    Math.abs((dexcomReading.timestamp || 0) - latest.timestamp) < 6 * 60000
    ? ` · ${dexcomReading.trendLabel}`
    : '';
  const ageMs = Math.max(0, Date.now() - latest.timestamp);
  const age = ageMs < 60000 ? 'just now' : `${Math.round(ageMs / 60000)} min ago`;
  node.textContent = `${latest.mmol.toFixed(1)} mmol/L${trend} · ${fmtTime(latest.timestamp)} (${age})`;
  node.classList.toggle('data-stale-wrap', ageMs > 15 * 60000);
}

function chartWindow() {
  const now = Date.now();
  const latest = latestStoredReading();
  // If the newest reading is old (e.g. just imported), end the chart
  // at that reading so the data is visible instead of an empty day.
  const end = latest && now - latest.timestamp > dataChartHours * 3600000
    ? latest.timestamp + 5 * 60000
    : now;
  return { start: end - dataChartHours * 3600000, end };
}


function attachChartScrub(container, { rows, gaps, markers, geo, start, end }) {
  const readout = $('dataChartReadout');
  const svg = container.querySelector('svg');
  const group = container.querySelector('.chart-scrub');
  if (!svg || !group || !readout) return;
  const line = group.querySelector('line');
  const dot = group.querySelector('.chart-scrub-dot');
  const show = (clientX) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const x = Math.min(geo.width - geo.pad.right, Math.max(geo.pad.left,
      ((clientX - rect.left) / rect.width) * geo.width));
    const time = start + ((x - geo.pad.left) / (geo.width - geo.pad.left - geo.pad.right)) * (end - start);
    const gap = gaps.find((g) => time >= g.from && time <= g.to);
    let nearest = rows[0];
    for (const row of rows) if (Math.abs(row.timestamp - time) < Math.abs(nearest.timestamp - time)) nearest = row;
    const idx = rows.indexOf(nearest);
    const before = rows[Math.max(0, idx - 1)];
    const after = rows[Math.min(rows.length - 1, idx + 1)];
    const mins = Math.max(1, (after.timestamp - before.timestamp) / 60000);
    const rate = (after.mmol - before.mmol) / mins;
    const trend = rate > 0.08 ? 'rising fast ↑↑' : rate > 0.03 ? 'rising ↑' :
      rate < -0.08 ? 'falling fast ↓↓' : rate < -0.03 ? 'falling ↓' : 'steady →';
    const nearby = markers.filter((m) => Math.abs(m.timestamp - nearest.timestamp) <= 30 * 60000)
      .map((m) => `${fmtTime(m.timestamp)}${m.units ? ` ${m.units} U insulin` : ''}${m.carbs ? ` ${m.carbs} g carbs` : ''}`);
    // Bar and dot follow the finger/mouse smoothly (like Insights),
    // interpolating between readings; readout still names the nearest
    // real reading, and gaps are never filled with a fake value.
    let scrubMmol = nearest.mmol;
    if (!gap && rows.length > 1) {
      let a = rows[0], b = rows[rows.length - 1];
      for (let i = 1; i < rows.length; i += 1) {
        if (time <= rows[i].timestamp) { a = rows[i - 1]; b = rows[i]; break; }
      }
      const span = b.timestamp - a.timestamp;
      if (span > 0 && span <= 20 * 60000) {
        scrubMmol = a.mmol + (b.mmol - a.mmol) * ((time - a.timestamp) / span);
      }
    }
    group.removeAttribute('hidden');
    group.style.display = 'block';
    group.style.visibility = 'visible';
    line.setAttribute('x1', x);
    line.setAttribute('x2', x);
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', geo.yForMmol(scrubMmol));
    const halo = group.querySelector('.chart-scrub-halo');
    if (halo) { halo.setAttribute('cx', x); halo.setAttribute('cy', geo.yForMmol(scrubMmol)); }
    const main = gap
      ? `${fmtTime(time)} · No Dexcom data (${fmtTime(gap.from)}–${fmtTime(gap.to)}, ${gap.minutes} min). Nearest reading ${fmtTime(nearest.timestamp)} · ${nearest.mmol.toFixed(1)} mmol/L · ${trend}.`
      : `${fmtTime(nearest.timestamp)} · ${nearest.mmol.toFixed(1)} mmol/L · ${trend}`;
    const detail = nearby.length ? `Nearby: ${nearby.join('; ')}` : 'No insulin or carbs within 30 min.';
    readout.replaceChildren(
      el('span', { className: 'chart-scrub-main', textContent: main }),
      el('span', { className: 'chart-scrub-detail', textContent: detail })
    );
  };
  svg.addEventListener('pointerdown', (e) => { svg.setPointerCapture?.(e.pointerId); show(e.clientX); });
  svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) show(e.clientX); });
}

function attachGenericScrub(container, readoutId, { width, left, right, top, bottom, onFraction, indicator = true }) {
  const readout = $(readoutId); const svg = container?.querySelector('svg');
  if (!readout || !svg) return;
  const ns = 'http://www.w3.org/2000/svg';
  const group = document.createElementNS(ns, 'g'); group.setAttribute('class','chart-scrub'); group.hidden = true;
  const line = document.createElementNS(ns, 'line'); line.setAttribute('class','chart-scrub-line');
  line.setAttribute('y1', top); line.setAttribute('y2', bottom);
  const halo = document.createElementNS(ns, 'circle'); halo.setAttribute('class','chart-scrub-halo'); halo.setAttribute('r','13');
  const dot = document.createElementNS(ns, 'circle'); dot.setAttribute('class','chart-scrub-dot'); dot.setAttribute('r','7');
  if (indicator) { group.append(line, halo, dot); svg.append(group); }
  const show = (clientX) => {
    const rect = svg.getBoundingClientRect(); if (!rect.width) return;
    const x = Math.min(width-right, Math.max(left, ((clientX-rect.left)/rect.width)*width));
    const fraction = (x-left)/(width-left-right);
    const result = onFraction(fraction); if (!result) return;
    group.hidden = false;
    const sx = result.x ?? x; line.setAttribute('x1',sx); line.setAttribute('x2',sx);
    dot.setAttribute('cx',sx); dot.setAttribute('cy',result.y ?? top+10); halo.setAttribute('cx',sx); halo.setAttribute('cy',result.y ?? top+10);
    readout.textContent = result.text;
  };
  svg.addEventListener('pointerdown', e=>{svg.setPointerCapture?.(e.pointerId);show(e.clientX);});
  svg.addEventListener('pointermove', e=>{if(e.pointerType==='mouse'||e.buttons)show(e.clientX);});
}

function renderDataChart() {
  const container = $('dataChart');
  if (!container) return;
  const { start, end } = chartWindow();
  const rows = readingsInWindow(glucoseHistory.readings, start, end);
  if (!rows.length) {
    container.innerHTML = '<p class="data-empty">No readings in this window yet.<br>Refresh from Dexcom, or import a Glooko export below.</p>';
    $('dataMarkers').replaceChildren();
    return;
  }
  const geo = chartGeometry(rows, { start, end, width: 640, height: 300 });
  const parts = [];
  parts.push(`<svg viewBox="0 0 ${geo.width} ${geo.height}" aria-hidden="true">`);
  parts.push(`<rect class="chart-band" x="${geo.pad.left}" y="${geo.targetBand.top}" width="${geo.width - geo.pad.left - geo.pad.right}" height="${Math.max(0, geo.targetBand.bottom - geo.targetBand.top)}"></rect>`);
  for (const tick of geo.yTicks) {
    parts.push(`<line class="chart-grid" x1="${geo.pad.left}" x2="${geo.width - geo.pad.right}" y1="${tick.y}" y2="${tick.y}"></line>`);
    parts.push(`<text class="chart-axis" x="${geo.pad.left - 5}" y="${tick.y + 4}" text-anchor="end">${tick.value}</text>`);
  }
  parts.push(`<line class="chart-hypo" x1="${geo.pad.left}" x2="${geo.width - geo.pad.right}" y1="${geo.hypoY}" y2="${geo.hypoY}"></line>`);
  // No-data gaps: shaded and labelled, never joined with fake readings.
  const gaps = glucoseGaps(rows);
  for (const gap of gaps) {
    const gx = geo.xForTime(gap.from);
    const gw = Math.max(2, geo.xForTime(gap.to) - gx);
    parts.push(`<rect class="chart-gap" x="${gx.toFixed(1)}" y="${geo.pad.top}" width="${gw.toFixed(1)}" height="${geo.height - geo.pad.top - geo.pad.bottom}"><title>No Dexcom data ${fmtTime(gap.from)}–${fmtTime(gap.to)} (${gap.minutes} min)</title></rect>`);
    if (gw > 64) {
      parts.push(`<text class="chart-gap-label" x="${(gx + gw / 2).toFixed(1)}" y="${geo.pad.top + 16}" text-anchor="middle">No data</text>`);
    }
  }
  // Time labels: 5 evenly spaced.
  for (let i = 0; i <= 4; i += 1) {
    const t = start + ((end - start) * i) / 4;
    const anchor = i === 0 ? 'start' : i === 4 ? 'end' : 'middle';
    parts.push(`<text class="chart-axis" x="${geo.xForTime(t)}" y="${geo.height - 6}" text-anchor="${anchor}">${fmtTime(t)}</text>`);
  }
  // Line segments split by range so colour follows the reading.
  for (const segment of geo.segments) {
    for (let i = 1; i < segment.length; i += 1) {
      const a = segment[i - 1];
      const b = segment[i];
      parts.push(`<line class="chart-line chart-line-${b.range}" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"></line>`);
    }
    if (segment.length === 1) {
      const p = segment[0];
      parts.push(`<circle class="chart-dot-${p.range}" cx="${p.x}" cy="${p.y}" r="3.5"></circle>`);
    }
  }
  const last = geo.segments[geo.segments.length - 1];
  if (last && last.length) {
    const p = last[last.length - 1];
    parts.push(`<circle class="chart-dot-${p.range}" cx="${p.x}" cy="${p.y}" r="4.5"></circle>`);
  }
  // Insulin (diamond, top) and carbs (circle, bottom) markers.
  const markers = [
    ...markersInWindow(state.history, start, end).map((m) => ({ ...m, imported: false })),
    ...glucoseHistory.markers
      .filter((m) => m.timestamp >= start && m.timestamp <= end)
      .map((m) => ({ ...m, imported: true }))
  ].sort((a, b) => a.timestamp - b.timestamp);
  for (const marker of markers) {
    const x = geo.xForTime(marker.timestamp);
    const cls = marker.imported ? ' chart-marker-imported' : '';
    const label = `${fmtTime(marker.timestamp)}${marker.units ? ` · ${marker.units} U insulin` : ''}${marker.carbs ? ` · ${marker.carbs} g carbs` : ''}${marker.imported ? ' (imported)' : ''}`;
    if (marker.units > 0) {
      const y = geo.pad.top + 8;
      parts.push(`<path class="chart-marker-dose${cls}" d="M ${x} ${y - 6} L ${x + 6} ${y} L ${x} ${y + 6} L ${x - 6} ${y} Z"><title>${label}</title></path>`);
    }
    if (marker.carbs > 0) {
      const y = geo.height - geo.pad.bottom - 8;
      parts.push(`<circle class="chart-marker-carbs${cls}" cx="${x}" cy="${y}" r="5"><title>${label}</title></circle>`);
    }
  }
  parts.push('<g class="chart-scrub" style="display:none"><line class="chart-scrub-line" stroke="#0b2e2a" stroke-width="3" y1="' + geo.pad.top + '" y2="' + (geo.height - geo.pad.bottom) + '"></line><circle class="chart-scrub-halo" fill="#19e3a2" opacity="0.35" r="14"></circle><circle class="chart-scrub-dot" fill="#19e3a2" stroke="#ffffff" stroke-width="3" r="8"></circle></g>');
  parts.push('</svg>');
  container.innerHTML = parts.join('');
  attachChartScrub(container, { rows, gaps, markers, geo, start, end });
  container.setAttribute(
    'aria-label',
    `Glucose chart, last ${dataChartHours} hours, ${rows.length} readings, ` +
    `latest ${rows[rows.length - 1].mmol.toFixed(1)} mmol/L` +
    (gaps.length ? `, ${gaps.length} no-data gap${gaps.length === 1 ? '' : 's'} shown shaded` : '')
  );
  // Marker list under the chart (tap targets on SVG are tiny).
  const listNode = $('dataMarkers');
  if (!markers.length) {
    const gapNote = gaps.length
      ? el('p', { className: 'share-note data-gap-note', textContent:
          'No Dexcom data: ' + gaps.map((g) => `${fmtTime(g.from)}–${fmtTime(g.to)} (${g.minutes} min)`).join(', ') +
          '. Gaps are left empty, never filled in, and sync with the family history.' })
      : null;
    listNode.replaceChildren(...(gapNote ? [gapNote] : []), el('p', {
      className: 'share-note',
      textContent: 'No insulin or carbs logged in this window.'
    }));
    return;
  }
  const gapList = gaps.length
    ? el('p', { className: 'share-note data-gap-note', textContent:
        'No Dexcom data: ' + gaps.map((g) => `${fmtTime(g.from)}–${fmtTime(g.to)} (${g.minutes} min)`).join(', ') +
        '. Gaps are left empty, never filled in, and sync with the family history.' })
    : null;
  const shown = markers.slice(-30);
  const list = el('ul', { className: 'data-marker-list' });
  for (const marker of shown) {
    const bits = [fmtDateTime(marker.timestamp)];
    if (marker.units > 0) bits.push(`${marker.units} U insulin`);
    if (marker.carbs > 0) bits.push(`${marker.carbs} g carbs`);
    if (marker.window) bits.push(marker.window);
    if (marker.imported) bits.push('imported');
    list.append(el('li', { textContent: bits.join(' · ') }));
  }
  listNode.replaceChildren(...(gapList ? [gapList, list] : [list]));
  if (markers.length > shown.length) {
    listNode.append(el('p', {
      className: 'share-note',
      textContent: `Showing the latest ${shown.length} of ${markers.length} markers in this window.`
    }));
  }
}

function statCard(label, value, sub = '', extraClass = '') {
  return el('div', { className: `data-stat ${extraClass}`.trim() }, [
    el('div', { className: 'data-stat-label', textContent: label }),
    el('div', { className: 'data-stat-value', textContent: value }),
    ...(sub ? [el('div', { className: 'data-stat-sub', textContent: sub })] : [])
  ]);
}

function renderDataStats() {
  const grid = $('dataStats');
  const coverage = $('dataStatsCoverage');
  const insights = $('dataInsights');
  if (!grid || !coverage || !insights) return;
  const now = Date.now();
  const start = now - dataStatsDays * 24 * 3600000;
  const rows = readingsInWindow(glucoseHistory.readings, start, now);
  const stats = glucoseStats(rows, { start, end: now });
  grid.replaceChildren();
  insights.replaceChildren();
  const enoughStats = Boolean(stats && stats.count >= 12);
  for (const id of ['dataStatsControls', 'dataStatsHelp', 'dataStatsNote']) {
    const node = $(id);
    if (node) node.hidden = !enoughStats;
  }
  if (!enoughStats) {
    coverage.textContent = stats
      ? `Only ${stats.count} reading${stats.count === 1 ? '' : 's'} in this period — not enough for statistics yet. History builds as you use it, or import a Glooko export below.`
      : 'Not enough data yet — history builds as you use it, or import a Glooko export below to populate it straight away.';
    return;
  }
  const coveredDays = Math.max(0, (stats.lastAt - stats.firstAt) / 86400000);
  coverage.textContent =
    `${stats.count} readings · ${fmtDateTime(stats.firstAt)} to ${fmtDateTime(stats.lastAt)}` +
    (coveredDays < dataStatsDays - 0.5
      ? ` — covers about ${coveredDays < 1 ? 'part of a day' : `${coveredDays.toFixed(1)} days`} of the ${dataStatsDays === 1 ? '24 hours' : `${dataStatsDays} days`}.`
      : '.');
  const reliability = gmiReliability({
    days: Math.min(dataStatsDays, coveredDays + 1),
    activePercent: stats.activePercent
  });
  grid.append(
    statCard('Time in range', pctText(stats.inRangePercent), '3.9–10.0 mmol/L'),
    statCard('Below range', pctText(stats.belowPercent), `under 3.9 · very low ${pctText(stats.veryLowPercent)}`),
    statCard('Above range', pctText(stats.abovePercent), `over 10.0 · very high ${pctText(stats.veryHighPercent)}`),
    statCard('Average glucose', `${stats.meanMmol.toFixed(1)}`, 'mmol/L'),
    statCard(
      'Estimated long-term glucose (HbA1c/GMI)',
      `${Math.round(stats.gmiMmolMol)}`,
      `mmol/mol · ${stats.gmiPercent.toFixed(1)}% · ${reliability.level === 'good' ? 'good cover' : 'early estimate'}`,
      'data-gmi'
    ),
    statCard('How steady glucose is (CV)', pctText(stats.cvPercent), 'lower is steadier'),
    statCard('Sensor active', pctText(stats.activePercent), 'of the period'),
    statCard('Lowest', stats.lowestMmol.toFixed(1), 'mmol/L'),
    statCard('Highest', stats.highestMmol.toFixed(1), 'mmol/L')
  );
  const notes = [];
  notes.push(`Sensor cover ${pctText(stats.activePercent)}. ${reliability.text}`);
  const hypos = hypoEpisodes(rows);
  const hypoMinutes = hypos.reduce((sum, e) => sum + e.minutes, 0);
  notes.push(hypos.length
    ? `${hypos.length} hypo episode${hypos.length === 1 ? '' : 's'} below 3.9 mmol/L in this period, about ${hypoMinutes} minutes in total.`
    : 'No low-glucose episodes below 3.9 mmol/L in this period.');
  const overnight = overnightStats(rows);
  if (overnight && overnight.count >= 12) {
    notes.push(`Overnight (midnight–6am): average ${overnight.meanMmol.toFixed(1)} mmol/L, ${pctText(overnight.inRangePercent)} in range, ${pctText(overnight.belowPercent)} below.`);
  }
  const { best, worst, days } = bestWorstDays(rows);
  if (best && worst && days >= 2 && best.date.getTime() !== worst.date.getTime()) {
    notes.push(`Best day ${fmtDate(best.date)} at ${pctText(best.inRangePercent)} in range; hardest day ${fmtDate(worst.date)} at ${pctText(worst.inRangePercent)}.`);
  }
  const averages = logbookAverages(state.history, start, now);
  if (averages) {
    notes.push(`From your log: about ${averages.unitsPerDay.toFixed(1)} units of insulin and ${Math.round(averages.carbsPerDay)} g of carbs per day (${averages.entries} entries).`);
  }
  const list = el('ul', { className: 'data-insights' });
  for (const note of notes) list.append(el('li', { textContent: note }));
  insights.replaceChildren(list);
}

function glucoseHistoryNote() {
  return cloudState.enabled
    ? 'History is kept for 90 days and syncs with your family in the encrypted Google sync file. It is never in WhatsApp shares, backups or exports.'
    : 'History is kept on this phone for 90 days. With Google family sync on it also syncs, encrypted, to your family. It is never in WhatsApp shares, backups or exports.';
}
function renderDataTab() {
  const prompt = $('dataConnectPrompt');
  const main = $('dataMain');
  const hasData = glucoseHistory.readings.length > 0;
  // One tidy empty card with a labelled example and a next step;
  // placeholder charts, legends and statistics stay hidden until
  // there are readings to show.
  if (prompt) prompt.hidden = hasData;
  if (main) main.hidden = !hasData;
  const statsCard = $('dataStatsCard');
  if (statsCard) statsCard.hidden = !hasData;
  const example = $('dataExamplePreview');
  if (example && !hasData) example.innerHTML = exampleChartSvg('data');
  const connectBtn = $('dataConnectBtn');
  if (connectBtn) connectBtn.hidden = Boolean(dexcomLogin);
  const emptyRefresh = $('dataEmptyRefreshBtn');
  if (emptyRefresh) emptyRefresh.hidden = !dexcomLogin;
  const emptyText = $('dataEmptyText');
  if (emptyText) {
    emptyText.textContent = dexcomLogin
      ? 'No glucose readings saved yet. Refresh from Dexcom, or import a Glooko export below. The chart below is an example only. ' + glucoseHistoryNote()
      : 'No glucose readings yet. Connect Dexcom in Settings to see your glucose chart and statistics here, or import a Glooko export below. The chart below is an example only. ' + glucoseHistoryNote() + ' History builds up as you use it.';
  }
  renderDataCurrent();
  if (hasData) {
    renderDataChart();
    renderDataStats();
  }
  const status = $('dataStatus');
  if (status && !status.textContent && glucoseHistory.lastFetch) {
    status.textContent = `Last refreshed ${fmtDateTime(glucoseHistory.lastFetch)}. ${glucoseHistoryNote()}`;
  }
}

async function refreshDataTab(tab = 'data') {
  if (dexcomBusy) return;
  if (!dexcomLogin) {
    renderDataTab();
    return;
  }
  if (Date.now() < dexcomAuthBackoffUntil) return;
  dexcomBusy = true;
  const btn = $('dataRefreshBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Refreshing…'; }
  setText('dataStatus', 'Fetching the last 24 hours from Dexcom Share…');
  try {
    const fetched = await fetchGlucoseHistory(dexcomLogin);
    lastDexcomHistoryFetchAt = Date.now();
    noteDexcomSuccess();
    dexcomReading = fetched[fetched.length - 1];
    rememberDexcomReading(dexcomReading);
    storeFetchedReadings(fetched);
    if (glucoseSource === 'manual') {
      clearDexcomBadge();
      scheduleDexcomComparison(0);
    } else {
      renderDexcomStatus();
    }
    if (tab === 'insights' && currentTab === 'insights') renderInsightsTab();
    else renderDataTab();
    setText(
      'dataStatus',
      `Updated ${fmtTime(Date.now())} — ${fetched.length} readings from the last 24 hours. ${glucoseHistoryNote()}`
    );
  } catch (error) {
    const prompt = noteDexcomFailure(error);
    setText(
      'dataStatus',
      prompt || `${error && error.message ? error.message : 'Dexcom refresh failed.'} ` +
        'Saved readings on this phone are unchanged. Next tap: Refresh from Dexcom once more, or carry on — manual entry still works.'
    );
    if (tab === 'insights' && currentTab === 'insights') renderInsightsTab();
    else { renderDataCurrent(); renderDataChart(); renderDataStats(); }
  } finally {
    dexcomBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Refresh from Dexcom'; }
  }
}

// Opening Data or Insights refreshes Dexcom history (last 24 hours),
// then re-renders that tab. A 60-second guard stops rapid tab flips
// hammering Dexcom logins; readings only arrive about every 5 minutes.
// Tracked separately from glucoseHistory.lastFetch, which the
// latest-only pull on app open also updates.
function maybeAutoRefreshData(tab = 'data') {
  if (!dexcomLogin || dexcomBusy) return;
  if (Date.now() - lastDexcomHistoryFetchAt > 60 * 1000) refreshDataTab(tab);
}

/* ------------------------------------------------- Glooko import UI */

function renderGlookoPreview(preview) {
  const node = $('glookoImportPreview');
  if (!node) return;
  node.replaceChildren();
  if (!preview) return;
  const box = el('div', { className: 'data-import-preview' });
  box.append(el('strong', { textContent: 'Import preview — nothing merged yet' }));
  const list = el('ul');
  const fileSummary = preview.files
    .filter((f) => f.count > 0)
    .map((f) => `${f.name.split(/[\\/]/).pop()} (${f.count})`)
    .join(', ');
  list.append(el('li', { textContent: `Files with data: ${fileSummary || 'none'}` }));
  if (preview.firstAt) {
    list.append(el('li', {
      textContent: `Date range: ${fmtDateTime(preview.firstAt)} to ${fmtDateTime(preview.lastAt)}`
    }));
  }
  list.append(el('li', {
    textContent: `Sensor readings: ${preview.readingsNew} new, ${preview.readingsDuplicate} already saved (duplicates skipped)`
  }));
  if (preview.smbgTotal) {
    list.append(el('li', {
      textContent: `Finger-prick readings: ${preview.smbgNew} new — kept separate from sensor statistics`
    }));
  }
  if (preview.markersTotal) {
    list.append(el('li', {
      textContent: `Insulin/carbs markers: ${preview.markersNew} new — chart symbols only, never added to your dose log`
    }));
  }
  list.append(el('li', {
    textContent: `Units detected: ${preview.units.length ? preview.units.join(', ') : 'none'}. ${preview.timezoneNote}`
  }));
  if (preview.outsideCap) {
    list.append(el('li', {
      textContent: `${preview.outsideCap} older item${preview.outsideCap === 1 ? '' : 's'} fall outside the ${preview.retentionDays}-day history kept on this phone and will not be imported.`
    }));
  }
  box.append(list);
  const confirm = el('button', {
    type: 'button', className: 'btn-primary', textContent: 'Import these readings'
  });
  confirm.addEventListener('click', confirmGlookoImport);
  const cancel = el('button', {
    type: 'button', className: 'btn-secondary', textContent: 'Cancel'
  });
  cancel.addEventListener('click', () => {
    pendingGlookoImport = null;
    renderGlookoPreview(null);
    setText('glookoImportStatus', 'Import cancelled — nothing was merged.');
  });
  box.append(confirm, cancel);
  node.append(box);
}

function confirmGlookoImport() {
  if (!pendingGlookoImport) return;
  const merged = applyGlookoImport(glucoseHistory, pendingGlookoImport.parsed);
  glucoseHistory = { ...glucoseHistory, ...merged };
  const saved = persistGlucoseHistory();
  pendingGlookoImport = null;
  renderGlookoPreview(null);
  renderDataTab();
  setText(
    'glookoImportStatus',
    saved.ok
      ? 'Glooko data imported — chart and statistics now include it. ' + glucoseHistoryNote()
      : 'Imported for this session, but this phone could not save the full history because storage is full. Your dose log is safe. Next tap: export a backup in Settings, then free some space on this phone.'
  );
  toast('Glooko data imported');
}

async function handleGlookoFiles(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;
  setText('glookoImportStatus', 'Reading the export…');
  try {
    const csvFiles = [];
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) {
        csvFiles.push(...await readZipCsvFiles(await file.arrayBuffer()));
      } else {
        csvFiles.push({ name: file.name, text: await file.text() });
      }
    }
    const parsed = parseGlookoFiles(csvFiles);
    if (!parsed.readings.length && !parsed.smbg.length && !parsed.markers.length) {
      throw new Error(
        'No glucose readings were found in that export. Check it is the Glooko CSV export zip (or its CSV files), with a date range that contains data.'
      );
    }
    pendingGlookoImport = { parsed };
    renderGlookoPreview(glookoImportPreview(parsed, glucoseHistory));
    setText('glookoImportStatus', 'Check the preview, then confirm the import.');
  } catch (error) {
    pendingGlookoImport = null;
    renderGlookoPreview(null);
    setText(
      'glookoImportStatus',
      `${error && error.message ? error.message : 'That import could not be read.'} ` +
        'Nothing was imported and your saved data on this phone is safe. ' +
        'Next tap: Import Glooko export, and choose the zip from Glooko Export to CSV.'
    );
    toast('Glooko import did not work — nothing was imported. See the Data tab for the next step.', 'error');
  }
}

function bindDataTab() {
  $('dataRefreshBtn')?.addEventListener('click', () => refreshDataTab('data'));
  $('dataEmptyRefreshBtn')?.addEventListener('click', () => refreshDataTab('data'));
  $('dataConnectBtn')?.addEventListener('click', () => {
    switchTab('settings');
    jumpToSettingsSection('settings-dexcom');
    $('dexcomAccount')?.focus({ preventScroll: true });
  });
  document.querySelectorAll('[data-data-hours]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dataChartHours = Number(btn.dataset.dataHours) || 24;
      document.querySelectorAll('[data-data-hours]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b === btn)));
      renderDataChart();
    });
  });
  document.querySelectorAll('[data-stats-days]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dataStatsDays = Number(btn.dataset.statsDays) || 1;
      document.querySelectorAll('[data-stats-days]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b === btn)));
      renderDataStats();
    });
  });
  $('glookoImportBtn')?.addEventListener('click', () => $('glookoImportFile')?.click());
  $('glookoImportFile')?.addEventListener('change', (e) => {
    const files = e.target.files;
    e.target.value = '';
    handleGlookoFiles(files);
  });
}


/* ------------------------------------------------ Glucose Insights tab */

function insightsWindow() {
  const latest = latestStoredReading();
  const now = Date.now();
  // Historical imports may end days ago; anchor to the newest
  // reading then so the period shows data instead of emptiness.
  const end = latest && now - latest.timestamp > 24 * 3600000
    ? latest.timestamp + 5 * 60000
    : now;
  return { start: end - insightsDays * 24 * 3600000, end };
}

function hourLabel(hour) {
  if (hour === 0) return 'midnight';
  if (hour === 12) return 'midday';
  return hour < 12 ? `${hour}am` : `${hour - 12}pm`;
}

function insightsChartFrame(width, height, yMax) {
  const pad = { left: 34, right: 10, top: 12, bottom: 24 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const yMin = 2;
  const xForMinute = (minute) => pad.left + (minute / (24 * 60)) * plotW;
  const yForMmol = (mmol) =>
    pad.top + plotH - ((Math.min(yMax, Math.max(yMin, mmol)) - yMin) / (yMax - yMin)) * plotH;
  const parts = [`<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">`];
  parts.push(`<rect class="chart-band" x="${pad.left}" y="${yForMmol(10)}" width="${plotW}" height="${Math.max(0, yForMmol(3.9) - yForMmol(10))}"></rect>`);
  for (let v = 4; v <= yMax; v += 2) {
    parts.push(`<line class="chart-grid" x1="${pad.left}" x2="${width - pad.right}" y1="${yForMmol(v)}" y2="${yForMmol(v)}"></line>`);
    parts.push(`<text class="chart-axis" x="${pad.left - 5}" y="${yForMmol(v) + 4}" text-anchor="end">${v}</text>`);
  }
  parts.push(`<line class="chart-hypo" x1="${pad.left}" x2="${width - pad.right}" y1="${yForMmol(3.9)}" y2="${yForMmol(3.9)}"></line>`);
  for (const hour of [0, 6, 12, 18, 24]) {
    const anchor = hour === 0 ? 'start' : hour === 24 ? 'end' : 'middle';
    parts.push(`<text class="chart-axis" x="${xForMinute(hour * 60)}" y="${height - 6}" text-anchor="${anchor}">${hour === 24 ? 'midnight' : hourLabel(hour)}</text>`);
  }
  return { pad, plotW, plotH, xForMinute, yForMmol, parts };
}

function bandPath(bins, keyLow, keyHigh, frame) {
  // One path per run of bins that have data; gaps stay gaps.
  const paths = [];
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      const top = run.map((b) => `${frame.xForMinute(b.startMinute + 15).toFixed(1)},${frame.yForMmol(b[keyHigh]).toFixed(1)}`);
      const bottom = [...run].reverse().map((b) => `${frame.xForMinute(b.startMinute + 15).toFixed(1)},${frame.yForMmol(b[keyLow]).toFixed(1)}`);
      paths.push(`M ${top.join(' L ')} L ${bottom.join(' L ')} Z`);
    }
    run = [];
  };
  for (const bin of bins) {
    if (bin[keyLow] === null || bin[keyHigh] === null) flush();
    else run.push(bin);
  }
  flush();
  return paths;
}

function renderInsightsAgp(rows) {
  const container = $('insightsAgp');
  if (!container) return;
  const bins = agpProfile(rows);
  if (!bins.some((b) => b.median !== null)) {
    container.innerHTML = '<p class="data-empty">Not enough readings across the day yet for a daily profile. It builds as history grows, or import a Glooko export on the Data tab.</p>';
    return;
  }
  const maxP90 = Math.max(...bins.map((b) => b.p90 || 0));
  const yMax = Math.min(22, Math.max(14, Math.ceil(maxP90 + 1)));
  const frame = insightsChartFrame(640, 300, yMax);
  for (const d of bandPath(bins, 'p10', 'p90', frame)) {
    frame.parts.push(`<path class="agp-band-outer" d="${d}"></path>`);
  }
  for (const d of bandPath(bins, 'p25', 'p75', frame)) {
    frame.parts.push(`<path class="agp-band-inner" d="${d}"></path>`);
  }
  let run = [];
  const flushMedian = () => {
    if (run.length >= 2) {
      const points = run.map((b) => `${frame.xForMinute(b.startMinute + 15).toFixed(1)},${frame.yForMmol(b.median).toFixed(1)}`);
      frame.parts.push(`<polyline class="agp-median" points="${points.join(' ')}"></polyline>`);
    } else if (run.length === 1) {
      frame.parts.push(`<circle class="agp-median-dot" cx="${frame.xForMinute(run[0].startMinute + 15)}" cy="${frame.yForMmol(run[0].median)}" r="3.5"></circle>`);
    }
    run = [];
  };
  for (const bin of bins) {
    if (bin.median === null) flushMedian();
    else run.push(bin);
  }
  flushMedian();
  frame.parts.push('</svg>');
  container.innerHTML = frame.parts.join('');
  attachGenericScrub(container,'insightsAgpReadout',{width:640,left:frame.pad.left,right:frame.pad.right,top:frame.pad.top,bottom:300-frame.pad.bottom,
    onFraction:(f)=>{const minute=f*1440;let bin=bins[0];for(const b of bins)if(Math.abs(b.startMinute+15-minute)<Math.abs(bin.startMinute+15-minute))bin=b;
      const time=hourLabel(Math.floor(bin.startMinute/60))+':'+String(bin.startMinute%60).padStart(2,'0');
      return bin.median===null?{x:frame.xForMinute(bin.startMinute+15),y:frame.yForMmol(7),text:`${time} · Not enough readings at this time.`}
      :{x:frame.xForMinute(bin.startMinute+15),y:frame.yForMmol(bin.median),text:`${time} · Typical ${bin.median.toFixed(1)} mmol/L · Middle half ${bin.p25.toFixed(1)}–${bin.p75.toFixed(1)} · Most readings ${bin.p10.toFixed(1)}–${bin.p90.toFixed(1)} mmol/L.`};}});
}

function renderInsightsOverlay(rows) {
  const container = $('insightsOverlay');
  if (!container) return;
  const days = dailyOverlay(rows, { maxDays: 14 });
  if (!days.length) {
    container.innerHTML = '<p class="data-empty">No daily traces yet.</p>';
    return;
  }
  const yMax = 16;
  const frame = insightsChartFrame(640, 260, yMax);
  days.forEach((day, index) => {
    const latest = index === days.length - 1;
    for (const segment of day.segments) {
      if (segment.length < 2) continue;
      // Decimate to every other point; 14 days stays light.
      const points = segment
        .filter((_, i) => i % 2 === 0 || i === segment.length - 1)
        .map((p) => `${frame.xForMinute(p.minute).toFixed(1)},${frame.yForMmol(p.mmol).toFixed(1)}`);
      frame.parts.push(`<polyline class="${latest ? 'overlay-latest' : 'overlay-day'}" points="${points.join(' ')}"></polyline>`);
    }
  });
  frame.parts.push('</svg>');
  container.innerHTML = frame.parts.join('');
  attachGenericScrub(container,'insightsOverlayReadout',{width:640,left:frame.pad.left,right:frame.pad.right,top:frame.pad.top,bottom:260-frame.pad.bottom,
    onFraction:(f)=>{const minute=f*1440;const vals=[];let latest=null;
      days.forEach((day,i)=>{let best=null;for(const seg of day.segments)for(const pt of seg)if(!best||Math.abs(pt.minute-minute)<Math.abs(best.minute-minute))best=pt;
        if(best&&Math.abs(best.minute-minute)<=30){vals.push(best.mmol);if(i===days.length-1)latest=best;}});
      const time=hourLabel(Math.floor(minute/60))+':'+String(Math.floor(minute%60)).padStart(2,'0');
      if(!vals.length)return{x:frame.xForMinute(minute),y:frame.yForMmol(7),text:`${time} · No readings near this time.`};
      return{x:frame.xForMinute(minute),y:frame.yForMmol(latest?latest.mmol:vals[0]),
        text:`${time} · Latest day ${latest?latest.mmol.toFixed(1)+' mmol/L':'no reading'} · Across ${vals.length} days ${Math.min(...vals).toFixed(1)}–${Math.max(...vals).toFixed(1)} mmol/L.`};}});
  container.setAttribute('aria-label',
    `Daily overlay chart, ${days.length} days, latest day ${fmtDate(days[days.length - 1].date)} highlighted`);
}

function renderInsightsDayBars(rows) {
  const container = $('insightsDayBars');
  if (!container) return;
  const bars = dayBars(rows, { maxDays: 14 });
  if (!bars.length) {
    container.innerHTML = '<p class="data-empty">No days with readings yet.</p>';
    return;
  }
  const width = 640;
  const height = 220;
  const pad = { left: 34, right: 10, top: 12, bottom: 28 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const slot = plotW / bars.length;
  const barW = Math.max(8, slot * 0.68);
  const parts = [`<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">`];
  for (const pct of [0, 50, 100]) {
    const y = pad.top + plotH - (pct / 100) * plotH;
    parts.push(`<line class="chart-grid" x1="${pad.left}" x2="${width - pad.right}" y1="${y}" y2="${y}"></line>`);
    parts.push(`<text class="chart-axis" x="${pad.left - 5}" y="${y + 4}" text-anchor="end">${pct}%</text>`);
  }
  bars.forEach((day, i) => {
    const x = pad.left + i * slot + (slot - barW) / 2;
    const label = `${fmtDate(day.date)}: ${pctText(day.inRangePercent)} in range, ${pctText(day.belowPercent)} below, ${pctText(day.abovePercent)} above (${day.count} readings)`;
    let y = pad.top + plotH;
    const segments = [
      ['daybar-below', day.belowPercent],
      ['daybar-in', day.inRangePercent],
      ['daybar-above', day.abovePercent]
    ];
    for (const [cls, pct] of segments) {
      const h = (pct / 100) * plotH;
      if (h <= 0) continue;
      y -= h;
      parts.push(`<rect class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}"><title>${label}</title></rect>`);
    }
    if (bars.length <= 14 && (i % 2 === 0 || bars.length <= 7)) {
      parts.push(`<text class="chart-axis" x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle">${day.date.getDate()}</text>`);
    }
  });
  parts.push('</svg>');
  container.innerHTML = parts.join('');
  attachGenericScrub(container,'insightsDayBarsReadout',{width,left:pad.left,right:pad.right,top:pad.top,bottom:height-pad.bottom,indicator:false,
    onFraction:(f)=>{const i=Math.min(bars.length-1,Math.max(0,Math.floor(f*bars.length)));const day=bars[i];
      return{x:pad.left+i*slot+slot/2,y:pad.top+plotH*(1-day.inRangePercent/100),
      text:`${fmtDate(day.date)} · ${pctText(day.inRangePercent)} in range · ${pctText(day.belowPercent)} below · ${pctText(day.abovePercent)} above · ${day.count} readings.`};}});
}

function heatClass(meanMmol) {
  if (meanMmol === null) return 'heat-none';
  if (meanMmol < 3.9) return 'heat-low';
  if (meanMmol <= 7) return 'heat-good';
  if (meanMmol <= 10) return 'heat-ok';
  if (meanMmol <= 13.9) return 'heat-high';
  return 'heat-very-high';
}

function renderInsightsHeatmap(rows) {
  const container = $('insightsHeatmap');
  if (!container) return;
  const heat = weekdayHourHeatmap(rows);
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const table = el('table', { className: 'insights-heatmap' });
  const head = el('tr');
  head.append(el('th', { textContent: '' }));
  for (let hour = 0; hour < 24; hour += 1) {
    head.append(el('th', { textContent: hour % 6 === 0 ? String(hour) : '' }));
  }
  table.append(head);
  heat.forEach((hours, weekday) => {
    const tr = el('tr');
    tr.append(el('th', { textContent: dayNames[weekday] }));
    for (const cell of hours) {
      const td = el('td', { className: heatClass(cell.meanMmol) });
      const heatText = cell.meanMmol === null
        ? `${dayNames[weekday]} ${hourLabel(cell.hour)}: not enough data (${cell.count} readings)`
        : `${dayNames[weekday]} ${hourLabel(cell.hour)}: average ${cell.meanMmol.toFixed(1)} mmol/L, ${pctText(cell.inRangePercent)} in range (${cell.count} readings)`;
      const showHeat=()=>{const r=$('insightsHeatmapReadout');if(r)r.textContent=heatText;};
      td.addEventListener('pointerdown',showHeat); td.addEventListener('pointerenter',showHeat);
      td.title = cell.meanMmol === null
        ? `${dayNames[weekday]} ${hourLabel(cell.hour)}: not enough data (${cell.count} readings)`
        : `${dayNames[weekday]} ${hourLabel(cell.hour)}: average ${cell.meanMmol.toFixed(1)} mmol/L, ${pctText(cell.inRangePercent)} in range (${cell.count} readings)`;
      tr.append(td);
    }
    table.append(tr);
  });
  const wrap = el('div', { className: 'heatmap-scrub-wrap' });
  wrap.append(table);
  container.replaceChildren(wrap);
  const moveHeat = (e) => {
    const td = e.target.closest?.('td'); if (!td) return;
    table.querySelectorAll('td.heat-selected').forEach((c) => c.classList.remove('heat-selected'));
    td.classList.add('heat-selected');
  };
  wrap.addEventListener('pointerdown', moveHeat);
  wrap.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) moveHeat(e); });
}

function insightsNoteList(notes) {
  const list = el('ul', { className: 'data-insights' });
  for (const note of notes) list.append(el('li', { textContent: note }));
  return list;
}

function renderInsightsTab() {
  const coverage = $('insightsCoverage');
  const headline = $('insightsHeadline');
  const patterns = $('insightsPatterns');
  if (!coverage || !headline || !patterns) return;
  const { start, end } = insightsWindow();
  const rows = readingsInWindow(glucoseHistory.readings, start, end);
  const stats = glucoseStats(rows, { start, end });
  headline.replaceChildren();
  patterns.replaceChildren();
  const empty = $('insightsEmpty');
  const detailCards = document.querySelectorAll('.insights-detail-card');
  if (!stats || stats.count < 72) {
    coverage.textContent = stats
      ? `Only ${stats.count} readings in the last ${insightsDays} days — patterns need more history. Refresh Dexcom on the Data tab, or import a Glooko export there to populate it straight away. The chart below is an example only.`
      : 'No readings in this period yet. Connect Dexcom or import a Glooko export on the Data tab. The chart below is an example only.';
    // One empty card with a labelled example; every placeholder
    // chart, legend and statistic card stays hidden until data.
    if (empty) {
      empty.hidden = false;
      const example = $('insightsExamplePreview');
      if (example) example.innerHTML = exampleChartSvg('insights');
    }
    detailCards.forEach((card) => { card.hidden = true; });
    return;
  }
  if (empty) empty.hidden = true;
  detailCards.forEach((card) => { card.hidden = false; });
  const coveredDays = Math.max(0, (stats.lastAt - stats.firstAt) / 86400000);
  coverage.textContent =
    `${stats.count} readings · ${fmtDateTime(stats.firstAt)} to ${fmtDateTime(stats.lastAt)} · ` +
    `sensor readings cover ${pctText(stats.activePercent)} of the ${insightsDays} days` +
    (coveredDays < insightsDays - 0.5
      ? ` (data covers about ${coveredDays < 1 ? 'part of a day' : `${coveredDays.toFixed(1)} days`}).`
      : '.');
  const reliability = gmiReliability({
    days: Math.min(insightsDays, coveredDays + 1),
    activePercent: stats.activePercent
  });
  headline.append(
    statCard('Time in range', pctText(stats.inRangePercent), '3.9–10.0 mmol/L'),
    statCard('Below range', pctText(stats.belowPercent), `under 3.9 · very low ${pctText(stats.veryLowPercent)}`),
    statCard('Above range', pctText(stats.abovePercent), `over 10.0 · very high ${pctText(stats.veryHighPercent)}`),
    statCard('Average glucose', stats.meanMmol.toFixed(1), 'mmol/L'),
    statCard('Estimated long-term glucose (HbA1c/GMI)', `${Math.round(stats.gmiMmolMol)}`,
      `mmol/mol · ${stats.gmiPercent.toFixed(1)}% · ${reliability.level === 'good' ? 'good cover' : 'early estimate'}`,
      'data-gmi'),
    statCard('How steady glucose is (CV)', pctText(stats.cvPercent), 'lower is steadier'),
    statCard('Sensor active', pctText(stats.activePercent), 'of the period'),
    statCard('Typical (median) glucose', stats.medianMmol.toFixed(1), 'mmol/L'),
    statCard('Lowest / highest', `${stats.lowestMmol.toFixed(1)} / ${stats.highestMmol.toFixed(1)}`, 'mmol/L')
  );

  // Evidence-backed pattern notes; each only when data supports it.
  const notes = [];
  const blocks = timeBlockStats(rows);
  const usableBlocks = blocks.filter((b) => b.stats && b.stats.count >= 72);
  if (usableBlocks.length >= 2) {
    const mostBelow = [...usableBlocks].sort((a, b) => b.stats.belowPercent - a.stats.belowPercent)[0];
    const mostAbove = [...usableBlocks].sort((a, b) => b.stats.abovePercent - a.stats.abovePercent)[0];
    if (mostBelow.stats.belowPercent >= 2) {
      notes.push(`Lows are most common ${mostBelow.label.toLowerCase()} (${mostBelow.detail}): ${pctText(mostBelow.stats.belowPercent)} of readings below 3.9 mmol/L (${mostBelow.stats.count} readings).`);
    }
    if (mostAbove.stats.abovePercent >= 10) {
      notes.push(`Highs are most common ${mostAbove.label.toLowerCase()} (${mostAbove.detail}): ${pctText(mostAbove.stats.abovePercent)} of readings above 10.0 mmol/L, average ${mostAbove.stats.meanMmol.toFixed(1)} mmol/L.`);
    }
    const steadiest = [...usableBlocks].sort((a, b) => b.stats.inRangePercent - a.stats.inRangePercent)[0];
    notes.push(`Steadiest time is ${steadiest.label.toLowerCase()} (${steadiest.detail}) at ${pctText(steadiest.stats.inRangePercent)} in range.`);
  }
  const hours = hourlyStats(rows).filter((h) => h.stats && h.stats.count >= 24);
  if (hours.length >= 12) {
    const hypoHour = [...hours].sort((a, b) => b.stats.belowPercent - a.stats.belowPercent)[0];
    const highHour = [...hours].sort((a, b) => b.stats.abovePercent - a.stats.abovePercent)[0];
    if (hypoHour.stats.belowPercent >= 5) {
      notes.push(`The most hypo-prone hour is ${hourLabel(hypoHour.hour)}–${hourLabel((hypoHour.hour + 1) % 24)} (${pctText(hypoHour.stats.belowPercent)} below range).`);
    }
    if (highHour.stats.abovePercent >= 25) {
      notes.push(`The most high-prone hour is ${hourLabel(highHour.hour)}–${hourLabel((highHour.hour + 1) % 24)} (${pctText(highHour.stats.abovePercent)} above range, average ${highHour.stats.meanMmol.toFixed(1)} mmol/L).`);
    }
  }
  const dawn = dawnRise(rows);
  if (dawn && Math.abs(dawn.rise) >= 0.5) {
    notes.push(`Early-morning change: average ${dawn.earlyMean.toFixed(1)} mmol/L around 3am rising to ${dawn.lateMean.toFixed(1)} around 7am — a rise of about ${dawn.rise.toFixed(1)} mmol/L across ${dawn.nights} nights (${dawn.nightsWithRise} of them rose by 1 mmol/L or more). This is the pattern sometimes called dawn phenomenon; mention it to your diabetes team if it is new or growing.`);
  }
  const split = weekdayWeekendStats(rows);
  if (split.weekday && split.weekend &&
      split.weekday.count >= 288 && split.weekend.count >= 288) {
    notes.push(`Weekdays average ${split.weekday.meanMmol.toFixed(1)} mmol/L (${pctText(split.weekday.inRangePercent)} in range); weekends average ${split.weekend.meanMmol.toFixed(1)} mmol/L (${pctText(split.weekend.inRangePercent)} in range).`);
  }
  const { best, worst, days } = bestWorstDays(rows);
  if (best && worst && days >= 3 && best.date.getTime() !== worst.date.getTime()) {
    notes.push(`Best day ${fmtDate(best.date)} at ${pctText(best.inRangePercent)} in range; hardest day ${fmtDate(worst.date)} at ${pctText(worst.inRangePercent)} (${days} days with enough data).`);
  }
  const logCarbs = logEventsInWindow(state.history, start, end);
  const importedCarbs = glucoseHistory.markers.filter(
    (m) => m.timestamp >= start && m.timestamp <= end);
  const logMealRise = postMealRise(rows, logCarbs);
  const mealRise = logMealRise || postMealRise(rows, importedCarbs);
  if (mealRise) {
    const source = logMealRise ? 'your log' : 'imported Glooko markers';
    notes.push(`After carbs (${source}, ${mealRise.meals} meals averaging ${Math.round(mealRise.meanCarbs)} g): glucose rose from about ${mealRise.meanBaselineMmol.toFixed(1)} to a peak of ${mealRise.meanPeakMmol.toFixed(1)} mmol/L within 3 hours — an observed rise of about ${mealRise.meanRise.toFixed(1)} mmol/L, peaking above 10.0 in ${pctText(mealRise.peakAbovePercent)} of meals.`);
  }
  if (!notes.length) {
    notes.push('No strong time-of-day pattern stands out in this period yet. Patterns sharpen as more history builds.');
  }
  patterns.replaceChildren(insightsNoteList(notes));

  renderInsightsAgp(rows);
  renderInsightsDayBars(rows);
  renderInsightsOverlay(rows);
  renderInsightsHeatmap(rows);

  // Time blocks table.
  const blocksNode = $('insightsBlocks');
  if (blocksNode) {
    const table = el('table', { className: 'insights-table insights-table--blocks' });
    const head = el('tr');
    for (const label of ['Time', 'Average', 'In range', 'Below', 'Above']) {
      head.append(el('th', { textContent: label }));
    }
    table.append(head);
    for (const block of blocks) {
      const tr = el('tr');
      tr.append(el('td', { className: 'insights-cell-label' }, [
        el('span', { className: 'insights-block-name', textContent: block.label }),
        el('span', { className: 'insights-block-detail', textContent: block.detail })
      ]));
      if (block.stats && block.stats.count >= 24) {
        tr.append(
          el('td', { textContent: block.stats.meanMmol.toFixed(1) }),
          el('td', { textContent: pctText(block.stats.inRangePercent) }),
          el('td', { textContent: pctText(block.stats.belowPercent) }),
          el('td', { textContent: pctText(block.stats.abovePercent) })
        );
      } else {
        const td = el('td', { textContent: 'Not enough data' });
        td.colSpan = 4;
        tr.append(td);
      }
      table.append(tr);
    }
    const note = el('p', {
      className: 'share-note',
      textContent: 'Average is mmol/L. In range is 3.9–10.0, below is under 3.9, above is over 10.0.'
    });
    blocksNode.replaceChildren(table, note);
  }

  // Low-glucose episodes.
  const hyposNode = $('insightsHypos');
  if (hyposNode) {
    const episodes = hypoEpisodeDetails(rows);
    if (!episodes.length) {
      hyposNode.replaceChildren(el('p', {
        className: 'share-note',
        textContent: `No low-glucose episodes below 3.9 mmol/L in the last ${insightsDays} days.`
      }));
    } else {
      const totalMinutes = episodes.reduce((sum, e) => sum + e.durationMinutes, 0);
      const veryLowCount = episodes.filter((e) => e.veryLow).length;
      const summary = el('p', {
        className: 'share-note',
        textContent: `${episodes.length} episode${episodes.length === 1 ? '' : 's'} in this period, about ${totalMinutes} minutes below 3.9 mmol/L in total${veryLowCount ? `, ${veryLowCount} reaching very low (under 3.0)` : ''}. Most recent first:`
      });
      const list = el('ul', { className: 'data-marker-list' });
      for (const episode of [...episodes].reverse().slice(0, 30)) {
        list.append(el('li', {
          textContent: `${fmtDateTime(episode.startAt)} · ${episode.durationMinutes} min · lowest ${episode.lowestMmol.toFixed(1)} mmol/L${episode.veryLow ? ' · very low' : ''}`
        }));
      }
      hyposNode.replaceChildren(summary, list);
      if (episodes.length > 30) {
        hyposNode.append(el('p', {
          className: 'share-note',
          textContent: `Showing the most recent 30 of ${episodes.length} episodes.`
        }));
      }
    }
  }

  // Weekly trend.
  const weeklyNode = $('insightsWeekly');
  if (weeklyNode) {
    const weeks = weeklyTrend(rows);
    if (weeks.length < 2) {
      weeklyNode.replaceChildren(el('p', {
        className: 'share-note',
        textContent: 'Weekly trend appears once there are at least two weeks with enough readings.'
      }));
    } else {
      const table = el('table', { className: 'insights-table insights-table--weekly' });
      const head = el('tr');
      for (const label of ['Week from', 'In range', 'Average', 'Est. HbA1c', 'Days']) {
        head.append(el('th', { textContent: label }));
      }
      table.append(head);
      for (const week of [...weeks].reverse()) {
        const tr = el('tr');
        tr.append(
          el('td', { className: 'insights-cell-label', textContent: fmtDate(week.weekStart) }),
          el('td', { textContent: pctText(week.stats.inRangePercent) }),
          el('td', { textContent: week.stats.meanMmol.toFixed(1) }),
          el('td', { textContent: String(Math.round(week.stats.gmiMmolMol)) }),
          el('td', { textContent: String(week.daysWithData) })
        );
        table.append(tr);
      }
      const note = el('p', {
        className: 'share-note',
        textContent: 'In is time in range (3.9–10.0 mmol/L), Average is average glucose in mmol/L, and Est. HbA1c is estimated long-term glucose in mmol/mol.'
      });
      weeklyNode.replaceChildren(table, note);
    }
  }

  // Insulin and carbs, sources kept separate and labelled.
  const icNode = $('insightsInsulinCarbs');
  if (icNode) {
    const icNotes = [];
    const logSummary = insulinCarbSummary(logCarbs, start, end);
    if (logSummary) {
      icNotes.push(`Your Pipsteady log: about ${logSummary.unitsPerDay.toFixed(1)} units of insulin per day (${logSummary.bolusesPerDay.toFixed(1)} doses) and ${Math.round(logSummary.carbsPerDay)} g of carbs per day across ${logSummary.entries} entries.`);
    }
    const importedSummary = insulinCarbSummary(importedCarbs, start, end);
    if (importedSummary) {
      icNotes.push(`Imported Glooko markers (separate from your dose log): about ${importedSummary.unitsPerDay.toFixed(1)} units per day (${importedSummary.bolusesPerDay.toFixed(1)} boluses) and ${Math.round(importedSummary.carbsPerDay)} g of carbs per day across ${importedSummary.entries} markers.`);
    }
    if (!icNotes.length) {
      icNotes.push('No insulin or carb entries in this period yet. Log doses in the Calculator, or import a Glooko export on the Data tab.');
    }
    renderRatioGuide(rows, logCarbs);
    icNotes.push('Pipsteady stores one combined units figure per dose, so no meal-versus-correction split is shown rather than guessing.');
    icNode.replaceChildren(insightsNoteList(icNotes));
  }
}

function renderRatioGuide(rows, logCarbs) {
  const node = $('insightsRatioGuide');
  if (!node) return;
  const guide = mealRatioGuidance(rows, logCarbs);
  if (!guide.length) {
    node.replaceChildren(el('p', { className: 'share-note',
      textContent: 'Not enough comparable meals yet. Log at least 5 meals in the same meal time, each with sensor readings before eating and about 2 hours after, and Pipsteady will show how that ratio is working. Always check with your diabetes team before changing any ratio.' }));
    return;
  }
  const wrap = el('div', { className: 'ratio-guide' });
  for (const g of guide) {
    const slot = (state.settings.slots || []).find((x) => x.name === g.label);
    const item = el('div', { className: `ratio-guide-item ratio-guide-item--${g.flag}` });
    item.append(
      el('p', { className: 'ratio-guide-head',
        textContent: `${g.label}${slot ? ` · 1 U per ${slot.icr} g` : ''} — ${g.verdict}` }),
      el('p', { className: 'share-note',
        textContent: `${g.meals} meals (${g.confidence}), average ${Math.round(g.meanCarbs)} g carbs. ` +
          `${g.meanBaselineMmol.toFixed(1)} before eating, peak ${g.meanPeakMmol.toFixed(1)} ` +
          `(rise of about ${g.meanRiseMmol.toFixed(1)}), ${g.meanTwoHourMmol.toFixed(1)} mmol/L at 2 hours. ` +
          `In range at 2 hours ${g.inRangeAtTwoHoursPercent}% of meals; high ${g.highAtTwoHoursPercent}%; ` +
          `low within 4 hours ${g.lowAfterPercent}%.` }),
      el('p', { className: 'ratio-guide-suggestion', textContent: g.suggestion })
    );
    wrap.append(item);
  }
  wrap.append(el('p', { className: 'share-note',
    textContent: 'These are observations from your own logs, not medical advice. Meal timing, carb counting, activity, illness and sensor lag can all look like a ratio problem. Always check with your diabetes team before changing any ratio.' }));
  node.replaceChildren(wrap);
}

function bindInsightsTab() {
  $('insightsEmptyBtn')?.addEventListener('click', () => switchTab('data'));
  document.querySelectorAll('[data-insights-days]').forEach((btn) => {
    btn.addEventListener('click', () => {
      insightsDays = Number(btn.dataset.insightsDays) || 14;
      document.querySelectorAll('[data-insights-days]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b === btn)));
      renderInsightsTab();
    });
  });
}


function clearCalculatorInputs() {
  for (const id of ['bgInput', 'carbsInput', 'actualDoseInput']) {
    const input = $(id);
    if (input) input.value = '';
  }
  clearDexcomBadge();
  resetDexcomComparison();
  resetDoseAdjustment();
  showFieldError('bgError', '');
  showFieldError('carbsError', '');
  showFieldError('doseError', '');
  recalculate();
  // Just clear: do not move focus back into glucose/carbs (that pops
  // the keyboard up). If one of the cleared fields still has focus,
  // blur it so the keyboard closes instead.
  if (['bgInput', 'carbsInput', 'actualDoseInput'].includes(document.activeElement?.id)) {
    document.activeElement.blur();
  }
}


/* v4.83.0 top-5: today/quick view, favourites, clinic report, +Log. */
function renderTodayCard() {
  const grid = $('todayGrid'); if (!grid) return;
  const t = todayStrip({ history: state.history, readings: glucoseHistory.readings,
    iob: iobBreakdown(state.history, state.settings).total });
  const time = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const tiles = [
    ['In range today', t.inRangePercent === null ? '—' : `${t.inRangePercent}%`, t.inRangePercent === null ? 'No readings' : 'of readings'],
    ['Hypos today', String(t.hyposToday), t.hyposToday === 1 ? 'episode' : 'episodes'],
    ['Last dose', t.lastDose ? `${Number(t.lastDose.units).toFixed(2).replace(/0$/, '')} U` : '—', t.lastDose ? `at ${time(t.lastDose.timestamp)}` : 'None yet'],
    ['Latest glucose', t.latestGlucose ? t.latestGlucose.mmol.toFixed(1) : '—', t.latestGlucose ? `mmol/L · ${time(t.latestGlucose.timestamp)}` : 'No reading']
  ];
  grid.replaceChildren(...tiles.map(([label, value, detail]) =>
    el('div', { className: 'today-tile' }, [
      el('div', { className: 'today-label', textContent: label }),
      el('div', { className: 'today-value', textContent: value }),
      el('div', { className: 'today-detail', textContent: detail })
    ])));
  setText('todayNote',
    `${t.dosesToday} dose${t.dosesToday === 1 ? '' : 's'} today · ${t.unitsToday.toFixed(2)} U · ${t.carbsToday} g carbs · ` +
    `${t.iob.toFixed(2)} U insulin on board` +
    (t.latestGlucose ? ` · latest reading ${time(t.latestGlucose.timestamp)}` : ' · connect Dexcom or log a reading to fill this in'));
  const fresh = freshness({ latestReadingAt: t.latestGlucose?.timestamp || null,
    lastSyncedAt: cloudState.lastSyncedAt, syncEnabled: cloudState.enabled, syncPending: cloudState.pending });
  const events = recentEvents(state.history);
  setText('familyFresh', fresh.reading.text);
  setText('familySyncFresh', fresh.sync.text);
  setText('familyEvents', `Last 24 hours: ${events.hypoTreatments24h} hypo treatment(s) · ${events.ketoneChecks24h} ketone check(s) · ${events.highReadings24h} high reading(s) logged`);
  const summary = $('carerSummary');
  if (summary && !summary.hidden) summary.textContent = carerSummary({ latestGlucose: t.latestGlucose, iob: t.iob, events, fresh });
}
function setCarbsFromMeal(carbs, label) {
  const input = $('carbsInput'); if (!input) return;
  input.value = String(Math.min(LIMITS.carbs.max, Math.max(0, Math.round(carbs))));
  resetDoseAdjustment(); recalculate();
  toast(`${label}: ${Math.round(carbs)} g carbs set — check before logging`);
}
function goLogDose() {
  switchTab('calc').then(() => {
    window.scrollTo(0, 0);
    $('bgInput')?.focus({ preventScroll: true });
  });
}
function bindTop5() {
  $('bigLogBtn')?.addEventListener('click', goLogDose);
  $('todayLogBtn')?.addEventListener('click', goLogDose);
  $('todayViewLogBtn')?.addEventListener('click', () => switchTab('log'));
  $('carerViewBtn')?.addEventListener('click', () => {
    const panel = $('carerSummary'); if (!panel) return;
    panel.hidden = !panel.hidden;
    $('carerViewBtn').setAttribute('aria-expanded', String(!panel.hidden));
    $('carerViewBtn').textContent = panel.hidden ? 'Show school / carer summary' : 'Hide school / carer summary';
    renderTodayCard();
  });
  $('clinicReportBtn')?.addEventListener('click', () => {
    const days = Number($('clinicReportDays')?.value || 14);
    setText('clinicReportText', clinicReport({ history: state.history,
      readings: glucoseHistory.readings, settings: state.settings, days }));
    const panel = $('clinicReportPanel'); if (panel) panel.hidden = false;
    panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  $('clinicCloseBtn')?.addEventListener('click', () => { $('clinicReportPanel').hidden = true; });
  $('clinicCopyBtn')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('clinicReportText')?.textContent || ''); toast('Clinic report copied'); }
    catch { toast('Copy did not work — use Print / save PDF instead', 'error'); }
  });
  $('clinicPrintBtn')?.addEventListener('click', () => {
    document.body.classList.add('printing-clinic');
    const done = () => { document.body.classList.remove('printing-clinic');
      window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print(); setTimeout(done, 1000);
  });
}

function renderQuickCarbs() {
  const row = $('quickCarbsRow');
  if (!row) return;
  row.replaceChildren();
  const repeat = repeatLastMeal(state.history);
  if (repeat) {
    const btn = el('button', { type: 'button', className: 'chip chip-repeat',
      textContent: `↩ Last meal (${repeat.carbs} g)` });
    btn.setAttribute('aria-label', `Repeat last meal, set carbs to ${repeat.carbs} grams`);
    btn.addEventListener('click', () => setCarbsFromMeal(repeat.carbs, 'Last meal'));
    row.append(btn);
  }
  for (const preset of state.quickCarbs.filter((q)=>!/hypo|juice|tabs|glucose tablets/i.test(q.label))) {
    const btn = el('button', { type: 'button', className: 'chip' });
    btn.textContent = `+ ${preset.label} (${preset.carbs} g)`;
    btn.setAttribute('aria-label', `Add ${preset.carbs} grams of carbs (${preset.label}) to carbs above`);
    btn.addEventListener('click', () => {
      gentleTapFeedback();
      const input = $('carbsInput');
      const current = num(input.value) ?? 0;
      input.value = String(Math.min(LIMITS.carbs.max, current + preset.carbs));
      resetDoseAdjustment();
      recalculate();
    });
    row.append(btn);
  }
  const clear = el('button', {
    type: 'button',
    className: 'chip chip-clear',
    textContent: 'Clear glucose + carbs'
  });
  clear.setAttribute('aria-label', 'Clear blood glucose, carbohydrates and any adjusted dose');
  clear.addEventListener('click', clearCalculatorInputs);
  row.append(clear);
}

function showFieldError(id, message) {
  setText(id, message || '');
  const input = $(
    id === 'bgError'
      ? 'bgInput'
      : id === 'carbsError'
        ? 'carbsInput'
        : id === 'ketoneError'
          ? 'ketoneInput'
          : id === 'ketonePromptError'
            ? 'ketonePromptInput'
            : 'actualDoseInput'
  );
  if (input) {
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

/**
 * Balance band dot (identity): scale 2–16 mmol/L, in-range band
 * 3.9–10.0, tick at the personal target. Empty state rests the dot
 * on the target. Purely visual — the banner wording carries meaning.
 */
let lastBalanceBg = null;
function renderBalanceBand(bg, cls) {
  const band = $('balanceBand');
  const dot = $('balanceBandDot');
  const tick = $('balanceBandTarget');
  if (!band || !dot) return;
  const pct = (v) => Math.min(100, Math.max(0, ((v - 2) / 14) * 100));
  if (tick) tick.style.left = pct(state.settings.targetBg) + '%';
  const eff = effectiveSettings(state.settings, modeProfiles);
  const rangeLow = eff.targetLow ?? 3.9;
  const rangeHigh = eff.targetHigh ?? 10;
  const track = band.querySelector('.balance-band-track');
  if (track) {
    track.style.background =
      `linear-gradient(90deg, var(--status-hypo-bg) 0 ${pct(rangeLow)}%, ` +
      `var(--mint) ${pct(rangeLow)}% ${pct(rangeHigh)}%, ` +
      `#e0a458 ${pct(rangeHigh)}% ${pct(14)}%, var(--status-hypo-bg) ${pct(14)}% 100%)`;
  }
  setText('balanceBandRangeLabel',
    `Your range ${Number(rangeLow).toFixed(1)}–${Number(rangeHigh).toFixed(1)}`);
  const has = bg !== null && bg !== undefined && Number.isFinite(bg);
  const settling = has && lastBalanceBg !== bg;
  band.className = 'balance-band' + (has ? (cls ? ' ' + cls : '') : ' is-empty') +
    (settling ? ' is-settling' : '');
  dot.style.left = pct(has ? bg : state.settings.targetBg) + '%';
  lastBalanceBg = has ? bg : null;
  if (settling) {
    clearTimeout(renderBalanceBand.timer);
    renderBalanceBand.timer = setTimeout(() => band.classList.remove('is-settling'), 650);
  }
}

function ketoneContext() {
  const dex = dexcomReading || lastDexcomReading;
  return {
    trendLabel: dex?.trendLabel,
    dexcomAt: dex?.timestamp,
    readings: glucoseHistory.readings,
    history: state.history,
    unwell: Boolean(modeProfiles?.sick?.active) || ageMode === 'child',
    now: Date.now()
  };
}

function renderAlert(result) {
  const banner = $('alertBanner');
  if (!banner) return;
  const bg = num($('bgInput').value);
  const { cls, title, sub } = alertForResult(result, bg, state.settings.dia, ketoneContext());
  banner.className = 'alert-banner' + (cls ? ' ' + cls : '');
  const hero = $('doseHero');
  if (hero) hero.className = 'dose-hero' + (cls ? ' ' + cls : '');
  setText('alertTitle', title);
  renderBalanceBand(bg, cls);
  renderDotSeriousPanel(cls);
  const hypoState = hypoTimerState(hypoTimer);
  const timerNote = hypoState.status === 'counting'
    ? ` Hypo recheck in ${formatHypoCountdown(hypoState.remainingMs)}.`
    : hypoState.status === 'due' ? ' Hypo recheck due — check glucose again now.' : '';
  setSegmentedText('alertSub', sub + timerNote);
  renderKetoneCard(bg, result.status);
}

/**
 * The ketone log exists only while the app is asking for a ketone check
 * (glucose over 14 mmol/L). Otherwise it is hidden AND its controls are
 * disabled, so it is never visible, focusable or usable as an option.
 * Guidance already shown after logging is a separate full-screen
 * overlay and stays until acknowledged, so urgent advice never
 * vanishes when inputs change.
 */
function renderKetoneCard(bg, status) {
  const card = $('ketoneCard');
  if (!card) return;
  // Any glucose change resets a satisfied/declined check: a new reading
  // over 14 needs its own ketone log or decline before a dose can log.
  ketoneRequirement = syncKetoneRequirement(ketoneRequirement, bg, status);
  const show = shouldShowKetoneLog(bg, status);
  const intro = $('ketoneIntro');
  if (intro && show) {
    intro.textContent = ketoneRequirement
      ? ketoneRequirement.kind === 'ketone'
        ? 'Ketones logged for this glucose reading — you can log your dose now.'
        : 'Ketone check declined for this glucose reading — you can log your dose now.'
      : ketonePromptLevel(bg, status, ketoneContext()) === 'calm'
        ? `Optional ketone check. ${KETONE_CALM_NOTE} You can log a ketone reading here if you check, and your dose is not blocked.`
        : 'Your glucose is over 14 mmol/L and is not dropping, has stayed high, or you are unwell, so please check your blood ketones and log the reading here. ' +
          'A dose cannot be logged for this reading until ketones are logged or the check is declined.';
  }
  card.hidden = !show;
  for (const id of ['ketoneInput', 'ketoneStepDown', 'ketoneStepUp', 'logKetoneBtn']) {
    const node = $(id);
    if (!node) continue;
    // The log button also stays disabled during its double-tap guard.
    node.disabled = !show || (id === 'logKetoneBtn' && Date.now() < ketoneGuardUntil);
  }
  if (!show) {
    $('ketoneInput').value = '';
    showFieldError('ketoneError', '');
  }
}

let guidanceEscapeDismisses = true;
let guidanceReturnFocus = null;

function guidanceIsOpen() {
  const panel = $('ketoneGuidance');
  return Boolean(panel && !panel.hidden);
}

/**
 * Full-screen guidance overlay. While it is open the app behind it is
 * inert and the page cannot scroll, focus is trapped inside, and the
 * only ways out are the acknowledgement button (worded per band), the
 * tap-to-call link on urgent bands, or Undo this log. Escape dismisses
 * only the non-urgent bands — urgent guidance must be acknowledged
 * explicitly, never closed by an accidental key press.
 */
function showKetoneGuidance(entry) {
  const guidance = ketoneGuidance(entry.ketones, entry.timestamp);
  const panel = $('ketoneGuidance');
  if (!guidance || !panel) return;
  guidanceEscapeDismisses = guidance.escapeDismisses;
  guidanceReturnFocus = document.activeElement;
  panel.className = 'ketone-guidance ' + guidance.cls;
  setText('ketoneGuidanceTitle', safetyLead(ageMode) + guidance.title);
  setText('ketoneGuidanceBody', guidance.body);
  const retest = $('ketoneGuidanceRetest');
  if (retest) {
    retest.hidden = !guidance.retestLabel;
    retest.textContent = guidance.retestLabel || '';
  }
  const call = $('ketoneGuidanceCall');
  if (call) {
    call.hidden = !guidance.call;
    if (guidance.call) {
      call.href = guidance.call.href;
      call.textContent = guidance.call.label;
    }
  }
  setText('ketoneGuidanceDismiss', guidance.actionLabel);
  panel.hidden = false;
  document.documentElement.classList.add('guidance-open');
  document.body.classList.add('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #ketonePrompt, #stackingPrompt, #installOverlay, #setupOverlay, #disclaimerOverlay'
  )) {
    node.inert = true;
  }
  $('ketoneGuidanceTitle')?.focus({ preventScroll: true });
}

function hideKetoneGuidance() {
  const panel = $('ketoneGuidance');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  document.documentElement.classList.remove('guidance-open');
  document.body.classList.remove('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #ketonePrompt, #stackingPrompt, #installOverlay, #setupOverlay, #disclaimerOverlay'
  )) {
    node.inert = false;
  }
  // Dismissing never deletes the log entry. If the undo window was
  // paused while the overlay was open, it starts now.
  if (lastLoggedId) {
    clearTimeout(undoTimer);
    undoTimer = setTimeout(hideUndo, 8000);
  }
  const back =
    guidanceReturnFocus && document.contains(guidanceReturnFocus) && !guidanceReturnFocus.disabled
      ? guidanceReturnFocus
      : $('bgInput');
  guidanceReturnFocus = null;
  back?.focus({ preventScroll: true });
  // A share reminder queued behind the guidance appears only now.
  flushPendingShareReminder();
  flushPendingUpdateBanner();
  flushPendingDisclaimer();
}

function onGuidanceKeydown(event) {
  if (ketonePromptIsOpen()) {
    if (event.key === 'Escape') {
      // Escape is "not now", never a decline: the dose stays unlogged
      // and no decline is recorded.
      event.preventDefault();
      hideKetonePrompt();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = $('ketonePrompt');
    const focusables = [...panel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])')].filter(
      (node) => !node.hidden && node.getClientRects().length > 0
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === $('ketonePromptTitle'))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
    return;
  }
  if (stackingPromptIsOpen() && !guidanceIsOpen()) {
    // Escape is always the safe choice: cancel, log nothing. The
    // hard-cap block has no other way out either.
    if (event.key === 'Escape') {
      event.preventDefault();
      hideStackingPrompt();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = $('stackingPrompt');
    const focusables = [...panel.querySelectorAll('button:not([disabled])')].filter(
      (node) => !node.hidden && node.getClientRects().length > 0
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === $('stackingPromptTitle'))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
    return;
  }
  if (!guidanceIsOpen()) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (guidanceEscapeDismisses) hideKetoneGuidance();
    return;
  }
  if (event.key !== 'Tab') return;
  const panel = $('ketoneGuidance');
  const focusables = [...panel.querySelectorAll('a[href], button:not([disabled])')].filter(
    (node) => !node.hidden && node.getClientRects().length > 0
  );
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === $('ketoneGuidanceTitle'))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}


let ketonePromptReturnFocus = null;

function ketonePromptIsOpen() {
  const panel = $('ketonePrompt');
  return Boolean(panel && !panel.hidden);
}

/**
 * Full-screen forced ketone-check prompt. Shown only when a dose log is
 * attempted with glucose over 14 and no ketone log/decline yet for that
 * exact reading — typing glucose never interrupts. Ketones can be
 * entered and logged here, or the check explicitly declined (itself
 * logged). "Not now" / Escape returns to the calculator with the dose
 * still unlogged and nothing recorded.
 */
function showKetonePrompt(bg) {
  const panel = $('ketonePrompt');
  if (!panel) return;
  const prompt = ketoneCheckPrompt(bg);
  ketonePromptReturnFocus = document.activeElement;
  setText('ketonePromptTitle', prompt.title);
  setText('ketonePromptBody', prompt.body);
  setText('ketonePromptLog', prompt.logLabel);
  setText('ketonePromptDecline', prompt.declineLabel);
  setText('ketonePromptBack', prompt.backLabel);
  $('ketonePromptInput').value = $('ketoneInput').value || '';
  showFieldError('ketonePromptError', '');
  panel.hidden = false;
  document.documentElement.classList.add('guidance-open');
  document.body.classList.add('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #ketoneGuidance, #stackingPrompt, #installOverlay, #setupOverlay, #disclaimerOverlay'
  )) {
    node.inert = true;
  }
  $('ketonePromptTitle')?.focus({ preventScroll: true });
}

function hideKetonePrompt({ returnFocus = true } = {}) {
  const panel = $('ketonePrompt');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  document.documentElement.classList.remove('guidance-open');
  document.body.classList.remove('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #ketoneGuidance, #stackingPrompt, #installOverlay, #setupOverlay, #disclaimerOverlay'
  )) {
    node.inert = false;
  }
  if (!returnFocus) return;
  const back =
    ketonePromptReturnFocus &&
    document.contains(ketonePromptReturnFocus) &&
    !ketonePromptReturnFocus.disabled
      ? ketonePromptReturnFocus
      : $('bgInput');
  ketonePromptReturnFocus = null;
  back?.focus({ preventScroll: true });
  flushPendingShareReminder();
  flushPendingUpdateBanner();
  flushPendingDisclaimer();
}

/**
 * Explicit opt-out: record the decline in the log (no units, never
 * affects IOB/stats), satisfy the requirement for this glucose reading,
 * and hand back to the calculator. The dose is NOT logged automatically
 * — the user taps Log dose again.
 */
function declineKetoneCheck() {
  const bg = num($('bgInput').value);
  const result = recalculate();
  if (!ketoneCheckRequired(bg, result.status, ketoneRequirement, ketoneContext())) {
    hideKetonePrompt();
    return;
  }
  const now = Date.now();
  const entry = {
    ...nextEntryIdentity(syncState, 'ketone-declined', now),
    type: 'ketone-declined',
    timestamp: now,
    bg: Number(bg.toFixed(1)),
    ...dexcomCheckFieldsForLog(bg, now)
  };
  persistSync();
  state.history.unshift(entry); recordModeForEntry(entry);
  ketoneRequirement = satisfyKetoneCheck(bg, result.status, entry.id, 'ketone-declined');
  persist();
  renderHistory();
  hideKetonePrompt({ returnFocus: false });
  recalculate();
  showUndo(entry, `Ketone check declined · glucose ${entry.bg.toFixed(1)} mmol/L`);
  toast('Decline logged — you can log your dose now');
  $('logDoseBtn')?.focus({ preventScroll: true });
  queueShareReminder(entry);
}

let ketoneGuardUntil = 0;

function logKetone(fromPrompt = false) {
  if (Date.now() < ketoneGuardUntil) return;
  const bg = num($('bgInput').value);
  // Only log while the app is actually requesting a check.
  const result = recalculate();
  if (!shouldShowKetoneLog(bg, result.status)) return;

  const inputId = fromPrompt ? 'ketonePromptInput' : 'ketoneInput';
  const errorId = fromPrompt ? 'ketonePromptError' : 'ketoneError';
  const { value, error } = validateKetoneInput($(inputId).value);
  if (error) {
    showFieldError(errorId, error);
    $(inputId)?.focus({ preventScroll: true });
    return;
  }
  showFieldError(errorId, '');

  const now = Date.now();
  const guidance = ketoneGuidance(value, now);
  const entry = {
    ...nextEntryIdentity(syncState, 'ketone', now),
    type: 'ketone',
    timestamp: now,
    ketones: value,
    band: guidance.band,
    bg: bg === null ? null : Number(bg.toFixed(1)),
    ...dexcomCheckFieldsForLog(bg, now)
  };

  ketoneGuardUntil = now + 2500;
  const btn = $('logKetoneBtn');
  if (btn) btn.disabled = true;
  setTimeout(() => {
    // Re-enable only if the card is still being shown.
    if (btn && !$('ketoneCard').hidden) btn.disabled = false;
  }, 2500);

  persistSync();
  state.history.unshift(entry); recordModeForEntry(entry);
  // Satisfies the forced check for this exact glucose reading, whether
  // logged from the card or from the full-screen prompt.
  ketoneRequirement = satisfyKetoneCheck(bg, result.status, entry.id, 'ketone');
  persist();
  renderHistory();
  $('ketoneInput').value = '';
  $('ketonePromptInput').value = '';
  if (fromPrompt) {
    // Close the prompt first, then guidance takes over full-screen.
    // The dose is not logged behind the guidance: after acknowledging
    // it, the user taps Log dose again.
    hideKetonePrompt({ returnFocus: false });
    $('logDoseBtn')?.focus({ preventScroll: true });
  }
  showKetoneGuidance(entry);
  showUndo(entry, `Logged ketones ${value.toFixed(1)} mmol/L`);
  // Guidance is open, so this queues until it is acknowledged.
  queueShareReminder(entry);
  // Dose/IOB are unaffected by a ketone entry; recalculate to prove it
  // on screen and keep the dose current.
  recalculate();
}

function renderExampleSettingsBanner() {
  const show =
    !loadSettingsConfirmed() &&
    settingsLookLikeExamples(state.settings, DEFAULT_SLOTS);
  const banner = $('exampleSettingsBanner');
  if (banner) banner.hidden = !show;
  const strip = $('settingsExampleStrip');
  if (strip) strip.hidden = !show;
  document.querySelectorAll('.example-field-tag').forEach((tag) => {
    tag.hidden = !show;
  });
}

function resetDoseAdjustment() {
  const panel = $('adjustDosePanel');
  const btn = $('adjustDoseBtn');
  if (panel) panel.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
  const actual = $('actualDoseInput');
  if (actual) actual.value = '';
  lastSuggestion = '';
  showFieldError('doseError', '');
}

function recalculate() {
  const result = calculateBolus(
    {
      bg: $('bgInput')?.value,
      carbs: $('carbsInput')?.value,
      slotId: $('slotSelect')?.value,
      history: state.history,
      glucoseSource,
      glucoseTimestamp: (dexcomReading || lastDexcomReading)?.timestamp || null,
      syncEnabled: cloudState.enabled,
      syncPending: cloudState.pending,
      lastSyncedAt: cloudState.lastSyncedAt
    },
    effectiveSettings(state.settings, modeProfiles),
    new Date()
  );

  renderAlert(result);
  renderHypoTimer();
  setText('targetBgLabel', result.targetBg.toFixed(1));
  setText('diaLabel', Number(state.settings.dia).toFixed(1));
  // Meal window in force, prominent in the hero panel (and named in
  // the card title). Derived from the calculation result
  // itself, refreshed on every recalculation incl. the 30s tick, so it
  // follows window boundaries and settings changes automatically.
  const mealWindow = mealWindowDisplay(result);
  setText('mealWindowTitle', `${normalizeMealIcon(result.slot?.icon, result.slot)} ${mealWindow.title}`);
  setText('mealWindowRange', mealWindow.range);
  setSegmentedText('mealWindowDetail', mealWindow.ratios);
  setText('autoMealLine', autoMealLine(result));
  const hero = $('doseHero');
  if (hero && hero.getAttribute('aria-label') !== mealWindow.ariaLabel) {
    hero.setAttribute('aria-label', mealWindow.ariaLabel);
  }
  const hasGlucose = num($('bgInput')?.value) !== null;
  const hasCarbs = num($('carbsInput')?.value) !== null;
  const noInputs = !hasGlucose && !hasCarbs;
  renderWarmGreeting(result, hasGlucose, hasCarbs);
  // Entered-so-far chips + hide breakdown/ratio clutter until
  // glucose or carbs are entered (Stephen: dash rows looked like
  // fields to fill in).
  const cardState = doseCardState({
    glucose: num($('bgInput')?.value),
    carbs: num($('carbsInput')?.value)
  });
  const gChip = $('doseEnteredGlucose');
  if (gChip) {
    gChip.textContent = cardState.glucoseChip;
    gChip.classList.toggle('is-missing', !cardState.hasGlucose);
  }
  const cChip = $('doseEnteredCarbs');
  if (cChip) {
    cChip.textContent = cardState.carbsChip;
    cChip.classList.toggle('is-missing', !cardState.hasCarbs);
  }
  const breakdown = $('doseBreakdown');
  if (breakdown) breakdown.hidden = !cardState.showBreakdown;
  const detail = $('mealWindowDetail');
  if (detail) detail.hidden = !cardState.showBreakdown;
  setText('mealUnitsCell', noInputs ? '—' : `${result.mealUnits.toFixed(2)} U`);
  setText(
    'correctionUnitsCell',
    noInputs ? '—' : `${result.correctionUnits > 0 ? '+' : ''}${result.correctionUnits.toFixed(2)} U`
  );
  setText('iobCell', noInputs ? '—' : `−${result.iob.toFixed(2)} U`);

  showFieldError('bgError', result.errors.bg);
  showFieldError('carbsError', result.errors.carbs);
  setText('calcWarning', result.warnings.join(' '));

  // The recommended dose is only written into the dose field while the user has
  // not typed over it, so their own figure is never silently replaced.
  const actual = $('actualDoseInput');
  const suggestion =
    result.status === 'blocked' || result.status === 'hypo' || result.total <= 0
      ? ''
      : result.total.toFixed(2);
  if (actual && actual.value === lastSuggestion) {
    actual.value = suggestion;
    lastSuggestion = suggestion;
  }
  // No fake 0.00 U dose, and Log stays aria-disabled
  // until there is a valid dose, with the reason beside both.
  const logState = doseLogState({
    status: result.status,
    total: result.total,
    actualUnits: actual ? num(actual.value) : null,
    hasGlucose,
    hasCarbs,
    maxUnits: LIMITS.units.max
  });
  setText('totalCell', result.total>0 && !logState.empty ? `Give ${result.total.toFixed(2).replace(/0$/,'')} U` : logState.heroText);
  const worked=$('doseWorkedOut');
  if(worked){ const show=result.total>0 && result.workedOut!==undefined && Math.abs(result.workedOut-result.total)>0.001;
    worked.hidden=!show; worked.textContent=show?`Worked out ${result.workedOut.toFixed(2)} U · rounded ${result.roundingRule} to your ${result.roundStep} U device step`:(ageMode==='child'&&result.total>0?'Food insulin plus extra for high glucose, minus insulin still working.':''); worked.hidden=!(show||(ageMode==='child'&&result.total>0)); }
  $('totalCell')?.classList.toggle('is-empty', logState.empty);
  const guardActive = Date.now() < logGuardUntil;
  for (const id of ['logDoseBtn']) {
    const btn = $(id);
    // Never the disabled attribute: a disabled button swallows the
    // tap silently on iOS, so Log dose looked broken.
    // aria-disabled keeps the look; the tap always answers with
    // either logging or a plain explanation.
    if (btn) {
      btn.disabled = false;
      btn.setAttribute('aria-disabled', String(guardActive || !logState.canLog));
      btn.classList.toggle('is-disabled', guardActive || !logState.canLog);
    }
  }
  setText('logDoseReason', logState.reason);
  const adjustBtn = $('adjustDoseBtn');
  const adjustPanel = $('adjustDosePanel');
  const canAdjust = result.total > 0 && result.status !== 'blocked' && result.status !== 'hypo';
  if (adjustBtn) adjustBtn.hidden = !canAdjust;
  if (!canAdjust && adjustPanel) {
    adjustPanel.hidden = true;
    adjustBtn?.setAttribute('aria-expanded', 'false');
  }
  setText('adjustDoseWarning', ageMode === 'child'
    ? 'Warning: this changes the dose from the recommended amount. Tell a grown-up and check with them before changing it.'
    : 'Warning: this changes the dose from the recommended amount. Only adjust it if that is part of your agreed plan — if unsure, check with your diabetes team.');
  if (logState.adjusted && adjustPanel && !adjustPanel.hidden) {
    setText('logDoseReason', `Adjusted dose: ${num(actual?.value)?.toFixed(2)} U instead of recommended ${result.total.toFixed(2)} U.`);
  }
  renderDexcomComparison();
  renderExampleSettingsBanner();
  updateIOBDisplay();
  renderTodayCard();
  return result;
}

function updateIOBDisplay() {
  const now = new Date();
  const breakdown = iobBreakdown(state.history, state.settings, now.getTime());
  const clock = (ms) =>
    new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  setText('iobDisplay', breakdown.total.toFixed(2));
  if (!breakdown.doses.length) {
    setSegmentedText(
      'iobMeta',
      `Nothing on board · ${breakdown.diaHours.toFixed(1)} h action · Updated ${clock(now.getTime())}`
    );
    setText('iobTimingCell', 'None active');
  } else {
    const count = breakdown.doses.length;
    setSegmentedText(
      'iobMeta',
      `All finished in ${formatDurationMs(breakdown.remainingMs)}, by ${clock(breakdown.finishesAt)} · ` +
        `${count} active dose${count === 1 ? '' : 's'} · ${breakdown.diaHours.toFixed(1)} h action`
    );
    setText(
      'iobTimingCell',
      `All finished in ${formatDurationMs(breakdown.remainingMs)} (by ${clock(breakdown.finishesAt)})`
    );
  }
  // Per-dose timing, collapsible so the card stays compact with many
  // doses. The open/closed state is left untouched across the 30s
  // refresh, so reading it is never interrupted.
  const details = $('iobDetails');
  const list = $('iobDoseList');
  if (details && list) {
    details.hidden = breakdown.doses.length === 0;
    setText(
      'iobDetailsSummary',
      `Per-dose timing (${breakdown.doses.length} dose${breakdown.doses.length === 1 ? '' : 's'})`
    );
    list.replaceChildren(
      ...breakdown.doses.map((dose) => {
        const li = document.createElement('li');
        const liText = dose.future
          ? `${dose.units.toFixed(2)} U logged for ${clock(dose.timestamp)} — starts in ` +
            `${formatDurationMs(dose.startsInMs)} · ${dose.remainingUnits.toFixed(2)} U left · ` +
            `finishes ${clock(dose.expiresAt)}`
          : `${dose.units.toFixed(2)} U logged ${clock(dose.timestamp)} — ` +
            `${dose.remainingUnits.toFixed(2)} U left · active for ${formatDurationMs(dose.ageMs)} · ` +
            `${formatDurationMs(dose.remainingMs)} left (finishes ${clock(dose.expiresAt)})`;
        li.replaceChildren(...segmentedNodes(liText));
        return li;
      })
    );
  }
  // Stacking status, so the log-time prompt is no surprise: amber
  // tint + words when the warning level is reached; the 30 U
  // total-active hard cap is called out even if the warning is Off.
  const stacking = stackingStatus(state.settings, breakdown);
  const card = $('iobCard');
  const warning = $('iobStackingWarning');
  if (card) card.classList.toggle('is-stacking-warning', stacking.warningReached || stacking.atCap);
  if (warning) {
    warning.hidden = !(stacking.warningReached || stacking.atCap);
    warning.textContent = stacking.atCap
      ? `Active insulin is at the ${LIMITS.maxActiveInsulin} U safety cap — logging more is blocked until it falls.`
      : `Stacking warning level reached (${stacking.thresholdLabel.toLowerCase()}) — ` +
        'you will be asked to confirm before logging another dose.';
  }
  // Compact fading-units chart: units now dropping to zero at the
  // gone time, over the insulin action time. Not sticky — it scrolls
  // away with the rest of Calc.
  const chart = $('iobChart');
  if (card) card.classList.toggle('is-empty', breakdown.doses.length === 0);
  const chartLabels = $('iobChartLabels');
  if (chartLabels) chartLabels.hidden = breakdown.doses.length === 0;
  const iobReadout=$('iobChartReadout'); if(iobReadout) iobReadout.hidden=breakdown.doses.length===0;
  if (chart) {
    chart.hidden = breakdown.doses.length === 0;
    const start = now.getTime();
    const end = breakdown.finishesAt || (start + breakdown.diaHours * 3600 * 1000);
    const points = [];
    const steps = 24;
    let maxUnits = Math.max(breakdown.total, 0.1);
    for (let i = 0; i <= steps; i += 1) {
      const at = start + ((end - start) * i) / steps;
      const units = iobBreakdown(state.history, state.settings, at).total;
      maxUnits = Math.max(maxUnits, units);
      points.push({ x: (i / steps) * 100, units });
    }
    const coords = points.map((pt) =>
      `${pt.x.toFixed(1)},${(34 - (pt.units / maxUnits) * 30).toFixed(1)}`).join(' ');
    chart.innerHTML =
      '<svg viewBox="0 0 100 38" preserveAspectRatio="none" aria-hidden="true">' +
      `<polygon points="0,36 ${coords} 100,36" class="iob-chart-area"></polygon>` +
      `<polyline points="${coords}" class="iob-chart-line"></polyline></svg>`;
    attachGenericScrub(chart,'iobChartReadout',{width:100,left:0,right:0,top:2,bottom:36,
      onFraction:(f)=>{const at=start+(end-start)*f;const units=iobBreakdown(state.history,state.settings,at).total;
        return{x:f*100,y:34-(units/maxUnits)*30,text:`${clock(at)} · ${units.toFixed(2)} U insulin still working.`};}});
    chart.setAttribute('aria-label',
      breakdown.doses.length
        ? `Insulin on board ${breakdown.total.toFixed(2)} units fading to zero by ${clock(breakdown.finishesAt)}`
        : 'No insulin on board');
    setText('iobChartNow', `Now · ${breakdown.total.toFixed(2)} U`);
    setText('iobChartGone', breakdown.finishesAt
      ? `Gone ${clock(breakdown.finishesAt)} · ${breakdown.diaHours.toFixed(1)} h action`
      : `Nothing fading · ${breakdown.diaHours.toFixed(1)} h action`);
  }
  setText('liveClock', clock(now.getTime()));
}

function setLogButtonsDisabled(disabled) {
  for (const id of ['logDoseBtn']) {
    const btn = $(id);
    if (btn) {
      btn.disabled = false;
      btn.setAttribute('aria-disabled', String(disabled));
      btn.classList.toggle('is-disabled', disabled);
    }
  }
}

function hideUndo() {
  clearTimeout(undoTimer);
  lastLoggedId = null;
  const bar = $('undoBar');
  if (bar) bar.hidden = true;
}

function showUndo(entry, text) {
  lastLoggedId = entry.id;
  setText('undoText', text || (entry.units ? `Logged ${entry.units.toFixed(2)} U` : 'Logged'));
  const bar = $('undoBar');
  if (bar) bar.hidden = false;
  clearTimeout(undoTimer);
  // While the full-screen ketone guidance is open the undo bar is
  // behind it, so the 8-second window is paused: Undo is offered
  // inside the overlay instead, and the bar's timer starts when the
  // guidance is dismissed (see hideKetoneGuidance).
  if (!guidanceIsOpen()) undoTimer = setTimeout(hideUndo, 8000);
}

function undoLog() {
  if (!lastLoggedId) return;
  const entry = state.history.find((h) => h.id === lastLoggedId);
  // Undoing the log cancels its share reminder (including a queued
  // one behind the guidance this undo is about to dismiss).
  cancelShareReminderForEntry(lastLoggedId);
  state.history = removeHistoryEntry(state.history, lastLoggedId);
  // Undoing the ketone log/decline that satisfied the forced check
  // reinstates the requirement for the glucose still on screen.
  if (entry) ketoneRequirement = clearKetoneRequirementForEntry(ketoneRequirement, entry.id);
  hideUndo();
  // Undoing a ketone log also dismisses its guidance, since the reading
  // it was based on has been removed.
  if (entry && entry.type === 'ketone') hideKetoneGuidance();
  if (entry && entry.type === 'hypo-treatment' && hypoTimer?.entryId === entry.id) {
    hypoTimer = clearHypoTimer(); renderHypoTimer();
  }
  persist();
  renderHistory();
  recalculate();
  toast(
    entry && entry.type === 'ketone'
      ? 'Ketone log undone'
      : entry && entry.type === 'ketone-declined'
        ? 'Ketone decline undone'
        : 'Dose log undone'
  );
}

let stackingPromptReturnFocus = null;

function stackingPromptIsOpen() {
  const panel = $('stackingPrompt');
  return Boolean(panel && !panel.hidden);
}

const stackingClock = (ms) =>
  new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/**
 * Full-screen insulin-stacking prompt, shown before a dose logs when
 * stackingDecision() says 'warn' (amber, confirm or cancel) or
 * 'block' (red, 30 U total-active hard cap, no override). It sits
 * below ketone guidance/prompt and the forced ketone check runs
 * first in logDose(), so ketone advice is never covered or bypassed.
 * Cancelling logs nothing and keeps the calculator inputs; the safe
 * Cancel button is the solid primary, acknowledgement the outline.
 */
function showStackingPrompt(decision) {
  const panel = $('stackingPrompt');
  if (!panel) return;
  const blocked = decision.action === 'block';
  stackingPromptReturnFocus = document.activeElement;
  panel.className = 'ketone-guidance stacking-prompt ' + (blocked ? 'stacking-block' : 'stacking-warning');
  setText(
    'stackingPromptTitle',
    blocked ? 'Too much insulin active — dose blocked' : 'Insulin is still active — check stacking'
  );
  setText(
    'stackingPromptBody',
    blocked
      ? `This dose would take total active insulin over the ${decision.cap} U safety cap, ` +
        'so it cannot be logged. There is no override for this cap. ' +
        (decision.waitUntilMs
          ? `Wait until about ${stackingClock(decision.waitUntilMs)} ` +
            `(${formatDurationMs(decision.waitMs)}), when active insulin will have fallen ` +
            'enough for this dose to fit, or log a smaller dose. '
          : 'This dose on its own is over the cap, so waiting will not make it fit — log a smaller dose. ') +
        'If you are unsure what to do, follow your diabetes team’s plan or seek advice.'
      : 'Insulin is still active from earlier doses. Adding more now can stack ' +
        'and cause low glucose. Only continue if this is part of your agreed plan.'
  );
  const details = [
    `Insulin on board now: ${decision.iob.toFixed(2)} U` +
      (decision.activeDoseCount
        ? ` from ${decision.activeDoseCount} active dose${decision.activeDoseCount === 1 ? '' : 's'}`
        : ''),
    ...(decision.finishesAt
      ? [`Active insulin all finished in ${formatDurationMs(decision.remainingMs)}, by ${stackingClock(decision.finishesAt)}`]
      : []),
    ...(decision.sinceLastDoseMs !== null
      ? [`Last dose was ${formatDurationMs(decision.sinceLastDoseMs)} ago`]
      : []),
    `Dose you are about to log: ${decision.doseUnits.toFixed(2)} U`,
    `Total active after logging: ${decision.totalActive.toFixed(2)} U` +
      (blocked ? ` — over the ${decision.cap} U cap` : ''),
    ...(blocked
      ? []
      : [`Stacking warning level: ${stackingThresholdLabel(decision.threshold)}`])
  ];
  const list = $('stackingPromptDetails');
  if (list) {
    list.replaceChildren(
      ...details.map((text) => {
        const li = document.createElement('li');
        li.textContent = text;
        return li;
      })
    );
  }
  setText('stackingCancelBtn', blocked ? 'Back — don’t log' : 'Cancel — don’t log');
  const confirm = $('stackingConfirmBtn');
  if (confirm) {
    confirm.hidden = blocked;
    confirm.disabled = false;
  }
  panel.hidden = false;
  document.documentElement.classList.add('guidance-open');
  document.body.classList.add('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #installOverlay, #setupOverlay, #disclaimerOverlay'
  )) {
    node.inert = true;
  }
  $('stackingPromptTitle')?.focus({ preventScroll: true });
}

function hideStackingPrompt({ returnFocus = true } = {}) {
  const panel = $('stackingPrompt');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  document.documentElement.classList.remove('guidance-open');
  document.body.classList.remove('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #installOverlay, #setupOverlay, #disclaimerOverlay'
  )) {
    node.inert = false;
  }
  if (!returnFocus) return;
  const back =
    stackingPromptReturnFocus &&
    document.contains(stackingPromptReturnFocus) &&
    !stackingPromptReturnFocus.disabled
      ? stackingPromptReturnFocus
      : $('logDoseBtn');
  stackingPromptReturnFocus = null;
  back?.focus({ preventScroll: true });
}

/**
 * Acknowledge the stacking warning and log exactly once: the prompt
 * closes first, then logDose re-runs every check (ketone, duplicate,
 * hard cap) with the acknowledgement, so nothing can slip past a
 * check that changed while the prompt was open. The button disables
 * itself and the double-tap guard covers the commit.
 */
function confirmStackingAndLog() {
  const confirm = $('stackingConfirmBtn');
  if (confirm) confirm.disabled = true;
  hideStackingPrompt({ returnFocus: false });
  logDose({ stackingAcknowledged: true, givenConfirmed: true });
}

function hypoClock(ms){ return new Date(ms).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}); }
function notifyHypoRecheckDue(){
  try { navigator.vibrate?.([200,100,200]); } catch { /* unsupported */ }
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Check glucose again now', { body: '15 minutes since hypo treatment. Recheck your glucose.' });
    }
  } catch { /* in-app due state remains primary */ }
}
function renderHypoTimer(){
  const box=$('hypoBox'); if(!box) return;
  const stateNow=hypoTimerState(hypoTimer);
  hypoTimer=stateNow.timer;
  const panel=$('hypoTimerPanel'), countdown=$('hypoCountdown'), text=$('hypoTimerText');
  const treat=$('hypoTreatBtn'), actions=$('hypoDueActions'), dismiss=$('hypoDismissBtn');
  if(treat) treat.textContent=ageMode==='child'
    ? `I took my ${HYPO_TREATMENT_CARBS_G}g fast carbs`
    : `I took ${HYPO_TREATMENT_CARBS_G}g fast carbs`;
  setText('hypoBoxTitle', `Hypo treatment — ${HYPO_TREATMENT_CARBS_G}g fast carbs`);
  setText('hypoBoxText', '' +
    `Fixed ${HYPO_TREATMENT_CARBS_G}g fast carbs, such as glucose tablets or juice. ` +
    'It is logged on its own and never goes into meal carbs or the dose.');
  const hypoCall=$('hypoGrownupCallBtn');
  if(hypoCall){
    const showCall=ageMode==='child' && Boolean(grownupContact);
    hypoCall.hidden=!showCall;
    if(showCall){
      hypoCall.href=`tel:${grownupContact.dial}`;
      hypoCall.textContent=`📞 Call ${grownupContact.label} · ${grownupContact.display}`;
    } else {
      hypoCall.removeAttribute('href');
      hypoCall.textContent='';
    }
  }
  const showBox=shouldShowHypoBox(num($('bgInput')?.value), stateNow.status);
  box.hidden=!showBox;
  box.classList.toggle('is-visible', showBox);
  box.classList.toggle('is-counting', stateNow.status==='counting');
  box.classList.toggle('is-due', stateNow.status==='due');
  if(panel) panel.hidden=stateNow.status==='none';
  if(treat) treat.hidden=stateNow.status!=='none';
  if(actions) actions.hidden=stateNow.status!=='due';
  if(stateNow.status==='counting'){
    setText('hypoCountdown', formatHypoCountdown(stateNow.remainingMs));
    setText('hypoTimerText', `15g taken at ${hypoClock(hypoTimer.startedAt)}. Check glucose again at ${hypoClock(hypoTimer.dueAt)}.`);
  } else if(stateNow.status==='due'){
    setText('hypoCountdown', '00:00');
    setText('hypoTimerText', hypoTimer.acknowledged
      ? 'Recheck prompt acknowledged. Dismiss the timer, or take another 15g if still low.'
      : 'Check glucose again now. If still low, take another 15g fast carbs.');
    if(dismiss) dismiss.hidden=!hypoTimer.acknowledged;
    if(!hypoTimer.notified){
      hypoTimer=saveHypoTimer({...hypoTimer,notified:true});
      notifyHypoRecheckDue();
      toast((ageMode==='child'?'Tell a grown-up now. ':'')+'Check glucose again now — 15 minutes since hypo treatment.', 'error');
    }
  }
  if(hypoTimer && !hypoTimerInterval){
    hypoTimerInterval=setInterval(()=>{ renderHypoTimer(); if(currentTab==='calc') recalculate(); },1000);
  } else if(!hypoTimer && hypoTimerInterval){
    clearInterval(hypoTimerInterval); hypoTimerInterval=null;
  }
}
function logHypoTreatment(){
  const now=Date.now(); const bg=num($('bgInput')?.value);
  const entry={type:'hypo-treatment',timestamp:now,carbs:HYPO_TREATMENT_CARBS_G,bg:bg===null?null:Number(bg.toFixed(1)),...dexcomCheckFieldsForLog(bg,now)};
  Object.assign(entry,nextEntryIdentity(syncState,'hypo-treatment',now)); persistSync();
  state.history.unshift(entry); recordModeForEntry(entry); persist(); renderHistory();
  hypoTimer=saveHypoTimer(createHypoTimer(now,entry.id));
  $('bgInput').value=''; $('carbsInput').value=''; resetDoseAdjustment(); resetDexcomComparison();
  recalculate(); renderHypoTimer(); showUndo(entry,'15g hypo treatment logged — no insulin dose for this');
  toast((ageMode==='child'?'Tell a grown-up now. ':'')+'15g hypo treatment logged. Countdown started — check glucose again in 15 minutes. Do NOT dose for this.');
  queueShareReminder(entry);
}
function checkHypoGlucoseNow(){
  if(hypoTimer) hypoTimer=saveHypoTimer({...hypoTimer,acknowledged:true});
  switchTab('calc'); renderHypoTimer(); recalculate();
  $('bgInput')?.focus({preventScroll:false}); $('bgInput')?.select?.();
}
function dismissHypoTimer(){
  if(!hypoTimer?.acknowledged) return;
  hypoTimer=clearHypoTimer(); renderHypoTimer(); recalculate();
}
async function logDose({ stackingAcknowledged = false, givenConfirmed = false } = {}) {
  if (setupPending) {
    setupDeferredForImport = false;
    showSetupOverlay();
    return;
  }
  // Double-tap guard: buttons disable briefly, and an identical dose
  // logged moments ago is refused rather than count insulin twiceing IOB.
  if (Date.now() < logGuardUntil) {
    toast('That dose was just logged — Undo is showing if it was a mistake');
    return;
  }
  const result = recalculate();
  let units = num($('actualDoseInput').value);
  // Tapping Log dose with a recommended dose on
  // screen logs that dose, even if the dose-taken field was cleared.
  if ((units === null || units <= 0) && result.total > 0 &&
      result.status !== 'blocked' && result.status !== 'hypo') {
    units = Number(result.total.toFixed(2));
    $('actualDoseInput').value = units.toFixed(2);
    lastSuggestion = units.toFixed(2);
  }
  if (units === null || units <= 0 || units > LIMITS.units.max) {
    if (result.total > 0) {
      const panel = $('adjustDosePanel');
      if (panel) panel.hidden = false;
      $('adjustDoseBtn')?.setAttribute('aria-expanded', 'true');
      showFieldError('doseError', `Adjusted dose must be between 0 and ${LIMITS.units.max} U — or tap Use recommended dose.`);
      $('actualDoseInput')?.focus({ preventScroll: false });
    } else {
      toast('Enter glucose and carbs first — then Log dose will work', 'error');
      $('bgInput')?.focus({ preventScroll: false });
    }
    return;
  }
  showFieldError('doseError', '');
  if (result.status === 'hypo') {
    toast('Not logged — treat the low first', 'error');
    return;
  }

  const bg = num($('bgInput').value);
  // Forced ketone check: glucose over 14 cannot log a dose (either Log
  // dose button, any carbs, actual-dose override included) until
  // ketones are logged for this reading or the check is explicitly
  // declined. Blocked/hypo states never reach here as 'high'.
  if (ketoneCheckRequired(bg, result.status, ketoneRequirement, ketoneContext())) {
    showKetonePrompt(bg);
    return;
  }
  const failClosed = failClosedCheck({ glucoseSource, dexcomAt: (dexcomReading || lastDexcomReading)?.timestamp || null,
    syncEnabled: cloudState.enabled, syncPending: cloudState.pending, lastSyncedAt: cloudState.lastSyncedAt });
  if (failClosed.action === 'block') { toast(failClosed.text, 'error'); return; }
  const carbs = num($('carbsInput').value);
  const now = Date.now();
  const dexcomFields = dexcomCheckFieldsForLog(bg, now);
  const dexcomCheck = dexcomFields.dexcomCheck;
  if (dexcomCheck && dexcomCheck.checkSensor) {
    const confirmKey = `${dexcomCheck.manualMmol}|${dexcomCheck.dexcomMmol}|${dexcomCheck.dexcomAt}`;
    if (confirmKey !== dexcomManualConfirmedKey) {
      const ok = await confirmAction({
        title: `Confirm finger-prick ${dexcomCheck.manualMmol.toFixed(1)} mmol/L?`,
        body: `${ageMode === 'child' ? 'Tell a grown-up now. ' : ''}` +
          `Dexcom was ${dexcomCheck.dexcomMmol.toFixed(1)} mmol/L at ` +
          `${new Date(dexcomCheck.dexcomAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} ` +
          `(${ageMinutesText(dexcomCheck.ageMinutes)}, ${dexcomCheck.trendLabel}). ` +
          'That is outside the Dexcom 20/20 reliable range. ' +
          'Check it is not an error: is the finger-prick number typed correctly, with no typo or wrong entry? ' +
          'Wash and dry hands and repeat the finger-prick if you can. ' +
          'If the manual reading is correct, tap Manual is correct — your finger-prick stays the value used for the dose and Dexcom does not replace it.',
        okLabel: 'Manual is correct',
        cancelLabel: 'Check number again'
      });
      if (!ok) {
        toast('Not logged — check the finger-prick number, wash hands and repeat it if needed');
        $('bgInput')?.focus({ preventScroll: false });
        $('bgInput')?.select?.();
        return;
      }
      dexcomManualConfirmedKey = confirmKey;
    }
  }
  const entry = {
    type: 'dose',
    timestamp: now,
    units: Number(units.toFixed(2)),
    bg: bg === null ? null : Number(bg.toFixed(1)),
    carbs: carbs === null ? 0 : carbs,
    window: result.slot.name,
    ...dexcomFields
  };
  if (isRecentDuplicateDose(state.history, entry)) {
    toast('That dose was just logged', 'error');
    return;
  }
  // Insulin-stacking check, after the forced ketone check above (so
  // ketone is never bypassed) and the duplicate guard. Hard cap:
  // IOB + dose over 30 U total active is blocked with no override,
  // even if the warning was acknowledged. Warning: IOB at/above the
  // configured level needs explicit acknowledgement; cancelling
  // logs nothing. Below the level it logs with no prompt.
  if (!givenConfirmed) {
    const adjusted = Math.abs(units - result.total) > 0.001;
    const selfLevel = selfLevelCheck({ bg, dexcom: dexcomReading || lastDexcomReading,
      history: state.history, iobUnits: iobBreakdown(state.history, state.settings, new Date(now)).total, now });
    const ok = await confirmAction({title:`Have you given ${units} units?`,
      body: `${autoMealLine(result)}. Check this is the right meal time before dosing. ` +
        (failClosed.action === 'confirm' ? `${failClosed.text} ` : '') + (selfLevel ? `Self-levelling check: ${selfLevel.text} ` : '') + (adjusted
        ? `Warning: this is an adjusted dose — ${units} units instead of the recommended ${result.total.toFixed(2)} units. ` +
          (ageMode==='child' ? 'Check with a grown-up. ' : 'Only log it if that is part of your agreed plan. ')
        : '') +
        (ageMode==='child' ? 'Only tap Yes given after the insulin has actually been given. If not yet, tap Not yet.' : 'Confirm this dose has actually been given before it is logged.'),
      okLabel:'Yes, given'});
    if(!ok){ toast('Not logged yet — tap Log dose after giving it'); return; }
  }
  const stacking = stackingDecision({
    history: state.history,
    settings: state.settings,
    doseUnits: units,
    nowMs: now
  });
  if (stacking.action === 'block' || (stacking.action === 'warn' && !stackingAcknowledged)) {
    showStackingPrompt(stacking);
    return;
  }
  // Identity/sequence assigned only once the dose will really log,
  // so refused duplicates never leave sequence gaps.
  Object.assign(entry, nextEntryIdentity(syncState, 'dose', now));
  persistSync();
  logGuardUntil = now + 2500;
  setLogButtonsDisabled(true);
  setTimeout(() => recalculate(), 2500);

  state.history.unshift(entry); recordModeForEntry(entry);
  persist();
  renderHistory();

  // Clear the meal inputs so the same meal cannot be logged twice by
  // accident; the entry itself is in the log (and Undo is offered).
  $('bgInput').value = '';
  $('carbsInput').value = '';
  resetDoseAdjustment();
  resetDexcomComparison();
  recalculate();
  showUndo(entry, ageMode === 'child' && result.status === 'in-range'
    ? `Great checking — all logged. ${entry.units.toFixed(2)} U`
    : undefined);
  if (ageMode === 'child' && result.status === 'in-range') gentleTapFeedback();
  if (ageMode === 'child' && result.status === 'high') startRecheckReminder('dose-log');
  queueShareReminder(entry);
}

async function deleteEntry(id) {
  if (!(await requireDestructivePin('Deleting a log entry'))) return;
  const entry = state.history.find((h) => h.id === id);
  if (!entry) return;
  const when = new Date(entry.timestamp).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
  const isKetone = entry.type === 'ketone';
  const isDeclined = entry.type === 'ketone-declined';
  const isHypoTreatment = entry.type === 'hypo-treatment';
  const isSensorChange = entry.type === 'sensor-change';
  // Hypo treatments (and ketone entries) have no insulin units.
  // Reading entry.units here crashed delete after the PIN check in
  // v4.57.0, so every entry type describes itself explicitly and
  // legacy/malformed numbers fall back instead of throwing.
  const what = isKetone
    ? `Ketones ${Number(entry.ketones || 0).toFixed(1)} mmol/L logged at ${when}.`
    : isDeclined
      ? `Ketone check declined at glucose ${Number(entry.bg || 0).toFixed(1)} mmol/L, logged at ${when}.`
      : isHypoTreatment
        ? `Hypo treatment ${Number(entry.carbs) || 15}g fast carbs logged at ${when}.`
        : isSensorChange ? `Sensor change logged at ${when}.`
        : `${Number(entry.units || 0).toFixed(2)} U logged at ${when}.`;

  if (entry.deleted === true) {
    // Second, separate step: permanent removal of an already-deleted
    // entry. This is the only per-entry way to make it disappear.
    const ok = await confirmAction({
      title: 'Delete this entry permanently?',
      body: `${what} It is already marked Deleted and does not count towards active insulin or statistics. Permanent deletion removes it from the log for good and cannot be undone.`,
      okLabel: 'Delete permanently'
    });
    if (!ok) return;
    cancelShareReminderForEntry(id);
    state.history = removeHistoryEntry(state.history, id);
    if (modeLog[id]) { const next = { ...modeLog }; delete next[id]; modeLog = saveModeLog(next); }
    // Tombstone so the permanent deletion propagates on next sync
    // share and an older share cannot resurrect the entry.
    recordTombstone(syncState, id);
    persistSync();
    ketoneRequirement = clearKetoneRequirementForEntry(ketoneRequirement, id);
    persist();
    renderHistory();
    recalculate();
    document.activeElement?.blur?.();
    toast('Entry deleted permanently');
    return;
  }

  const ok = await confirmAction({
    title: isKetone
      ? 'Delete this ketone reading?'
      : isDeclined
        ? 'Delete this ketone decline?'
        : isHypoTreatment
          ? 'Delete this hypo treatment?'
          : 'Delete this dose?',
    body:
      `${what} It will stay in the log marked Deleted, so you can see it was deleted and restore it if needed. ` +
      (isKetone || isDeclined
        ? 'It will no longer count as a completed ketone check.'
        : isHypoTreatment
          ? 'It has no insulin dose, so active insulin will not change.'
          : 'It will stop counting towards active insulin and dose statistics straight away.'),
    okLabel: 'Delete'
  });
  if (!ok) return;

  cancelShareReminderForEntry(id);
  state.history = softDeleteHistoryEntry(state.history, id);
  // Deleting the entry that satisfied the forced check reinstates it.
  ketoneRequirement = clearKetoneRequirementForEntry(ketoneRequirement, id);
  persist();
  renderHistory();
  recalculate();
  document.activeElement?.blur?.();
  toast(
    entry.type === 'ketone'
      ? 'Ketone reading deleted — shown in log as Deleted'
      : entry.type === 'ketone-declined'
        ? 'Ketone decline deleted — shown in log as Deleted'
        : entry.type === 'hypo-treatment'
          ? 'Hypo treatment deleted — shown in log as Deleted'
          : 'Dose deleted — no longer counts as active insulin'
  );
}

function restoreEntry(id) {
  const entry = state.history.find((h) => h.id === id);
  if (!entry || entry.deleted !== true) return;
  state.history = restoreHistoryEntry(state.history, id);
  // Restoring the ketone log/decline satisfies the forced check again
  // if the glucose still on screen is the reading it belonged to.
  if (entry.type === 'ketone' || entry.type === 'ketone-declined') {
    const bg = num($('bgInput') && $('bgInput').value);
    if (bg !== null && entry.bg !== null && entry.bg !== undefined && Number(bg.toFixed(1)) === Number(entry.bg.toFixed(1))) {
      ketoneRequirement = satisfyKetoneCheck(bg, 'high', entry.id, entry.type) || ketoneRequirement;
    }
  }
  persist();
  renderHistory();
  recalculate();
  toast(
    entry.type === 'ketone'
      ? 'Ketone reading restored'
      : entry.type === 'ketone-declined'
        ? 'Ketone decline restored'
        : 'Dose restored — counts as active insulin again'
  );
}

/* ---------------------------------------------------------------- log */

function clearLogSearch() {
  logSearch = { query: '', date: '', doseBand: 'any' };
  const text = $('logSearchText');
  const date = $('logSearchDate');
  const dose = $('logSearchDose');
  if (text) text.value = '';
  if (date) date.value = '';
  if (dose) dose.value = 'any';
  renderHistory();
}

function renderHistory() {
  renderTodayCard();
  const list = $('historyList');
  if (!list) return;
  list.replaceChildren();

  const stats = summarize(state.history);
  const today = logTodaySummary(state.history);
  const statsRow = $('logStats');
  if (statsRow) {
    statsRow.replaceChildren();
    statsRow.hidden = !state.history.length;
    for (const [label, value] of [
      ['Doses today', String(today.doses)],
      ['Units today', `${today.units.toFixed(2)} U`],
      ['Carbs today', `${today.carbs} g`],
      ['7 days', `${stats.week.toFixed(2)} U`],
      ['All doses', String(stats.count)]
    ]) {
      statsRow.append(
        el('div', { className: 'stat' }, [
          el('div', { className: 'stat-label', textContent: label }),
          el('div', { className: 'stat-value', textContent: value })
        ])
      );
    }
  }
  const searchControls = $('logSearchControls');
  if (searchControls) searchControls.hidden = !state.history.length;

  if (!state.history.length) {
    const empty = el('div', { className: 'empty-card' }, [
      el('p', { className: 'empty-state', textContent: 'Nothing logged yet. Your first dose will appear here, saved on this phone.' })
    ]);
    const goCalc = el('button', {
      type: 'button', className: 'btn-primary', textContent: 'Go to the calculator'
    });
    goCalc.addEventListener('click', () => switchTab('calc'));
    empty.append(goCalc);
    list.append(empty);
    return;
  }

  const visibleHistory = filterLogEntries(state.history, logSearch);
  const searchStatus = $('logSearchStatus');
  const searching = Boolean(logSearch.query || logSearch.date || logSearch.doseBand !== 'any');
  if (searchStatus) {
    searchStatus.textContent = searching
      ? `${visibleHistory.length} ${visibleHistory.length === 1 ? 'entry' : 'entries'} match your search.`
      : '';
  }
  if (!visibleHistory.length) {
    const empty = el('div', { className: 'empty-card' }, [
      el('p', { className: 'empty-state', textContent: 'No entries match your search.' })
    ]);
    const clear = el('button', {
      type: 'button', className: 'btn-secondary', textContent: 'Clear search'
    });
    clear.addEventListener('click', clearLogSearch);
    empty.append(clear);
    list.append(empty);
    return;
  }

  const deletedCount = state.history.filter((h) => h.deleted === true).length;
  if (deletedCount) {
    list.append(
      el('p', {
        className: 'log-deleted-note',
        textContent: `${deletedCount} deleted ${deletedCount === 1 ? 'entry is' : 'entries are'} shown below marked Deleted — deleted entries do not count towards active insulin or statistics.`
      })
    );
  }

  for (const item of visibleHistory) {
    const when = new Date(item.timestamp);
    const details = [
      when.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    ];
    const isKetone = item.type === 'ketone';
    const isDeclined = item.type === 'ketone-declined';
    const isHypoTreatment = item.type === 'hypo-treatment';
    const isSensorChange = item.type === 'sensor-change';
    let main;
    if (isDeclined) {
      if (item.bg !== null && item.bg !== undefined) {
        details.push(`glucose ${item.bg.toFixed(1)} mmol/L`);
      }
      main = el('div', { className: 'log-main' }, ['Ketone check declined']);
    } else if (isKetone) {
      if (item.bg !== null && item.bg !== undefined) {
        details.push(`glucose ${item.bg.toFixed(1)} mmol/L`);
      }
      if (item.band && KETONE_BAND_LABELS[item.band]) details.push(KETONE_BAND_LABELS[item.band]);
      main = el('div', { className: 'log-main' }, [`Ketones ${item.ketones.toFixed(1)} mmol/L`]);
    } else if (isSensorChange) {
      main = el('div', { className: 'log-main' }, ['New Dexcom sensor fitted.']);
    } else if (isHypoTreatment) {
      if (item.bg !== null && item.bg !== undefined) details.push(`glucose ${Number(item.bg).toFixed(1)} mmol/L`);
      details.push('no insulin dose for this');
      main = el('div', { className: 'log-main' }, [`Hypo treatment ${Number(item.carbs) || 15}g fast carbs`]);
    } else {
      if (item.bg !== null && item.bg !== undefined) details.push(`BG ${item.bg.toFixed(1)} mmol/L`);
      if (item.carbs > 0) details.push(`${item.carbs} g carbs`);
      const logSlot = item.window
        ? normalizeSlots(state.settings.slots).find((slot) => slot.name === item.window)
        : null;
      const logIcon = item.window ? normalizeMealIcon(logSlot?.icon, logSlot || { name: item.window }) : '';
      main = el('div', { className: 'log-main' }, [`${logIcon ? logIcon + ' ' : ''}${item.units.toFixed(2)} U `]);
      if (item.window) main.append(el('span', { className: 'log-window', textContent: `(${item.window})` }));
    }

    const isDeleted = item.deleted === true;
    let mainRow = main;
    if (isDeleted) {
      // Badge sits beside the struck-through text, not inside it, so
      // the line-through never crosses the word Deleted itself.
      mainRow = el('div', { className: 'log-main-row' }, [
        main,
        el('span', { className: 'log-deleted-badge', textContent: 'Deleted' })
      ]);
      if (item.deletedAt) {
        const deletedWhen = new Date(item.deletedAt);
        details.push(
          `deleted ${deletedWhen.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${deletedWhen.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
        );
      }
    }

    const actions = el('div', { className: 'log-actions' });
    if (isDeleted) {
      const restore = el('button', { type: 'button', className: 'btn-mini log-restore', textContent: 'Restore' });
      restore.setAttribute(
        'aria-label',
        isKetone
          ? `Restore deleted ketone reading ${item.ketones.toFixed(1)} mmol/L from ${details[0]}`
          : isDeclined
            ? `Restore deleted ketone check decline from ${details[0]}`
            : isHypoTreatment
              ? `Restore deleted hypo treatment from ${details[0]}`
              : isSensorChange ? `Restore deleted sensor change from ${details[0]}`
              : `Restore deleted ${item.units.toFixed(2)} unit dose from ${details[0]}`
      );
      restore.addEventListener('click', () => restoreEntry(item.id));
      actions.append(restore);
    }
    const del = el('button', {
      type: 'button',
      className: 'btn-danger',
      textContent: isDeleted ? 'Delete permanently' : 'Delete'
    });
    del.setAttribute(
      'aria-label',
      isDeleted
        ? `Delete permanently the deleted entry from ${details[0]}`
        : isKetone
          ? `Delete ketone reading ${item.ketones.toFixed(1)} mmol/L from ${details[0]}`
          : isDeclined
            ? `Delete ketone check decline from ${details[0]}`
            : isHypoTreatment
              ? `Delete hypo treatment from ${details[0]}`
              : isSensorChange ? `Delete sensor change from ${details[0]}`
              : `Delete ${item.units.toFixed(2)} unit dose from ${details[0]}`
    );
    del.addEventListener('click', () => deleteEntry(item.id));
    actions.append(del);

    const comparison = dexcomComparisonFromEntry(item);
    const logTextChildren = [
      mainRow,
      el('div', { className: 'log-sub' }, segmentedNodes(details.join(' · ')))
    ];
    if (comparison) {
      logTextChildren.push(el('div', {
        className: 'log-sub log-dexcom-check',
        textContent: dexcomComparisonNote(comparison, { includeDate: true })
      }));
    }
    const modeLabel = modeLogLabel(modeLog[item.id]);
    if (modeLabel) {
      logTextChildren.push(el('div', {
        className: 'log-sub log-mode-note',
        textContent: `${modeLabel} · this phone only`
      }));
    }
    list.append(
      el(
        'div',
        {
          className:
            'log-item' +
            (isKetone ? ' log-item-ketone' : isDeclined ? ' log-item-ketone-declined' : '') +
            (isDeleted ? ' log-item-deleted' : '')
        },
        [
          el('div', { className: 'log-text' }, logTextChildren),
          actions
        ]
      )
    );
  }
}

/* --------------------------------------------------------------- settings */

/** Stacking-warning select: Off / Always / threshold units. A value
 * synced from family that is not a preset gets its own option so it
 * is shown and kept, never silently rounded to a preset. */
function renderStackingSetting() {
  const select = $('setStackingWarn');
  if (!select) return;
  const threshold = normalizeStackingThreshold(state.settings.stackingWarnIobU);
  const value = threshold === null ? 'off' : String(threshold);
  if (![...select.options].some((option) => option.value === value)) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = `At least ${threshold} U on board`;
    select.append(option);
  }
  select.value = value;
}

function readStackingSetting() {
  const raw = $('setStackingWarn')?.value;
  return raw === 'off' ? null : num(raw);
}

function renderSettings() {
  $('setTargetBg').value = String(state.settings.targetBg);
  if ($('setTargetLow')) $('setTargetLow').value = String(state.settings.targetLow ?? 3.9);
  if ($('setTargetHigh')) $('setTargetHigh').value = String(state.settings.targetHigh ?? 10);
  $('setDia').value = String(state.settings.dia);
  $('setRoundStep').value = String(state.settings.roundStep);
  if($('setRoundingRule')) $('setRoundingRule').value = state.settings.roundingRule || 'nearest';
  renderAgeSettings();
  renderStackingSetting();
  $('flatIcr').value = String(state.settings.flatIcr);
  $('flatIsf').value = String(state.settings.flatIsf);

  draftSlots = state.settings.slots.map((s) => ({ ...s }));
  renderSlotsEditor();
  setScheduleMode(state.settings.scheduleMode);

  draftCarbs = state.quickCarbs.map((q) => ({ ...q }));
  renderCarbsEditor();
  renderInstallSettings();
  renderModeSettings();
  renderSettingsMenu();
}

function setScheduleMode(mode) {
  const flat = mode === '24h';
  $('modeBtnSlots').setAttribute('aria-pressed', String(!flat));
  $('modeBtn24h').setAttribute('aria-pressed', String(flat));
  $('panelSlots').hidden = flat;
  $('panel24h').hidden = !flat;
}

function readSlotsFromInputs() {
  const cards = document.querySelectorAll('#slotsEditorList .slot-box');
  if (!cards.length) return;
  draftSlots = [...cards].map((card, i) => ({
    id: card.dataset.slotId || `slot_${i}`,
    name: card.querySelector('.js-slot-name').value.trim() || `Slot ${i + 1}`,
    icon: card.dataset.slotIcon || normalizeMealIcon(null, draftSlots[i]),
    start: card.querySelector('.js-slot-start').value || '00:00',
    end: card.querySelector('.js-slot-end').value || '00:00',
    icr: num(card.querySelector('.js-slot-icr').value) ?? 10,
    isf: num(card.querySelector('.js-slot-isf').value) ?? 2.5
  }));
}

/** Input with its unit printed beside the number, inside the field. */
function unitWrap(input, unit) {
  return el('div', { className: 'input-unit' }, [
    input,
    el('span', { className: 'unit', textContent: unit })
  ]);
}

function renderSlotsEditor() {
  const container = $('slotsEditorList');
  if (!container) return;
  container.replaceChildren();

  draftSlots.forEach((slot, i) => {
    const nameInput = el('input', {
      type: 'text',
      className: 'slot-name-input js-slot-name',
      value: slot.name,
      placeholder: 'e.g. Breakfast'
    });
    nameInput.setAttribute('aria-label', `Slot ${i + 1} name`);

    const field = (label, input) =>
      el('div', { className: 'field' }, [el('label', { textContent: label }), input]);
    const numberInput = (cls, value, attrs, label) => {
      const input = el('input', { type: 'number', className: cls, value: String(value), inputmode: 'decimal', ...attrs });
      input.setAttribute('aria-label', label);
      return input;
    };

    const timeInput = (cls, value, label) => {
      const input = el('input', { type: 'time', className: cls, value });
      input.setAttribute('aria-label', label);
      return input;
    };

    const top = el('div', { className: 'slot-top' }, [nameInput]);
    if (draftSlots.length > 1) {
      const remove = el('button', { type: 'button', className: 'btn-danger', textContent: 'Remove' });
      remove.addEventListener('click', () => removeSlot(i));
      top.append(remove);
    } else {
      top.append(el('span', { className: 'muted', style: 'font-size:0.72rem;white-space:nowrap;', textContent: 'Min 1 slot' }));
    }

    const chosenIcon = normalizeMealIcon(slot.icon, slot);
    const iconPicker = el('div', { className: 'meal-icon-picker' });
    iconPicker.setAttribute('role', 'radiogroup');
    iconPicker.setAttribute('aria-label', `${slot.name} meal icon`);
    const iconLabel = el('span', { className: 'field-label', textContent: 'Meal icon (shown on Calc and in the log)' });
    const iconGrid = el('div', { className: 'meal-icon-grid' });
    for (const icon of MEAL_ICONS) {
      const choice = el('button', {
        type: 'button',
        className: 'meal-icon-choice' + (icon === chosenIcon ? ' is-selected' : ''),
        textContent: icon
      });
      choice.setAttribute('role', 'radio');
      choice.setAttribute('aria-checked', String(icon === chosenIcon));
      choice.setAttribute('aria-label', `Use ${icon} icon for ${slot.name}`);
      choice.addEventListener('click', () => {
        readSlotsFromInputs();
        if (draftSlots[i]) draftSlots[i].icon = icon;
        const cardEl = choice.closest('.slot-box');
        if (cardEl) cardEl.dataset.slotIcon = icon;
        iconGrid.querySelectorAll('.meal-icon-choice').forEach((btn) => {
          const selected = btn === choice;
          btn.classList.toggle('is-selected', selected);
          btn.setAttribute('aria-checked', String(selected));
        });
        gentleTapFeedback();
      });
      iconGrid.append(choice);
    }
    iconPicker.append(iconLabel, iconGrid);

    const card = el('div', { className: 'slot-box' }, [
      top,
      iconPicker,
      el('div', { className: 'grid-2' }, [
        field('Start', timeInput('js-slot-start', slot.start, `Slot ${i + 1} start time`)),
        field('End', timeInput('js-slot-end', slot.end, `Slot ${i + 1} end time`))
      ]),
      el('div', { className: 'grid-2' }, [
        field('Carb ratio (ICR) — g per unit', unitWrap(numberInput('js-slot-icr', slot.icr, { step: '0.5', min: '1', max: '50' }, `Slot ${i + 1} carb ratio (ICR)`), 'g')),
        field('Correction ratio (ISF) — mmol/L per unit', unitWrap(numberInput('js-slot-isf', slot.isf, { step: '0.1', min: '0.2', max: '15' }, `Slot ${i + 1} correction ratio (ISF)`), 'mmol/L'))
      ])
    ]);
    // Object.assign cannot set data-* attributes, so set the id properly:
    // otherwise slot ids churn on every save and a manually chosen dose
    // window resets to Auto.
    card.dataset.slotId = slot.id;
    card.dataset.slotIcon = normalizeMealIcon(slot.icon, slot);
    container.append(card);
  });
  warnSlotIssues();
}

function warnSlotIssues() {
  readSlotsFromInputs();
  const warning = $('slotWarning');
  if (!warning) return;
  const messages = [];
  const overlapping = findOverlappingSlots(draftSlots);
  if (overlapping.length) {
    messages.push(
      `Slots ${overlapping.map((i) => i + 1).join(', ')} overlap an earlier slot — the earliest one wins.`
    );
  }
  for (const gap of findSlotGaps(draftSlots)) {
    messages.push(
      `No slot covers ${minutesToTime(gap.start)}–${minutesToTime(gap.end)} — ` +
        'the first slot in the list will be used then. Add a slot or stretch one to cover it.'
    );
  }
  warning.textContent = messages.join(' ');
}

function addSlot() {
  readSlotsFromInputs();
  const last = draftSlots[draftSlots.length - 1];
  const window = newSlotWindow(last ? last.end : '08:00');
  draftSlots.push({
    id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `Slot ${draftSlots.length + 1}`,
    icon: '🍎',
    start: window.start,
    end: window.end,
    icr: last ? last.icr : 10,
    isf: last ? last.isf : 2.5
  });
  renderSlotsEditor();
}

async function removeSlot(index) {
  if (!(await requireDestructivePin('Removing a meal time'))) return;
  readSlotsFromInputs();
  if (draftSlots.length <= 1) {
    toast('Keep at least one slot, or use Same ratios all day', 'error');
    return;
  }
  const ok = await confirmAction({
    title: 'Remove this slot?',
    body: `"${draftSlots[index].name}" will be removed. Save settings to apply it.`,
    okLabel: 'Remove'
  });
  if (!ok) return;
  draftSlots.splice(index, 1);
  renderSlotsEditor();
}

function readCarbsFromInputs() {
  const rows = document.querySelectorAll('#quickCarbsEditor .slot-box');
  if (!rows.length) return;
  draftCarbs = [...rows].map((row, i) => ({
    label: row.querySelector('.js-carb-label').value.trim() || `Preset ${i + 1}`,
    carbs: num(row.querySelector('.js-carb-value').value) ?? 15
  }));
}

function renderCarbsEditor() {
  const container = $('quickCarbsEditor');
  if (!container) return;
  container.replaceChildren();

  draftCarbs.forEach((preset, i) => {
    const label = el('input', { type: 'text', className: 'js-carb-label', value: preset.label, placeholder: 'Label' });
    label.setAttribute('aria-label', `Preset ${i + 1} label`);
    const value = el('input', { type: 'number', className: 'js-carb-value', value: String(preset.carbs), step: '1', min: '1', max: '300', inputmode: 'numeric' });
    value.setAttribute('aria-label', `Preset ${i + 1} grams of carbs`);
    const remove = el('button', {
      type: 'button', className: 'btn-danger preset-remove', textContent: 'Remove preset'
    });
    remove.setAttribute('aria-label', `Remove preset ${preset.label}`);
    remove.addEventListener('click', async () => {
      if (!(await requireDestructivePin('Removing a quick carb preset'))) return;
      readCarbsFromInputs();
      const name = draftCarbs[i] ? draftCarbs[i].label : preset.label;
      const lastOne = draftCarbs.length <= 1;
      const ok = await confirmAction({
        title: 'Remove this preset?',
        body: lastOne
          ? `"${name}" is the only preset, so the default presets will be restored instead.`
          : `"${name}" will be removed from the quick carb presets.`,
        okLabel: 'Remove preset'
      });
      if (!ok) return;
      draftCarbs.splice(i, 1);
      if (!draftCarbs.length) draftCarbs = DEFAULT_QUICK_CARBS.map((q) => ({ ...q }));
      renderCarbsEditor();
    });

    container.append(
      el('div', { className: 'slot-box' }, [
        el('div', { className: 'grid-2' }, [
          el('div', { className: 'field' }, [el('label', { textContent: 'Label' }), label]),
          el('div', { className: 'field' }, [
            el('label', { textContent: 'Carbs (g)' }),
            unitWrap(value, 'g')
          ])
        ]),
        remove
      ])
    );
  });
}

function saveSettings() {
  readSlotsFromInputs();
  readCarbsFromInputs();

  const mode = $('panel24h').hidden ? 'slots' : '24h';
  const candidate = {
    targetBg: num($('setTargetBg').value),
    targetLow: num($('setTargetLow')?.value),
    targetHigh: num($('setTargetHigh')?.value),
    dia: num($('setDia').value),
    stackingWarnIobU: readStackingSetting(),
    scheduleMode: mode,
    flatIcr: num($('flatIcr').value),
    flatIsf: num($('flatIsf').value),
    slots: draftSlots
  };
  // Reject and explain rather than silently clamp dose-critical numbers.
  // (migrate() still clamps old/imported data so it can load.)
  const errors = validateClinicalSettings(candidate);
  const errorBox = $('settingsError');
  if (errors.length) {
    const message = `Settings not saved: ${errors.map((e) => e.message).join('; ')}.`;
    if (errorBox) errorBox.textContent = message;
    toast(message, 'error');
    return false;
  }
  if (errorBox) errorBox.textContent = '';

  state.settings = {
    ...state.settings,
    targetBg: candidate.targetBg,
    targetLow: candidate.targetLow,
    targetHigh: candidate.targetHigh,
    dia: candidate.dia,
    stackingWarnIobU: normalizeStackingThreshold(candidate.stackingWarnIobU),
    roundStep: num($('setRoundStep').value) ?? 0.05,
    roundingRule: $('setRoundingRule')?.value || 'nearest',
    scheduleMode: mode,
    flatIcr: candidate.flatIcr ?? state.settings.flatIcr,
    flatIsf: candidate.flatIsf ?? state.settings.flatIsf,
    slots: normalizeSlots(draftSlots)
  };
  state.quickCarbs = normalizeQuickCarbs(draftCarbs);

  saveSettingsConfirmed();
  persist();
  renderSlotOptions();
  renderQuickCarbs();
  recalculate();
  toast(ageMode==='child'?'Settings changed and saved — a grown-up should check them':'Settings saved');
  return true;
}

/* ------------------------------------------------------------------ data */

function persist() {
  if (!saveState(state)) {
    toast('Could not save — storage is full or blocked', 'error');
  }
  renderSyncStatus();
  if (cloudState.enabled && !cloudBusy) scheduleCloudSync(4000);
}

function persistSync() {
  if (!saveSyncState(syncState)) {
    toast('Could not save sync state — storage is full or blocked', 'error');
  }
  renderSyncStatus();
}

/**
 * Header pill on the first page: is this synced to family, right
 * now? Cloud state first, WhatsApp sharing second. Tap opens Sync.
 */
function renderFamilySyncPill() {
  const pill = $('familySyncPill');
  if (!pill) return;
  const pending =
    unsyncedEntries(state.history, syncState).length + unsyncedTombstones(syncState).length;
  const view = familySyncStatusText({
    cloudEnabled: cloudState.enabled,
    cloudPending: cloudState.pending,
    // Silent renewal without a token keeps the calm sign-in pill;
    // syncing only once a token exists and Drive work is running.
    cloudBusy: cloudBusy && Boolean(cloudToken.get()),
    cloudError: Boolean(cloudError),
    cloudSignInNeeded: cloudSignInNeeded && !cloudToken.get(),
    cloudChecking: cloudCheckingSignIn && !cloudToken.get(),
    online: navigator.onLine !== false,
    lastSyncedAt: cloudState.lastSyncedAt,
    messagePending: pending,
    // Appearance (theme/text size) is never in the shared-settings
    // hash, and settings only count as unsynced once sharing is in
    // use — a fresh phone stays calm "Saved on this phone".
    settingsPending: sharingInUse({
      cloudEnabled: cloudState.enabled,
      lastShareAt: syncState.lastShareAt,
      lastSyncAt: syncState.lastSync ? syncState.lastSync.at : null,
      sharedCount: Object.keys(syncState.shared || {}).length
    }) && settingsSharePending(state.settings, state.quickCarbs, syncState),
    sharingUsed: sharingInUse({
      cloudEnabled: cloudState.enabled,
      lastShareAt: syncState.lastShareAt,
      lastSyncAt: syncState.lastSync ? syncState.lastSync.at : null,
      sharedCount: Object.keys(syncState.shared || {}).length
    }),
    lastShareAt: Math.max(
      syncState.lastShareAt || 0,
      syncState.lastSync ? syncState.lastSync.at : 0) || null
  });
  pill.dataset.tone = view.tone;
  setText('familySyncText', view.text);
  pill.setAttribute('aria-label', `${view.text}. Open the Sync tab.`);
  pill.title = view.text;
}

/** Last-synced / unsynced indicator in the Family sync card. */
const SHARE_CHOICE_KEY = 'glycobalance_share_choice_v1';
function storedShareChoice() {
  try { const v = localStorage.getItem(SHARE_CHOICE_KEY); return ['google','whatsapp','phone'].includes(v) ? v : null; } catch { return null; }
}
function defaultShareChoice() {
  if (cloudState.enabled || pendingInvite) return 'google';
  return storedShareChoice() || (syncState.lastShareAt ? 'whatsapp' : 'phone');
}
function applyShareChoice(choice = shareChoice || defaultShareChoice()) {
  shareChoice = ['google','whatsapp','phone'].includes(choice) ? choice : 'phone';
  // An active Google sync or invite must never be hidden by an old choice.
  if (cloudState.enabled || pendingInvite) shareChoice = 'google';
  for (const [id, value] of [['syncChoiceCloud','google'],['syncChoiceMessage','whatsapp'],['syncChoicePhone','phone']]) {
    $(id)?.setAttribute('aria-pressed', String(shareChoice === value));
  }
  if ($('cloudSyncCard')) $('cloudSyncCard').hidden = shareChoice !== 'google';
  if ($('messageSyncCard')) $('messageSyncCard').hidden = shareChoice !== 'whatsapp';
  if ($('phoneOnlyCard')) $('phoneOnlyCard').hidden = shareChoice !== 'phone';
  return shareChoice;
}
function setShareChoice(choice, { save = true } = {}) {
  shareChoice = choice;
  if (save) { try { localStorage.setItem(SHARE_CHOICE_KEY, choice); } catch {} }
  return applyShareChoice(choice);
}
function renderSyncStatus() {
  renderFamilySyncPill();
  const node = $('syncStatus');
  if (!node && !$('logSyncReminder')) return;
  const pending =
    unsyncedEntries(state.history, syncState).length + unsyncedTombstones(syncState).length;
  const settingsPending = settingsSharePending(state.settings, state.quickCarbs, syncState);
  const inUse = sharingInUse({
    cloudEnabled: cloudState.enabled,
    lastShareAt: syncState.lastShareAt,
    lastSyncAt: syncState.lastSync ? syncState.lastSync.at : null,
    sharedCount: Object.keys(syncState.shared || {}).length
  });
  const parts = [];
  if (syncState.lastSync) {
    const when = new Date(syncState.lastSync.at);
    parts.push(
      `Last message merged ${when.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ` +
        `${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} — ` +
        `${syncState.lastSync.added} added, ${syncState.lastSync.updated} updated, ` +
        `${syncState.lastSync.duplicates} already present.`
    );
  }
  parts.push(
    pending
      ? `${pending} ${pending === 1 ? 'entry is' : 'entries are'} saved on this phone, not shared yet.`
      : settingsPending
        ? 'Settings have changed since the last share. They are saved on this phone, not shared yet.'
        : inUse
          ? 'Everything in this log and all settings has been shared from this phone.'
          : 'Everything is saved on this phone. Nothing has been shared yet — sharing is optional.'
  );
  if (pending && settingsPending) {
    parts.push('Settings have also changed since the last share.');
  }
  if (node) node.textContent = parts.join(' ');

  // Plain timestamps, "never" when there is nothing to show yet.
  const cloudLine = lastSyncLine('Last synced (cloud)', cloudState.lastSyncedAt);
  const messageLine = lastSyncLine('Last shared (message)', syncState.lastShareAt);
  setText('syncTimestamps', `${cloudLine} · ${messageLine}`);
  setText('logSyncTimes', inUse ? `${cloudLine} · ${messageLine}` : '');
  setText('cloudLastSynced', cloudState.enabled ? cloudLine : 'Last synced (cloud): never — automatic sync is off');
  setText('messageLastShared', messageLine);

  applyShareChoice();

  renderCloudSync();

  // Slim reminder at the top of the Log tab — hidden entirely
  // until sharing/cloud is actually in use. Saved-here and
  // not-shared-yet are worded as the two separate facts they are.
  const reminderBar = $('logSyncReminder');
  const reminderText = $('logSyncReminderText');
  if (reminderBar && reminderText) {
    reminderBar.hidden = !inUse;
    if (inUse) {
      const lastActivity = Math.max(
        syncState.lastSync ? syncState.lastSync.at : 0,
        syncState.lastShareAt || 0,
        cloudState.lastSyncedAt || 0
      );
      const reminder = syncReminderText({
        pending,
        settingsPending,
        cloudEnabled: cloudState.enabled,
        lastActivityLabel: lastActivity
          ? `last synced/shared ${new Date(lastActivity).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${new Date(lastActivity).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
          : null
      });
      reminderText.textContent = reminder.text;
      reminderBar.classList.toggle('is-pending', reminder.tone === 'pending');
      reminderBar.classList.toggle('is-synced', reminder.tone === 'synced');
      reminderBar.setAttribute('aria-label', `${reminder.text}. Open the Sync tab.`);
    }
  }
}

function exportData() {
  const blob = new Blob([JSON.stringify(buildExport(state), null, 2)], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: `pipsteady-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Backup exported');
}

/**
 * Hand text to the native share sheet (WhatsApp, Messages, Mail…),
 * falling back to the clipboard. Returns 'shared' | 'copied' |
 * 'cancelled' | 'failed'. Cancelling is silent, not an error.
 */
async function shareText(title, text, copiedMessage) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
      toast('Sharing failed — try copying instead', 'error');
      return 'failed';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(copiedMessage);
    return 'copied';
  } catch {
    toast('Sharing is not available in this browser', 'error');
    return 'failed';
  }
}

/**
 * Share a family-sync update (or the full log): readable summary
 * plus the importable sync block family merge into their log.
 * Entries are marked synced only when the share sheet completes
 * without cancellation. That detection is best-effort: the Web
 * Share API resolving means an app was chosen, not that the message
 * was definitely sent in WhatsApp — duplicates are harmless either
 * way because merge dedupes by entry ID. A cancelled share leaves
 * entries unsynced, so the next update includes them again.
 */
async function shareFamilyUpdate({ full = false } = {}) {
  const built = buildSyncShareMessage(state.history, state.settings, syncState, {
    full,
    appVersion: APP_VERSION,
    quickCarbs: state.quickCarbs,
    setupCompleted: !setupPending
  });
  if (built.tooLarge) {
    toast(
      'This log is too large for one message — share the backup file instead. Nothing was truncated.',
      'error'
    );
    return 'failed';
  }
  if (!built.text) {
    toast(
      full
        ? 'Nothing logged yet to share'
        : 'Everything is already shared — no new entries or settings changes'
    );
    return 'failed';
  }
  let shareMessage = built.text;
  // Optional encrypted Dexcom login (Settings toggle, off by
  // default). The passphrase is asked for now, used once to encrypt,
  // and never stored. It travels as a separate block after the sync
  // block, so older app versions still import the log and ignore it.
  if (dexcomLogin && dexcomLogin.shareLogin) {
    const prompt = await promptPassphrase({
      title: 'Encrypt Dexcom login for family?',
      body:
        'Type the family passphrase to include the Dexcom login, encrypted, ' +
        'in this share. Family members need the same passphrase to unlock it, so share ' +
        'the passphrase separately from this message. Anyone with both gets ' +
        'the full Dexcom account login. The passphrase is not stored.',
      confirm: true,
      okLabel: 'Include and share',
      skipLabel: 'Share without it',
      validate: (passphrase) =>
        passphrase.length >= DEXCOM_PASSPHRASE_MIN
          ? null
          : `Use at least ${DEXCOM_PASSPHRASE_MIN} characters — a short phrase is better than one word.`
    });
    if (prompt.action === 'cancel') return 'cancelled';
    if (prompt.action === 'ok') {
      try {
        const bundle = await encryptDexcomLogin(dexcomLogin, prompt.passphrase);
        shareMessage = `${built.text}\n\n${buildDexcomShareBlock(bundle)}`;
      } catch (error) {
        toast(error && error.message ? error.message : 'Could not encrypt the Dexcom login', 'error');
        return 'failed';
      }
    }
  }
  const result = await shareText(
    full ? 'Pipsteady full log sync' : 'Pipsteady family update',
    shareMessage,
    'Family update copied — paste it into WhatsApp or any message'
  );
  if (result === 'shared') {
    markShared(syncState, built.included, built.includedTombstones, Date.now(), built.settingsHash);
    persistSync();
  }
  return result;
}

/**
 * Share the readable log summary only (no importable data) via the
 * native share sheet. It does not import automatically anywhere.
 */
async function shareLogSummary() {
  const { text } = buildLogSummary(state.history);
  if (!text) {
    toast('Nothing logged in the last 7 days to share');
    return;
  }
  await shareText(
    'Pipsteady log',
    text,
    'Log summary copied — paste it into WhatsApp or any message'
  );
}

/**
 * Share the JSON backup as a file via the native share sheet when
 * supported, otherwise fall back to the download export. Sending the
 * file (e.g. on WhatsApp) does not import it automatically — it only
 * imports if someone manually imports it in Pipsteady.
 */
async function shareBackupFile() {
  const filename = `pipsteady-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(buildExport(state), null, 2)], filename, {
    type: 'application/json'
  });
  if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ title: 'Pipsteady backup', files: [file] });
    } catch (err) {
      if (err && err.name === 'AbortError') return; // user cancelled
      toast('Sharing failed — downloading the backup instead', 'error');
      exportData();
    }
    return;
  }
  exportData();
}


/* --------------------------------------------------- family cloud sync */

function persistCloud() {
  cloudToken.setPersistEnabled(cloudState.enabled);
  scheduleCloudTokenRenewal();
  if (!saveCloudState(cloudState)) {
    toast('Could not save cloud sync state — storage is full or blocked', 'error');
  }
  renderCloudSync();
}

function cloudLocalSnapshot() {
  return {
    history: state.history,
    settings: state.settings,
    quickCarbs: state.quickCarbs,
    syncState,
    glucose: { readings: glucoseHistory.readings, smbg: glucoseHistory.smbg },
    dexcomLogin,
    // Synced non-sensitive restore flag. A fresh copy that has not
    // finished/restored setup must not claim example settings are set up.
    setupCompleted: !setupPending
  };
}

function applyCloudLocal(merged, info = {}) {
  state.history = merged.history;
  syncState.tombstones = merged.syncState.tombstones;
  if (merged.glucose) {
    glucoseHistory.readings = merged.glucose.readings;
    glucoseHistory.smbg = merged.glucose.smbg;
    persistGlucoseHistory();
  }
  if (info.dexcomLogin) {
    const incoming = info.dexcomLogin;
    const changed = !dexcomLogin ||
      dexcomLogin.account !== incoming.account ||
      dexcomLogin.password !== incoming.password ||
      dexcomLogin.region !== incoming.region;
    if (changed) {
      // Saved to this phone's separate Dexcom key. Cloud inclusion
      // is automatic; only the main account can change/unlink it.
      dexcomLogin = {
        ...incoming,
        shareLogin: Boolean(dexcomLogin && dexcomLogin.shareLogin)
      };
      saveDexcomLogin(dexcomLogin);
      dexcomEditingAccount = false;
      renderDexcomSettings(`Dexcom login received by family cloud sync (${dexcomLogin.account}).`);
    }
  }
  ketoneRequirement = null;
  saveState(state);
  saveSyncState(syncState);
  renderSettings();
  renderSlotOptions();
  renderQuickCarbs();
  renderHistory();
  recalculate();
  renderSyncStatus();
}

function renderCloudSettingsReview() {
  const panel = $('cloudSettingsReview');
  const list = $('cloudSettingsList');
  if (!panel || !list) return;
  const pending = cloudState.enabled ? cloudState.pendingSettings : null;
  panel.hidden = !pending;
  if (!pending) {
    cloudSettingsRenderedHash = null;
    return;
  }
  const renderKey = `${pending.hash}:${sharedSettingsHash(state.settings, state.quickCarbs)}`;
  if (cloudSettingsRenderedHash === renderKey) return;
  cloudSettingsRenderedHash = renderKey;
  list.replaceChildren();
  const diff = diffSharedSettings(state.settings, state.quickCarbs, pending.settings);
  if (!diff.changes.length) {
    list.append(el('p', {
      className: 'share-note',
      textContent: 'Settings already match — tap OK to clear this notice.'
    }));
    return;
  }
  for (const change of diff.changes) {
    const box = el('input', { type: 'checkbox', checked: true });
    box.dataset.settingId = change.id;
    box.setAttribute('aria-label', `Accept setting change: ${change.label}`);
    list.append(el('label', { className: 'sync-setting-change' }, [
      box,
      el('span', { textContent: change.label })
    ]));
  }
}


/**
 * Browser install notice is information only. It never disables
 * sign-in or sync controls: using Pipsteady in a browser is a valid
 * choice, just a separate copy from the installed app.
 */
function updateBrowserInstallButton() {
  const installBtn = $('syncBrowserInstallBtn');
  if (installBtn) installBtn.hidden = !(deferredInstall && !isInstalledApp());
}

function renderAppContextGuidance() {
  const guidance = appContextGuidance({
    standalone: isInstalledApp(),
    platform: installPlatform()
  });
  setText('setupContextTitle', guidance.title);
  setText('setupContextText', guidance.setupText);
  setText('syncContextNote', guidance.syncText);
  const warning = $('syncBrowserWarning');
  if (warning) {
    const show = Boolean(guidance.syncWarning) && !installState.syncInstallNoticeSeenAt;
    warning.hidden = !show;
    if (show) {
      setText('syncBrowserWarningTitle', guidance.syncWarning.title);
      setText('syncBrowserWarningNote', guidance.syncWarning.note);
      const steps = $('syncBrowserWarningSteps');
      if (steps) {
        steps.replaceChildren(
          ...guidance.syncWarning.steps.map((step) => el('li', { textContent: step }))
        );
      }
    }
  }
  const dismissBtn = $('syncBrowserDismissBtn');
  if (dismissBtn && !dismissBtn.dataset.noticeBound) {
    dismissBtn.dataset.noticeBound = '1';
    dismissBtn.addEventListener('click', () => {
      installState.syncInstallNoticeSeenAt = Date.now();
      persistInstallState();
      if (warning) warning.hidden = true;
    });
  }
  const installBtn = $('syncBrowserInstallBtn');
  if (installBtn && !installBtn.dataset.noticeBound) {
    installBtn.dataset.noticeBound = '1';
    installBtn.addEventListener('click', async () => {
      await promptInstall();
      updateBrowserInstallButton();
    });
  }
  updateBrowserInstallButton();
  return guidance;
}

function renderCloudSync() {
  const status = $('cloudStatus');
  if (!status) return;
  renderAppContextGuidance();
  setText(
    'cloudLastSynced',
    cloudState.enabled
      ? lastSyncLine('Last synced (cloud)', cloudState.lastSyncedAt)
      : 'Last synced (cloud): never — automatic sync is off'
  );
  const diagEl = $('cloudDiag');
  if (diagEl) { const dt = cloudState.enabled ? cloudDiagText(cloudDiag) : ''; diagEl.hidden = !dt; diagEl.textContent = dt; }
  const view = cloudStatusText(cloudState, {
    online: navigator.onLine !== false,
    signedIn: Boolean(cloudToken.get()),
    busy: cloudBusy,
    error: cloudError,
    signInNeeded: cloudSignInNeeded && !cloudToken.get(),
    checking: cloudCheckingSignIn && !cloudToken.get()
  });
  status.textContent = view.text;
  status.className = `share-note cloud-tone-${view.tone}`;
  // Sync errors persist in this banner until dismissed or the next
  // action — never only in a toast that fades before it can be read
  // or screenshotted.
  const banner = $('cloudErrorBanner');
  if (banner) {
    banner.hidden = !cloudError;
    setText('cloudErrorText', cloudError || '');
    const detail = $('cloudErrorDetail');
    if (detail) {
      detail.hidden = !cloudErrorDetail;
      detail.textContent = cloudErrorDetail
        ? `Code for support (safe to screenshot): ${cloudErrorDetail}` : '';
    }
  }
  for (const id of ['cloudSetupBtn', 'cloudJoinBtn', 'cloudFoundJoinBtn', 'cloudStartNewBtn']) {
    const btn = $(id);
    if (btn) btn.disabled = cloudBusy || cloudTestRunning;
  }
  // Empty/cancelled Picker recovery: never a dead end. Names the
  // account that was signed in and offers the three real routes.
  const recovery = $('cloudJoinRecovery');
  if (recovery) {
    recovery.hidden = !cloudJoinRecovery || cloudState.enabled;
    if (cloudJoinRecovery) {
      setText('cloudJoinRecoveryBody',
        `Google showed no family file${cloudJoinRecovery.email
          ? ` for ${cloudJoinRecovery.email}` : ' for the account you signed in with'}. ` +
        'That usually means the file was shared with a different Google ' +
        'account, or have not been shared yet. Nothing was joined and ' +
        'nothing changed. Check the account, ask family to share the one sync ' +
        'file with that exact email, then try again — or use the invite ' +
        'link or code family sent you.');
    }
    for (const id of ['cloudJoinRetryBtn', 'cloudJoinSwitchAccountBtn', 'cloudJoinInviteCodeBtn']) {
      const btn = $(id);
      if (btn) btn.disabled = cloudBusy;
    }
  }
  // Existing files found for this Google account: Join is the
  // primary (only obvious) route; creating new is demoted behind
  // the found panel's explicit secondary button.
  const foundPanel = $('cloudFoundPanel');
  const showFound = Boolean(!cloudState.enabled && cloudFoundFiles && cloudFoundFiles.found);
  if (foundPanel) foundPanel.hidden = !showFound;
  // Ask first: existing account (restore on a new phone / after
  // deleting the app) or brand-new family. Only the chosen route
  // shows, so nobody starts a second family by mistake. A found
  // file answers the question by itself and hides both routes.
  const question = $('cloudAccountQuestion');
  if (question) question.hidden = showFound || Boolean(pendingInvite);
  const existingPanel = $('cloudExistingPanel');
  if (existingPanel) existingPanel.hidden = showFound || cloudAccountChoice !== 'existing';
  const newPanel = $('cloudNewPanel');
  if (newPanel) newPanel.hidden = showFound || cloudAccountChoice !== 'new';
  $('cloudExistingChoiceBtn')?.setAttribute('aria-pressed', String(cloudAccountChoice === 'existing'));
  $('cloudNewChoiceBtn')?.setAttribute('aria-pressed', String(cloudAccountChoice === 'new'));
  const testBtn = $('cloudTestBtn');
  if (testBtn) {
    // Demoted until an account/sync exists or an error needs diagnosing.
    const testWrap = $('cloudTestWrap');
    if (testWrap) testWrap.hidden = !(cloudState.enabled || cloudError || cloudTestSteps);
    testBtn.disabled = cloudTestRunning || cloudBusy;
    testBtn.textContent = cloudTestRunning
      ? 'Testing Google connection…' : 'Test Google connection';
  }
  renderCloudTestResults();
  // Sync set up: action first — cloud card above the chooser, chooser
  // hidden, status + Sign in & sync / Sync now at the very top.
  const syncView = $('view-sync');
  const chooser = $('syncChooserCard');
  const cloudCard = $('cloudSyncCard');
  if (syncView && chooser && cloudCard) {
    if (cloudState.enabled) {
      syncView.insertBefore(cloudCard, chooser);
      chooser.hidden = true;
    } else {
      syncView.insertBefore(chooser, cloudCard);
      chooser.hidden = false;
    }
  }
  const topAction = $('cloudTopAction');
  if (topAction) topAction.hidden = !cloudState.enabled;
  const off = $('cloudOffPanel');
  const on = $('cloudOnPanel');
  if (off) off.hidden = cloudState.enabled;
  if (on) on.hidden = !cloudState.enabled;
  const signIn = $('cloudSignInBtn');
  if (signIn) signIn.hidden = Boolean(cloudToken.get());
  const signInCard = $('cloudSignInCard');
  if (signInCard) {
    signInCard.hidden = !(cloudState.enabled && cloudSignInNeeded && !cloudToken.get() && !cloudBusy);
  }
  const signInSyncBtn = $('cloudSignInSyncBtn');
  if (signInSyncBtn) signInSyncBtn.disabled = cloudBusy;
  const syncNow = $('cloudSyncNowBtn');
  if (syncNow) {
    syncNow.disabled = cloudBusy;
    syncNow.textContent = cloudBusy ? 'Syncing…' : 'Sync now';
  }
  const mainLink = $('cloudShareMainLink');
  if (mainLink) mainLink.href = driveFileLink(cloudState.mainFileId);
  const credHint = $('cloudCredentialHint');
  if (credHint) credHint.hidden = cloudState.enabled;
  const ctxNote = $('syncContextNote');
  if (ctxNote && cloudState.enabled) ctxNote.hidden = true;
  const credState = $('cloudCredentialState');
  if (credState) {
    credState.textContent = pendingInvite || cloudJoinPreview
      ? 'Not joined yet. An invite link does not log you in: sign in with Google, pick the one family file, type the family passphrase, then check the preview and tap Merge.'
      : cloudState.enabled
        ? '✓ Already set up on this device. No passphrase needed each time. Google may ask you to sign in again now and then.'
        : 'Not joined on this device yet. Joining asks for Google sign-in first, then the family passphrase in the box Pipsteady shows. Nothing merges until you check the preview.';
  }
  renderInviteBanner();
  renderInvitePanel();
  updateBrowserInstallButton();
  renderFamilySyncPill();
  // Refresh Dexcom lock UI only when ownership state actually
  // changes (e.g. a sync verifies this is the main account), so a
  // half-typed Dexcom password is never cleared by a re-render.
  const lockKey = `${cloudState.enabled}:${cloudState.role}`;
  if (lockKey !== dexcomLockKey) {
    dexcomLockKey = lockKey;
    renderDexcomSettings();
  }
  renderCloudSettingsReview();
}

let inviteQrForLink = null;
let inviteStep1Done = false;

/** Owner invite panel: link, code and on-device QR for these files. */
function renderInvitePanel() {
  const panel = $('cloudInvitePanel');
  if (!panel) return;
  const invite = canShowInvitePanel({ cloudState, pendingInvite, joinPreview: cloudJoinPreview })
    ? makeInvite(cloudState) : null;
  panel.hidden = !invite;
  const ownerOnly = canManageFamilySync(cloudState);
  for (const id of ['cloudChangePassBtn','cloudResetPassBtn','recoveryCodeDetails']) {
    const el = $(id); if (el) el.hidden = cloudState.enabled && !ownerOnly;
  }
  const resetNote = $('cloudResetPassNote'); if (resetNote) resetNote.hidden = cloudState.enabled && !ownerOnly;
  const memberNote = $('cloudInviteMemberNote');
  if (memberNote) memberNote.hidden = !(cloudState.enabled && !invite && !pendingInvite && !cloudJoinPreview);
  if (!invite) return;
  const base = `${window.location.origin}${window.location.pathname}`;
  const link = buildInviteLink(base, invite);
  const linkInput = $('cloudInviteLink');
  if (linkInput && linkInput.value !== link) linkInput.value = link || '';
  const codeInput = $('cloudInviteCode');
  const code = encodeInviteCode(invite);
  if (codeInput && codeInput.value !== code) codeInput.value = code || '';
  const qrBox = $('cloudInviteQr');
  if (qrBox && link && inviteQrForLink !== link) {
    inviteQrForLink = link;
    // Generated on this device only; if QR fails the link still works.
    qrBox.innerHTML = inviteQrSvg(link) || '';
  }
  const shareBtn = $('cloudInviteShareBtn');
  if (shareBtn) shareBtn.disabled = cloudBusy;
  const step1 = $('cloudInviteStep1');
  if (step1) step1.classList.toggle('is-done', inviteStep1Done);
  const doneTag = $('cloudInviteStep1Done');
  if (doneTag) doneTag.hidden = !inviteStep1Done;
}

/** Receiver invite banner (link opened or code pasted). */
function renderInviteBanner() {
  const banner = $('cloudInviteBanner');
  if (!banner) return;
  const show = Boolean(pendingInvite || inviteBannerMessage);
  banner.hidden = !show;
  if (!show) return;
  if (inviteBannerMessage) setText('cloudInviteBannerBody', inviteBannerMessage);
  const joinBtn = $('cloudInviteJoinBtn');
  if (joinBtn) {
    joinBtn.hidden = !pendingInvite;
    joinBtn.disabled = cloudBusy;
  }
}

const CLOUD_SETUP_KEY = 'glycobalance_cloudsync_setup_v1';

function cloudErrorInfo(error, fallback) {
  return {
    message: error && error.message ? error.message : fallback,
    detail: error && error.detail
      ? `${error.code || 'error'} · ${error.detail}`
      : (error && error.code ? String(error.code) : null)
  };
}

function setCloudError(error, fallback, { suffix = '' } = {}) {
  const info = cloudErrorInfo(error, fallback);
  if (error && error.code === 'signin-needed') {
    // Expired token / background sync: calm amber, no red banner,
    // no duplicate message. One tap on Sync now signs in again.
    cloudSignInNeeded = true;
    cloudError = null;
    cloudErrorDetail = null;
    renderCloudSync();
    return info;
  }
  const message = info.message + suffix;
  if (cloudError === message && cloudErrorDetail === info.detail) {
    renderCloudSync();
    return info; // same error again: shown once, not re-announced
  }
  cloudError = message;
  cloudErrorDetail = info.detail;
  renderCloudSync();
  // Bring the persistent banner into view; it stays until dismissed.
  $('cloudErrorBanner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  return info;
}

function setCloudProgress(text) {
  const node = $('cloudProgress');
  if (!node) return;
  node.hidden = !text;
  node.textContent = text || '';
}

function clearCloudError() {
  cloudError = null;
  cloudErrorDetail = null;
  cloudSignInNeeded = false;
}

function renderCloudTestResults() {
  const box = $('cloudTestResults');
  if (!box) return;
  box.hidden = !cloudTestSteps;
  if (!cloudTestSteps) return;
  box.replaceChildren();
  for (const step of cloudTestSteps) {
    const mark = step.status === 'ok' ? '✓' : step.status === 'fail' ? '✗'
      : step.status === 'running' ? '…' : '–';
    box.append(el('p', {
      className: `share-note cloud-test-step cloud-test-${step.status}`,
      textContent: `${mark} ${step.label}${step.detail ? ` — ${step.detail}` : ''}`
    }));
  }
}

function loadCloudSetupProgress() {
  try {
    const raw = localStorage.getItem(CLOUD_SETUP_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}

function saveCloudSetupProgress(progress) {
  try {
    if (progress) localStorage.setItem(CLOUD_SETUP_KEY, JSON.stringify(progress));
    else localStorage.removeItem(CLOUD_SETUP_KEY);
  } catch { /* setup still works without resume */ }
}

const GOOGLE_GSI_SRC = 'https://accounts.google.com/gsi/client';

const GOOGLE_PICKER_SRC = 'https://apis.google.com/js/api.js';

function loadGoogleScriptOnce(src) {
  const label = src === GOOGLE_PICKER_SRC ? 'Google file picker' : 'Google sign-in';
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    const timer = setTimeout(() => {
      script.remove();
      const error = new Error(`${label} took too long to load.`);
      error.code = 'signin-load';
      error.detail = `loading ${label} script timed out`;
      reject(error);
    }, 15000);
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      const error = new Error(`${label} could not load.`);
      error.code = 'signin-load';
      error.detail = `loading ${label} script failed`;
      reject(error);
    };
    document.head.append(script);
  });
}

/**
 * Load a Google script with retries. A single failed load (a
 * transient Private Relay/network hiccup, or a blocker) must not
 * strand sync until the app is reopened: failures are not cached,
 * and each attempt is a fresh script element. The final failure is
 * reported distinctly as a sign-in load problem, in plain words,
 * with no advice to change phone settings.
 */
function loadGoogleScript(src) {
  if (!googleScriptPromises[src]) {
    googleScriptPromises[src] = (async () => {
      let lastError = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, attempt * 700));
        try {
          await loadGoogleScriptOnce(src);
          return;
        } catch (error) {
          lastError = error;
        }
      }
      delete googleScriptPromises[src];
      if (src === GOOGLE_PICKER_SRC) {
        const error = new Error(
          'The Google file picker could not load on this phone. Nothing was changed. ' +
          'Tap Join again to retry — if the family sync file is already visible to this ' +
          'Google account, Pipsteady joins those without the picker.');
        error.code = 'picker-load';
        error.detail = 'loading Google file picker script failed after 3 attempts';
        throw error;
      }
      if (src === GOOGLE_GSI_SRC) {
        const info = googleSignInErrorInfo('script_load');
        const error = new Error(info.message);
        error.code = info.code;
        error.detail = `${info.detail} after 3 attempts`;
        throw error;
      }
      throw lastError;
    })();
  }
  return googleScriptPromises[src];
}

function ensureGoogleTokenClient() {
  if (!window.google?.accounts?.oauth2) return null;
  if (!googleTokenClient) {
    googleTokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GOOGLE_SCOPE,
      prompt: '',
      ...(cloudState.accountHint ? { login_hint: cloudState.accountHint } : {}),
      callback: (response) => {
        const done = googleTokenResolver;
        googleTokenResolver = null;
        if (!done) return;
        if (response && response.access_token) {
          if (!tokenResponseGrantsDriveScope(response)) {
            if (!cloudToken.get()) cloudToken.clear(); // never wipe a still-valid pass
            googleForceConsentNext = true;
            const info = googleSignInErrorInfo('scope_missing', { interactive: done.interactive });
            const error = new Error(info.message);
            error.code = info.code;
            error.detail = info.detail;
            done.reject(error);
            return;
          }
          cloudToken.set(response.access_token, Number(response.expires_in));
          cloudDiag = { ...cloudDiag, tokenExpiresAt: cloudToken.expiresAt };
          saveCloudDiag(cloudDiag);
          cloudSignInNeeded = false;
          cloudCheckingSignIn = false;
          captureAccountHint();
          scheduleCloudTokenRenewal();
          done.resolve(cloudToken.get());
        } else {
          const info = googleSignInErrorInfo(
            (response && response.error) || 'no_token',
            { interactive: done.interactive });
          const error = new Error(info.message);
          error.code = info.code;
          error.detail = info.detail;
          done.reject(error);
        }
      },
      error_callback: (err) => {
        const done = googleTokenResolver;
        googleTokenResolver = null;
        if (!done) return;
        const info = googleSignInErrorInfo(
          err && err.type ? String(err.type) : 'unknown',
          { interactive: done.interactive });
        const error = new Error(info.message);
        error.code = info.code;
        error.detail = info.detail;
        done.reject(error);
      }
    });
  }
  return googleTokenClient;
}

/**
 * Warm up Google sign-in when the Sync tab opens: load the GIS
 * script and create the token client ahead of any tap, so the tap
 * handler can call requestAccessToken synchronously inside the
 * user gesture. On iOS a popup opened after an await can lose
 * popup permission; a synchronous request from the tap does not.
 * Failure here is silent — the tap itself retries and reports.
 * Owner setup never loads the Picker script (apis.google.com);
 * only Join/pick does.
 */
function preloadGoogleSignIn() {
  if (googleTokenClient) return;
  loadGoogleScript(GOOGLE_GSI_SRC)
    .then(() => { ensureGoogleTokenClient(); })
    .catch(() => { /* reported properly on the tap */ });
}

/** Warm the Picker script on Sync open so Join does not stall on it. */
function preloadGooglePicker() {
  if (cloudState.enabled) return;
  loadGoogleScript(GOOGLE_PICKER_SRC).catch(() => { /* reported on tap */ });
}

/**
 * After sign-in, check for sync files already visible to this
 * Google account and remember them for steering. Returns the
 * findExistingCloudFiles result. Throws on Drive failure so the
 * caller stops with a persistent error instead of creating
 * duplicates blind.
 */
async function checkExistingCloudFiles() {
  const existing = await findExistingCloudFiles(cloudDrive());
  cloudFoundFiles = existing.found ? existing : null;
  renderCloudSync();
  return existing;
}

/**
 * Ask Google for a Drive token. Deliberately NOT async: when the
 * token client is ready (preloaded on the Sync tab), the popup
 * request starts synchronously in the tap handler, preserving the
 * iOS user gesture. Only a cold start awaits the script load.
 * prompt '' shows consent/account choice only when needed;
 * 'none' is the silent app-open attempt; forceConsent re-asks
 * after a scope-missing failure.
 */
function requestGoogleToken({ interactive = false, forceConsent = false, silentRenewal = false, selectAccount = false } = {}) {
  if (interactive && googleForceConsentNext) {
    forceConsent = true;
    googleForceConsentNext = false;
  }
  const existing = cloudToken.get();
  if (existing && !silentRenewal && !selectAccount) return Promise.resolve(existing);
  if (googleTokenResolver) {
    // One sign-in request at a time; a second caller waits for the
    // same outcome instead of overwriting the resolver.
    return new Promise((resolve, reject) => {
      const prev = googleTokenResolver;
      googleTokenResolver = {
        interactive: prev.interactive || interactive,
        resolve: (v) => { prev.resolve(v); resolve(v); },
        reject: (e) => { prev.reject(e); reject(e); }
      };
    });
  }
  if (!interactive && !silentRenewal) {
    // Background/automatic sync NEVER opens a sign-in window — not
    // even a silent prompt:'none' one, which iOS blocks without a
    // tap and reports as popup_failed_to_open. No token means calm
    // sign-in-needed; the popup only ever comes from a direct tap.
    const info = googleSignInErrorInfo('interaction_required', { interactive: false });
    const error = new Error(info.message);
    error.code = info.code;
    error.detail = info.detail;
    return Promise.reject(error);
  }
  const start = () => new Promise((resolve, reject) => {
    const client = ensureGoogleTokenClient();
    if (!client) {
      const info = googleSignInErrorInfo('script_load', { interactive });
      const error = new Error(info.message);
      error.code = info.code;
      error.detail = 'Google sign-in library unavailable';
      reject(error);
      return;
    }
    googleTokenResolver = { resolve, reject, interactive };
    try {
      client.requestAccessToken({
        // Background renewal uses prompt 'none': it must never open
        // a sign-in window on app open. Only a direct tap may use
        // '' (account/consent if needed) or forced consent.
        prompt: selectAccount ? 'select_account'
          : forceConsent ? 'consent' : silentRenewal ? 'none' : '',
        // A deliberate account switch must not be steered back to
        // the remembered account by the login hint.
        ...(!selectAccount && cloudState.accountHint
          ? { hint: cloudState.accountHint, login_hint: cloudState.accountHint } : {})
      });
    } catch (err) {
      googleTokenResolver = null;
      const info = googleSignInErrorInfo('unknown', { interactive });
      const error = new Error(info.message);
      error.code = info.code;
      error.detail = `sign-in: ${(err && err.name) || 'start failed'}`;
      reject(error);
    }
  });
  if (googleTokenClient || window.google?.accounts?.oauth2) return start();
  return loadGoogleScript(GOOGLE_GSI_SRC).then(start);
}

let accountHintCaptureBusy = false;
async function captureAccountHint() {
  if (accountHintCaptureBusy || !cloudToken.get()) return;
  accountHintCaptureBusy = true;
  try {
    const about = await cloudDrive().getAbout();
    if (about.emailAddress && about.emailAddress !== cloudState.accountHint) {
      cloudState.accountHint = about.emailAddress;
      saveCloudState(cloudState);
      googleTokenClient = null; // rebuild with login_hint next request
    }
  } catch { /* hint is best-effort only */ } finally { accountHintCaptureBusy = false; }
}

/** Silent renewal with one retry; records plain diagnostic. */
async function silentRenewalWithRetry() {
  cloudCheckingSignIn = true;
  renderCloudSync(); renderSyncStatus();
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1500));
    try {
      const token = await requestGoogleToken({ silentRenewal: true });
      cloudDiag = { ...cloudDiag, lastSilentAt: Date.now(), lastSilentOk: true, lastSilentCode: null, tokenExpiresAt: cloudToken.expiresAt };
      saveCloudDiag(cloudDiag);
      cloudCheckingSignIn = false;
      return token;
    } catch (error) { lastError = error; }
  }
  cloudDiag = { ...cloudDiag, lastSilentAt: Date.now(), lastSilentOk: false, lastSilentCode: (lastError && (lastError.detail || lastError.code)) || 'unknown' };
  saveCloudDiag(cloudDiag);
  cloudCheckingSignIn = false;
  throw lastError;
}

/**
 * Proactive renewal: ~5 minutes before the token expires, while
 * the app is open and visible, ask Google for a fresh token with
 * prompt ''. Where the browser allows it (existing Google session)
 * this is silent; where iOS blocks it without a tap, the failure
 * is calm — no red error — and the Sign in & sync card appears at
 * expiry. Never a popup the user must deal with unprompted beyond
 * Google's own brief window where the platform permits it.
 */
function scheduleCloudTokenRenewal() {
  clearTimeout(cloudTokenRenewalTimer);
  clearTimeout(cloudTokenExpiryTimer);
  if (!cloudState.enabled) return;
  const delay = cloudTokenRenewalDelayMs(cloudToken);
  if (delay === null) return;
  cloudTokenRenewalTimer = setTimeout(async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      await silentRenewalWithRetry();
      scheduleCloudTokenRenewal();
      if (cloudState.pending) runCloudSync();
    } catch {
      // Retry quietly in 4 minutes while pass still valid, then at expiry calm card.
      if (cloudToken.expiresAt - Date.now() > 5 * 60 * 1000) {
        cloudTokenRenewalTimer = setTimeout(() => scheduleCloudTokenRenewal(), 4 * 60 * 1000);
      }
      // Calm: current token may still have minutes left. At expiry,
      // show the one-tap Sign in & sync card; changes stay queued.
      const ms = Math.max(0, cloudToken.expiresAt - Date.now());
      cloudTokenExpiryTimer = setTimeout(() => {
        if (!cloudToken.get() && cloudState.enabled) {
          cloudSignInNeeded = true;
          cloudState.pending = true;
          saveCloudState(cloudState);
          renderCloudSync();
          renderSyncStatus();
        }
      }, ms + 250);
    }
  }, delay);
}

/**
 * Stephen: force sync at every open, foreground return and update.
 * Valid token -> sync now (pill shows syncing -> synced). Expired
 * -> one silent renewal attempt where allowed, else the Sign in &
 * sync card/pill shows immediately and changes stay queued.
 * Debounced so open+foreground+online firing together sync once.
 */
function forceCloudSync(reason = 'open') {
  if (!cloudState.enabled) return Promise.resolve(false);
  const now = Date.now();
  if (navigator.onLine === false) {
    cloudState.pending = true;
    cloudCheckingSignIn = false;
    renderCloudSync();
    renderSyncStatus();
    return Promise.resolve(false); // online event retries; no debounce spent
  }
  if (!cloudToken.get() && now < cloudSilentRenewalBlockedUntil &&
      !['online', 'update', 'queued'].includes(reason)) {
    cloudSignInNeeded = true;
    cloudCheckingSignIn = false;
    renderCloudSync();
    renderSyncStatus();
    return Promise.resolve(false);
  }
  if (cloudBusy) {
    cloudSyncQueuedAfterBusy = true;
    return Promise.resolve(false);
  }
  if (now - lastForcedCloudSyncAt < 10000 && reason !== 'update' && reason !== 'queued') {
    return Promise.resolve(false);
  }
  lastForcedCloudSyncAt = now;
  return runCloudSync({ allowSilentRenewal: true });
}

function cloudDrive() {
  return new DriveClient({ getToken: () => cloudToken.get() });
}

async function runCloudSync({ interactive = false, announce = false, allowSilentRenewal = false } = {}) {
  if (!cloudState.enabled) return false;
  if (cloudBusy) {
    cloudSyncQueuedAfterBusy = true;
    return false;
  }
  if (navigator.onLine === false) {
    cloudState.pending = true;
    cloudError = null;
    cloudErrorDetail = null;
    cloudSignInNeeded = !cloudToken.get();
    persistCloud();
    if (announce) toast('Offline — changes are queued on this phone');
    return false;
  }
  cloudBusy = true;
  cloudError = null;
  cloudErrorDetail = null;
  // Do not clear cloudSignInNeeded here: until a token exists the
  // pill must stay calmly on sign-in, not flicker to synced/syncing.
  renderCloudSync();
  const attempt = async (firstTry) => {
    if (!cloudToken.get()) {
      if (interactive && firstTry) {
        // Straight to the interactive request, synchronously in the
        // tap, so iOS popup permission is preserved. A silent attempt
        // first would spend the gesture and the real popup could be
        // blocked.
        await requestGoogleToken({ interactive: true });
      } else if (allowSilentRenewal || !firstTry) {
        // Silent renewal where the platform allows it; failure maps
        // to calm sign-in-needed, never a red popup-blocked error.
        await silentRenewalWithRetry();
      } else {
        await requestGoogleToken({ interactive: false });
      }
    }
    return syncCloudOnce({
      drive: cloudDrive(),
      cloudState,
      getLocal: cloudLocalSnapshot,
      applyLocal: applyCloudLocal
    });
  };
  try {
    let summary;
    try {
      summary = await attempt(true);
    } catch (error) {
      if (error && error.code === 'auth-expired') {
        // Token rejected mid-sync (401): wipe it, try one silent
        // renewal, then retry once. Merge/dedupe makes the retry
        // safe even if part of the first attempt uploaded.
        cloudToken.clear();
        summary = await attempt(false);
      } else {
        throw error;
      }
    }
    cloudSignInNeeded = false;
    cloudCheckingSignIn = false;
    cloudSilentRenewalBlockedUntil = 0;
    persistCloud();
    // Cloud state/settings already on this copy count as set up. This
    // covers a re-added app whose install flags were lost but whose
    // cloud join/settings were restored; a pending/rejected settings
    // review still has to be settled first.
    if (setupPending && !summary.settingsPending &&
        summary.setupCompleted !== false && !cloudState.settingsRejectedHash) {
      saveSettingsConfirmed();
      markSetupCompleted();
    }
    if (summary.glucoseError) {
      cloudError = summary.glucoseError;
      cloudErrorDetail = summary.glucoseErrorDetail || null;
      renderCloudSync();
      $('cloudErrorBanner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (announce && !summary.glucoseError) {
      toast(summary.viewOnly
        ? 'Family updates received (view-only — this phone cannot upload)'
        : 'Synced with Google Drive');
    }
    return true;
  } catch (error) {
    if (error && (error.code === 'auth-expired' || error.code === 'scope')) {
      cloudToken.clear();
      if (error.code === 'scope') googleForceConsentNext = true;
    }
    cloudState.pending = true;
    saveCloudState(cloudState);
    if (error && (error.code === 'signin-needed' || error.code === 'auth-expired')) {
      // Calm amber + one-tap card, never a red banner for expiry.
      cloudSignInNeeded = true;
      cloudCheckingSignIn = false;
      cloudSilentRenewalBlockedUntil = Date.now() + 5 * 60 * 1000;
      cloudError = null;
      cloudErrorDetail = null;
      renderCloudSync();
    } else {
      setCloudError(error, 'Cloud sync failed. Changes stay queued on this phone.');
    }
    return false;
  } finally {
    cloudBusy = false;
    renderCloudSync();
    renderSyncStatus();
    if (cloudSyncQueuedAfterBusy && cloudState.enabled) {
      cloudSyncQueuedAfterBusy = false;
      setTimeout(() => forceCloudSync('queued'), 500);
    }
  }
}

/** Queue a sync after a local change; never blocks logging. */
function scheduleCloudSync(delay = 3000) {
  if (!cloudState.enabled) return;
  if (cloudBusy) { cloudSyncQueuedAfterBusy = true; return; }
  cloudState.pending = true;
  saveCloudState(cloudState);
  renderCloudSync();
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => runCloudSync(), delay);
}

async function setupCloudSync({ forceNew = false } = {}) {
  if (cloudBusy) return;
  clearCloudError();
  setCloudProgress('Setting up cloud sync — step 1 of 3: sign in with Google.');
  renderCloudSync();
  try {
    // Synchronous popup request inside the tap (see requestGoogleToken).
    // Owner setup uses GIS + Drive only — never the Picker/api.js.
    await requestGoogleToken({ interactive: true });
  } catch (error) {
    setCloudProgress(null);
    setCloudError(error, 'Google sign-in did not finish.');
    return;
  }
  if (!forceNew) {
    setCloudProgress('Checking whether a family sync file already exists in this Google account…');
    let existing;
    try {
      existing = await checkExistingCloudFiles();
    } catch (error) {
      setCloudProgress(null);
      setCloudError(error, 'Could not check Google Drive for an existing family sync file. Nothing was created — tap Set up again to retry.');
      return;
    }
    if (decideCloudStart({ existing, intent: 'setup' }) === 'join-found') {
      setCloudProgress(
        'A family sync file already exists in this Google account, so this device ' +
        'should join that family sync instead of starting a new one. Tap ' +
        '“Join this family sync” below.');
      renderCloudSync();
      $('cloudFoundPanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
  }
  setCloudProgress('Setting up cloud sync — step 2 of 3: choose the family passphrase.');
  const prompt = await promptPassphrase({
    title: 'Choose a family passphrase',
    body:
      'Family phones need this passphrase to join. It encrypts the one sync file ' +
      'so Google cannot read it, and it is remembered on each phone after joining. ' +
      'Share it with family separately. If it is forgotten, the cloud copy cannot be ' +
      'unlocked — phones keep their own data and sync can be reset with a new passphrase.',
    confirm: true,
    okLabel: 'Create encrypted sync file',
    validate: (passphrase) => {
      const strength = passphraseStrength(passphrase);
      return strength.ok ? null : strength.label;
    }
  });
  if (prompt.action !== 'ok') { setCloudProgress(null); return; }
  setCloudProgress('Setting up cloud sync — step 3 of 3: creating “Pipsteady family sync” in Google Drive…');
  cloudBusy = true;
  clearCloudError();
  renderCloudSync();
  try {
    cloudState = await createCloudFiles({
      drive: cloudDrive(),
      passphrase: prompt.passphrase,
      local: cloudLocalSnapshot(),
      resume: loadCloudSetupProgress(),
      onProgress: saveCloudSetupProgress
    });
    saveCloudSetupProgress(null);
    setCloudProgress(null);
    persistCloud();
    toast('Cloud sync is on. Invite family below — one file to share.');
    if (setupPending) {
      // Creating a brand-new family sync from a fresh copy does not
      // restore ratios — setup is still owed before calculating.
      setupDeferredForImport = false;
      showSetupOverlay();
    } else {
      switchTab('sync');
    }
  } catch (error) {
    if (error && (error.code === 'auth-expired' || error.code === 'scope')) {
      cloudToken.clear();
      if (error.code === 'scope') googleForceConsentNext = true;
    }
    setCloudProgress(null);
    setCloudError(error, 'Cloud sync setup failed.', {
      suffix: ' Tap Set up again to resume — the file already created will be reused, not duplicated.'
    });
  } finally {
    cloudBusy = false;
    renderCloudSync();
  }
}

function cleanupPickerOverlay() {
  // A Picker that fails to initialise, or whose Cancel never calls
  // back, can leave its overlay covering the app ("can't click
  // anywhere"). Remove any leftover Picker DOM so the app is
  // usable again. Body-level nodes only, so app elements with
  // "picker" in their class (meal-icon-picker) are never touched.
  document.querySelectorAll('.picker-dialog, .picker-dialog-bg, .picker-dialog-shim')
    .forEach((node) => node.remove());
  document.querySelectorAll('body > iframe, body > div').forEach((node) => {
    const src = node.getAttribute?.('src') || '';
    const cls = typeof node.className === 'string' ? node.className : '';
    if (/docs\.google\.com\/picker|drive\.google\.com\/picker/.test(src) ||
        /(^|\s)picker(-|\s|$)/.test(cls)) {
      node.remove();
    }
  });
  $('pickerEscapeBtn')?.remove();
}

async function pickDriveFiles({ multi = false, fileIds = '' } = {}) {
  await requestGoogleToken({ interactive: true });
  await loadGoogleScript(GOOGLE_PICKER_SRC);
  await withCloudTimeout(
    new Promise((resolve, reject) => {
      if (!window.gapi?.load) {
        reject(new Error('Google file picker is not available.'));
        return;
      }
      window.gapi.load('picker', { callback: resolve, onerror: reject });
    }),
    15000,
    'The Google file picker took too long to open. Nothing was changed — tap Join again to retry.',
    'picker-load'
  ).catch((error) => {
    cleanupPickerOverlay();
    if (error && error.code) throw error;
    const wrapped = new Error(
      'The Google file picker could not open on this phone. Nothing was changed — tap Join again to retry.');
    wrapped.code = 'picker-load';
    wrapped.detail = 'picker library failed to initialise';
    throw wrapped;
  });
  const token = cloudToken.get();
  if (!token || !window.google?.picker) {
    cleanupPickerOverlay();
    const error = new Error(
      'The Google file picker is not available on this phone. Nothing was changed — tap Join again to retry.');
    error.code = 'picker-load';
    error.detail = 'picker unavailable after load';
    throw error;
  }
  return withCloudTimeout(new Promise((resolve) => {
    const picker = window.google.picker;
    const builder = new picker.PickerBuilder();
    if (fileIds) {
      // Invite join: pre-navigate to exactly the invited files.
      // Google excludes files this account cannot access, so an
      // empty/short picker means "not shared to this account".
      // No MIME filter here: the IDs are exact, and an extra filter
      // could only hide a file Google would otherwise show.
      const inviteView = new picker.DocsView(picker.ViewId.DOCS)
        .setSelectFolderEnabled(false);
      if (typeof inviteView.setFileIds === 'function') {
        inviteView.setFileIds(fileIds);
      }
      // No setFileIds support: fall through with an unfiltered view
      // rather than a search prefilter that can hide shared files.
      builder.addView(inviteView);
    } else {
      // Two views: files shared with this account AND files this
      // account owns. Owned-only or shared-only filtering left the
      // owner (same account as the first phone) staring at an empty
      // or ghosted picker with their own files hidden.
      // Deliberately NO search query and NO MIME prefilter: the
      // prefilled "GlycoBalance" search showed "No items" in
      // Shared with me even though the sync files keep that legacy
      // name in Drive after the Pipsteady rename. An unfiltered
      // list can be searched by the person, and picked files are
      // checked by exact name afterwards.
      const sharedView = new picker.DocsView(picker.ViewId.DOCS)
        .setSelectFolderEnabled(false)
        .setOwnedByMe(false);
      const ownView = new picker.DocsView(picker.ViewId.DOCS)
        .setSelectFolderEnabled(false)
        .setOwnedByMe(true);
      builder.addView(sharedView).addView(ownView);
    }
    builder
      .setOAuthToken(token)
      .setOrigin(window.location.origin)
      .setDeveloperKey(GOOGLE_API_KEY)
      .setAppId(GOOGLE_APP_ID)
      .setTitle('Select the one Pipsteady family sync file')
      .setCallback((data) => {
        if (data.action === picker.Action.PICKED) {
          cleanupPickerOverlay();
          resolve((data.docs || []).map((doc) => ({ id: doc.id, name: doc.name || '' })));
        } else if (data.action === picker.Action.CANCEL) {
          cleanupPickerOverlay();
          resolve([]);
        }
      });
    if (multi) builder.enableFeature(picker.Feature.MULTISELECT_ENABLED);
    builder.build().setVisible(true);
    // Our own escape hatch, above Google's overlay: if their
    // Cancel does nothing, this always gets the person back to
    // Pipsteady with the recovery guidance. Sits clear of the
    // Picker's own Cancel/Select footer.
    const escapeBtn = el('button', {
      type: 'button',
      id: 'pickerEscapeBtn',
      className: 'picker-escape-btn',
      textContent: 'Stuck? Close Google picker'
    });
    escapeBtn.addEventListener('click', () => {
      cleanupPickerOverlay();
      resolve([]);
    });
    document.body.append(escapeBtn);
  }), 120000,
  'The Google file picker did not finish. Nothing was changed — tap Join again to retry. ' +
  'If it keeps happening, the family sync file may need sharing with this Google account first.',
  'picker-timeout').catch((error) => {
    cleanupPickerOverlay();
    throw error;
  });
}

function identifyPickedFiles(docs) {
  // Exact fixed Drive names only (new or legacy). The Picker is unfiltered (no
  // search/MIME trap), so a wrong pick must be refused plainly
  // instead of silently joining some other file. Invite joins
  // match by file ID and never rely on names.
  const main = docs.find((d) => d.name === CLOUD_MAIN_FILE_NAME || d.name === CLOUD_LEGACY_MAIN_FILE_NAME) || null;
  const glucose = docs.find((d) => d.name === CLOUD_GLUCOSE_FILE_NAME) || null;
  return { main, glucose };
}

async function joinCloudSync(invite = null, { selectAccount = false } = {}) {
  if (cloudBusy) return;
  const cleanInvite = invite ? makeInvite(invite) : null;
  cloudJoinRecovery = null;
  clearCloudError();
  setCloudProgress(cleanInvite
    ? 'Joining from your invite — step 1 of 3: sign in with your own Google account.'
    : 'Joining family cloud sync — step 1 of 3: sign in and check for the family sync file.');
  let docs = null;
  cloudBusy = true;
  renderCloudSync();
  try {
    // Token request starts in the tap gesture where possible.
    await requestGoogleToken({ interactive: true, selectAccount });
    // Name the account in every later message: an empty Picker is
    // almost always "wrong account / not shared to this account",
    // and the person needs the exact email to check or share to.
    try {
      const about = await cloudDrive().getAbout();
      cloudJoinAccountEmail = about.emailAddress || null;
      if (cloudJoinAccountEmail) captureAccountHint();
    } catch { cloudJoinAccountEmail = cloudState.accountHint || null; }
    const accountLine = cloudJoinAccountEmail
      ? `Signed in as ${cloudJoinAccountEmail} (if no password was asked, this browser was already signed in to Google). The family passphrase is still needed in step 2. ` : '';
    if (cleanInvite) {
      // Same account as the first phone, or files already granted:
      // join directly and never open the Picker at all. An invite
      // on the owner's second phone must not strand them staring
      // at Google's empty "No documents" picker.
      const existing = await checkExistingCloudFiles().catch(() => null);
      if (existing && existing.main && existing.main.id === cleanInvite.mainFileId) {
        docs = [existing.main,
          existing.glucose && existing.glucose.id === cleanInvite.glucoseFileId
            ? existing.glucose : null].filter(Boolean)
          .map((f) => ({ id: f.id, name: f.name || '' }));
        setCloudProgress(`${accountLine}Family sync file found — joining those.`);
      } else {
        // Invite join: the picker is pre-navigated to exactly the
        // invited files. One Select tap grants drive.file access.
        // Files not shared to this account are excluded by Google,
        // which shows as "No documents" — say so before it opens,
        // so Cancel reads as the way out, not a frozen app.
        setCloudProgress(
          `${accountLine}Google will now show one family sync file from your ` +
          'invite — tap that one file, then tap Select. If Google says ' +
          '“No documents”, tap Cancel: the file is not shared with ' +
          'this account yet, and Pipsteady will show what to check.');
        docs = await pickDriveFiles({ multi: false, fileIds: invitePickerFileIds(cleanInvite) });
      }
    } else {
      // Files already visible to this account (same account as the
      // first phone, or previously picked) join directly — no
      // Picker needed, so no picker ghosting can strand the join.
      const existing = await checkExistingCloudFiles();
      if (decideCloudStart({ existing, intent: 'join' }) === 'join-found') {
        docs = [existing.main, existing.glucose].filter(Boolean)
          .map((f) => ({ id: f.id, name: f.name || '' }));
        setCloudProgress(`${accountLine}Family sync file found in this Google account — joining those.`);
      } else {
        setCloudProgress(
          `${accountLine}No family sync file is visible to this Google ` +
          'account yet, so the Google file picker will open — pick the ' +
          `one file named “${CLOUD_MAIN_FILE_NAME}” ` +
          `(older families: “${CLOUD_LEGACY_MAIN_FILE_NAME}”). ` +
          'If Google says “No documents”, tap ' +
          'Cancel: the file is not shared with this account yet, and ' +
          'Pipsteady will show what to check. An invite link or code ' +
          'from family makes this step easier.');
        docs = await pickDriveFiles({ multi: false });
      }
    }
  } catch (error) {
    setCloudProgress(null);
    if (error && String(error.code || '').startsWith('picker')) {
      cloudJoinRecovery = { invite: cleanInvite, email: cloudJoinAccountEmail };
    }
    setCloudError(error, 'Could not start joining family cloud sync.');
    return;
  } finally {
    cloudBusy = false;
    renderCloudSync();
  }
  if (cleanInvite) {
    const picked = identifyInvitedFiles(docs, cleanInvite);
    if (picked.missingMain) {
      setCloudProgress(null);
      cloudJoinRecovery = { invite: cleanInvite, email: cloudJoinAccountEmail };
      setCloudError(
        new Error(
          'Google showed no family file' +
          (cloudJoinAccountEmail ? ` for ${cloudJoinAccountEmail}` : '') +
          ', so nothing was joined and nothing changed. The sync file is ' +
          'probably shared with a different Google account, or has ' +
          'not been shared yet. Ask the person who invited you to share ' +
          'it with ' +
          (cloudJoinAccountEmail || 'the account you just signed in with') +
          ' (on their phone: Sync → Invite a family member → Share sync ' +
          'files with them), then try again below. Or use a different ' +
          'Google account if you signed in with the wrong one.'),
        'Invite files not shared to this account.');
      $('cloudJoinRecovery')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    docs = [picked.main, picked.glucose].filter(Boolean);
  } else if (!docs.length) {
    setCloudProgress(null);
    cloudJoinRecovery = { invite: null, email: cloudJoinAccountEmail };
    setCloudError(
      new Error(
        'No file was picked, so nothing was joined and nothing changed. ' +
        'If Google said “No documents”, the family file is not shared ' +
        'with ' + (cloudJoinAccountEmail || 'the account you signed in with') +
        ' yet. Ask family to share it with that exact email, use a ' +
        'different Google account, or paste the invite code family sent you.'),
      'Join cancelled.');
    $('cloudJoinRecovery')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  const { main, glucose } = cleanInvite
    ? { main: docs[0], glucose: docs[1] || null }
    : identifyPickedFiles(docs);
  if (!main) {
    setCloudProgress(null);
    cloudJoinRecovery = { invite: cleanInvite, email: cloudJoinAccountEmail };
    setCloudError(new Error(
      `That was not the family sync file, so nothing was joined. Pick the ` +
      `one file named “${CLOUD_MAIN_FILE_NAME}” ` +
      `(older families: “${CLOUD_LEGACY_MAIN_FILE_NAME}”), ` +
      'then try again below. If you cannot see them, they have not been ' +
      'shared with ' + (cloudJoinAccountEmail || 'this Google account') + ' yet.'),
    'Pick the family sync file.');
    return;
  }
  setCloudProgress('Joining family cloud sync — step 2 of 3: enter the family passphrase.');
  let preview = null;
  const prompt = await promptPassphrase({
    title: 'Enter the family passphrase',
    body:
      'This unlocks the encrypted family sync file on this phone. ' +
      'Nothing merges until you check the preview and tap Merge.',
    okLabel: 'Unlock and preview',
    validate: async (passphrase) => {
      try {
        preview = await previewCloudJoin({
          drive: cloudDrive(),
          mainFileId: main.id,
          passphrase
        });
        return null;
      } catch (error) {
        if (error && (error.code === 'auth-expired' || error.code === 'scope')) cloudToken.clear();
        if (cleanInvite && error && (error.code === 'not-found' || error.code === 'forbidden')) {
          return 'Google would not open the family sync file for this account. ' +
            'It may have been unshared or deleted, or you signed in with a ' +
            'different account than the one it was shared with. Ask family to ' +
            'share it again with this account, then try the invite again. ' +
            'Nothing was changed.';
        }
        const base = error && error.message ? error.message : 'That passphrase did not unlock it.';
        return `${base} Forgotten it? ${FORGOT_PASSPHRASE_GUIDANCE}`;
      }
    }
  });
  if (prompt.action !== 'ok' || !preview) { setCloudProgress(null); return; }
  setCloudProgress('Joining family cloud sync — step 3 of 3: check the preview, then tap OK — merge and join.');
  let glucoseFile = glucose;
  if (glucoseFile) {
    try {
      const drive = cloudDrive();
      const envelope = parseCloudEnvelopeText(await drive.downloadText(glucoseFile.id), 'glucose');
      validateCloudGlucosePlaintext(await decryptCloudEnvelope(envelope, preview.masterSecret));
    } catch {
      setCloudError(
        new Error('The old separate glucose file could not be unlocked — joining with the one sync file.'),
        'Old glucose file could not be unlocked.');
      glucoseFile = null;
    }
  }
  const plan = planSyncMerge(state.history, preview.incoming.share, syncState.tombstones);
  cloudJoinPreview = { ...preview, mainFileId: main.id, glucoseFileId: glucoseFile ? glucoseFile.id : null, plan };
  setText(
    'cloudJoinBody',
    `${plan.added} new ${plan.added === 1 ? 'entry' : 'entries'}, ` +
      `${plan.updated} updated/deleted, ${plan.duplicates} already present. ` +
      ((glucoseFile || preview.incoming.glucose)
        ? 'Glucose history is included in the same file. '
        : 'Glucose history will join the same file on the next sync from a family phone. ') +
      (preview.meta.canEdit
        ? 'This phone will be able to upload its own logs.'
        : 'This is view-only access — this phone can receive updates but cannot upload.')
  );
  const list = $('cloudJoinSettingsList');
  if (list) {
    list.replaceChildren();
    const diff = diffSharedSettings(state.settings, state.quickCarbs, preview.incoming.share.settings);
    if (!diff.changes.length) {
      list.append(el('p', { className: 'share-note', textContent: 'Settings already match.' }));
    }
    for (const change of diff.changes) {
      const box = el('input', { type: 'checkbox', checked: true });
      box.dataset.settingId = change.id;
      box.setAttribute('aria-label', `Accept setting change: ${change.label}`);
      list.append(el('label', { className: 'sync-setting-change' }, [
        box,
        el('span', { textContent: change.label })
      ]));
    }
  }
  if (setupPending) {
    setText(
      'cloudJoinBody',
      `${$('cloudJoinBody')?.textContent || ''} Accepting the ticked clinical ` +
      'settings restores your setup, so the ratio setup will not run again. ' +
      'You will still acknowledge the disclaimer on this copy.'
    );
  }
  const dexcomRow = $('cloudJoinDexcomRow');
  if (dexcomRow) dexcomRow.hidden = !preview.incoming.dexcom;
  const panel = $('cloudJoinPreview');
  if (panel) panel.hidden = false;
  panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('cloudJoinTitle')?.focus({ preventScroll: true });
}

async function mergeCloudJoin() {
  if (!cloudJoinPreview || cloudBusy) return;
  const preview = cloudJoinPreview;
  const share = preview.incoming.share;
  const fresh = planSyncMerge(state.history, share, syncState.tombstones);
  state.history = fresh.merged;
  syncState.tombstones = fresh.tombstones;
  if (preview.incoming.glucose) {
    const mergedGlucose = mergeCloudGlucose(
      { readings: glucoseHistory.readings, smbg: glucoseHistory.smbg },
      preview.incoming.glucose);
    glucoseHistory.readings = mergedGlucose.readings;
    glucoseHistory.smbg = mergedGlucose.smbg;
    persistGlucoseHistory();
  }
  const acceptedIds = [
    ...document.querySelectorAll('#cloudJoinSettingsList input[type="checkbox"]:checked')
  ].map((box) => box.dataset.settingId);
  const settingsDiff = diffSharedSettings(state.settings, state.quickCarbs, share.settings);
  const applied = applySharedSettings(state.settings, state.quickCarbs, share.settings, acceptedIds);
  state.settings = applied.settings;
  state.quickCarbs = applied.quickCarbs;
  const resultHash = sharedSettingsHash(state.settings, state.quickCarbs);
  cloudState = joinedCloudState({
    mainFileId: preview.mainFileId,
    glucoseFileId: preview.glucoseFileId,
    envelope: preview.envelope,
    masterSecret: preview.masterSecret,
    canEdit: preview.meta.canEdit,
    ownedByMe: preview.meta.ownedByMe,
    settingsBaseHash: resultHash === share.settingsHash ? share.settingsHash : null
  });
  if (resultHash !== share.settingsHash) {
    cloudState.settingsRejectedHash = share.settingsHash;
    cloudState.settingsRejectedLocalHash = resultHash;
  }
  if (preview.incoming.dexcom) {
    dexcomLogin = {
      ...preview.incoming.dexcom,
      shareLogin: Boolean(dexcomLogin && dexcomLogin.shareLogin)
    };
    saveDexcomLogin(dexcomLogin);
    dexcomEditingAccount = false;
    renderDexcomSettings(`Dexcom login set up on this phone from family cloud sync (${dexcomLogin.account}).`);
  }
  cloudJoinPreview = null;
  pendingInvite = null;
  inviteBannerMessage = null;
  setCloudProgress(null);
  const panel = $('cloudJoinPreview');
  if (panel) panel.hidden = true;
  ketoneRequirement = null;
  saveState(state);
  saveSyncState(syncState);
  persistCloud();
  renderSettings();
  renderSlotOptions();
  renderQuickCarbs();
  renderHistory();
  recalculate();
  toast(`Joined family cloud sync: ${fresh.added} added, ${fresh.updated} updated/deleted.`);
  const setupRestored = setupRestoredBySyncedSettings({
    incomingSettings: share.settings,
    setupCompleted: share.setupCompleted,
    changeIds: settingsDiff.changes.map((change) => change.id),
    acceptedIds,
    resultMatchesIncoming: resultHash === share.settingsHash
  });
  if (setupPending && setupRestored) {
    saveSettingsConfirmed();
    markSetupCompleted();
    switchTab('calc');
  } else if (setupPending) {
    setupDeferredForImport = false;
    toast('Family sync joined, but some clinical settings were not accepted, so setup is still needed before calculating.', 'error');
    showSetupOverlay();
  }
  runCloudSync({ announce: false });
}

async function applyCloudSettingsReview() {
  const pending = cloudState.pendingSettings;
  if (!pending) return;
  const acceptedIds = [
    ...document.querySelectorAll('#cloudSettingsList input[type="checkbox"]:checked')
  ].map((box) => box.dataset.settingId);
  const settingsDiff = diffSharedSettings(state.settings, state.quickCarbs, pending.settings);
  const applied = applySharedSettings(state.settings, state.quickCarbs, pending.settings, acceptedIds);
  state.settings = applied.settings;
  state.quickCarbs = applied.quickCarbs;
  const resultHash = sharedSettingsHash(state.settings, state.quickCarbs);
  if (resultHash === pending.hash) {
    cloudState.settingsBaseHash = pending.hash;
    cloudState.settingsRejectedHash = null;
    cloudState.settingsRejectedLocalHash = null;
  } else {
    cloudState.settingsRejectedHash = pending.hash;
    cloudState.settingsRejectedLocalHash = resultHash;
  }
  cloudState.pendingSettings = null;
  cloudSettingsRenderedHash = null;
  cloudState.pending = true;
  saveState(state);
  persistCloud();
  renderSettings();
  renderSlotOptions();
  renderQuickCarbs();
  recalculate();
  toast('Settings review saved');
  const setupRestored = setupRestoredBySyncedSettings({
    incomingSettings: pending.settings,
    setupCompleted: pending.setupCompleted,
    changeIds: settingsDiff.changes.map((change) => change.id),
    acceptedIds,
    resultMatchesIncoming: resultHash === pending.hash
  });
  if (setupPending && setupRestored) {
    saveSettingsConfirmed();
    markSetupCompleted();
    switchTab('calc');
  } else if (setupPending) {
    setupDeferredForImport = false;
    showSetupOverlay();
  }
  runCloudSync();
}

async function changeCloudPassphrase() {
  if (!canManageFamilySync(cloudState)) { toast('Only the main family owner can change the passphrase or sharing. Ask the owner.', 'error'); return; }
  if (cloudBusy) return;
  if (!(await requireDestructivePin('Changing the family passphrase'))) return;
  if (!cloudState.canEdit) {
    toast('This phone has view-only access. The file owner must change the passphrase.', 'error');
    return;
  }
  const ok = await confirmAction({
    title: 'Change the family passphrase?',
    body:
      'The cloud files will be re-encrypted with the new passphrase. Every other ' +
      'family phone must disconnect and join again with the new passphrase. ' +
      'Anyone removed from sharing keeps whatever is already on their phone.',
    okLabel: 'Change passphrase'
  });
  if (!ok) return;
  const prompt = await promptPassphrase({
    title: 'Choose the new family passphrase',
    body: 'Share it with family separately. It is remembered on this phone after the change.',
    confirm: true,
    okLabel: 'Re-encrypt cloud files',
    validate: (passphrase) => {
      const strength = passphraseStrength(passphrase);
      return strength.ok ? null : strength.label;
    }
  });
  if (prompt.action !== 'ok') return;
  // Merge the latest cloud data first, under the old key.
  if (!(await runCloudSync({ interactive: true }))) return;
  if (cloudState.pendingSettings) {
    toast('Review the settings change from another phone first, then change the passphrase.', 'error');
    return;
  }
  cloudBusy = true;
  renderCloudSync();
  try {
    const familySalt = newFamilySalt();
    const masterSecret = await deriveMasterSecret(prompt.passphrase, familySalt);
    const local = cloudLocalSnapshot();
    const drive = cloudDrive();
    if (cloudState.glucoseFileId) {
      const glucoseEnvelope = await encryptCloudEnvelope({
        kind: 'glucose',
        plaintext: buildCloudGlucosePlaintext(local.glucose, { deviceId: syncState.deviceId }),
        masterSecret,
        familySalt,
        deviceId: syncState.deviceId,
        revision: cloudState.lastRevision + 1
      });
      await drive.updateFile(cloudState.glucoseFileId, JSON.stringify(glucoseEnvelope));
    }
    const built = buildCloudMainPlaintext(local, {
      dexcomLogin: dexcomLogin || null,
      glucoseFileId: cloudState.glucoseFileId
    });
    const mainEnvelope = await encryptCloudEnvelope({
      kind: 'main',
      plaintext: built.plaintext,
      masterSecret,
      familySalt,
      deviceId: syncState.deviceId,
      revision: cloudState.lastRevision + 1
    });
    await drive.updateFile(cloudState.mainFileId, JSON.stringify(mainEnvelope));
    cloudState.familySalt = familySalt;
    cloudState.masterKey = b64urlEncode(masterSecret);
    cloudState.settingsBaseHash = built.settingsHash;
    cloudState.pendingSettings = null;
    cloudState.pending = false;
    cloudState.lastSyncedAt = Date.now();
    cloudError = null;
    persistCloud();
    toast('Passphrase changed. Family phones must join again with the new passphrase.');
  } catch (error) {
    if (error && (error.code === 'auth-expired' || error.code === 'scope')) cloudToken.clear();
    saveCloudState(cloudState);
    setCloudError(error, 'Passphrase change failed.');
  } finally {
    cloudBusy = false;
    renderCloudSync();
  }
}


/**
 * Forgotten-passphrase reset. No back door: the old cloud copy
 * stays locked forever without the passphrase. This starts the
 * cloud copy again from THIS phone's log and settings under a new
 * passphrase. PIN-gated like other destructive actions, Google
 * sign-in proves authority over the files, and local data is the
 * source — never deleted. Owner/edit phones re-encrypt the same
 * shared files (sharing and invites keep working); view-only or
 * not-yet-joined phones create fresh files and become the owner
 * of the new sync. Every other family phone must disconnect and
 * join again with the new passphrase.
 */
async function resetFamilySync({ override = false } = {}) {
  if (cloudState.enabled && !canManageFamilySync(cloudState)) { toast('Only the main family owner can reset the passphrase or sharing. Ask the owner.', 'error'); return; }
  if (cloudBusy) return;
  if (!override && !(await requireDestructivePin('Resetting family sync with a new passphrase'))) return;
  const joined = cloudState.enabled;
  const ok = await confirmAction({
    title: 'Forgot the passphrase? Reset family sync?',
    body:
      'There is no back door: nobody, including us, can unlock the old ' +
      'cloud copy without the passphrase. Resetting starts the cloud ' +
      'copy again from this phone\u2019s log and settings, locked with a ' +
      'new passphrase you choose. Nothing on this phone is deleted. ' +
      (joined && cloudState.canEdit
        ? 'The same shared files will be re-locked with the new ' +
          'passphrase, so sharing stays in place. '
        : joined
          ? 'This phone is view-only, so it cannot re-lock the family ' +
            'files. Resetting here creates new files in your Google ' +
            'account and this phone becomes the owner of the new sync; ' +
            'the old files stay for their owner to delete in Drive. '
          : 'If this Google account owns the family files, they will ' +
            'be re-locked with the new passphrase. Otherwise new files ' +
            'are created in this account and this phone becomes the ' +
            'owner of the new sync. ') +
      'Every other family phone must disconnect and join again with ' +
      'the new passphrase. Only reset from a phone whose log and ' +
      'settings are up to date.',
    okLabel: 'Reset with a new passphrase'
  });
  if (!ok) return;
  clearCloudError();
  setCloudProgress('Resetting family sync — step 1 of 3: sign in with Google.');
  renderCloudSync();
  try {
    await requestGoogleToken({ interactive: true });
  } catch (error) {
    setCloudProgress(null);
    setCloudError(error, 'Google sign-in did not finish, so nothing was reset.');
    return;
  }
  let mainFileId = joined ? cloudState.mainFileId : null;
  let glucoseFileId = joined ? cloudState.glucoseFileId : null;
  let canEdit = joined ? Boolean(cloudState.canEdit) : false;
  if (!joined) {
    // Owner on a new/second phone: find their files and re-lock
    // those, so family sharing survives the reset.
    try {
      const existing = await checkExistingCloudFiles();
      if (existing && existing.main) {
        const meta = await cloudDrive().getMeta(existing.main.id);
        if (meta && meta.canEdit) {
          mainFileId = existing.main.id;
          glucoseFileId = existing.glucose ? existing.glucose.id : null;
          canEdit = true;
        }
      }
    } catch { /* fall through to fresh files */ }
  }
  setCloudProgress('Resetting family sync — step 2 of 3: choose the new family passphrase.');
  const prompt = await promptPassphrase({
    title: 'Choose the new family passphrase',
    body:
      'Family phones need this new passphrase to join again. Write it ' +
      'down somewhere safe this time, and tell family separately — it ' +
      'is never in the invite link.',
    confirm: true,
    okLabel: 'Reset family sync',
    validate: (passphrase) => {
      const strength = passphraseStrength(passphrase);
      return strength.ok ? null : strength.label;
    }
  });
  if (prompt.action !== 'ok') { setCloudProgress(null); return; }
  setCloudProgress('Resetting family sync — step 3 of 3: re-locking the cloud copy from this phone\u2019s data…');
  cloudBusy = true;
  renderCloudSync();
  try {
    const result = await resetCloudSyncFiles({
      drive: cloudDrive(),
      passphrase: prompt.passphrase,
      local: cloudLocalSnapshot(),
      mainFileId, glucoseFileId, canEdit,
      role: joined ? cloudState.role : 'owner'
    });
    cloudState = result.state;
    saveCloudSetupProgress(null);
    cloudJoinPreview = null;
    pendingInvite = null;
    inviteBannerMessage = null;
    cloudSignInNeeded = false;
    cloudCheckingSignIn = false;
    cloudError = null;
    cloudErrorDetail = null;
    setCloudProgress(null);
    persistCloud();
    renderCloudSync();
    toast(result.reusedFiles
      ? 'Family sync reset with the new passphrase. Other phones: disconnect, then join again with the new passphrase.'
      : 'New family sync created with the new passphrase. Invite family from this phone; other phones disconnect and join the new sync.');
    $('cloudInvitePanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (error) {
    if (error && (error.code === 'auth-expired' || error.code === 'scope')) cloudToken.clear();
    setCloudProgress(null);
    setCloudError(error, 'Family sync reset failed. Your log and settings on this phone are untouched.');
  } finally {
    cloudBusy = false;
    renderCloudSync();
  }
}

async function disconnectCloudSync() {
  if (!cloudState.enabled) return;
  if (!(await requireDestructivePin('Disconnecting cloud sync on this phone'))) return;
  const ok = await confirmAction({
    title: 'Disconnect cloud sync on this phone?',
    body:
      'The remembered passphrase key and file links will be wiped from this phone. ' +
      'Your log, settings and glucose history stay here, and the encrypted files ' +
      'stay in Google Drive for family. You can join again later with the passphrase.',
    okLabel: 'Disconnect'
  });
  if (!ok) return;
  clearTimeout(cloudSyncTimer);
  clearTimeout(cloudTokenRenewalTimer);
  clearTimeout(cloudTokenExpiryTimer);
  cloudState = clearCloudState();
  cloudToken.setPersistEnabled(false);
  cloudToken.clear();
  clearCloudDiag(); cloudDiag = loadCloudDiag(); cloudCheckingSignIn = false; cloudSignInNeeded = false;
  cloudError = null;
  cloudErrorDetail = null;
  saveCloudSetupProgress(null);
  cloudJoinPreview = null;
  cloudSettingsRenderedHash = null;
  const panel = $('cloudJoinPreview');
  if (panel) panel.hidden = true;
  renderCloudSync();
  toast('Cloud sync disconnected on this phone');
}

/**
 * Test Google connection: step-by-step diagnostic that stays on
 * screen. Works signed out, needs no passphrase, and cleans up its
 * tiny test file. The token request starts synchronously in the
 * tap when GIS is preloaded, preserving iOS popup permission.
 */
function testGoogleConnection() {
  if (cloudTestRunning || cloudBusy) return;
  clearCloudError();
  cloudTestRunning = true;
  cloudTestSteps = [];
  renderCloudSync();
  let tokenPromise = null;
  if (!cloudToken.get() && (googleTokenClient || window.google?.accounts?.oauth2)) {
    tokenPromise = requestGoogleToken({ interactive: true });
    tokenPromise.catch(() => { /* reported as the token step */ });
  }
  runGoogleConnectionTest({
    loadGis: async () => {
      await loadGoogleScript(GOOGLE_GSI_SRC);
      if (!ensureGoogleTokenClient()) {
        const info = googleSignInErrorInfo('script_load');
        const error = new Error(info.message);
        error.code = info.code;
        error.detail = 'Google sign-in library unavailable';
        throw error;
      }
    },
    requestToken: () => tokenPromise || requestGoogleToken({ interactive: true }),
    drive: cloudDrive(),
    onStep: (steps) => {
      cloudTestSteps = steps;
      renderCloudTestResults();
      const clear = $('cloudTestClearBtn');
      if (clear) clear.hidden = false;
    }
  }).then((result) => {
    cloudTestSteps = result.steps;
    if (result.ok) clearCloudError();
  }).catch((error) => {
    setCloudError(error, 'The Google connection test could not finish.');
  }).finally(() => {
    cloudTestRunning = false;
    renderCloudSync();
    $('cloudTestResults')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

/**
 * An invite arrived (link fragment or pasted code). Decide plainly:
 * join, already joined to these files, or already in a different
 * family — never silently switch. Returns true when Sync should be
 * shown for the banner.
 */
function acceptInvite(parsed) {
  if (!parsed) return false;
  if (!parsed.ok) {
    pendingInvite = null;
    inviteBannerMessage = parsed.error;
    renderCloudSync();
    return true;
  }
  const decision = inviteJoinDecision({ invite: parsed.invite, cloudState });
  if (decision === 'already-joined') {
    pendingInvite = null;
    inviteBannerMessage =
      'This device is already joined to that family sync, so there is ' +
      'nothing to accept and no credentials are needed: the passphrase ' +
      'key is remembered on this device. Your log keeps syncing as normal.';
  } else if (decision === 'different-family') {
    pendingInvite = null;
    inviteBannerMessage =
      'This phone is already joined to a different family sync, so the ' +
      'invite was not used and nothing changed. To join this invite ' +
      'instead, disconnect cloud sync first (below), then open the ' +
      'invite again.';
  } else {
    pendingInvite = parsed.invite;
    inviteBannerMessage = null;
  }
  renderCloudSync();
  return true;
}

/** Copy text with a select-the-field fallback; plain result toast. */
async function copyInviteText(text, inputId, doneMessage) {
  try {
    await navigator.clipboard.writeText(text);
    toast(doneMessage);
    return true;
  } catch {
    const input = $(inputId);
    if (input) {
      input.focus();
      input.select();
    }
    toast('Copying was blocked — the text is selected, copy it now.', 'error');
    return false;
  }
}

/**
 * Owner step 1: share the one sync file with the family member's
 * Google account from inside the app. Exact email + access level
 * are confirmed first; failure is reported plainly.
 */
async function shareInviteFiles() {
  if (!canShowInvitePanel({ cloudState, pendingInvite, joinPreview: cloudJoinPreview }) || cloudBusy) {
    toast('Only the family sync file owner, already joined on this device, can invite family. Join first, or ask the owner to share.', 'error');
    return;
  }
  const checked = validateInviteEmail($('cloudInviteEmail')?.value);
  const status = $('cloudInviteShareStatus');
  if (!checked.ok) {
    if (status) status.textContent = checked.error;
    $('cloudInviteEmail')?.focus();
    return;
  }
  const viewOnly = Boolean($('cloudInviteViewOnly')?.checked);
  const ok = await confirmAction({
    title: 'Share the sync file with them?',
    body:
      `Google Drive will share the one Pipsteady sync file with ${checked.email} ` +
      `(${viewOnly ? 'view-only: they receive updates but cannot upload logs' : 'edit access: their phone can upload its own logs'}). ` +
      'Google will email them about it. The file stays encrypted — they still ' +
      'need the invite link and the family passphrase from you. ' +
      'Check the email address carefully before confirming.',
    okLabel: 'Share with them'
  });
  if (!ok) return;
  clearCloudError();
  if (status) status.textContent = `Sharing with ${checked.email}…`;
  cloudBusy = true;
  renderCloudSync();
  try {
    await requestGoogleToken({ interactive: true });
    const result = await shareCloudFilesWithEmail({
      drive: cloudDrive(),
      mainFileId: cloudState.mainFileId,
      glucoseFileId: cloudState.glucoseFileId,
      email: checked.email,
      role: viewOnly ? 'reader' : 'writer'
    });
    if (!result.failed.length) {
      inviteStep1Done = true;
      if (status) {
        status.textContent =
          `Shared with ${checked.email}. Now send them the invite link or QR ` +
          'code below, and tell them the family passphrase separately.';
      }
      toast(`Sync file shared with ${checked.email}`);
    } else if (result.shared.includes('main')) {
      inviteStep1Done = true;
      if (status) {
        status.textContent =
          `Shared with ${checked.email}. Now send them the invite link or QR code below.`;
      }
    } else {
      const first = result.failed[0]?.error;
      if (status) status.textContent = '';
      setCloudError(first, 'The sync file could not be shared. Nothing was changed.');
    }
  } catch (error) {
    if (error && (error.code === 'auth-expired' || error.code === 'scope')) cloudToken.clear();
    if (status) status.textContent = '';
    setCloudError(error, 'The sync file could not be shared. Nothing was changed.');
  } finally {
    cloudBusy = false;
    renderCloudSync();
  }
}

function bindCloudSync() {
  $('cloudErrorDismissBtn')?.addEventListener('click', () => {
    clearCloudError();
    // Dismissing must never dead-end in yellow text: if sync still
    // needs sign-in, reveal the Sign in & sync card instead.
    if (cloudState.enabled && !cloudToken.get()) cloudSignInNeeded = true;
    renderCloudSync();
  });
  $('cloudSignInSyncBtn')?.addEventListener('click', () =>
    runCloudSync({ interactive: true, announce: true }));
  $('cloudTestBtn')?.addEventListener('click', testGoogleConnection);
  $('cloudTestClearBtn')?.addEventListener('click', () => {
    cloudTestSteps = null;
    const clear = $('cloudTestClearBtn');
    if (clear) clear.hidden = true;
    renderCloudTestResults();
  });
  const chooseCloudAccount = (choice) => {
    cloudAccountChoice = choice;
    renderCloudSync();
    const btn = choice === 'existing' ? $('cloudJoinBtn') : $('cloudSetupBtn');
    btn?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    btn?.focus({ preventScroll: true });
  };
  $('cloudExistingChoiceBtn')?.addEventListener('click', () => chooseCloudAccount('existing'));
  $('cloudNewChoiceBtn')?.addEventListener('click', () => chooseCloudAccount('new'));
  $('cloudSetupBtn')?.addEventListener('click', () => setupCloudSync());
  $('cloudFoundJoinBtn')?.addEventListener('click', () => joinCloudSync());
  $('cloudStartNewBtn')?.addEventListener('click', () => {
    const ok = window.confirm(
      'A family sync file already exists in this Google account.\n\n' +
      'Starting a new family creates a separate sync and this phone will not ' +
      'join the existing family. Only do this if that file belongs to a ' +
      'different family or an old test.\n\nStart a new family instead?');
    if (ok) setupCloudSync({ forceNew: true });
  });
  $('cloudJoinBtn')?.addEventListener('click', () => joinCloudSync());
  $('cloudJoinRetryBtn')?.addEventListener('click', () =>
    joinCloudSync(cloudJoinRecovery?.invite || pendingInvite));
  $('cloudJoinSwitchAccountBtn')?.addEventListener('click', () => {
    // Wrong-account recovery: forget this token and the remembered
    // hint, then rejoin forcing Google's account chooser.
    const invite = cloudJoinRecovery?.invite || pendingInvite;
    cloudToken.clear();
    cloudState.accountHint = null;
    saveCloudState(cloudState);
    googleTokenClient = null;
    joinCloudSync(invite, { selectAccount: true });
  });
  $('cloudJoinInviteCodeBtn')?.addEventListener('click', () => {
    const details = $('cloudInviteCodeDetails');
    if (details) details.open = true;
    $('cloudInviteCodeInput')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('cloudInviteCodeInput')?.focus();
  });
  $('cloudInviteJoinBtn')?.addEventListener('click', () => {
    if (pendingInvite) joinCloudSync(pendingInvite);
  });
  $('cloudInviteDismissBtn')?.addEventListener('click', () => {
    pendingInvite = null;
    inviteBannerMessage = null;
    renderCloudSync();
  });
  $('cloudInviteCodeJoinBtn')?.addEventListener('click', () => {
    const parsed = parseInviteInput($('cloudInviteCodeInput')?.value || '');
    acceptInvite(parsed);
    $('cloudInviteBanner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  $('cloudInviteShareBtn')?.addEventListener('click', shareInviteFiles);
  $('cloudInviteEmail')?.addEventListener('input', () => {
    if (inviteStep1Done) { inviteStep1Done = false; renderInvitePanel(); }
  });
  $('cloudInviteCopyBtn')?.addEventListener('click', () => {
    copyInviteText($('cloudInviteLink')?.value || '', 'cloudInviteLink',
      'Invite link copied — send it privately to family');
  });
  $('cloudInviteCopyCodeBtn')?.addEventListener('click', () => {
    copyInviteText($('cloudInviteCode')?.value || '', 'cloudInviteCode',
      'Invite code copied — send it privately to family');
  });
  $('cloudInviteShareLinkBtn')?.addEventListener('click', async () => {
    const link = $('cloudInviteLink')?.value || '';
    if (!link) return;
    const text =
      'Join our Pipsteady family sync: open this link, sign in with ' +
      'your Google account, tap the one family sync file, then enter the ' +
      `family passphrase I give you separately. ${link}`;
    const result = await shareText('Pipsteady family invite', text,
      'Invite link copied — send it privately to family');
    if (result === 'failed') {
      copyInviteText(link, 'cloudInviteLink',
        'Invite link copied — send it privately to family');
    }
  });
  $('cloudSyncNowBtn')?.addEventListener('click', () => runCloudSync({ interactive: true, announce: true }));
  $('cloudSignInBtn')?.addEventListener('click', async () => {
    clearCloudError();
    try {
      await requestGoogleToken({ interactive: true });
      renderCloudSync();
      runCloudSync({ announce: true });
    } catch (error) {
      setCloudError(error, 'Google sign-in did not finish.');
    }
  });
  $('cloudSettingsAcceptAll')?.addEventListener('click', () => {
    document.querySelectorAll('#cloudSettingsList input[type="checkbox"]')
      .forEach((box) => { box.checked = true; });
  });
  $('cloudSettingsAcceptNone')?.addEventListener('click', () => {
    document.querySelectorAll('#cloudSettingsList input[type="checkbox"]')
      .forEach((box) => { box.checked = false; });
  });
  $('cloudSettingsApplyBtn')?.addEventListener('click', applyCloudSettingsReview);
  $('cloudChangePassBtn')?.addEventListener('click', changeCloudPassphrase);
  $('cloudResetPassBtn')?.addEventListener('click', () => resetFamilySync());
  $('cloudForgotPassBtn')?.addEventListener('click', () => resetFamilySync());
  setText('syncInstallId', installId());
  $('syncRecoveryCodeBtn')?.addEventListener('click', async () => {
    const result = await verifyRecoveryCode($('syncRecoveryCode')?.value, { purpose: 'passphrase-reset' });
    if (!result.ok) { setText('syncRecoveryCodeStatus', result.error); return; }
    setText('syncRecoveryCodeStatus', 'Recovery code accepted. Starting the passphrase reset…');
    resetFamilySync({ override: true });
  });
  $('cloudDisconnectBtn')?.addEventListener('click', disconnectCloudSync);
  $('cloudJoinMergeBtn')?.addEventListener('click', mergeCloudJoin);
  $('cloudJoinCancelBtn')?.addEventListener('click', () => {
    cloudJoinPreview = null;
    const panel = $('cloudJoinPreview');
    if (panel) panel.hidden = true;
  });
  window.addEventListener('online', () => {
    renderCloudSync();
    checkForVersionUpdate();
    // Back online: sync straight away, not after a delay.
    if (cloudState.enabled) forceCloudSync('online');
  });
  window.addEventListener('offline', renderCloudSync);
}


/* ----------------------------------------------------- family sync merge */

function formatSyncWhen(timestamp) {
  const when = new Date(timestamp);
  return `${when.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

function hideSyncPreview() {
  pendingSyncImport = null;
  const panel = $('syncPreview');
  if (panel) panel.hidden = true;
}

/**
 * Check a pasted family-sync message and show the merge preview.
 * Nothing merges until Merge is tapped. Corrupt/truncated messages
 * are rejected whole by the parser (checksum + manifest).
 */
function checkSharedMessage() {
  const input = $('sharedImportText');
  const result = parseSyncShareMessage(input ? input.value : '');
  if (!result.ok) {
    hideSyncPreview();
    const message = `${result.error} Nothing was changed and your log on this phone is safe. Next tap: paste the whole family message above, then tap Check shared message.`;
    setText('sharedImportError', message);
    toast(message, 'error');
    input?.focus({ preventScroll: true });
    return;
  }
  setText('sharedImportError', '');
  const share = result.share;
  const plan = planSyncMerge(state.history, share, syncState.tombstones);
  // Optional encrypted Dexcom login block (separate from the sync
  // payload). A damaged block never blocks the log import — it is
  // reported and simply not offered.
  const dexcomBlock = extractDexcomShareBlock(input ? input.value : '');
  pendingSyncImport = {
    share,
    plan,
    dexcomBundle: dexcomBlock && dexcomBlock.bundle ? dexcomBlock.bundle : null,
    dexcomBlockError: dexcomBlock && dexcomBlock.error ? dexcomBlock.error : null
  };

  const rangeText = plan.range
    ? `Entries from ${formatSyncWhen(plan.range.from)} to ${formatSyncWhen(plan.range.to)}. `
    : '';
  setText(
    'syncPreviewBody',
    `${share.full ? 'Full sync share' : 'Sync update'} shared ${formatSyncWhen(share.sharedAt)} ` +
      `from Pipsteady v${share.appVersion}. ${rangeText}` +
      `${plan.added} new ${plan.added === 1 ? 'entry' : 'entries'}, ` +
      `${plan.updated} updated/deleted, ${plan.duplicates} already present ` +
      `(duplicates are skipped, never doubled). ` +
      `Sender log has ${share.senderTotal} ${share.senderTotal === 1 ? 'entry' : 'entries'} in total. ` +
      'Merging makes one continuous log; active insulin, statistics and the log will reflect the merged log.'
  );
  const gapNode = $('syncPreviewGap');
  if (gapNode) {
    gapNode.hidden = !plan.gap.gap;
    gapNode.textContent = plan.gap.gap ? plan.gap.message : '';
  }
  // Settings review: every difference is listed old -> new and
  // starts TICKED, so OK imports entries + all settings in one tap.
  // Unticking is the opt-out per setting. Nothing applies until Merge.
  const settingsList = $('syncSettingsList');
  const settingsActions = $('syncSettingsActions');
  const mergeBtn = $('syncMergeBtn');
  if (settingsList) settingsList.replaceChildren();
  let settingsDiff = null;
  if (!share.settings) {
    setText(
      'syncSettingsSummary',
      'No settings in this share (sent by an older version of Pipsteady) — ' +
        'entries only; your settings stay as they are.'
    );
    if (settingsActions) settingsActions.hidden = true;
    if (mergeBtn) mergeBtn.textContent = 'OK — merge log';
  } else {
    settingsDiff = diffSharedSettings(state.settings, state.quickCarbs, share.settings);
    pendingSyncImport.settingsDiff = settingsDiff;
    if (!settingsDiff.changes.length) {
      setText(
        'syncSettingsSummary',
        `Settings already match (${settingsDiff.unchangedCount} settings checked).`
      );
      if (settingsActions) settingsActions.hidden = true;
      if (mergeBtn) mergeBtn.textContent = 'OK — merge log';
    } else {
      setText(
        'syncSettingsSummary',
        `${settingsDiff.changes.length} setting${settingsDiff.changes.length === 1 ? '' : 's'} ` +
          `differ${settingsDiff.changes.length === 1 ? 's' : ''} — all ticked to start, so OK imports ` +
          `entries and settings together. Untick any you do not want. ` +
          `${settingsDiff.unchangedCount} settings already match.`
      );
      if (settingsActions) settingsActions.hidden = false;
      if (mergeBtn) mergeBtn.textContent = 'OK — merge log and settings';
      if (settingsList) {
        for (const change of settingsDiff.changes) {
          const box = el('input', { type: 'checkbox', checked: true });
          box.dataset.settingId = change.id;
          box.setAttribute('aria-label', `Accept setting change: ${change.label}`);
          settingsList.append(
            el('label', { className: 'sync-setting-change' }, [
              box,
              el('span', { textContent: change.label })
            ])
          );
        }
      }
    }
  }
  const dexcomReview = $('syncDexcomReview');
  if (dexcomReview) {
    dexcomReview.hidden = !pendingSyncImport.dexcomBundle;
    const accept = $('syncDexcomAccept');
    if (accept) accept.checked = true;
  }
  if (pendingSyncImport.dexcomBlockError) {
    setText('sharedImportError', `${pendingSyncImport.dexcomBlockError} The log and settings can still merge.`);
  }
  const panel = $('syncPreview');
  if (panel) panel.hidden = false;
  panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('syncPreviewTitle')?.focus({ preventScroll: true });
}


/**
 * One-tap import: read the clipboard ONLY on this explicit tap
 * (never automatically), fill the paste box and open the preview.
 * WhatsApp cannot be intercepted — messages are end-to-end
 * encrypted and apps are sandboxed — so copy + this tap is the
 * fastest legitimate iPhone flow.
 */
async function pasteFromClipboard() {
  const input = $('sharedImportText');
  if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
    const message =
      'Clipboard reading is not available here. Long-press the box above and tap Paste instead. Nothing was changed and your log on this phone is safe.';
    setText('sharedImportError', message);
    toast(message, 'error');
    input?.focus({ preventScroll: true });
    return;
  }
  let text;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    const message =
      'Clipboard access was not allowed. Long-press the box above and tap Paste instead. Nothing was changed and your log on this phone is safe.';
    setText('sharedImportError', message);
    toast(message, 'error');
    input?.focus({ preventScroll: true });
    return;
  }
  const decision = clipboardImportAction(text);
  if (decision.action !== 'check') {
    hideSyncPreview();
    const message = `${decision.error} Nothing was changed and your log on this phone is safe.`;
    setText('sharedImportError', message);
    toast(message, 'error');
    return;
  }
  if (input) input.value = decision.text;
  checkSharedMessage();
}

/**
 * Android Web Share Target: text shared into the installed PWA
 * arrives as URL params. Clean the URL first so the payload does
 * not linger in the address bar/history, then open the Sync tab
 * preview. Still requires a Merge tap — never auto-merges.
 * iOS Safari has no PWA share target; iPhone uses clipboard paste.
 */
function handleShareTargetOnLoad() {
  const sharedText = extractShareTargetText(location.search);
  if (sharedText === null) return false;
  try {
    history.replaceState(
      null,
      '',
      stripShareTargetParams(location.pathname + location.search + location.hash)
    );
  } catch {
    // Cleaning the URL is best-effort; import still proceeds.
  }
  switchTab('sync');
  const input = $('sharedImportText');
  if (input) input.value = sharedText;
  checkSharedMessage();
  return true;
}

/** Apply the previewed merge into the one continuous log. */
async function mergePendingSync() {
  if (!pendingSyncImport) return;
  const { share, plan } = pendingSyncImport;
  // Encrypted Dexcom login: ticked by default like settings, but the
  // passphrase prompt is the explicit consent — nothing is saved
  // without it. Decrypt BEFORE merging, so cancelling leaves the
  // log, settings and any existing Dexcom login untouched. A wrong
  // passphrase can be retried, or the Dexcom part skipped without
  // losing the rest of the import.
  let decryptedDexcomLogin = null;
  if (pendingSyncImport.dexcomBundle && $('syncDexcomAccept')?.checked) {
    const prompt = await promptPassphrase({
      title: 'Unlock Dexcom login?',
      body:
        'This share includes a Dexcom login, encrypted with the family ' +
        'passphrase. Enter it to save the login on this phone only, or ' +
        'merge without the Dexcom part.',
      okLabel: 'Unlock and merge',
      skipLabel: 'Merge without Dexcom',
      validate: async (passphrase) => {
        try {
          decryptedDexcomLogin = await decryptDexcomLogin(
            pendingSyncImport.dexcomBundle,
            passphrase
          );
          return null;
        } catch (error) {
          return error && error.message ? error.message : 'That passphrase did not unlock it.';
        }
      }
    });
    if (prompt.action === 'cancel') return;
    if (prompt.action === 'skip') decryptedDexcomLogin = null;
  }
  // Re-plan against current history in case anything changed while
  // the preview was open.
  const fresh = planSyncMerge(state.history, share, syncState.tombstones);
  state.history = fresh.merged;
  syncState.tombstones = fresh.tombstones;
  // Apply only ticked settings (all ticked by default). Re-diff
  // against current settings in case anything changed while the
  // preview was open; accepted IDs from the preview still govern.
  let settingsApplied = 0;
  let acceptedSettingIds = [];
  let settingChangeIds = [];
  if (share.settings) {
    acceptedSettingIds = [
      ...document.querySelectorAll('#syncSettingsList input[type="checkbox"]:checked')
    ].map((box) => box.dataset.settingId);
    const acceptedIds = acceptedSettingIds;
    settingChangeIds = diffSharedSettings(
      state.settings, state.quickCarbs, share.settings
    ).changes.map((change) => change.id);
    const applied = applySharedSettings(
      state.settings,
      state.quickCarbs,
      share.settings,
      acceptedIds
    );
    state.settings = applied.settings;
    state.quickCarbs = applied.quickCarbs;
    settingsApplied = applied.appliedCount;
    // Settings count as synced only when the result matches the
    // sender exactly; a subset keeps them pending to share back.
    if (
      sharedSettingsHash(state.settings, state.quickCarbs) === share.settingsHash
    ) {
      syncState.lastSharedSettingsHash = share.settingsHash;
    }
  }
  // A new/re-added copy importing a family share before setup gets
  // its settings from the share (all ticked by default) and is not
  // forced through setup afterwards. Legacy shares have no setup
  // flag; accepting the clinical settings is still a restore even if
  // the hash differs. Rejecting a clinical setting keeps setup owed.
  const setupSatisfiedByShare = setupRestoredBySyncedSettings({
    incomingSettings: share.settings,
    setupCompleted: share.setupCompleted,
    changeIds: settingChangeIds,
    acceptedIds: acceptedSettingIds,
    resultMatchesIncoming:
      Boolean(share.settings) &&
      sharedSettingsHash(state.settings, state.quickCarbs) === share.settingsHash
  });
  if (setupSatisfiedByShare) saveSettingsConfirmed();
  syncState.lastSync = {
    at: Date.now(),
    added: fresh.added,
    updated: fresh.updated,
    duplicates: fresh.duplicates,
    sharedAt: share.sharedAt
  };
  // A merged entry that satisfied a forced ketone check may have
  // been deleted by the merge; safest is to re-ask for this reading.
  ketoneRequirement = null;
  hideSyncPreview();
  const input = $('sharedImportText');
  if (input) input.value = '';
  persist();
  persistSync();
  if (decryptedDexcomLogin) {
    // Saved to this phone's separate Dexcom key only. Re-sharing it
    // stays off unless this phone already had that switched on.
    dexcomLogin = {
      ...decryptedDexcomLogin,
      shareLogin: Boolean(dexcomLogin && dexcomLogin.shareLogin)
    };
    saveDexcomLogin(dexcomLogin);
    dexcomEditingAccount = false;
    renderDexcomSettings(
      `Dexcom login saved on this phone only (${dexcomLogin.account}).`
    );
  }
  renderSettings();
  renderSlotOptions();
  renderQuickCarbs();
  renderHistory();
  recalculate();
  toast(
    `Merged: ${fresh.added} added, ${fresh.updated} updated/deleted, ` +
      `${fresh.duplicates} already present` +
      (share.settings
        ? `, ${settingsApplied} setting${settingsApplied === 1 ? '' : 's'} applied`
        : '') +
      (decryptedDexcomLogin ? ', Dexcom login saved on this phone' : '')
  );
  if (setupPending && setupSatisfiedByShare) {
    markSetupCompleted();
    switchTab('calc');
  } else if (setupPending) {
    setupDeferredForImport = false;
    showSetupOverlay();
  }
}

async function importData(file) {
  if (!(await requireDestructivePin('Importing a backup and replacing settings'))) return;
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    toast('That file is not valid JSON', 'error');
    return;
  }
  const incomingRows = Array.isArray(parsed?.history) ? parsed.history : [];
  const incomingDoses = incomingRows.filter(
    (h) => h && h.type !== 'ketone' && h.type !== 'ketone-declined'
  ).length;
  const incomingKetones = incomingRows.filter((h) => h && h.type === 'ketone').length;
  const incomingDeclined = incomingRows.filter((h) => h && h.type === 'ketone-declined').length;
  const incomingDeleted = incomingRows.filter((h) => h && h.deleted === true).length;
  const incomingText =
    `${incomingDoses} dose${incomingDoses === 1 ? '' : 's'}` +
    (incomingKetones
      ? `, ${incomingKetones} ketone reading${incomingKetones === 1 ? '' : 's'}`
      : '') +
    (incomingDeclined
      ? ` and ${incomingDeclined} ketone decline${incomingDeclined === 1 ? '' : 's'}`
      : '') +
    (incomingDeleted
      ? `, including ${incomingDeleted} deleted ${incomingDeleted === 1 ? 'entry' : 'entries'} (deleted entries stay deleted and never count as active insulin)`
      : '');
  const ok = await confirmAction({
    title: 'Import this backup?',
    body: `It holds ${incomingText}. Your log will be merged with what is already here; settings will be replaced.`,
    okLabel: 'Import'
  });
  if (!ok) return;

  const { migrate } = await import('./state.js');
  const next = migrate(parsed);
  // Deleted wins over live for the same entry, whichever side it is
  // on: an old backup can never resurrect a deleted dose into
  // insulin on board. See mergeHistoryEntries in state.js.
  state.history = mergeHistoryEntries(state.history, next.history);
  ketoneRequirement = null;
  state.settings = next.settings;
  state.quickCarbs = next.quickCarbs;
  saveSettingsConfirmed();

  persist();
  renderSlotOptions();
  renderQuickCarbs();
  renderSettings();
  renderHistory();
  recalculate();
  toast('Backup imported');
  if (setupPending) {
    markSetupCompleted();
    switchTab('calc');
  }
}

async function clearAll() {
  if (!(await requireDestructivePin('Clearing all Pipsteady data on this phone'))) return;
  const ok = await confirmAction({
    title: 'Clear everything on this phone?',
    body: `${state.history.length} log entr${state.history.length === 1 ? 'y' : 'ies'} (including any marked Deleted), all settings, sync details and reminders, Dexcom login, glucose history, age wording, date of birth, parent PIN and any grown-up call contact, check-again reminder, Pip voice choice and period/exercise/sick-day profiles, tags and notes, and setup will show again. ` +
      (cloudState.enabled
        ? 'The encrypted family cloud files and the Dexcom login in them are NOT deleted — clearing this phone cannot remove them for family. If this phone joins family sync again, the log, settings and Dexcom login will be restored from the cloud. '
        : '') +
      'Export a backup first if you might want them back.',
    okLabel: 'Delete all'
  });
  if (!ok) return;
  const { defaultState } = await import('./state.js');
  state = defaultState();
  ketoneRequirement = null;
  syncState = defaultSyncState();
  clearSyncState();
  installState = defaultInstallState();
  clearInstallState();
  clearDexcomLogin();
  dexcomLogin = null;
  dexcomEditingAccount = false;
  if ($('dexcomAccount')) $('dexcomAccount').value = '';
  if ($('dexcomPassword')) $('dexcomPassword').value = '';
  clearTimeout(cloudSyncTimer);
  clearTimeout(cloudTokenRenewalTimer);
  clearTimeout(cloudTokenExpiryTimer);
  cloudState = clearCloudState();
  cloudToken.setPersistEnabled(false);
  cloudToken.clear();
  clearCloudDiag(); cloudDiag = loadCloudDiag(); cloudCheckingSignIn = false; cloudSignInNeeded = false;
  cloudError = null;
  cloudErrorDetail = null;
  saveCloudSetupProgress(null);
  cloudJoinPreview = null;
  cloudSettingsRenderedHash = null;
  dexcomReading = null;
  lastDexcomReading = null;
  resetDexcomComparison();
  hypoTimer=clearHypoTimer(); renderHypoTimer();
    clearModeProfiles(); modeProfiles = loadModeProfiles(); modeLog = {}; renderModeCard();
  clearGlucoseHistory();
  glucoseHistory = { readings: [], smbg: [], markers: [], lastFetch: null };
  pendingGlookoImport = null;
  renderDexcomStatus();
  renderDexcomSettings();
  try {
    localStorage.removeItem('glycobalance_settings_confirmed');
    localStorage.removeItem('glycobalance_text_size');
    localStorage.removeItem('glycobalance_age_mode');
    localStorage.removeItem('glycobalance_parent_pin_v1'); localStorage.removeItem('glycobalance_adult_pin_opt_in_v1');
    localStorage.removeItem('glycobalance_theme');
    clearGrownupContact();
    grownupContact = null;
    recheckReminder = clearRecheckReminder();
    clearDotVoiceEnabled();
    dotVoiceEnabled = loadDotVoiceEnabled();
    clearAdultDotEnabled();
    adultDotEnabled = loadAdultDotEnabled();
    refreshWording();
    scheduleServiceWorkerReminder();
    renderRecheckReminder();
  } catch { /* ignore */ }
  applyTextSize('standard');
  setThemePref('system');
  pendingUpdateVersion = null;
  pendingDisclaimer = false;
  lastUpdateCheck = null;
  setText('updateCheckStatus', 'Tap Check for updates to check now.');
  renderUpdateSettings();
  hideSyncPreview();
  hideShareReminder();
  pendingShareReminderEntryId = null;
  persist();
  renderSlotOptions();
  renderQuickCarbs();
  renderSettings();
  renderSyncStatus();
  renderHistory();
  recalculate();
  toast('Everything on this phone cleared'); agePrefs=loadAgePrefs(); ageMode=agePrefs.mode; refreshWording();
  // Back to a genuinely new device: ask for ratios again.
  setupPending = true;
  setupDeferredForImport = false;
  setupSlots = [];
  setupQuickCarbs = [];
  setupMealIndex = 0;
  setupMealsDone = false;
  showSetupOverlay();
}

/** True when the settings form differs from what is stored. */
function settingsDirty() {
  readSlotsFromInputs();
  readCarbsFromInputs();
  const snapshot = {
    targetBg: num($('setTargetBg').value),
    targetLow: num($('setTargetLow')?.value),
    targetHigh: num($('setTargetHigh')?.value),
    dia: num($('setDia').value),
    stackingWarnIobU: readStackingSetting(),
    roundStep: num($('setRoundStep').value),
    roundingRule: $('setRoundingRule')?.value,
    flatIcr: num($('flatIcr').value),
    flatIsf: num($('flatIsf').value),
    mode: $('panel24h').hidden ? 'slots' : '24h'
  };
  const s = state.settings;
  return (
    snapshot.targetBg !== s.targetBg ||
    snapshot.targetLow !== (s.targetLow ?? 3.9) ||
    snapshot.targetHigh !== (s.targetHigh ?? 10) ||
    snapshot.dia !== s.dia ||
    snapshot.stackingWarnIobU !== normalizeStackingThreshold(s.stackingWarnIobU) ||
    snapshot.roundStep !== s.roundStep || snapshot.roundingRule !== (s.roundingRule||'nearest') ||
    snapshot.flatIcr !== s.flatIcr ||
    snapshot.flatIsf !== s.flatIsf ||
    snapshot.mode !== s.scheduleMode ||
    JSON.stringify(draftSlots) !== JSON.stringify(s.slots) ||
    JSON.stringify(draftCarbs) !== JSON.stringify(state.quickCarbs)
  );
}

/* ------------------------------------------------------------------- init */

function stepField(inputId, direction, options) {
  const input = $(inputId);
  if (!input) return;
  input.value = String(stepInputValue(input.value, direction, options));
  if (inputId === 'bgInput' || inputId === 'carbsInput') resetDoseAdjustment();
  recalculate();
}

function bindCalculator() {
  document.addEventListener('wheel', (e)=>{ if(e.target?.matches?.('input[type="number"]')) e.target.blur(); }, {passive:true});
  $('bgInput').addEventListener('input', () => {
    clearDexcomBadge();
    markManualGlucose();
    resetDoseAdjustment();
    recalculate();
  });
  $('carbsInput').addEventListener('input', () => { resetDoseAdjustment(); recalculate(); });
  $('actualDoseInput').addEventListener('input', recalculate);
  $('adjustDoseBtn')?.addEventListener('click', () => {
    const panel = $('adjustDosePanel');
    if (!panel) return;
    panel.hidden = !panel.hidden;
    $('adjustDoseBtn').setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) $('actualDoseInput')?.focus({ preventScroll: true });
  });
  $('adjustDoseResetBtn')?.addEventListener('click', () => { resetDoseAdjustment(); recalculate(); });
  const adjustStep = () => ({
    step: state.settings.roundStep || 0.05,
    min: 0, max: LIMITS.units.max,
    blankStart: num($('actualDoseInput').value) ?? 0, decimals: 2
  });
  $('adjustDoseStepDown')?.addEventListener('click', () => stepField('actualDoseInput', -1, adjustStep()));
  $('adjustDoseStepUp')?.addEventListener('click', () => stepField('actualDoseInput', 1, adjustStep()));
  $('dexcomFetchBtn').addEventListener('click', fetchDexcomGlucose);
  const dismissDexcomCompare = () => {
    const manual = manualGlucoseValue();
    dexcomCompareDismissedKey = dexcomCompareState.comparison
      ? `${manual}|${dexcomCompareState.comparison.dexcomAt}|${dexcomCompareState.status}`
      : `${manual}|${dexcomCompareState.status}`;
    renderDexcomComparison();
  };
  $('dexcomCompareCloseBtn')?.addEventListener('click', dismissDexcomCompare);
  $('dexcomCompareDismissBtn')?.addEventListener('click', dismissDexcomCompare);
  // Blank glucose steps from target; blank carbs step from 0.
  const bgStep = () => ({
    step: 0.1,
    min: LIMITS.bg.min,
    max: LIMITS.bg.max,
    blankStart: state.settings.targetBg,
    decimals: 1
  });
  const carbsStep = (amount) => ({ step: Math.abs(amount), min: LIMITS.carbs.min, max: LIMITS.carbs.max, blankStart: 0, decimals: 0 });
  $('bgStepDown').addEventListener('click', () => { clearDexcomBadge(); stepField('bgInput', -1, bgStep()); markManualGlucose(); });
  $('bgStepUp').addEventListener('click', () => { clearDexcomBadge(); stepField('bgInput', 1, bgStep()); markManualGlucose(); });
  document.querySelectorAll('[data-carb-step]').forEach((button) => {
    button.addEventListener('click', () => {
      const amount = Number(button.dataset.carbStep);
      if (Number.isFinite(amount) && amount !== 0) stepField('carbsInput', Math.sign(amount), carbsStep(amount));
    });
  });
  $('slotSelect').addEventListener('change', () => { resetDoseAdjustment(); recalculate(); });
  const ketoneStep = { step: 0.1, min: 0, max: KETONE_MAX, blankStart: 0, decimals: 1 };
  $('ketoneStepDown').addEventListener('click', () => {
    const input = $('ketoneInput');
    input.value = String(stepInputValue(input.value, -1, ketoneStep));
    showFieldError('ketoneError', '');
  });
  $('ketoneStepUp').addEventListener('click', () => {
    const input = $('ketoneInput');
    input.value = String(stepInputValue(input.value, 1, ketoneStep));
    showFieldError('ketoneError', '');
  });
  $('ketoneInput').addEventListener('input', () => showFieldError('ketoneError', ''));
  $('logKetoneBtn').addEventListener('click', () => logKetone(false));
  $('ketonePromptStepDown').addEventListener('click', () => {
    const input = $('ketonePromptInput');
    input.value = String(stepInputValue(input.value, -1, ketoneStep));
    showFieldError('ketonePromptError', '');
  });
  $('ketonePromptStepUp').addEventListener('click', () => {
    const input = $('ketonePromptInput');
    input.value = String(stepInputValue(input.value, 1, ketoneStep));
    showFieldError('ketonePromptError', '');
  });
  $('ketonePromptInput').addEventListener('input', () => showFieldError('ketonePromptError', ''));
  $('ketonePromptLog').addEventListener('click', () => logKetone(true));
  $('ketonePromptDecline').addEventListener('click', declineKetoneCheck);
  $('ketonePromptBack').addEventListener('click', () => hideKetonePrompt());
  $('ketoneGuidanceDismiss').addEventListener('click', hideKetoneGuidance);
  $('ketoneGuidanceUndo').addEventListener('click', undoLog);
  document.addEventListener('keydown', onGuidanceKeydown, true);
  $('hypoTreatBtn')?.addEventListener('click', logHypoTreatment);
  $('hypoRepeatBtn')?.addEventListener('click', logHypoTreatment);
  $('hypoCheckBtn')?.addEventListener('click', checkHypoGlucoseNow);
  $('hypoDismissBtn')?.addEventListener('click', dismissHypoTimer);
  $('logDoseBtn').addEventListener('click', () => logDose());
  $('stackingCancelBtn').addEventListener('click', () => hideStackingPrompt());
  $('stackingConfirmBtn').addEventListener('click', confirmStackingAndLog);
  $('undoLogBtn').addEventListener('click', undoLog);
  $('refreshIobBtn').addEventListener('click', () => {
    recalculate();
    toast('Insulin on board refreshed');
  });
}

function bindSettings() {
  $('modeBtnSlots').addEventListener('click', () => setScheduleMode('slots'));
  $('modeBtn24h').addEventListener('click', () => setScheduleMode('24h'));
  $('addSlotBtn').addEventListener('click', addSlot);
  $('addCarbsBtn').addEventListener('click', () => {
    readCarbsFromInputs();
    draftCarbs.push({ label: `Preset ${draftCarbs.length + 1}`, carbs: 15 });
    renderCarbsEditor();
  });
  $('resetCarbsBtn').addEventListener('click', async () => {
    if (!(await requireDestructivePin('Resetting quick carb presets'))) return;
    const ok = await confirmAction({
      title: 'Reset presets to defaults?',
      body: 'Your quick carb presets will be replaced with the default presets. This applies when settings are saved.',
      okLabel: 'Reset presets'
    });
    if (!ok) return;
    draftCarbs = DEFAULT_QUICK_CARBS.map((q) => ({ ...q }));
    renderCarbsEditor();
    toast('Default presets restored — they save when you leave Settings');
  });
  $('slotsEditorList').addEventListener('input', warnSlotIssues);
  $('slotsEditorList').addEventListener('change', warnSlotIssues);
  $('logSyncReminder').addEventListener('click', () => switchTab('sync'));
  $('familySyncPill')?.addEventListener('click', async () => { if(ageMode==='child' && !(await confirmAction({title:'Open Sync?',body:'Sync is for a grown-up. Open it?',okLabel:'Open Sync'}))) return; if (cloudState.enabled && cloudSignInNeeded && !cloudToken.get()) { runCloudSync({ interactive: true, announce: true }); return; } switchTab('sync'); });
  $('shareFamilyBtn').addEventListener('click', () => shareFamilyUpdate());
  $('shareFullBtn').addEventListener('click', () => shareFamilyUpdate({ full: true }));
  $('shareSummaryBtn').addEventListener('click', shareLogSummary);
  $('shareBackupBtn').addEventListener('click', shareBackupFile);
  $('importSharedBtn').addEventListener('click', checkSharedMessage);
  $('pasteClipboardBtn').addEventListener('click', pasteFromClipboard);
  $('sharedImportText').addEventListener('input', () => setText('sharedImportError', ''));
  $('syncSettingsAcceptAll').addEventListener('click', () => {
    document
      .querySelectorAll('#syncSettingsList input[type="checkbox"]')
      .forEach((box) => { box.checked = true; });
  });
  $('syncSettingsAcceptNone').addEventListener('click', () => {
    document
      .querySelectorAll('#syncSettingsList input[type="checkbox"]')
      .forEach((box) => { box.checked = false; });
  });
  $('syncMergeBtn').addEventListener('click', mergePendingSync);
  $('syncCancelBtn').addEventListener('click', () => {
    hideSyncPreview();
    flushPendingDisclaimer();
  });
  $('shareReminderShareBtn').addEventListener('click', async () => {
    const result = await shareFamilyUpdate();
    // Cancelling the share sheet keeps the reminder and entries stay
    // unsynced; a completed share dismisses it. Clipboard copy also
    // dismisses the prompt but does not mark entries synced.
    if (result === 'shared' || result === 'copied') hideShareReminder();
  });
  $('shareReminderDismissBtn').addEventListener('click', hideShareReminder);
  $('dexcomConnectBtn').addEventListener('click', connectDexcom);
  $('sensorChangeBtn')?.addEventListener('click', () => {
    const now = Date.now();
    const entry = { ...nextEntryIdentity(syncState, 'sensor-change', now), type: 'sensor-change', timestamp: now };
    state.history = [entry, ...state.history];
    persist(); persistSync(); renderHistory(); recalculate();
    toast('New Dexcom sensor fitted.');
    queueShareReminder(entry);
  });
  $('dexcomDisconnectBtn').addEventListener('click', disconnectDexcom);
  $('dexcomChangeAccountBtn')?.addEventListener('click', startDexcomAccountChange);
  $('dexcomCancelChangeBtn')?.addEventListener('click', cancelDexcomAccountChange);
  $('passphraseVisibilityBtn')?.addEventListener('click', () => {
    const button = $('passphraseVisibilityBtn');
    setPassphraseVisible(button?.getAttribute('aria-pressed') !== 'true');
  });
  $('dexcomShareToggle').addEventListener('change', onDexcomShareToggle);
  $('exportBtn').addEventListener('click', exportData);
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) importData(file);
  });
  $('clearBtn').addEventListener('click', clearAll);
  bindSettingsMenu();
  document.querySelectorAll('button[data-age-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if(ageMode==='child' && hasPin() && Date.now()>parentUnlockedUntil && !(await askParentPin())) return;
      setAgeMode(btn.dataset.ageMode); renderAgeSettings();
    });
  });
  $('ageDob')?.addEventListener('change', async (e)=>{
    if(ageMode==='child' && hasPin() && Date.now()>parentUnlockedUntil && !(await askParentPin())){renderAgeSettings();return;}
    agePrefs.dob=e.target.value||null; agePrefs.prompted13=false; agePrefs.prompted18=false;
    agePrefs=saveAgePrefs(agePrefs); renderAgeSettings(); maybeAgePrompt();
  });
  $('keepSimpleToggle')?.addEventListener('change',(e)=>{agePrefs.keepSimple=e.target.checked;agePrefs=saveAgePrefs(agePrefs);toast(e.target.checked?'Simple wording will stay at any age':'Age offers turned back on');});
  $('parentBiometricBtn')?.addEventListener('click', async ()=>{
    if(!hasPin()){toast('Set a parent PIN first — biometric is an extra, PIN is the fallback','error');return;}
    if(pinRequired(ageMode) && Date.now()>parentUnlockedUntil && !(await askParentPin())) return;
    if(await enrolBiometric()){parentUnlockedUntil=Date.now()+5*60*1000;renderAgeSettings();toast('Biometric unlock is on');}
    else toast('Biometric setup did not finish — parent PIN still works','error');
  });
  const grownupContactGate = async () => {
    if (ageMode !== 'child') return true;
    if (!hasPin()) {
      toast('Set a parent PIN first — the grown-up contact is grown-up-only in Child mode', 'error');
      return false;
    }
    if (Date.now() > parentUnlockedUntil && !(await askParentPin())) return false;
    return true;
  };
  $('grownupContactSaveBtn')?.addEventListener('click', async () => {
    if (!(await grownupContactGate())) { renderGrownupContactSettings(); return; }
    const checked = validateGrownupContact($('grownupContactLabel')?.value, $('grownupContactPhone')?.value);
    if (!checked.ok) {
      renderGrownupContactSettings(checked.error);
      toast(checked.error, 'error');
      return;
    }
    const saved = saveGrownupContact(checked.contact);
    if (!saved) {
      renderGrownupContactSettings('This phone could not save the contact — check storage and try again.');
      return;
    }
    grownupContact = saved;
    renderGrownupContactSettings();
    recalculate();
    toast('Grown-up contact saved on this phone only');
  });
  $('grownupContactRemoveBtn')?.addEventListener('click', async () => {
    if (!(await requireDestructivePin('Removing the grown-up call contact'))) {
      renderGrownupContactSettings();
      return;
    }
    const ok = await confirmAction({
      title: 'Remove grown-up contact?',
      body: 'The label and telephone number will be removed from this phone. The child will no longer see a tap-to-call button on serious screens.',
      okLabel: 'Remove contact'
    });
    if (!ok) { renderGrownupContactSettings(); return; }
    clearGrownupContact();
    grownupContact = null;
    renderGrownupContactSettings('Grown-up contact removed from this phone.');
    recalculate();
    toast('Grown-up contact removed');
  });
  $('adultPinOptInToggle')?.addEventListener('change', async (e)=>{
    if(e.target.checked && !hasPin()){
      const set=await askPinDialog({title:'Set a PIN',body:'This PIN will be asked before deleting or clearing on this adult phone.',mode:'set',extendUnlock:false});
      if(!set){e.target.checked=false;return;}
    }
    setAdultPinOptIn(e.target.checked); renderAgeSettings();
    toast(e.target.checked?'Adult PIN protection on':'Adult PIN protection off — no PIN needed on this phone');
  });
  $('parentPinSetBtn')?.addEventListener('click', async ()=>{
    if(hasPin() && pinRequired(ageMode) && !(await requireDestructivePin('Changing the PIN'))) return;
    const set=await askPinDialog({title:hasPin()?'Change PIN':'Set PIN',body:ageMode==='child'?'This locks Settings and Sync in Child mode.':'Only needed for Child mode, or adult delete protection if switched on.',mode:'set',extendUnlock:false});
    if(set){parentUnlockedUntil=Date.now()+5*60*1000;renderAgeSettings();toast('PIN set');}
  });
  $('setupPinBtn')?.addEventListener('click', async ()=>{
    const set=await askPinDialog({title:'Set parent PIN',body:'This locks Settings and Sync in Child mode. Parent and adult phones do not need a PIN.',mode:'set',extendUnlock:false});
    if(set) setText('setupPinStatus','Parent PIN set for Child mode.');
  });
  document.querySelectorAll('[data-theme-pref]').forEach((btn) => {
    btn.addEventListener('click', () => setThemePref(btn.dataset.themePref));
  });
  document.querySelectorAll('[data-text-size]').forEach((btn) => {
    btn.addEventListener('click', () => setTextSize(btn.dataset.textSize));
  });
  $('syncChoiceCloud')?.addEventListener('click', () => { setShareChoice('google'); $('cloudSyncCard')?.scrollIntoView({ block: 'start' }); });
  $('syncChoiceMessage')?.addEventListener('click', () => { setShareChoice('whatsapp'); $('messageSyncCard')?.scrollIntoView({ block: 'start' }); });
  $('syncChoicePhone')?.addEventListener('click', () => { setShareChoice('phone'); $('phoneOnlyCard')?.scrollIntoView({ block: 'start' }); });
  $('syncBackupSettingsBtn')?.addEventListener('click', () => jumpToSettingsSection('settings-sharing'));
  for (const [id, choice] of [['settingsShareGoogleBtn','google'],['settingsShareWhatsAppBtn','whatsapp'],['settingsSharePhoneBtn','phone']]) {
    $(id)?.addEventListener('click', () => { setShareChoice(choice); switchTab('sync'); });
  }
  $('logSearchText')?.addEventListener('input', (e) => {
    logSearch.query = e.target.value;
    renderHistory();
  });
  $('logSearchDate')?.addEventListener('change', (e) => {
    logSearch.date = e.target.value;
    renderHistory();
  });
  $('logSearchDose')?.addEventListener('change', (e) => {
    logSearch.doseBand = e.target.value;
    renderHistory();
  });
  $('logSearchClearBtn')?.addEventListener('click', clearLogSearch);
  $('toastDismissBtn')?.addEventListener('click', hideToast);
  $('slotFlatSettingsBtn')?.addEventListener('click', () => {
    switchTab('settings');
    jumpToSettingsSection('settings-ratios');
  });
  $('exampleSettingsCheckBtn')?.addEventListener('click', () => {
    switchTab('settings');
    jumpToSettingsSection('settings-ratios');
  });
  $('exampleSettingsConfirmBtn')?.addEventListener('click', () => {
    saveSettingsConfirmed();
    renderExampleSettingsBanner();
    toast('Settings confirmed as your own');
  });
}


/* ------------------------------------------------------- first-use setup */

/**
 * First-ever use only. Existing users (saved state, history, a
 * previous first-run, or a family sync) are grandfathered silently
 * and never see this. A genuinely new device is asked for insulin
 * ratios before calculating/logging: all-day (one ratio, meal times
 * skipped) or meal-times, walked through meal by meal with the
 * app's current defaults prefilled to confirm or change.
 */
function setupIsNeeded() {
  return needsFirstSetup({
    setupCompletedAt: installState.setupCompletedAt,
    hadStoredState: hadStoredStateAtLoad,
    historyCount: state.history.length,
    firstRunSeenAt: installState.firstRunSeenAt,
    lastSyncAt: syncState.lastSync ? syncState.lastSync.at : null,
    lastShareAt: syncState.lastShareAt
  });
}

function setupIsOpen() {
  const overlay = $('setupOverlay');
  return Boolean(overlay && !overlay.hidden);
}

function markSetupCompleted() {
  setupPending = false;
  setupDeferredForImport = false;
  if (!installState.setupCompletedAt) {
    installState.setupCompletedAt = Date.now();
    persistInstallState();
  }
  const overlay = $('setupOverlay');
  if (overlay && !overlay.hidden) hideSetupOverlay();
  // Imported settings never count as disclaimer acknowledgement:
  // a new phone still acknowledges it before calculating.
  maybeShowDisclaimer();
}

function setupMode() {
  return $('setupModeMealTimes')?.checked ? 'meal-times' : 'all-day';
}

function renderSetupMealEditor() {
  const container = $('setupMealEditor');
  if (!container) return;
  const slot = setupSlots[setupMealIndex];
  if (!slot) return;
  setText(
    'setupMealStepLabel',
    `Meal ${setupMealIndex + 1} of ${setupSlots.length}: ${slot.name}`
  );
  const field = (label, input) =>
    el('div', { className: 'field' }, [el('label', { textContent: label }), input]);
  const nameInput = el('input', {
    type: 'text',
    className: 'slot-name-input js-setup-slot-name',
    value: slot.name,
    placeholder: 'e.g. Breakfast'
  });
  nameInput.setAttribute('aria-label', 'Meal name');
  const timeInput = (cls, value, label) => {
    const input = el('input', { type: 'time', className: cls, value });
    input.setAttribute('aria-label', label);
    return input;
  };
  const numberInput = (cls, value, attrs, label) => {
    const input = el('input', {
      type: 'number',
      className: cls,
      value: String(value),
      inputmode: 'decimal',
      ...attrs
    });
    input.setAttribute('aria-label', label);
    return input;
  };
  container.replaceChildren(
    el('div', { className: 'slot-box' }, [
      el('div', { className: 'slot-top' }, [nameInput]),
      el('div', { className: 'grid-2' }, [
        field('Starts', timeInput('js-setup-slot-start', slot.start, `${slot.name} start time`)),
        field('Ends', timeInput('js-setup-slot-end', slot.end, `${slot.name} end time`))
      ]),
      el('div', { className: 'grid-2' }, [
        field(
          'Carb ratio (ICR) — 1 unit per … g of carbs (example value)',
          unitWrap(numberInput('js-setup-slot-icr', slot.icr, { step: '0.5', min: '1', max: '50' }, `${slot.name} carb ratio (ICR)`), 'g')
        ),
        field(
          'Correction ratio (ISF) — 1 unit lowers glucose by … mmol/L (example value)',
          unitWrap(numberInput('js-setup-slot-isf', slot.isf, { step: '0.1', min: '0.2', max: '15' }, `${slot.name} correction ratio (ISF)`), 'mmol/L')
        )
      ]),
      el('p', {
        className: 'setup-help',
        textContent:
          `Check the carb calculation for ${slot.name}: at 1 unit per ${slot.icr} g, ` +
          `a 60 g meal would be ${(60 / slot.icr).toFixed(2)} units before any correction. ` +
          'Change the values if they are not yours, then tap Next meal.'
      })
    ])
  );
  setText(
    'setupProgress',
    `Step 3 of 4 — meal ${setupMealIndex + 1} of ${setupSlots.length}`
  );
  const back = $('setupMealBackBtn');
  if (back) back.disabled = setupMealIndex === 0;
  const next = $('setupMealNextBtn');
  if (next) {
    next.textContent =
      setupMealIndex >= setupSlots.length - 1 ? 'These meal times are right — continue' : 'Next meal';
  }
  const remove = $('setupRemoveSlotBtn');
  if (remove) remove.disabled = setupSlots.length <= 1;
}

function readSetupMealFromInputs() {
  const container = $('setupMealEditor');
  const current = setupSlots[setupMealIndex];
  if (!container || !current) return current;
  const value = (cls) => container.querySelector(cls)?.value ?? '';
  const slot = {
    id: current.id,
    name: value('.js-setup-slot-name').trim(),
    icon: normalizeMealIcon(current.icon, current),
    start: value('.js-setup-slot-start'),
    end: value('.js-setup-slot-end'),
    icr: num(value('.js-setup-slot-icr')),
    isf: num(value('.js-setup-slot-isf'))
  };
  setupSlots[setupMealIndex] = slot;
  return slot;
}

function renderSetupQuickCarbs() {
  const container = $('setupQuickCarbsList');
  if (!container) return;
  container.replaceChildren();
  setupQuickCarbs.forEach((preset, i) => {
    const label = el('input', {
      type: 'text',
      className: 'js-setup-carb-label',
      value: preset.label,
      placeholder: 'Label'
    });
    label.setAttribute('aria-label', `Preset ${i + 1} label`);
    const value = el('input', {
      type: 'number',
      className: 'js-setup-carb-value',
      value: String(preset.carbs),
      step: '1',
      min: '1',
      max: '300',
      inputmode: 'numeric'
    });
    value.setAttribute('aria-label', `Preset ${i + 1} grams of carbs`);
    const remove = el('button', { type: 'button', className: 'btn-danger preset-remove', textContent: 'Remove preset' });
    remove.addEventListener('click', () => {
      readSetupQuickCarbsFromInputs();
      setupQuickCarbs.splice(i, 1);
      if (!setupQuickCarbs.length) {
        setupQuickCarbs = setupDefaults().quickCarbs;
      }
      renderSetupQuickCarbs();
    });
    container.append(
      el('div', { className: 'slot-box' }, [
        el('div', { className: 'grid-2' }, [
          el('div', { className: 'field' }, [el('label', { textContent: 'Label' }), label]),
          el('div', { className: 'field' }, [
            el('label', { textContent: 'Carbs (g)' }),
            unitWrap(value, 'g')
          ])
        ]),
        remove
      ])
    );
  });
}

function readSetupQuickCarbsFromInputs() {
  const rows = document.querySelectorAll('#setupQuickCarbsList .slot-box');
  if (!rows.length) return;
  setupQuickCarbs = [...rows].map((row, i) => ({
    label: row.querySelector('.js-setup-carb-label').value.trim() || `Preset ${i + 1}`,
    carbs: num(row.querySelector('.js-setup-carb-value').value)
  }));
}

function setupShareMode() {
  return document.querySelector('input[name="setupShareMode"]:checked')?.value || 'phone';
}
function renderSetupShareChoice() {
  const mode = setupShareMode();
  if ($('setupGooglePanel')) $('setupGooglePanel').hidden = mode !== 'google';
  if ($('setupWhatsAppPanel')) $('setupWhatsAppPanel').hidden = mode !== 'whatsapp';
  if ($('setupPhoneNote')) $('setupPhoneNote').hidden = mode !== 'phone';
  const cont = $('setupContinueBtn');
  if (cont && setupStep === 1) cont.textContent = mode === 'phone' ? 'Continue — set up this phone' : 'Continue without restoring';
}
function renderSetupStep() {
  setupStep = Math.min(4, Math.max(1, setupStep));
  document.querySelectorAll('[data-setup-step]').forEach((node) => {
    node.hidden = Number(node.dataset.setupStep) !== setupStep;
  });
  const names = ['Sharing', 'Who is it for?', 'Your insulin numbers', 'Check and finish'];
  setText('setupProgress', `Step ${setupStep} of 4 — ${names[setupStep - 1]}`);
  if ($('setupBackBtn')) $('setupBackBtn').hidden = setupStep === 1;
  if ($('setupContinueBtn')) $('setupContinueBtn').hidden = setupStep === 4;
  if ($('setupFinishBtn')) $('setupFinishBtn').hidden = setupStep !== 4;
  renderSetupShareChoice();
  renderSetupMode();
  const card=document.querySelector('.setup-card'); if(card) card.scrollTop=0;
}
function setupStepValid() {
  if (setupStep !== 3) return true;
  const errors = [];
  let firstBad = null;
  const check = (id, min, max, message) => {
    const input = $(id);
    const value = num(input?.value);
    const bad = value === null || value < min || value > max;
    if (input) input.setAttribute('aria-invalid', bad ? 'true' : 'false');
    if (bad) { errors.push(message); if (!firstBad) firstBad = input; }
  };
  if (setupMode() === 'all-day') {
    check('setupFlatIcr', 1, 50, 'Carb ratio must be between 1 and 50 g.');
    check('setupFlatIsf', 0.2, 15, 'Correction ratio must be between 0.2 and 15 mmol/L.');
  }
  check('setupTargetBg', 4, 10, 'Target glucose must be between 4 and 10 mmol/L.');
  check('setupDia', 2, 8, 'Insulin action time must be between 2 and 8 hours.');
  // Errors must show on THIS step — setupError lives on step 4 and
  // writing there made Continue look like a dead end.
  setText('setupStep3Error', errors.join(' '));
  setText('setupError', '');
  if (errors.length) {
    $('setupStep3Error')?.scrollIntoView({ block: 'center' });
    firstBad?.focus({ preventScroll: true });
  }
  return !errors.length;
}
/** Show/hide setup sections for the chosen mode and meal-step state. */
function renderSetupMode() {
  const mealTimes = setupMode() === 'meal-times';
  if ($('setupAllDayPanel')) $('setupAllDayPanel').hidden = mealTimes;
  if ($('setupMealTimesPanel')) $('setupMealTimesPanel').hidden = !mealTimes || setupMealsDone;
  if ($('setupFinalPanel')) $('setupFinalPanel').hidden = mealTimes && !setupMealsDone;
  if (mealTimes && !setupMealsDone && setupStep === 3) renderSetupMealEditor();
}

function showSetupOverlay() {
  const overlay = $('setupOverlay');
  if (!overlay) return;
  renderAppContextGuidance();
  if (!setupSlots.length) {
    const defaults = setupDefaults();
    setupSlots = defaults.slots;
    setupQuickCarbs = defaults.quickCarbs;
    setupMealIndex = 0;
    setupMealsDone = false;
    renderSetupQuickCarbs();
  }
  const defaults = setupDefaults();
  for (const [id, value] of [['setupFlatIcr', defaults.flatIcr], ['setupFlatIsf', defaults.flatIsf], ['setupTargetBg', defaults.targetBg], ['setupDia', defaults.dia]]) {
    const input = $(id);
    if (input && !input.value) input.value = String(value);
  }
  setText('setupStep3Error', '');
  setupStep = 1;
  renderSetupStep();
  overlay.hidden = false;
  document.documentElement.classList.add('guidance-open');
  document.body.classList.add('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #installOverlay, #disclaimerOverlay'
  )) {
    node.inert = true;
  }
  $('setupTitle')?.focus({ preventScroll: true });
}

function hideSetupOverlay() {
  const overlay = $('setupOverlay');
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.documentElement.classList.remove('guidance-open');
  document.body.classList.remove('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #installOverlay, #disclaimerOverlay'
  )) {
    node.inert = false;
  }
  flushPendingUpdateBanner();
  flushPendingDisclaimer();
}

function finishSetup() {
  readSetupQuickCarbsFromInputs();
  if (setupMode() === 'meal-times') readSetupMealFromInputs();
  const { errors, settings, quickCarbs } = buildSetupSettings(
    {
      mode: setupMode(),
      targetBg: num($('setupTargetBg').value),
      dia: num($('setupDia').value),
      flatIcr: num($('setupFlatIcr').value),
      flatIsf: num($('setupFlatIsf').value),
      slots: setupSlots,
      quickCarbs: setupQuickCarbs,
      confirmed: $('setupConfirm').checked
    },
    state.settings
  );
  if (errors.length) {
    setText('setupError', errors.join('\n'));
    $('setupError')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  setText('setupError', '');
  // The single setup tick covers own values AND the disclaimer.
  const setupAge=document.querySelector('input[name="setupAgeMode"]:checked')?.value || 'adult';
  setAgeMode(setupAge);
  agePrefs.dob=$('setupDob')?.value||null; agePrefs=saveAgePrefs(agePrefs);
  settings.roundStep=num($('setupDevice')?.value) ?? settings.roundStep;
  settings.roundingRule=setupAge==='child'?'down':'nearest';
  setShareChoice(setupShareMode() === 'phone' ? 'phone' : setupShareMode());
  markDisclaimerAcknowledged();
  saveSettingsConfirmed();
  state.settings = settings;
  state.quickCarbs = quickCarbs;
  // Settings are unsynced until shared: lastSharedSettingsHash stays
  // null, so settingsSharePending() reports them waiting to share.
  persist();
  markSetupCompleted();
  renderSettings();
  renderSlotOptions();
  renderQuickCarbs();
  switchTab('calc');
  recalculate();
  toast('Setup saved — check every dose against your own plan');
  // Setup first, install welcome after (never stacked).
  maybeShowFirstRunInstall();
  maybeShowInstallReminder();
}

function bindSetup() {
  for (const id of ['setupModeAllDay', 'setupModeMealTimes']) {
    $(id)?.addEventListener('change', () => {
      if (setupMode() === 'meal-times') {
        setupMealsDone = false;
        setupMealIndex = 0;
      }
      setText('setupMealError', '');
      setText('setupError', '');
      renderSetupMode();
    });
  }
  $('setupMealNextBtn')?.addEventListener('click', () => {
    const slot = readSetupMealFromInputs();
    const errors = validateSetupMeal(slot, setupMealIndex);
    if (errors.length) {
      setText('setupMealError', errors.join('\n'));
      return;
    }
    setText('setupMealError', '');
    if (setupMealIndex >= setupSlots.length - 1) {
      setupMealsDone = true;
      renderSetupMode();
      $('setupTargetBg')?.focus({ preventScroll: true });
    } else {
      setupMealIndex += 1;
      renderSetupMealEditor();
      $('setupMealStepLabel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
  $('setupMealBackBtn')?.addEventListener('click', () => {
    readSetupMealFromInputs();
    setText('setupMealError', '');
    if (setupMealIndex > 0) setupMealIndex -= 1;
    renderSetupMealEditor();
  });
  $('setupAddSlotBtn')?.addEventListener('click', () => {
    const slot = readSetupMealFromInputs();
    const errors = validateSetupMeal(slot, setupMealIndex);
    if (errors.length) {
      setText('setupMealError', errors.join('\n'));
      return;
    }
    const window = newSlotWindow(slot ? slot.end : '08:00');
    setupSlots.push({
      id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `Meal time ${setupSlots.length + 1}`,
      icon: '🍎',
      start: window.start,
      end: window.end,
      icr: slot ? slot.icr : 10,
      isf: slot ? slot.isf : 2.5
    });
    setupMealIndex = setupSlots.length - 1;
    renderSetupMealEditor();
  });
  $('setupRemoveSlotBtn')?.addEventListener('click', () => {
    if (setupSlots.length <= 1) return;
    setupSlots.splice(setupMealIndex, 1);
    setupMealIndex = Math.min(setupMealIndex, setupSlots.length - 1);
    setText('setupMealError', '');
    renderSetupMealEditor();
  });
  $('setupAddCarbsBtn')?.addEventListener('click', () => {
    readSetupQuickCarbsFromInputs();
    setupQuickCarbs.push({ label: `Preset ${setupQuickCarbs.length + 1}`, carbs: 15 });
    renderSetupQuickCarbs();
  });
  document.querySelectorAll('input[name="setupShareMode"]').forEach((input) => input.addEventListener('change', renderSetupShareChoice));
  $('setupContinueBtn')?.addEventListener('click', () => {
    if (setupStep === 3 && setupMode() === 'meal-times' && !setupMealsDone) {
      $('setupMealNextBtn')?.click();
      return;
    }
    if (!setupStepValid()) return;
    setupStep += 1; renderSetupStep(); $('setupTitle')?.focus({ preventScroll: true });
  });
  $('setupBackBtn')?.addEventListener('click', () => { setupStep -= 1; renderSetupStep(); });
  $('setupFinishBtn')?.addEventListener('click', finishSetup);
  const restoreVia = async (choice) => {
    setupDeferredForImport = true;
    setShareChoice(choice);
    hideSetupOverlay();
    if (choice === 'google') cloudAccountChoice = 'existing';
    await switchTab('sync');
    applyShareChoice(choice);
    const next = choice === 'google'
      ? ($('cloudInviteJoinBtn')?.offsetParent ? $('cloudInviteJoinBtn') : $('cloudJoinBtn'))
      : $('pasteClipboardBtn');
    next?.scrollIntoView({ block: 'center' });
    next?.focus({ preventScroll: true });
    toast(choice === 'google'
      ? 'Next tap: Yes — sign in and restore my Pipsteady. Sign in with Google, then type the family passphrase.'
      : 'Next tap: Paste from clipboard, then check the preview.');
  };
  $('setupImportBtn')?.addEventListener('click', () => restoreVia('google'));
  $('setupWhatsAppBtn')?.addEventListener('click', () => restoreVia('whatsapp'));
  document.addEventListener('keydown', (event) => {
    const overlay = $('setupOverlay');
    if (!overlay || overlay.hidden) return;
    if (event.key !== 'Tab') return;
    const focusables = [
      ...overlay.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])')
    ].filter((node) => !node.hidden && node.getClientRects().length > 0);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === $('setupTitle'))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}


/* ---------------------------------------------------------- disclaimer */

function disclaimerIsOpen() {
  const overlay = $('disclaimerOverlay');
  return Boolean(overlay && !overlay.hidden);
}

function renderDisclaimerText() {
  for (const container of document.querySelectorAll('.js-disclaimer-text')) {
    container.replaceChildren(
      ...DISCLAIMER_PARAGRAPHS.map((text) => el('p', { textContent: text }))
    );
  }
  const ack = installState.disclaimerAcknowledgedAt;
  setText(
    'disclaimerAckStatus',
    ack
      ? `Acknowledged on this phone: ${formatCheckedAt(ack)}.`
      : 'Not yet acknowledged on this phone.'
  );
}

function markDisclaimerAcknowledged() {
  if (!installState.disclaimerAcknowledgedAt) {
    installState.disclaimerAcknowledgedAt = Date.now();
    persistInstallState();
  }
  pendingDisclaimer = false;
  renderDisclaimerText();
}

/**
 * One-time acknowledgement for existing users upgrading, and for a
 * new phone whose setup was completed by importing a family share
 * or backup (settings arriving never counts as acknowledgement).
 * New users acknowledge inside first-use setup instead. Queued
 * behind ketone guidance/prompt and other overlays.
 * @returns {boolean} true when shown or queued.
 */
function maybeShowDisclaimer() {
  if (!needsDisclaimerAcknowledgement(installState)) return false;
  if (setupPending) return false; // acknowledged in setup, or after import completes it
  if (
    guidanceIsOpen() ||
    ketonePromptIsOpen() ||
    stackingPromptIsOpen() ||
    setupIsOpen() ||
    disclaimerIsOpen()
  ) {
    pendingDisclaimer = true;
    return true;
  }
  showDisclaimerOverlay();
  return true;
}

function flushPendingDisclaimer() {
  if (!pendingDisclaimer || setupPending) return;
  if (
    guidanceIsOpen() ||
    ketonePromptIsOpen() ||
    stackingPromptIsOpen() ||
    setupIsOpen() ||
    disclaimerIsOpen()
  ) {
    return;
  }
  pendingDisclaimer = false;
  maybeShowDisclaimer();
}

function showDisclaimerOverlay() {
  const overlay = $('disclaimerOverlay');
  if (!overlay) return;
  renderDisclaimerText();
  const confirm = $('disclaimerConfirm');
  const accept = $('disclaimerAcceptBtn');
  if (confirm) confirm.checked = false;
  if (accept) accept.disabled = true;
  disclaimerReturnFocus = document.activeElement;
  overlay.hidden = false;
  document.documentElement.classList.add('guidance-open');
  document.body.classList.add('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #ketoneGuidance, #ketonePrompt, #stackingPrompt, #installOverlay, #setupOverlay'
  )) {
    node.inert = true;
  }
  $('disclaimerTitle')?.focus({ preventScroll: true });
}

function hideDisclaimerOverlay() {
  const overlay = $('disclaimerOverlay');
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.documentElement.classList.remove('guidance-open');
  document.body.classList.remove('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #ketoneGuidance, #ketonePrompt, #stackingPrompt, #installOverlay, #setupOverlay'
  )) {
    node.inert = false;
  }
  const back =
    disclaimerReturnFocus &&
    document.contains(disclaimerReturnFocus) &&
    !disclaimerReturnFocus.disabled
      ? disclaimerReturnFocus
      : $('bgInput');
  disclaimerReturnFocus = null;
  back?.focus({ preventScroll: true });
  flushPendingUpdateBanner();
}

function bindDisclaimer() {
  $('disclaimerConfirm')?.addEventListener('change', (event) => {
    const accept = $('disclaimerAcceptBtn');
    if (accept) accept.disabled = !event.target.checked;
  });
  $('disclaimerAcceptBtn')?.addEventListener('click', () => {
    if (!$('disclaimerConfirm')?.checked) return;
    markDisclaimerAcknowledged();
    hideDisclaimerOverlay();
    // Install welcome follows the disclaimer, never stacked.
    maybeShowFirstRunInstall();
    maybeShowInstallReminder();
  });
  $('disclaimerFooterBtn')?.addEventListener('click', () => {
    switchTab('settings');
    $('aboutDisclaimerCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  document.addEventListener('keydown', (event) => {
    const overlay = $('disclaimerOverlay');
    if (!overlay || overlay.hidden) return;
    if (event.key !== 'Tab') return; // no Escape: acknowledgement required
    const focusables = [
      ...overlay.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])')
    ].filter((node) => !node.hidden && node.getClientRects().length > 0);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === $('disclaimerTitle'))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}


/* ------------------------------------------- install + version updates */

/** True when running as an installed app (home-screen / standalone). */
function isInstalledApp() {
  return isStandaloneDisplay({
    displayModeStandalone: Boolean(
      window.matchMedia && window.matchMedia('(display-mode: standalone)').matches
    ),
    navigatorStandalone: navigator.standalone === true
  });
}

function installPlatform() {
  return detectInstallPlatform({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints
  });
}

function persistInstallState() {
  saveInstallState(installState);
}

function fillInstallSteps(listId, instructions) {
  const list = $(listId);
  if (!list) return;
  list.replaceChildren(...instructions.steps.map((step) => el('li', { textContent: step })));
}

/**
 * First-run install guidance. Shown once, the first time the app is
 * ever opened in a browser; never when already running installed
 * (then first run is recorded silently with nothing intrusive).
 * Dismissing records that install guidance has been shown once. The overlay sits below ketone guidance.
 */
function maybeShowFirstRunInstall() {
  const standalone = isInstalledApp();
  if (!shouldShowFirstRunInstall({ firstRunSeenAt: installState.firstRunSeenAt, standalone })) {
    if (standalone && !installState.firstRunSeenAt) {
      installState.firstRunSeenAt = Date.now();
      persistInstallState();
    }
    return false;
  }
  showInstallOverlay();
  return true;
}

function showInstallOverlay() {
  const overlay = $('installOverlay');
  if (!overlay) return;
  const instructions = installInstructions(installPlatform(), {
    canPrompt: Boolean(deferredInstall)
  });
  setText('installTitle', instructions.title);
  fillInstallSteps('installSteps', instructions);
  setText('installNote', instructions.note);
  const primary = $('installPrimaryBtn');
  const secondary = $('installContinueBtn');
  if (deferredInstall) {
    primary.textContent = 'Install Pipsteady';
    secondary.hidden = false;
  } else {
    primary.textContent = 'Continue';
    secondary.hidden = true;
  }
  installReturnFocus = document.activeElement;
  overlay.hidden = false;
  document.documentElement.classList.add('guidance-open');
  document.body.classList.add('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #setupOverlay, #disclaimerOverlay'
  )) {
    node.inert = true;
  }
  $('installTitle')?.focus({ preventScroll: true });
}

function hideInstallOverlay() {
  const overlay = $('installOverlay');
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.documentElement.classList.remove('guidance-open');
  document.body.classList.remove('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #shareReminder, #confirmDialog, #setupOverlay, #disclaimerOverlay'
  )) {
    node.inert = false;
  }
  // First-run dismissal records the one-time install guidance.
  const now = Date.now();
  if (!installState.firstRunSeenAt) installState.firstRunSeenAt = now;
  installState.lastRemindedAt = now;
  persistInstallState();
  const back =
    installReturnFocus && document.contains(installReturnFocus) && !installReturnFocus.disabled
      ? installReturnFocus
      : $('bgInput');
  installReturnFocus = null;
  back?.focus({ preventScroll: true });
  flushPendingUpdateBanner();
  flushPendingDisclaimer();
}

async function promptInstall() {
  if (!deferredInstall) return false;
  const promptEvent = deferredInstall;
  deferredInstall = null;
  try {
    promptEvent.prompt();
    await promptEvent.userChoice;
  } catch {
    /* user dismissed the native prompt; instructions remain */
  }
  renderInstallSettings();
  return true;
}

/**
 * No repeat install reminder. Install guidance is shown once on
 * first run, plus the one-time Sync notice; Settings keeps the
 * instructions available on request.
 */
function maybeShowInstallReminder() {
  const bar = $('installBar');
  if (bar) bar.hidden = true;
}

function renderInstallSettings() {
  const box = $('settingsInstallBox');
  if (!box) return;
  const standalone = isInstalledApp();
  const button = $('settingsInstallBtn');
  const guidance = renderAppContextGuidance();
  if (standalone) {
    setText('settingsInstallText', guidance.settingsText);
    fillInstallSteps('settingsInstallSteps', { steps: [] });
    setText('settingsInstallNote', '');
    if (button) button.hidden = true;
    return;
  }
  const platform = installPlatform();
  const stateForButton = installButtonState({
    canPrompt: Boolean(deferredInstall),
    standalone,
    platform
  });
  const instructions = installInstructions(platform, {
    canPrompt: stateForButton.showInstallButton
  });
  setText('settingsInstallText', `${guidance.settingsText} ${instructions.title}.`);
  fillInstallSteps('settingsInstallSteps', instructions);
  setText(
    'settingsInstallNote',
    platform === 'ios'
      ? 'On iPhone and iPad, installing is done from Safari with Share, then Add to Home Screen — there is no one-tap install button on iOS.'
      : instructions.note
  );
  if (button) {
    button.hidden = !stateForButton.showInstallButton;
    button.textContent = 'Install Pipsteady';
  }
}

function formatCheckedAt(timestamp) {
  if (!timestamp) return 'never on this phone';
  const when = new Date(timestamp);
  return `${when.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} ${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Paint the Settings → App updates card from the latest check. */
function renderUpdatePill() {
  const pill = $('updateStatusPill');
  if (!pill) return;
  const view = updatePillState({
    currentVersion: APP_VERSION,
    checking: updateCheckInFlight,
    lastCheck: lastUpdateCheck
  });
  pill.dataset.tone = view.tone;
  pill.dataset.action = view.action;
  setText('updateStatusText', view.text);
  pill.setAttribute('aria-label',
    view.action === 'update'
      ? `${view.text}. Tap to update Pipsteady.`
      : view.action === 'check'
        ? `${view.text}. Tap to check for updates.`
        : view.text);
  pill.title = view.text;
}

function renderUpdateSettings() {
  renderUpdatePill();
  setText('settingsCurrentVersion', `v${APP_VERSION}`);
  setText('settingsWhatsNew', whatsNewText(APP_VERSION));
  setText('updateLastChecked', `Last checked: ${formatCheckedAt(installState.lastUpdateCheckedAt)}.`);
  const checkButton = $('checkUpdatesBtn');
  if (checkButton) {
    checkButton.disabled = updateCheckInFlight;
    checkButton.textContent = updateCheckInFlight ? 'Checking…' : 'Check for updates';
  }
  const updateButton = $('settingsUpdateNowBtn');
  if (lastUpdateCheck) {
    setText('updateCheckStatus', lastUpdateCheck.message);
    if (updateButton) {
      updateButton.hidden = lastUpdateCheck.state !== 'update-available';
      if (lastUpdateCheck.state === 'update-available') {
        const plan = updateFlowPlan({ cloudEnabled: cloudState.enabled, online: navigator.onLine !== false });
        updateButton.textContent = cloudState.enabled
          ? `${plan.label} to v${lastUpdateCheck.remoteVersion}`
          : `Update now to v${lastUpdateCheck.remoteVersion}`;
      }
    }
  } else if (updateButton) {
    updateButton.hidden = true;
  }
}

/**
 * Version update check: fetch the static version.json from the same
 * origin (GitHub Pages — no server, no cost), resolved against this
 * module's URL so it works with or without a trailing slash on the
 * page URL, cache-busted and no-store so no cache can answer stale.
 *
 * Automatic checks (load / foreground / every 15 minutes) stay silent
 * offline; a newer version shows the banner unless snoozed, queued
 * behind ketone guidance/prompt. A manual check from Settings always
 * reports its result and bypasses the snooze.
 */
async function checkForVersionUpdate({ manual = false, retry = 0 } = {}) {
  if (updateCheckInFlight) return lastUpdateCheck;
  updateCheckInFlight = true;
  // Automatic startup/foreground checks show Checking… on the pill
  // too, never a stale Up to date from an earlier session.
  lastUpdateCheck = { state: 'checking', remoteVersion: null, message: 'Checking for updates…' };
  renderUpdateSettings();
  // Ask the service worker to look for a new worker in parallel;
  // version.json remains the source of truth for the banner/pill.
  try { swRegistration?.update()?.catch(() => {}); } catch { /* ignore */ }

  let result;
  if (navigator.onLine === false) {
    result = manualUpdateCheckResult({ currentVersion: APP_VERSION, online: false });
  } else {
    let remoteVersion = null;
    let fetchFailed = false;
    try {
      const response = await fetch(buildVersionCheckUrl(import.meta.url), {
        cache: 'no-store',
        signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
      });
      if (!response.ok) throw new Error(`version check HTTP ${response.status}`);
      const data = await response.json();
      remoteVersion = data && typeof data.version === 'string' ? data.version : null;
      if (remoteVersion === null) fetchFailed = true;
    } catch {
      fetchFailed = true;
    }
    result = manualUpdateCheckResult({
      currentVersion: APP_VERSION,
      remoteVersion,
      online: true,
      fetchFailed
    });
  }

  updateCheckInFlight = false;
  installState.lastUpdateCheckedAt = Date.now();
  persistInstallState();
  lastUpdateCheck = result;
  renderUpdateSettings();

  if (result.state === 'update-available') {
    const decision = updateBannerDecision({
      currentVersion: APP_VERSION,
      remoteVersion: result.remoteVersion,
      snoozedUntil: installState.updateSnoozedUntil,
      now: Date.now(),
      guidanceOpen: guidanceIsOpen() || ketonePromptIsOpen() || setupIsOpen(),
      manual
    });
    if (decision === 'show') showUpdateBanner(result.remoteVersion);
    else if (decision === 'queue') pendingUpdateVersion = result.remoteVersion;
  } else if (result.state === 'up-to-date') {
    // A stale banner/queue from an earlier check no longer applies.
    pendingUpdateVersion = null;
    const bar = $('updateBar');
    if (bar) bar.hidden = true;
  }
  // Opening the app can race the network waking up. One quiet retry
  // a few seconds later makes the startup check reliable without
  // any error popup; the pill shows the calm retry state meanwhile.
  if (!manual && retry < 1 && (result.state === 'error' || result.state === 'offline')) {
    clearTimeout(updateCheckRetryTimer);
    updateCheckRetryTimer = setTimeout(
      () => checkForVersionUpdate({ retry: retry + 1 }), 4000);
  }
  return result;
}

function showUpdateBanner(remoteVersion) {
  const bar = $('updateBar');
  if (!bar) return;
  setText(
    'updateBarText',
    `A new version of Pipsteady is available (v${remoteVersion}) — tap to update. Your log and settings stay on this phone.`
  );
  setText('updateWhatsNew', whatsNewText(remoteVersion));
  const plan = updateFlowPlan({ cloudEnabled: cloudState.enabled, online: navigator.onLine !== false });
  const btn = $('updateNowBtn');
  if (btn) btn.textContent = plan.label;
  if (cloudState.enabled) {
    setText('updateBarText',
      `A new version of Pipsteady is available (v${remoteVersion}). ` +
      `Update & sync signs in if needed, syncs family changes, then updates. ${plan.note || ''}`);
  }
  bar.hidden = false;
}

function flushPendingUpdateBanner() {
  if (!pendingUpdateVersion) return;
  if (guidanceIsOpen() || ketonePromptIsOpen() || setupIsOpen()) return;
  const version = pendingUpdateVersion;
  pendingUpdateVersion = null;
  // Re-check the snooze at flush time in case it was set meanwhile.
  const decision = updateBannerDecision({
    currentVersion: APP_VERSION,
    remoteVersion: version,
    snoozedUntil: installState.updateSnoozedUntil,
    now: Date.now(),
    guidanceOpen: false
  });
  if (decision === 'show') showUpdateBanner(version);
}

async function applyVersionUpdate() {
  // Update & sync (Stephen): one tap does sign-in (popup allowed
  // from this gesture) -> sync -> update/reload. Called straight
  // from the click with no await before the token request, so iOS
  // popup permission holds. Failure/offline never traps the user:
  // update proceeds, changes stay queued, and a flag makes the
  // Sign in & sync card show immediately after reload.
  if (cloudState.enabled) {
    const btn = $('updateNowBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Syncing, then updating…'; }
    const settingsBtn = $('settingsUpdateNowBtn');
    if (settingsBtn) { settingsBtn.disabled = true; settingsBtn.textContent = 'Syncing, then updating…'; }
    let synced = false;
    try {
      synced = await runCloudSync({ interactive: true, announce: false });
    } catch { synced = false; }
    try {
      sessionStorage.setItem('glycobalance_post_update_sync',
        synced ? 'synced' : 'queued');
    } catch { /* private mode: card still shows from sign-in state */ }
    if (!synced) {
      cloudState.pending = true;
      saveCloudState(cloudState);
    }
  }
  try {
    if (swRegistration) await swRegistration.update();
    else if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) await registration.update();
    }
  } catch {
    /* reload anyway: network-first fetch picks up new code */
  }
  window.location.reload();
}

function bindInstallAndUpdates() {
  $('installPrimaryBtn')?.addEventListener('click', async () => {
    if (deferredInstall) await promptInstall();
    hideInstallOverlay();
    maybeShowInstallReminder();
  });
  $('installContinueBtn')?.addEventListener('click', hideInstallOverlay);
  $('installShowBtn')?.addEventListener('click', () => {
    const bar = $('installBar');
    if (bar) bar.hidden = true;
    showInstallOverlay();
  });
  $('installNowBtn')?.addEventListener('click', async () => {
    await promptInstall();
    maybeShowInstallReminder();
  });
  $('installDismissBtn')?.addEventListener('click', () => {
    const bar = $('installBar');
    if (bar) bar.hidden = true;
  });
  $('settingsInstallBtn')?.addEventListener('click', async () => {
    await promptInstall();
    maybeShowInstallReminder();
  });
  $('checkUpdatesBtn')?.addEventListener('click', () => checkForVersionUpdate({ manual: true }));
  $('updateStatusPill')?.addEventListener('click', () => {
    if (updateCheckInFlight) return;
    if (lastUpdateCheck?.state === 'update-available') applyVersionUpdate();
    else checkForVersionUpdate({ manual: true });
  });
  $('settingsUpdateNowBtn')?.addEventListener('click', applyVersionUpdate);
  $('updateNowBtn')?.addEventListener('click', applyVersionUpdate);
  $('updateDismissBtn')?.addEventListener('click', () => {
    installState.updateSnoozedUntil = Date.now() + UPDATE_SNOOZE_MS;
    persistInstallState();
    pendingUpdateVersion = null;
    const bar = $('updateBar');
    if (bar) bar.hidden = true;
    renderUpdatePill(); // snooze hides banner only, pill still shows update
  });
  document.addEventListener('keydown', (event) => {
    const overlay = $('installOverlay');
    if (!overlay || overlay.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      hideInstallOverlay();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = [...overlay.querySelectorAll('button:not([disabled])')].filter(
      (node) => !node.hidden && node.getClientRects().length > 0
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === $('installTitle'))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    renderInstallSettings();
    updateBrowserInstallButton();
    // If the first-run overlay is already open (prompt arrived late),
    // refresh its steps so the Install button appears.
    const overlay = $('installOverlay');
    if (overlay && !overlay.hidden) showInstallOverlay();
    else maybeShowInstallReminder();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstall = null;
    const bar = $('installBar');
    if (bar) bar.hidden = true;
    renderInstallSettings();
  });
  // Check on load, on return to foreground, and every 15 minutes
  // while open (see visibilitychange in init()).
  renderUpdateSettings();
  checkForVersionUpdate();
  setInterval(checkForVersionUpdate, UPDATE_CHECK_INTERVAL_MS);
}

function bindPwa() {
  const versionEl = $('aboutVersion');
  if (versionEl) versionEl.textContent = `v${APP_VERSION}`;
  const homeVersionEl = $('homeVersion');
  if (homeVersionEl) homeVersionEl.textContent = `v${APP_VERSION}`;
  const homeVersionBtn = $('homeVersionBtn');
  if (homeVersionBtn) {
    homeVersionBtn.setAttribute(
      'aria-label',
      `Pipsteady version v${APP_VERSION}. Open Settings About and updates.`
    );
    homeVersionBtn.addEventListener('click', async () => {
      await switchTab('settings');
      if (currentTab === 'settings') {
        $('settings-about')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // If a new service worker takes over mid-session, reload once so the
    // page never runs a mix of old and new code. Only when this page was
    // already controlled (i.e. it's an update, not first install).
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloading) {
        reloading = true;
        window.location.reload();
      }
    });
    const registerServiceWorker = () => {
      // updateViaCache: 'none' — always check the network for a new
      // sw.js instead of trusting the HTTP cache (which can delay
      // updates by up to a day).
      navigator.serviceWorker
        .register('sw.js', { updateViaCache: 'none' })
        .then((registration) => {
          swRegistration = registration;
          registration.addEventListener('updatefound', () => {
            const worker = registration.installing;
            worker?.addEventListener('statechange', () => {
              if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                checkForVersionUpdate();
              }
            });
          });
          return registration.update();
        })
        .catch(() => {});
    };
    if (document.readyState === 'complete') registerServiceWorker();
    else window.addEventListener('load', registerServiceWorker);
  }
  bindInstallAndUpdates();
}

/** True while any overlay that owns focus is open. */
function anyOverlayOpen() {
  return ['ketoneGuidance', 'ketonePrompt', 'stackingPrompt', 'setupOverlay',
    'disclaimerOverlay', 'installOverlay', 'confirmDialog']
    .some((id) => {
      const node = $(id);
      return Boolean(node && !node.hidden);
    });
}

/** Scroll to the very top and put focus on the app heading (no keyboard). */
function focusAppTop() {
  window.scrollTo(0, 0);
  $('appTitle')?.focus({ preventScroll: true });
}

function init() {
  // Every fresh opening starts at the top of the Calculator: never
  // restore a previous tab or scroll position. Applied first, before
  // any rendering, so there is no flash of the previous place.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
  // Re-save the migrated state straight away, so anything stripped on load
  // (e.g. a legacy account block from an older version) does not linger in
  // localStorage. Silent: a blocked store is reported on the next real save.
  saveState(state);
  // Persist sync bookkeeping (device ID on first run).
  saveSyncState(syncState);
  applyTheme(loadTheme());
  refreshWording();
  if (window.MutationObserver && !wordingObserver) { let queued=false; wordingObserver=new MutationObserver(()=>{ if(queued) return; queued=true; requestAnimationFrame(()=>{queued=false; applyWording(document.body, ageMode);}); }); wordingObserver.observe(document.body,{childList:true,subtree:true,characterData:true}); }
  applyTextSize(loadTextSize());
  $('themeToggle').addEventListener('click', cycleTheme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (normalizeThemePref(document.documentElement.dataset.theme) === 'system') {
      applyTheme('system');
    }
  });

  bindTabs();
  bindDotTap();
  bindDotRoutine();
  bindRecheckReminder();
  bindBackToTop();
  bindCalculator();
  bindTop5();
  bindModes();
  bindDataTab();
  bindInsightsTab();
  bindSettings();
  bindCloudSync();
  bindSetup();
  bindDisclaimer();
  renderDisclaimerText();
  bindPwa();

  renderSlotOptions();
  renderQuickCarbs();
    renderTodayCard();
  renderHypoTimer();
  renderRecheckReminder();
  scheduleServiceWorkerReminder();
  prepareMaskedSecretInputs();
  renderDexcomSettings();
  renderSyncStatus();
  renderCloudSync();
  renderHistory();
  updateIOBDisplay();

  // Launch always starts on the Calculator at the top, whatever tab
  // or scroll position was left behind (hash is ignored on launch).
  // The exceptions: a message shared into the app (Android share
  // target) or a family invite link — explicit incoming actions that
  // open Sync; neither merges without the user's taps. The invite
  // fragment is consumed here and replaced by #sync, so the file IDs
  // do not linger in the address bar or history.
  const inviteParsed = inviteFromHash(location.hash);
  const plan = launchPlan({
    hasShareTarget: extractShareTargetText(location.search) !== null,
    hasInvite: Boolean(inviteParsed)
  });
  switchTab(plan.tab);
  const sharedImport = plan.tab === 'sync' ? handleShareTargetOnLoad() : false;
  const inviteImport = inviteParsed ? acceptInvite(inviteParsed) : false;
  if (inviteImport) {
    $('cloudInviteBanner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  const incomingAction = sharedImport || inviteImport;
  // After Update & sync reload: the token now persists across the
  // reload, so auto-sync straight away if it is still valid. If it
  // expired, one silent renewal attempt; if sign-in is still
  // needed, land on Sync with the Sign in & sync card — never a
  // red popup-blocked error.
  let postUpdateSync = false;
  try {
    const postUpdate = sessionStorage.getItem('glycobalance_post_update_sync');
    if (postUpdate) {
      sessionStorage.removeItem('glycobalance_post_update_sync');
      postUpdateSync = cloudState.enabled;
      if (cloudState.enabled && cloudToken.get()) {
        toast('Updated — syncing family changes now.');
      }
    }
  } catch { /* sessionStorage unavailable */ }
  if (plan.scrollTop) window.scrollTo(0, 0);
  renderInstallSettings();
  setTimeout(maybeAgePrompt, 1500);
  // First-ever use: ratio setup first, install welcome after it
  // (never stacked). Existing users are grandfathered silently.
  // A shared-message preview takes precedence — merging it brings
  // settings and completes setup; cancelling leaves setup owed,
  // shown next time the calculator is opened.
  setupPending = setupIsNeeded();
  if (setupPending && incomingAction) {
    setupDeferredForImport = true;
  } else if (setupPending) {
    showSetupOverlay();
  } else {
    if (!installState.setupCompletedAt) {
      installState.setupCompletedAt = Date.now();
      persistInstallState();
    }
    // First-ever open: install guidance, unless already running
    // installed or a shared-message preview needs attention first
    // (then it waits until the next open). There is no repeat or
    // monthly install reminder after that.
    // Existing users acknowledge the disclaimer once on upgrade;
    // install guidance follows it, never stacked. A shared-message
    // preview takes precedence and the disclaimer queues behind it
    // via the merge/cancel paths and foreground checks.
    if (!incomingAction && !maybeShowDisclaimer()) maybeShowFirstRunInstall();
    if (incomingAction) pendingDisclaimer = needsDisclaimerAcknowledgement(installState);
    maybeShowInstallReminder();
  }

  // Focus the top heading on a plain launch — not the glucose field,
  // so no keyboard pops up uninvited. Overlays (setup, disclaimer,
  // install) and the share-target preview own focus when they open.
  if (plan.focusTop && !anyOverlayOpen()) focusAppTop();

  // Stephen: force sync at every open and every update. Valid
  // persisted token -> sync immediately (pill: syncing -> synced).
  // Expired -> silent renewal attempt where allowed, else the
  // Sign in & sync card/pill shows at once, changes queued. No
  // popup needing a tap is ever forced, no red errors.
  if (cloudState.enabled) {
    preloadGoogleSignIn();
    // First tap anywhere: gesture helps iOS allow the quiet prompt:'none'
    // renewal. No sign-in window is shown by this; only tapping the sync
    // pill / Sign in & sync opens Google sign-in.
    document.addEventListener('pointerdown', () => {
      if (!cloudState.enabled || cloudToken.get() || cloudBusy) return;
      if (Date.now() - cloudGestureRenewalAt < 5 * 60 * 1000) return;
      cloudGestureRenewalAt = Date.now();
      silentRenewalWithRetry().then(() => { cloudSignInNeeded = false; forceCloudSync('queued'); })
        .catch(() => { cloudSignInNeeded = true; renderCloudSync(); renderSyncStatus(); });
    }, { passive: true });
    scheduleCloudTokenRenewal();
    renderCloudSync();
    renderSyncStatus();
    // Start straight away (not an 800ms timer another scheduled
    // sync could cancel): pill goes syncing -> synced/sign-in once.
    setTimeout(async () => {
      const ok = await forceCloudSync(postUpdateSync ? 'update' : 'open');
      if (postUpdateSync && !ok && !cloudToken.get() && !incomingAction) {
        cloudSignInNeeded = true;
        renderCloudSync();
        renderSyncStatus();
        switchTab('sync');
        toast('Updated. Family changes are queued safely — tap Sign in & sync now.');
      }
    }, 0);
  }
  pullDexcomOnOpen('open');
  window.addEventListener('hashchange', () => {
    const parsed = inviteFromHash(location.hash);
    if (parsed) {
      switchTab('sync');
      acceptInvite(parsed);
      $('cloudInviteBanner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    switchTab(location.hash.slice(1));
  });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    checkForVersionUpdate();
    if (cloudState.enabled) forceCloudSync('foreground');
    pullDexcomOnOpen('foreground');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      // Foreground resume without a reload: back to the top of the
      // Calculator only when nothing is in progress. A half-typed
      // entry, open overlay or pending merge preview is preserved
      // exactly as left; typed values are never cleared.
      const typed = ['bgInput', 'carbsInput', 'actualDoseInput', 'ketoneInput']
        .some((id) => ($(id)?.value || '').trim() !== '');
      const resume = resumePlan({
        hasTypedEntry: typed,
        overlayOpen: anyOverlayOpen() || setupPending,
        previewPending: Boolean(pendingSyncImport || pendingInvite || cloudJoinPreview)
      });
      if (resume.reset) {
        switchTab(resume.tab);
        window.scrollTo(0, 0);
      }
      renderHypoTimer();
      recalculate();
      renderSyncStatus();
      // Returning to the foreground: check for a newer version and
      // install guidance is one-time; no repeat reminder is due.
      checkForVersionUpdate();
      flushPendingDisclaimer();
      maybeShowInstallReminder();
      // Every return to the foreground syncs too (debounced).
      if (cloudState.enabled) forceCloudSync('foreground');
      pullDexcomOnOpen('foreground');
    }
  });
  // Live refresh: recalculate (not just the IOB clock) so the recommended
  // dose and active meal time stay current as IOB decays or a slot
  // boundary passes. recalculate() never rewrites glucose/carbs, and only
  // writes the actual-dose field while it is untouched, so typing is safe.
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (currentTab === 'calc') { recalculate(); renderDexcomLatest(); }
    renderFamilySyncPill();
    // Merged-log active insulin is the calculator's IOB, refreshed
    // above; the log sync reminder and Sync tab status stay
    // current while either is open.
    if (currentTab === 'log' || currentTab === 'sync') renderSyncStatus();
  }, 30000);

}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
