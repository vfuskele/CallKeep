/* CallKeep — Call Recording Reminder PWA
 * 100% local, privacy-first client-side application.
 */

const STORAGE_KEY = 'callkeep_state_v1';
const THEME_KEY = 'callkeep_theme';

// Estimate mobile call recording size: ~0.9 MB per minute (typical AMR-WB / AAC phone recorder)
const MB_PER_MIN = 0.9;

const CATEGORY_LABELS = {
  work: 'Work / Client',
  finance: 'Finance / Legal',
  medical: 'Medical / Health',
  personal: 'Personal',
  delivery: 'Delivery / Errand',
  unknown: 'Unknown / Spam'
};

const RETENTION_LABELS = {
  7: '7 days',
  30: '30 days',
  90: '90 days',
  365: '1 year',
  0: 'Forever'
};

const HELPER_CRITERIA = [
  { id: 'agreement', label: 'Contains an agreement, price quote, or commitment', weight: 2 },
  { id: 'followup', label: 'Needs follow-up notes or action items later', weight: 1 },
  { id: 'consent', label: 'All parties know the call was recorded', weight: 1 },
  { id: 'sensitive', label: 'Contains OTP, card, or private info to purge', weight: -2 }
];

// ==================== DEFAULT DATA ====================
function getDefaultSettings() {
  return {
    sound: true,
    vibrate: true,
    dailyEnabled: true,
    dailyTime: '19:00',
    lastDailyTriggerDate: '',
    defaultRetentionDays: 30,
    defaultTimerSec: 120,
    snoozeMins: 60,
    quietEnabled: false,
    quietStart: '22:00',
    quietEnd: '08:00'
  };
}

function getDefaultRules() {
  return [
    {
      id: 'rule-sensitive',
      name: 'Purge sensitive info calls',
      condition: 'sensitive',
      value: '',
      action: 'delete',
      retentionDays: 0,
      enabled: true
    },
    {
      id: 'rule-no-consent',
      name: 'Delete if missing consent',
      condition: 'noConsent',
      value: '',
      action: 'delete',
      retentionDays: 0,
      enabled: true
    },
    {
      id: 'rule-short-delivery',
      name: 'Delete short delivery calls',
      condition: 'category',
      value: 'delivery',
      action: 'delete',
      retentionDays: 0,
      enabled: true
    },
    {
      id: 'rule-unknown',
      name: 'Flag unknown / spam for deletion',
      condition: 'category',
      value: 'unknown',
      action: 'delete',
      retentionDays: 0,
      enabled: true
    },
    {
      id: 'rule-finance',
      name: 'Keep finance & legal calls (1 year)',
      condition: 'category',
      value: 'finance',
      action: 'save',
      retentionDays: 365,
      enabled: true
    },
    {
      id: 'rule-work',
      name: 'Keep work & client calls (90 days)',
      condition: 'category',
      value: 'work',
      action: 'save',
      retentionDays: 90,
      enabled: true
    },
    {
      id: 'rule-short',
      name: 'Suggest deleting calls under 1 min',
      condition: 'maxDuration',
      value: '1',
      action: 'delete',
      retentionDays: 0,
      enabled: true
    }
  ];
}

function createSampleCalls() {
  const now = Date.now();
  const min = 60 * 1000;
  const hr = 60 * min;
  const day = 24 * hr;

  return [
    {
      id: 'sample-1',
      contact: 'Priya Mehta (Design Client)',
      phone: '+91 98201 44120',
      category: 'work',
      direction: 'in',
      durationMin: 12.5,
      notes: 'Agreed on final homepage revision scope and Friday delivery deadline.',
      sensitive: false,
      consent: true,
      createdAt: now - 25 * min,
      remindAt: now - 5 * min,
      status: 'pending',
      retentionDays: 90,
      decidedAt: null,
      deletedAt: null,
      backedUp: false,
      isSample: true
    },
    {
      id: 'sample-2',
      contact: 'Unknown Caller (Insurance Pitch)',
      phone: '+1 800 555 0194',
      category: 'unknown',
      direction: 'in',
      durationMin: 0.5,
      notes: 'Automated spam pitch, hung up immediately.',
      sensitive: false,
      consent: false,
      createdAt: now - 2 * hr,
      remindAt: now - 10 * min,
      status: 'pending',
      retentionDays: 0,
      decidedAt: null,
      deletedAt: null,
      backedUp: false,
      isSample: true
    },
    {
      id: 'sample-3',
      contact: 'HDFC Card Support',
      phone: '1800 202 6161',
      category: 'finance',
      direction: 'out',
      durationMin: 6.0,
      notes: 'Read out card verification digits — keep reference number only, delete audio!',
      sensitive: true,
      consent: true,
      createdAt: now - 4 * hr,
      remindAt: now - 2 * min,
      status: 'pending',
      retentionDays: 0,
      decidedAt: null,
      deletedAt: null,
      backedUp: false,
      isSample: true
    },
    {
      id: 'sample-4',
      contact: 'Courier Drop-off',
      phone: '+91 90000 12345',
      category: 'delivery',
      direction: 'in',
      durationMin: 0.8,
      notes: 'Asked for building gate code. Package already arrived.',
      sensitive: false,
      consent: true,
      createdAt: now - 5 * hr,
      remindAt: now + 90 * min,
      status: 'snoozed',
      retentionDays: 0,
      decidedAt: null,
      deletedAt: null,
      backedUp: false,
      isSample: true
    },
    {
      id: 'sample-5',
      contact: 'Dr. Nair Clinic',
      phone: '+91 80 4123 7788',
      category: 'medical',
      direction: 'in',
      durationMin: 3.5,
      notes: 'Pre-visit fasting instructions and updated appointment slot.',
      sensitive: false,
      consent: true,
      createdAt: now - 2 * day,
      remindAt: now - 2 * day,
      status: 'saved',
      retentionDays: 30,
      decidedAt: now - 2 * day + hr,
      deletedAt: null,
      backedUp: true,
      isSample: true
    },
    {
      id: 'sample-6',
      contact: 'Wrong Number — Restaurant',
      phone: '+91 98111 00987',
      category: 'unknown',
      direction: 'in',
      durationMin: 1.5,
      notes: 'Marked to remove from phone recorder.',
      sensitive: false,
      consent: true,
      createdAt: now - 1 * day,
      remindAt: now - 1 * day,
      status: 'pending_delete',
      retentionDays: 0,
      decidedAt: now - 20 * hr,
      deletedAt: null,
      backedUp: false,
      isSample: true
    },
    {
      id: 'sample-7',
      contact: 'Broadband Renewal Desk',
      phone: '121',
      category: 'personal',
      direction: 'out',
      durationMin: 9.0,
      notes: 'Old billing call already cleared out from Android Recorder.',
      sensitive: false,
      consent: true,
      createdAt: now - 5 * day,
      remindAt: now - 5 * day,
      status: 'deleted',
      retentionDays: 0,
      decidedAt: now - 4 * day,
      deletedAt: now - 4 * day + hr,
      backedUp: false,
      isSample: true
    }
  ];
}

// ==================== STATE ====================
let state = loadState();
let activeTab = 'review';
let queueFilter = 'all';
let queueSearch = '';
let selectedCallId = null;
let helperState = {};
let helperOpen = false;
let undoStack = [];
let activeTimer = null; // { endsAt, totalSec, label }
let timerIntervalId = null;
let deferredInstallPrompt = null;
let notifiedCallIds = new Set();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        calls: Array.isArray(parsed.calls) ? parsed.calls : [],
        rules: Array.isArray(parsed.rules) ? parsed.rules : getDefaultRules(),
        settings: { ...getDefaultSettings(), ...(parsed.settings || {}) }
      };
    }
  } catch (err) {
    console.warn('Could not load saved state:', err);
  }
  return {
    calls: createSampleCalls(),
    rules: getDefaultRules(),
    settings: getDefaultSettings()
  };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Could not save state:', err);
  }
}

function uid() {
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// ==================== HELPERS ====================
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function estimateMb(durationMin) {
  return Math.max(0.2, Number(durationMin || 0) * MB_PER_MIN);
}

function formatMb(mb) {
  if (mb >= 1000) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 100) return `${Math.round(mb)} MB`;
  return `${mb.toFixed(1)} MB`;
}

function formatDuration(min) {
  const totalSec = Math.max(1, Math.round(Number(min || 0) * 60));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m === 0) return `${s}s`;
  if (s === 0) return `${m}m`;
  return `${m}m ${s}s`;
}

function formatRelativeTime(ts) {
  if (!ts) return '';
  const diff = ts - Date.now();
  const abs = Math.abs(diff);
  const min = Math.round(abs / 60000);
  const hr = Math.round(abs / 3600000);
  const day = Math.round(abs / 86400000);

  if (abs < 45000) return diff >= 0 ? 'in a moment' : 'just now';
  if (min < 60) return diff >= 0 ? `in ${min}m` : `${min}m ago`;
  if (hr < 24) return diff >= 0 ? `in ${hr}h` : `${hr}h ago`;
  return diff >= 0 ? `in ${day}d` : `${day}d ago`;
}

function formatCountdown(sec) {
  const clamped = Math.max(0, Math.ceil(sec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatDateShort(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function isQuietHoursNow() {
  if (!state.settings.quietEnabled) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = state.settings.quietStart.split(':').map(Number);
  const [eh, em] = state.settings.quietEnd.split(':').map(Number);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

// ==================== RULES ENGINE ====================
function evaluateRules(call) {
  for (const rule of state.rules) {
    if (!rule.enabled) continue;
    let matches = false;
    switch (rule.condition) {
      case 'category':
        matches = call.category === rule.value;
        break;
      case 'maxDuration':
        matches = Number(call.durationMin || 0) < Number(rule.value || 0);
        break;
      case 'minDuration':
        matches = Number(call.durationMin || 0) >= Number(rule.value || 0);
        break;
      case 'keyword': {
        const needle = String(rule.value || '').trim().toLowerCase();
        const hay = `${call.contact || ''} ${call.notes || ''}`.toLowerCase();
        matches = needle.length > 0 && hay.includes(needle);
        break;
      }
      case 'sensitive':
        matches = Boolean(call.sensitive);
        break;
      case 'noConsent':
        matches = call.consent === false;
        break;
      default:
        break;
    }
    if (matches) return rule;
  }
  return null;
}

function describeRule(rule) {
  switch (rule.condition) {
    case 'category':
      return `Category is "${CATEGORY_LABELS[rule.value] || rule.value}"`;
    case 'maxDuration':
      return `Duration is under ${rule.value} min`;
    case 'minDuration':
      return `Duration is at least ${rule.value} min`;
    case 'keyword':
      return `Caller or note contains "${rule.value}"`;
    case 'sensitive':
      return 'Marked as containing sensitive info';
    case 'noConsent':
      return 'Missing recording consent';
    default:
      return rule.condition;
  }
}

function computeHelperScore(call) {
  const checked = helperState[call.id] || {
    agreement: false,
    followup: false,
    consent: call.consent !== false,
    sensitive: Boolean(call.sensitive)
  };
  let score = 0;
  for (const item of HELPER_CRITERIA) {
    if (checked[item.id]) score += item.weight;
  }
  return { checked, score };
}

// ==================== NOTIFICATIONS, CHIME, VIBRATION ====================
function playChime() {
  if (!state.settings.sound || isQuietHoursNow()) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.0001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.4);
    });
  } catch {
    // Ignore autoplay errors
  }
}

function triggerVibrate() {
  if (!state.settings.vibrate || isQuietHoursNow()) return;
  if ('vibrate' in navigator) {
    navigator.vibrate([120, 60, 120]);
  }
}

async function sendAlert(title, body) {
  playChime();
  triggerVibrate();
  showToast(`${title} — ${body}`);

  if ('Notification' in window && Notification.permission === 'granted' && !isQuietHoursNow()) {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: './icon.svg',
          badge: './icon.svg',
          tag: 'callkeep-reminder',
          renotify: true
        });
      } else {
        new Notification(title, { body, icon: './icon.svg' });
      }
    } catch {
      // Fallback already shown via toast
    }
  }
}

function updateNotifStatusUI() {
  const textEl = document.getElementById('notif-status-text');
  const btnEl = document.getElementById('btn-enable-notif');
  if (!textEl || !btnEl) return;

  if (!('Notification' in window)) {
    textEl.textContent = 'Browser notifications are not supported on this device. In-app alerts and .ics calendar reminders still work!';
    btnEl.disabled = true;
    btnEl.textContent = 'Not supported';
    return;
  }

  const perm = Notification.permission;
  if (perm === 'granted') {
    textEl.textContent = 'Enabled! CallKeep can alert you when post-call timers or daily sweeps are due.';
    btnEl.disabled = true;
    btnEl.textContent = 'Notifications enabled';
  } else if (perm === 'denied') {
    textEl.textContent = 'Blocked in browser settings. Enable notifications in your site settings, or use the .ics calendar reminder below.';
    btnEl.disabled = false;
    btnEl.textContent = 'Try again';
  } else {
    textEl.textContent = 'Allow notifications so CallKeep can tap you on the shoulder to save or delete recordings.';
    btnEl.disabled = false;
    btnEl.textContent = 'Enable notifications';
  }
}

// ==================== POST-CALL TIMER ====================
function startTimer(seconds, label = 'Review recent call recording') {
  const totalSec = Math.max(5, Math.round(seconds));
  activeTimer = {
    endsAt: Date.now() + totalSec * 1000,
    totalSec,
    label
  };
  if (timerIntervalId) clearInterval(timerIntervalId);
  renderTimerBanner();
  timerIntervalId = setInterval(tickTimer, 250);
  showToast(`Reminder set for ${formatCountdown(totalSec)}`);
}

function cancelTimer() {
  activeTimer = null;
  if (timerIntervalId) {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
  }
  renderTimerBanner();
}

function tickTimer() {
  if (!activeTimer) return;
  const remaining = (activeTimer.endsAt - Date.now()) / 1000;
  if (remaining <= 0) {
    const label = activeTimer.label;
    cancelTimer();
    const pendingCount = getPendingCalls().length;
    sendAlert(
      'Save or Delete call recording?',
      `${label}${pendingCount ? ` • ${pendingCount} waiting in queue` : ''}`
    );
    switchTab('review');
    return;
  }
  renderTimerBanner();
}

function renderTimerBanner() {
  const banner = document.getElementById('timer-banner');
  if (!banner) return;
  if (!activeTimer) {
    banner.hidden = true;
    return;
  }
  const remaining = Math.max(0, (activeTimer.endsAt - Date.now()) / 1000);
  banner.hidden = false;
  document.getElementById('timer-banner-label').textContent = activeTimer.label;
  document.getElementById('timer-banner-sub').textContent = 'Will alert you to save or delete';
  document.getElementById('timer-countdown').textContent = formatCountdown(remaining);
}

// ==================== DAILY SWEEP SCHEDULER ====================
function getNextDailySweepDate() {
  const [h, m] = (state.settings.dailyTime || '19:00').split(':').map(Number);
  const now = new Date();
  const next = new Date();
  next.setHours(h, m, 0, 0);
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next;
}

function checkScheduledReminders() {
  const now = Date.now();

  // Check overdue calls newly passing remindAt
  for (const call of state.calls) {
    if ((call.status === 'pending' || call.status === 'snoozed') && call.remindAt && call.remindAt <= now) {
      if (call.status === 'snoozed') {
        call.status = 'pending';
        saveState();
        renderAll();
      }
      if (!notifiedCallIds.has(call.id) && now - call.remindAt < 60000) {
        notifiedCallIds.add(call.id);
        sendAlert('Call recording reminder', `Decide whether to save or delete: ${call.contact}`);
      }
    }
  }

  // Check daily sweep
  if (state.settings.dailyEnabled) {
    const d = new Date();
    const todayKey = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    const [h, m] = (state.settings.dailyTime || '19:00').split(':').map(Number);
    const target = new Date();
    target.setHours(h, m, 0, 0);
    if (
      state.settings.lastDailyTriggerDate !== todayKey &&
      now >= target.getTime() &&
      now - target.getTime() < 5 * 60000
    ) {
      state.settings.lastDailyTriggerDate = todayKey;
      saveState();
      const pendingCount = getPendingCalls().length;
      const deleteCount = state.calls.filter((c) => c.status === 'pending_delete').length;
      sendAlert(
        'Daily call recording sweep',
        `${pendingCount} to decide, ${deleteCount} marked to delete from your phone.`
      );
    }
  }
}

// ==================== CALL QUERIES & MUTATIONS ====================
function getPendingCalls() {
  return state.calls
    .filter((c) => c.status === 'pending' || c.status === 'snoozed')
    .sort((a, b) => {
      // Overdue first, then newest
      const aDue = (a.remindAt || a.createdAt) <= Date.now() ? 0 : 1;
      const bDue = (b.remindAt || b.createdAt) <= Date.now() ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      return (a.remindAt || a.createdAt) - (b.remindAt || b.createdAt);
    });
}

function getFilteredQueue() {
  const now = Date.now();
  return getPendingCalls().filter((call) => {
    if (queueFilter === 'overdue' && (call.remindAt || call.createdAt) > now) return false;
    if (queueFilter === 'unknown' && call.category !== 'unknown') return false;
    if (queueFilter === 'snoozed' && call.status !== 'snoozed') return false;
    if (queueSearch.trim()) {
      const q = queueSearch.trim().toLowerCase();
      const hay = `${call.contact} ${call.phone || ''} ${call.notes || ''} ${CATEGORY_LABELS[call.category] || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function getActiveTriageCall() {
  const pending = getPendingCalls();
  if (pending.length === 0) return null;
  if (selectedCallId) {
    const match = pending.find((c) => c.id === selectedCallId);
    if (match) return match;
  }
  return pending[0];
}

function pushUndo(description, snapshot) {
  undoStack.push({ description, snapshot });
  if (undoStack.length > 20) undoStack.shift();
}

function performUndo() {
  const entry = undoStack.pop();
  if (!entry) {
    showToast('Nothing to undo');
    return;
  }
  state.calls = entry.snapshot;
  saveState();
  renderAll();
  showToast(`Undid: ${entry.description}`);
}

function decideCall(id, action, retentionDaysOverride = null) {
  const call = state.calls.find((c) => c.id === id);
  if (!call) return;

  const snapshot = structuredClone(state.calls);

  if (action === 'save') {
    const retention = retentionDaysOverride !== null ? Number(retentionDaysOverride) : Number(state.settings.defaultRetentionDays);
    call.status = 'saved';
    call.retentionDays = retention;
    call.decidedAt = Date.now();
    call.deletedAt = null;
    pushUndo(`Saved "${call.contact}"`, snapshot);
    showToast(
      `Saved "${call.contact}" (${RETENTION_LABELS[retention] || `${retention}d`})`,
      { undo: true }
    );
  } else if (action === 'delete') {
    call.status = 'pending_delete';
    call.retentionDays = 0;
    call.decidedAt = Date.now();
    call.deletedAt = null;
    pushUndo(`Marked "${call.contact}" to delete`, snapshot);
    showToast(`Added "${call.contact}" to Delete Checklist`, { undo: true });
  } else if (action === 'snooze') {
    const mins = Number(state.settings.snoozeMins || 60);
    call.status = 'snoozed';
    call.remindAt = Date.now() + mins * 60000;
    pushUndo(`Snoozed "${call.contact}"`, snapshot);
    showToast(`Snoozed "${call.contact}" for ${mins >= 1440 ? '1 day' : mins >= 60 ? `${mins / 60}h` : `${mins}m`}`, { undo: true });
  } else if (action === 'confirm_delete') {
    call.status = 'deleted';
    call.deletedAt = Date.now();
    pushUndo(`Deleted "${call.contact}"`, snapshot);
    showToast(`Marked deleted — freed ~${formatMb(estimateMb(call.durationMin))}`, { undo: true });
  } else if (action === 'restore_pending') {
    call.status = 'pending';
    call.remindAt = Date.now();
    pushUndo(`Moved "${call.contact}" back to review`, snapshot);
    showToast(`Moved "${call.contact}" back to review`, { undo: true });
  } else if (action === 'toggle_backup') {
    call.backedUp = !call.backedUp;
    saveState();
    renderAll();
    return;
  }

  // Advance selectedCallId to next pending call
  if (selectedCallId === id) {
    selectedCallId = null;
  }

  saveState();
  renderAll();
}

// ==================== THEME ====================
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.setAttribute('data-theme', saved);
  }
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme');
  let next;
  if (cur === 'dark') {
    next = 'light';
  } else if (cur === 'light') {
    next = 'dark';
  } else {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    next = prefersDark ? 'light' : 'dark';
  }
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(THEME_KEY, next);
}

// ==================== TABS ====================
function switchTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    const match = panel.id === `panel-${tabName}`;
    panel.hidden = !match;
    panel.classList.toggle('is-active', match);
  });
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const match = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', match);
    if (match) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
  if (tabName === 'settings') {
    updateNotifStatusUI();
  }
  renderStatusBanners();
}

// ==================== RENDERING ====================
function renderAll() {
  renderStatsAndBadges();
  renderStatusBanners();
  renderTriageStage();
  renderQueueList();
  renderChecklistTab();
  renderRulesTab();
  renderSettingsTab();
}

function renderStatsAndBadges() {
  const pending = state.calls.filter((c) => c.status === 'pending' || c.status === 'snoozed').length;
  const pendingDelete = state.calls.filter((c) => c.status === 'pending_delete').length;
  const saved = state.calls.filter((c) => c.status === 'saved').length;
  const freedMb = state.calls
    .filter((c) => c.status === 'deleted')
    .reduce((sum, c) => sum + estimateMb(c.durationMin), 0);

  document.getElementById('stat-pending').textContent = pending;
  document.getElementById('stat-delete-queue').textContent = pendingDelete;
  document.getElementById('stat-saved').textContent = saved;
  document.getElementById('stat-mb-saved').textContent = formatMb(freedMb);

  document.getElementById('badge-review-desktop').textContent = pending;
  document.getElementById('badge-delete-desktop').textContent = pendingDelete;

  const rMob = document.getElementById('badge-review-mobile');
  rMob.textContent = pending;
  rMob.hidden = pending === 0;

  const dMob = document.getElementById('badge-delete-mobile');
  dMob.textContent = pendingDelete;
  dMob.hidden = pendingDelete === 0;
}

function renderStatusBanners() {
  const slot = document.getElementById('status-banner-slot');
  if (!slot) return;
  const banners = [];

  const pendingDelete = state.calls.filter((c) => c.status === 'pending_delete');
  if (pendingDelete.length > 0 && activeTab === 'review') {
    const mb = pendingDelete.reduce((s, c) => s + estimateMb(c.durationMin), 0);
    banners.push(`
      <div class="status-banner is-alert">
        <span><strong>${pendingDelete.length} recording${pendingDelete.length === 1 ? '' : 's'}</strong> (~${formatMb(mb)}) waiting to be deleted from your phone.</span>
        <button type="button" class="btn btn-danger-outline btn-sm" data-goto-tab="checklist">Open checklist</button>
      </div>
    `);
  }

  const hasSample = state.calls.some((c) => c.isSample);
  if (hasSample) {
    banners.push(`
      <div class="status-banner is-demo">
        <span>Showing sample call recordings so you can try triage &amp; rules right away.</span>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-sample">Clear samples</button>
      </div>
    `);
  }

  slot.innerHTML = banners.join('');
}

function renderTriageStage() {
  const stage = document.getElementById('triage-stage');
  const progress = document.getElementById('triage-progress');
  const pending = getPendingCalls();
  progress.textContent = `${pending.length} left`;

  const call = getActiveTriageCall();
  if (!call) {
    stage.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <h3>All caught up!</h3>
        <p>No call recordings waiting for a Save or Delete decision right now.</p>
        <button type="button" class="btn btn-primary btn-sm" id="btn-empty-log">Log a call recording</button>
      </div>
    `;
    return;
  }

  const matchedRule = evaluateRules(call);
  const { checked, score } = computeHelperScore(call);
  const dueNow = (call.remindAt || call.createdAt) <= Date.now();
  const estMb = estimateMb(call.durationMin);

  // Determine suggestion from helper score first (if interacted), else smart rule
  let recType = 'neutral';
  let recText = 'No matching rule — decide based on whether you need this audio later.';
  let suggestedRetention = state.settings.defaultRetentionDays;

  if (matchedRule) {
    recType = matchedRule.action === 'save' ? 'save' : 'delete';
    recText = `Rule suggests: ${matchedRule.action === 'save' ? 'Save (Keep)' : "Don't Save (Delete)"} — ${matchedRule.name}`;
    if (matchedRule.action === 'save') suggestedRetention = matchedRule.retentionDays;
  }

  if (helperState[call.id]) {
    if (score >= 1) {
      recType = 'save';
      recText = `Checklist suggests: Save (Keep) — score +${score}`;
    } else if (score <= -1) {
      recType = 'delete';
      recText = `Checklist suggests: Don't Save (Delete) — score ${score}`;
    } else {
      recType = 'neutral';
      recText = 'Checklist is balanced — keep only if you expect a follow-up.';
    }
  }

  const retentionOptions = [7, 30, 90, 365, 0]
    .map((days) => `<option value="${days}" ${Number(suggestedRetention) === days ? 'selected' : ''}>${RETENTION_LABELS[days]}</option>`)
    .join('');

  stage.innerHTML = `
    <article class="triage-card" id="active-triage-card" data-call-id="${esc(call.id)}">
      <div class="triage-top">
        <div class="tag-row">
          <span class="tag tag-${esc(call.category)}">${esc(CATEGORY_LABELS[call.category] || call.category)}</span>
          ${call.sensitive ? '<span class="tag tag-sensitive">Sensitive info</span>' : ''}
          ${call.consent === false ? '<span class="tag tag-warning">No consent</span>' : ''}
          ${call.status === 'snoozed' ? '<span class="tag tag-warning">Snoozed</span>' : ''}
          ${dueNow ? '<span class="tag tag-warning">Due now</span>' : ''}
        </div>
        <span class="section-meta">~${formatMb(estMb)}</span>
      </div>

      <h3 class="triage-caller">${esc(call.contact)}</h3>
      <div class="triage-meta">
        <span>${call.direction === 'out' ? '↗ Outgoing' : '↙ Incoming'}</span>
        <span>${formatDuration(call.durationMin)}</span>
        ${call.phone ? `<span>${esc(call.phone)}</span>` : ''}
        <span>Logged ${formatRelativeTime(call.createdAt)}</span>
      </div>

      ${call.notes ? `<p class="triage-notes">${esc(call.notes)}</p>` : ''}

      <div class="rec-box rec-${recType}">
        <span>${esc(recText)}</span>
      </div>

      <div class="helper-details">
        <button type="button" class="helper-toggle" id="btn-toggle-helper" aria-expanded="${helperOpen ? 'true' : 'false'}">
          <span>Not sure? Quick Save vs. Delete checklist</span>
          <span aria-hidden="true">${helperOpen ? '−' : '+'}</span>
        </button>
        <div class="helper-grid" id="helper-grid" ${helperOpen ? '' : 'hidden'}>
          ${HELPER_CRITERIA.map((item) => `
            <label class="helper-check">
              <input type="checkbox" data-helper-id="${esc(item.id)}" ${checked[item.id] ? 'checked' : ''} />
              <span>${esc(item.label)}</span>
            </label>
          `).join('')}
        </div>
      </div>

      <div class="retention-row">
        <label for="triage-retention">If saving, remind to review in:</label>
        <select id="triage-retention">${retentionOptions}</select>
      </div>

      <div class="triage-actions">
        <button type="button" class="btn btn-delete" data-decide="delete" data-id="${esc(call.id)}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          </svg>
          <span>Don't Save</span>
        </button>
        <button type="button" class="btn btn-snooze" data-decide="snooze" data-id="${esc(call.id)}" title="Remind me later (Z)">
          Snooze
        </button>
        <button type="button" class="btn btn-save" data-decide="save" data-id="${esc(call.id)}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
            <polyline points="17 21 17 13 7 13 7 21" />
            <polyline points="7 3 7 8 15 8" />
          </svg>
          <span>Save</span>
        </button>
      </div>

      <p class="swipe-hint"><span>Swipe right to Save, left to Delete</span><span>•</span><span>Keys: <kbd>S</kbd> <kbd>D</kbd> <kbd>Z</kbd></span></p>
    </article>
  `;

  attachSwipeHandlers(document.getElementById('active-triage-card'));
}

function attachSwipeHandlers(card) {
  if (!card) return;
  let startX = 0;
  let currentX = 0;
  let dragging = false;

  card.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, select, label, textarea')) return;
    dragging = true;
    startX = e.clientX;
    currentX = 0;
    card.classList.add('is-dragging');
    card.setPointerCapture(e.pointerId);
  });

  card.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    currentX = e.clientX - startX;
    const rot = Math.max(-10, Math.min(10, currentX / 28));
    card.style.transform = `translateX(${currentX}px) rotate(${rot}deg)`;
    card.classList.toggle('is-swiping-save', currentX > 65);
    card.classList.toggle('is-swiping-delete', currentX < -65);
  });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    card.classList.remove('is-dragging', 'is-swiping-save', 'is-swiping-delete');
    const id = card.dataset.callId;
    if (currentX > 110) {
      const ret = document.getElementById('triage-retention')?.value ?? null;
      decideCall(id, 'save', ret);
    } else if (currentX < -110) {
      decideCall(id, 'delete');
    } else {
      card.style.transform = '';
    }
  };

  card.addEventListener('pointerup', endDrag);
  card.addEventListener('pointercancel', endDrag);
}

function renderQueueList() {
  const list = document.getElementById('queue-list');
  const items = getFilteredQueue();
  const activeCall = getActiveTriageCall();

  if (items.length === 0) {
    list.innerHTML = `<li class="empty-state" style="padding:20px;"><p style="margin:0;">No recordings match this filter.</p></li>`;
    return;
  }

  list.innerHTML = items.map((call) => {
    const matched = evaluateRules(call);
    const isSelected = activeCall && activeCall.id === call.id;
    return `
      <li class="call-item ${isSelected ? 'is-selected' : ''}">
        <button type="button" class="call-item-main" data-select-call="${esc(call.id)}">
          <span class="call-item-name">${esc(call.contact)}</span>
          <span class="call-item-meta">
            <span>${esc(CATEGORY_LABELS[call.category] || call.category)}</span>
            <span>• ${formatDuration(call.durationMin)}</span>
            <span>• ${call.remindAt > Date.now() ? `Remind ${formatRelativeTime(call.remindAt)}` : 'Due now'}</span>
            ${matched ? `<span class="${matched.action === 'save' ? 'text-success' : 'text-danger'}">• Suggest ${matched.action === 'save' ? 'Save' : 'Delete'}</span>` : ''}
          </span>
        </button>
        <div class="call-item-actions">
          <button type="button" class="mini-action delete" data-decide="delete" data-id="${esc(call.id)}" aria-label="Don't save ${esc(call.contact)}" title="Don't Save">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
            </svg>
          </button>
          <button type="button" class="mini-action save" data-decide="save" data-id="${esc(call.id)}" aria-label="Save ${esc(call.contact)}" title="Save">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </button>
        </div>
      </li>
    `;
  }).join('');
}

function renderChecklistTab() {
  const toDelete = state.calls.filter((c) => c.status === 'pending_delete');
  const saved = state.calls.filter((c) => c.status === 'saved');

  const delMb = toDelete.reduce((s, c) => s + estimateMb(c.durationMin), 0);
  document.getElementById('delete-list-summary').textContent =
    `${toDelete.length} recording${toDelete.length === 1 ? '' : 's'} pending removal (~${formatMb(delMb)})`;
  document.getElementById('btn-mark-all-deleted').disabled = toDelete.length === 0;

  const delUl = document.getElementById('delete-checklist');
  if (toDelete.length === 0) {
    delUl.innerHTML = `<li class="hint-text">Nothing waiting to be deleted from your phone. Nice and tidy!</li>`;
  } else {
    delUl.innerHTML = toDelete.map((c) => `
      <li class="check-item">
        <div class="check-item-info">
          <div class="check-item-title">${esc(c.contact)}</div>
          <div class="check-item-sub">${formatDuration(c.durationMin)} • ~${formatMb(estimateMb(c.durationMin))} • ${formatDateShort(c.createdAt)}</div>
        </div>
        <div class="check-item-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-decide="restore_pending" data-id="${esc(c.id)}">Undo</button>
          <button type="button" class="btn btn-delete btn-sm" data-decide="confirm_delete" data-id="${esc(c.id)}">Deleted</button>
        </div>
      </li>
    `).join('');
  }

  document.getElementById('saved-list-summary').textContent =
    `${saved.length} recording${saved.length === 1 ? '' : 's'} kept`;

  const savedUl = document.getElementById('saved-checklist');
  if (saved.length === 0) {
    savedUl.innerHTML = `<li class="hint-text">No saved call recordings yet.</li>`;
  } else {
    savedUl.innerHTML = saved.map((c) => {
      const expiresAt = c.retentionDays > 0 ? (c.decidedAt || c.createdAt) + c.retentionDays * 86400000 : null;
      const expiringSoon = expiresAt && expiresAt - Date.now() < 5 * 86400000;
      return `
        <li class="check-item">
          <div class="check-item-info">
            <div class="check-item-title">${esc(c.contact)}</div>
            <div class="check-item-sub">
              ${RETENTION_LABELS[c.retentionDays] || `${c.retentionDays}d`}
              ${expiresAt ? ` • Review ${formatDateShort(expiresAt)}` : ''}
              ${expiringSoon ? ' • <strong class="text-danger">Due soon</strong>' : ''}
            </div>
          </div>
          <div class="check-item-actions">
            <button type="button" class="btn ${c.backedUp ? 'btn-save' : 'btn-secondary'} btn-sm" data-decide="toggle_backup" data-id="${esc(c.id)}" title="Mark whether backed up to cloud/folder">
              ${c.backedUp ? 'Backed up' : 'Back up?'}
            </button>
            <button type="button" class="mini-action delete" data-decide="delete" data-id="${esc(c.id)}" aria-label="Move ${esc(c.contact)} to delete list" title="Move to Delete Checklist">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
              </svg>
            </button>
          </div>
        </li>
      `;
    }).join('');
  }

  // History log
  const histFilter = document.getElementById('history-filter').value;
  const histItems = state.calls
    .filter((c) => {
      if (histFilter === 'all') return ['saved', 'deleted', 'pending_delete'].includes(c.status);
      return c.status === histFilter;
    })
    .sort((a, b) => (b.deletedAt || b.decidedAt || b.createdAt) - (a.deletedAt || a.decidedAt || a.createdAt));

  const histUl = document.getElementById('history-list');
  if (histItems.length === 0) {
    histUl.innerHTML = `<li class="hint-text">No decisions recorded for this filter yet.</li>`;
    return;
  }

  const labelMap = {
    saved: ['Saved', 'tag-medical'],
    pending_delete: ['To delete', 'tag-warning'],
    deleted: ['Deleted', 'tag-unknown']
  };

  histUl.innerHTML = histItems.map((c) => {
    const [text, cls] = labelMap[c.status] || [c.status, ''];
    return `
      <li class="history-row">
        <div class="history-row-main">
          <span class="history-row-title">${esc(c.contact)}</span>
          <span class="history-row-meta">${esc(CATEGORY_LABELS[c.category] || c.category)} • ${formatDuration(c.durationMin)} • ${formatDateShort(c.deletedAt || c.decidedAt || c.createdAt)}</span>
        </div>
        <span class="tag ${cls}">${text}</span>
      </li>
    `;
  }).join('');
}

function renderRulesTab() {
  const ul = document.getElementById('rules-list');
  if (state.rules.length === 0) {
    ul.innerHTML = `<li class="empty-state"><p style="margin:0;">No smart rules yet. Add one to automate your Save / Delete suggestions.</p></li>`;
    return;
  }

  ul.innerHTML = state.rules.map((rule) => `
    <li class="rule-card ${rule.enabled ? '' : 'is-disabled'}">
      <div class="rule-main">
        <div class="rule-title">${esc(rule.name)}</div>
        <div class="rule-desc">
          If ${esc(describeRule(rule))} →
          <strong class="${rule.action === 'save' ? 'text-success' : 'text-danger'}">
            ${rule.action === 'save' ? `Suggest Save (${RETENTION_LABELS[rule.retentionDays] || `${rule.retentionDays}d`})` : "Suggest Don't Save"}
          </strong>
        </div>
      </div>
      <div class="rule-controls">
        <input type="checkbox" class="switch" data-toggle-rule="${esc(rule.id)}" ${rule.enabled ? 'checked' : ''} aria-label="Enable rule ${esc(rule.name)}" />
        <button type="button" class="icon-btn" data-delete-rule="${esc(rule.id)}" aria-label="Delete rule ${esc(rule.name)}" title="Delete rule">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
          </svg>
        </button>
      </div>
    </li>
  `).join('');
}

function renderSettingsTab() {
  const s = state.settings;
  document.getElementById('toggle-sound').checked = Boolean(s.sound);
  document.getElementById('toggle-vibrate').checked = Boolean(s.vibrate);
  document.getElementById('toggle-daily').checked = Boolean(s.dailyEnabled);
  document.getElementById('input-daily-time').value = s.dailyTime || '19:00';
  document.getElementById('input-default-retention').value = String(s.defaultRetentionDays ?? 30);
  document.getElementById('input-default-timer').value = String(s.defaultTimerSec ?? 120);
  document.getElementById('input-snooze-mins').value = String(s.snoozeMins ?? 60);
  document.getElementById('toggle-quiet').checked = Boolean(s.quietEnabled);
  document.getElementById('input-quiet-start').value = s.quietStart || '22:00';
  document.getElementById('input-quiet-end').value = s.quietEnd || '08:00';

  const nextText = document.getElementById('daily-next-text');
  if (s.dailyEnabled) {
    const next = getNextDailySweepDate();
    nextText.textContent = `Next sweep: ${next.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;
  } else {
    nextText.textContent = 'Daily sweep paused';
  }
}

// ==================== EXPORT / ICS ====================
function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportCSV() {
  const headers = ['Contact', 'Phone', 'Category', 'Direction', 'DurationMin', 'EstMB', 'Status', 'RetentionDays', 'Sensitive', 'Consent', 'Notes', 'CreatedAt'];
  const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = state.calls.map((c) => [
    c.contact, c.phone, c.category, c.direction, c.durationMin,
    estimateMb(c.durationMin).toFixed(1), c.status, c.retentionDays,
    c.sensitive, c.consent, c.notes, new Date(c.createdAt).toISOString()
  ].map(csvCell).join(','));
  downloadFile(`callkeep-log-${new Date().toISOString().slice(0, 10)}.csv`, [headers.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
  showToast('Exported CSV log');
}

function exportJSON() {
  const payload = JSON.stringify({ exportedAt: new Date().toISOString(), ...state }, null, 2);
  downloadFile(`callkeep-backup-${new Date().toISOString().slice(0, 10)}.json`, payload, 'application/json');
  showToast('Downloaded JSON backup');
}

function downloadDailyICS() {
  const [hh, mm] = (state.settings.dailyTime || '19:00').split(':').map(Number);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
  const pad = (n) => String(n).padStart(2, '0');
  const fmtLocal = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const end = new Date(start.getTime() + 10 * 60000);
  const stamp = fmtLocal(now);

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CallKeep//Call Recording Reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:callkeep-daily-sweep-${Date.now()}@callkeep.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${fmtLocal(start)}`,
    `DTEND:${fmtLocal(end)}`,
    'RRULE:FREQ=DAILY',
    'SUMMARY:Review automatic call recordings (Save or Delete)',
    'DESCRIPTION:Open CallKeep and your Phone Recorder app to decide which call recordings to keep and delete the ones you do not need.',
    'BEGIN:VALARM',
    'TRIGGER:-PT0M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Save or delete today\'s call recordings',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  downloadFile('callkeep-daily-reminder.ics', ics, 'text/calendar;charset=utf-8');
  showToast('Downloaded daily .ics reminder — open it to add to your phone Calendar');
}

// ==================== TOAST ====================
function showToast(message, opts = {}) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');

  const span = document.createElement('span');
  span.textContent = message;
  toast.appendChild(span);

  if (opts.undo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = 'Undo';
    btn.addEventListener('click', () => {
      performUndo();
      toast.remove();
    });
    toast.appendChild(btn);
  }

  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, opts.undo ? 5000 : 3500);
}

// ==================== MODALS ====================
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal && typeof modal.showModal === 'function') {
    modal.showModal();
  }
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal && modal.open) {
    modal.close();
  }
}

function updateLogRulePreview() {
  const preview = document.getElementById('log-rule-preview');
  const draft = {
    contact: document.getElementById('call-contact').value,
    category: document.getElementById('call-category').value,
    durationMin: Number(document.getElementById('call-duration').value || 0),
    notes: document.getElementById('call-notes').value,
    sensitive: document.getElementById('call-sensitive').checked,
    consent: document.getElementById('call-consent').checked
  };
  const rule = evaluateRules(draft);
  if (!rule) {
    preview.hidden = true;
    return;
  }
  preview.hidden = false;
  preview.className = `rule-preview ${rule.action === 'save' ? 'rec-save' : 'rec-delete'}`;
  preview.textContent = `Smart rule match: "${rule.name}" → Suggests ${rule.action === 'save' ? 'Save' : "Don't Save"}`;
}

function updateRuleValueField() {
  const cond = document.getElementById('rule-condition').value;
  const wrap = document.getElementById('rule-value-field');
  const txt = document.getElementById('rule-value-text');
  const cat = document.getElementById('rule-value-category');
  const num = document.getElementById('rule-value-number');

  if (cond === 'sensitive' || cond === 'noConsent') {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  txt.hidden = cond !== 'keyword';
  cat.hidden = cond !== 'category';
  num.hidden = cond !== 'maxDuration' && cond !== 'minDuration';
}

// ==================== EVENT BINDINGS ====================
function bindEvents() {
  // Navigation tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Theme toggle
  document.getElementById('btn-theme').addEventListener('click', toggleTheme);

  // Shortcuts modal
  document.getElementById('btn-shortcuts').addEventListener('click', () => openModal('modal-shortcuts'));

  // Quick log triggers
  ['btn-quick-log-header', 'btn-quick-log-fab'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => {
      updateLogRulePreview();
      openModal('modal-log-call');
      setTimeout(() => document.getElementById('call-contact')?.focus(), 50);
    });
  });

  // Close modal buttons & backdrop click
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('dialog.modal').forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.close();
    });
  });

  // Quick timer chips
  document.querySelectorAll('[data-timer-sec]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const sec = Number(chip.dataset.timerSec);
      startTimer(sec, 'Post-call Save / Delete reminder');
    });
  });
  document.querySelector('[data-timer-custom]')?.addEventListener('click', () => openModal('modal-custom-timer'));
  document.getElementById('btn-timer-cancel').addEventListener('click', () => {
    cancelTimer();
    showToast('Timer cancelled');
  });

  // Custom timer form
  document.getElementById('form-custom-timer').addEventListener('submit', (e) => {
    e.preventDefault();
    const mins = Number(document.getElementById('custom-timer-minutes').value || 10);
    const label = document.getElementById('custom-timer-label').value.trim() || 'Check call recording';
    startTimer(mins * 60, label);
    closeModal('modal-custom-timer');
    e.target.reset();
    document.getElementById('custom-timer-minutes').value = '10';
  });

  // Inline test alert
  document.getElementById('btn-test-notif-inline').addEventListener('click', () => {
    sendAlert('CallKeep test reminder', 'Tap Save or Don\'t Save to clear your recent call recording.');
  });

  // Queue filter & search
  document.querySelectorAll('[data-queue-filter]').forEach((pill) => {
    pill.addEventListener('click', () => {
      queueFilter = pill.dataset.queueFilter;
      document.querySelectorAll('[data-queue-filter]').forEach((p) => {
        const active = p === pill;
        p.classList.toggle('is-active', active);
        p.setAttribute('aria-selected', String(active));
      });
      renderQueueList();
    });
  });
  document.getElementById('queue-search').addEventListener('input', (e) => {
    queueSearch = e.target.value;
    renderQueueList();
  });

  // Delegated click handlers across main content
  document.getElementById('main-content').addEventListener('click', (e) => {
    const decideBtn = e.target.closest('[data-decide]');
    if (decideBtn) {
      const id = decideBtn.dataset.id;
      const action = decideBtn.dataset.decide;
      const ret = action === 'save' && decideBtn.closest('#active-triage-card')
        ? document.getElementById('triage-retention')?.value ?? null
        : null;
      decideCall(id, action, ret);
      return;
    }

    const selectBtn = e.target.closest('[data-select-call]');
    if (selectBtn) {
      selectedCallId = selectBtn.dataset.selectCall;
      renderTriageStage();
      renderQueueList();
      document.getElementById('triage-stage')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    if (e.target.closest('#btn-toggle-helper')) {
      helperOpen = !helperOpen;
      const grid = document.getElementById('helper-grid');
      const toggle = document.getElementById('btn-toggle-helper');
      if (grid && toggle) {
        grid.hidden = !helperOpen;
        toggle.setAttribute('aria-expanded', String(helperOpen));
        toggle.lastElementChild.textContent = helperOpen ? '−' : '+';
      }
      return;
    }

    if (e.target.closest('#btn-empty-log')) {
      openModal('modal-log-call');
      return;
    }

    const delRuleBtn = e.target.closest('[data-delete-rule]');
    if (delRuleBtn) {
      const id = delRuleBtn.dataset.deleteRule;
      state.rules = state.rules.filter((r) => r.id !== id);
      saveState();
      renderAll();
      showToast('Rule removed');
    }
  });

  // Delegated change handlers for helper checkboxes & rule toggles
  document.getElementById('main-content').addEventListener('change', (e) => {
    const helperInput = e.target.closest('[data-helper-id]');
    if (helperInput) {
      const card = document.getElementById('active-triage-card');
      if (!card) return;
      const call = state.calls.find((c) => c.id === card.dataset.callId);
      if (!call) return;
      const cur = helperState[call.id] || {
        agreement: false,
        followup: false,
        consent: call.consent !== false,
        sensitive: Boolean(call.sensitive)
      };
      cur[helperInput.dataset.helperId] = helperInput.checked;
      helperState[call.id] = cur;
      renderTriageStage();
      return;
    }

    const toggleRule = e.target.closest('[data-toggle-rule]');
    if (toggleRule) {
      const rule = state.rules.find((r) => r.id === toggleRule.dataset.toggleRule);
      if (rule) {
        rule.enabled = toggleRule.checked;
        saveState();
        renderAll();
      }
    }
  });

  // Status banner delegated actions
  document.getElementById('status-banner-slot').addEventListener('click', (e) => {
    const gotoBtn = e.target.closest('[data-goto-tab]');
    if (gotoBtn) {
      switchTab(gotoBtn.dataset.gotoTab);
      return;
    }
    if (e.target.closest('#btn-clear-sample')) {
      const snapshot = structuredClone(state.calls);
      state.calls = state.calls.filter((c) => !c.isSample);
      pushUndo('Cleared sample calls', snapshot);
      saveState();
      renderAll();
      showToast('Sample calls cleared', { undo: true });
    }
  });

  // Log Call form live preview & submit
  ['call-contact', 'call-category', 'call-duration', 'call-notes', 'call-sensitive', 'call-consent'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', updateLogRulePreview);
    document.getElementById(id)?.addEventListener('change', updateLogRulePreview);
  });

  document.getElementById('form-log-call').addEventListener('submit', (e) => {
    e.preventDefault();
    const remindChoice = document.getElementById('call-remind-in').value;
    let remindAt = Date.now();
    let status = 'pending';

    if (remindChoice === 'daily') {
      remindAt = getNextDailySweepDate().getTime();
      status = 'snoozed';
    } else if (Number(remindChoice) > 0) {
      const sec = Number(remindChoice);
      remindAt = Date.now() + sec * 1000;
      status = 'snoozed';
      startTimer(sec, `Decide: ${document.getElementById('call-contact').value.trim()}`);
    }

    const newCall = {
      id: uid(),
      contact: document.getElementById('call-contact').value.trim(),
      phone: document.getElementById('call-phone').value.trim(),
      category: document.getElementById('call-category').value,
      direction: document.getElementById('call-direction-in').checked ? 'in' : 'out',
      durationMin: Math.max(0.1, Number(document.getElementById('call-duration').value || 1)),
      notes: document.getElementById('call-notes').value.trim(),
      sensitive: document.getElementById('call-sensitive').checked,
      consent: document.getElementById('call-consent').checked,
      createdAt: Date.now(),
      remindAt,
      status,
      retentionDays: state.settings.defaultRetentionDays,
      decidedAt: null,
      deletedAt: null,
      backedUp: false,
      isSample: false
    };

    state.calls.unshift(newCall);
    selectedCallId = newCall.id;
    saveState();
    renderAll();
    closeModal('modal-log-call');
    e.target.reset();
    document.getElementById('call-duration').value = '4';
    document.getElementById('call-direction-in').checked = true;
    document.getElementById('call-consent').checked = true;
    switchTab('review');
    showToast(`Added "${newCall.contact}"`);
  });

  // Checklist actions
  document.getElementById('btn-mark-all-deleted').addEventListener('click', () => {
    const targets = state.calls.filter((c) => c.status === 'pending_delete');
    if (targets.length === 0) return;
    const snapshot = structuredClone(state.calls);
    const now = Date.now();
    targets.forEach((c) => {
      c.status = 'deleted';
      c.deletedAt = now;
    });
    pushUndo(`Marked ${targets.length} deleted`, snapshot);
    saveState();
    renderAll();
    showToast(`Marked ${targets.length} recordings deleted from your phone`, { undo: true });
  });

  document.getElementById('history-filter').addEventListener('change', renderChecklistTab);
  document.getElementById('btn-export-csv').addEventListener('click', exportCSV);
  document.getElementById('btn-export-json').addEventListener('click', exportJSON);

  // Rules modal
  document.getElementById('btn-new-rule').addEventListener('click', () => {
    updateRuleValueField();
    openModal('modal-rule');
  });
  document.getElementById('rule-condition').addEventListener('change', updateRuleValueField);
  document.getElementById('rule-action').addEventListener('change', (e) => {
    document.getElementById('rule-retention-field').hidden = e.target.value !== 'save';
  });
  document.getElementById('form-rule').addEventListener('submit', (e) => {
    e.preventDefault();
    const cond = document.getElementById('rule-condition').value;
    let value = '';
    if (cond === 'category') value = document.getElementById('rule-value-category').value;
    else if (cond === 'keyword') value = document.getElementById('rule-value-text').value.trim();
    else if (cond === 'maxDuration' || cond === 'minDuration') value = document.getElementById('rule-value-number').value;

    const action = document.getElementById('rule-action').value;
    const newRule = {
      id: uid(),
      name: document.getElementById('rule-name').value.trim(),
      condition: cond,
      value,
      action,
      retentionDays: action === 'save' ? Number(document.getElementById('rule-retention').value) : 0,
      enabled: true
    };
    state.rules.unshift(newRule);
    saveState();
    renderAll();
    closeModal('modal-rule');
    e.target.reset();
    showToast(`Added rule "${newRule.name}"`);
  });

  // Settings bindings
  document.getElementById('btn-enable-notif').addEventListener('click', async () => {
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    updateNotifStatusUI();
    if (perm === 'granted') {
      sendAlert('Notifications enabled', 'CallKeep will remind you to save or delete call recordings.');
    }
  });
  document.getElementById('btn-test-notif').addEventListener('click', () => {
    sendAlert('CallKeep test alert', 'This is how your Save / Delete reminder will appear.');
  });

  document.getElementById('toggle-sound').addEventListener('change', (e) => {
    state.settings.sound = e.target.checked;
    saveState();
    if (e.target.checked) playChime();
  });
  document.getElementById('toggle-vibrate').addEventListener('change', (e) => {
    state.settings.vibrate = e.target.checked;
    saveState();
  });
  document.getElementById('toggle-daily').addEventListener('change', (e) => {
    state.settings.dailyEnabled = e.target.checked;
    saveState();
    renderSettingsTab();
  });
  document.getElementById('input-daily-time').addEventListener('change', (e) => {
    state.settings.dailyTime = e.target.value;
    state.settings.lastDailyTriggerDate = '';
    saveState();
    renderSettingsTab();
  });
  document.getElementById('input-default-retention').addEventListener('change', (e) => {
    state.settings.defaultRetentionDays = Number(e.target.value);
    saveState();
  });
  document.getElementById('input-default-timer').addEventListener('change', (e) => {
    state.settings.defaultTimerSec = Number(e.target.value);
    saveState();
  });
  document.getElementById('input-snooze-mins').addEventListener('change', (e) => {
    state.settings.snoozeMins = Number(e.target.value);
    saveState();
  });
  document.getElementById('toggle-quiet').addEventListener('change', (e) => {
    state.settings.quietEnabled = e.target.checked;
    saveState();
  });
  document.getElementById('input-quiet-start').addEventListener('change', (e) => {
    state.settings.quietStart = e.target.value;
    saveState();
  });
  document.getElementById('input-quiet-end').addEventListener('change', (e) => {
    state.settings.quietEnd = e.target.value;
    saveState();
  });
  document.getElementById('btn-download-ics').addEventListener('click', downloadDailyICS);

  // Import / Demo / Reset
  document.getElementById('btn-import-trigger').addEventListener('click', () => {
    document.getElementById('input-import-file').click();
  });
  document.getElementById('input-import-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.calls)) throw new Error('Invalid backup');
        state.calls = parsed.calls;
        if (Array.isArray(parsed.rules)) state.rules = parsed.rules;
        if (parsed.settings) state.settings = { ...getDefaultSettings(), ...parsed.settings };
        saveState();
        renderAll();
        showToast(`Imported ${state.calls.length} call records`);
      } catch {
        showToast('Could not read that JSON backup file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('btn-load-demo').addEventListener('click', () => {
    const existing = state.calls.filter((c) => !c.isSample);
    state.calls = [...createSampleCalls(), ...existing];
    selectedCallId = null;
    saveState();
    renderAll();
    showToast('Loaded sample call recordings');
  });

  document.getElementById('btn-clear-all').addEventListener('click', () => {
    if (!confirm('Clear all call logs and reminders on this device? Rules and settings will stay.')) return;
    const snapshot = structuredClone(state.calls);
    state.calls = [];
    selectedCallId = null;
    pushUndo('Cleared all calls', snapshot);
    saveState();
    renderAll();
    showToast('All call logs cleared', { undo: true });
  });

  // PWA Install Prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('btn-install-pwa');
    if (btn) btn.hidden = false;
  });
  document.getElementById('btn-install-pwa').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById('btn-install-pwa').hidden = true;
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if (key === 'n') {
      e.preventDefault();
      updateLogRulePreview();
      openModal('modal-log-call');
      setTimeout(() => document.getElementById('call-contact')?.focus(), 50);
    } else if (key === 'u') {
      e.preventDefault();
      performUndo();
    } else if (key === '?') {
      e.preventDefault();
      openModal('modal-shortcuts');
    } else if (activeTab === 'review') {
      const active = getActiveTriageCall();
      if (!active) return;
      if (key === 's') {
        e.preventDefault();
        const ret = document.getElementById('triage-retention')?.value ?? null;
        decideCall(active.id, 'save', ret);
      } else if (key === 'd') {
        e.preventDefault();
        decideCall(active.id, 'delete');
      } else if (key === 'z') {
        e.preventDefault();
        decideCall(active.id, 'snooze');
      }
    }
  });
}

// ==================== URL PARAMS (SHORTCUTS & SHARE TARGET) ====================
function handleLaunchParams() {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  if (tab && ['review', 'checklist', 'rules', 'settings'].includes(tab)) {
    switchTab(tab);
  }
  const sharedTitle = params.get('shared_title') || '';
  const sharedText = params.get('shared_text') || '';
  if (params.get('action') === 'log' || sharedTitle || sharedText) {
    if (sharedTitle) document.getElementById('call-contact').value = sharedTitle;
    if (sharedText) document.getElementById('call-notes').value = sharedText;
    updateLogRulePreview();
    openModal('modal-log-call');
  }
}

// ==================== INIT ====================
function init() {
  initTheme();
  bindEvents();
  updateNotifStatusUI();
  renderAll();
  handleLaunchParams();

  // Check scheduled reminders every 15 seconds
  setInterval(checkScheduledReminders, 15000);

  // Register Service Worker for offline PWA support
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
