const API_URL = 'https://script.google.com/macros/s/AKfycbweDiY7uinVooKWMujU-5MoOqJy8ZK06cxNHZ28LGw0mZd-AQDmVKY084gPZBWPSliU/exec';
const CACHE_STORAGE_KEY = 'epse_app_cache_v6_4';
const SOUND_PREF_KEY = 'epse_sound_enabled_v6';
const CHAT_SEEN_KEY = 'epse_chat_seen_v6';
const MANUAL_FIREBASE_CONFIG = null; // اختياري: يمكنك ضبط إعدادات Firebase مباشرة من لوحة الأدمن
const THEME_STORAGE_KEY = 'uni_theme_v5';
const NOTIF_SEEN_KEY = 'epse_notif_last_seen_v5';

/* ============================================================================
 * لائحة مادة (16) — نظام الساعات المعتمدة (كلية الهندسة جامعة طنطا)
 * ============================================================================ */
const GRADE_SCALE = [
  { grade: 'A+', points: 4.0, minPct: 97, rangeText: '97% فأكثر', label: 'امتياز مرتفع' },
  { grade: 'A',  points: 4.0, minPct: 93, rangeText: '93% إلى أقل من 97%', label: 'امتياز' },
  { grade: 'A-', points: 3.7, minPct: 89, rangeText: '89% إلى أقل من 93%', label: 'امتياز منخفض' },
  { grade: 'B+', points: 3.3, minPct: 84, rangeText: '84% إلى أقل من 89%', label: 'جيد جداً مرتفع' },
  { grade: 'B',  points: 3.0, minPct: 80, rangeText: '80% إلى أقل من 84%', label: 'جيد جداً' },
  { grade: 'B-', points: 2.7, minPct: 76, rangeText: '76% إلى أقل من 80%', label: 'جيد جداً منخفض' },
  { grade: 'C+', points: 2.3, minPct: 73, rangeText: '73% إلى أقل من 76%', label: 'جيد مرتفع' },
  { grade: 'C',  points: 2.0, minPct: 70, rangeText: '70% إلى أقل من 73%', label: 'جيد' },
  { grade: 'C-', points: 1.7, minPct: 67, rangeText: '67% إلى أقل من 70%', label: 'جيد منخفض' },
  { grade: 'D+', points: 1.3, minPct: 64, rangeText: '64% إلى أقل من 67%', label: 'مقبول مرتفع' },
  { grade: 'D',  points: 1.0, minPct: 60, rangeText: '60% إلى أقل من 64%', label: 'مقبول' },
  { grade: 'F',  points: 0.0, minPct: 0,  rangeText: 'أقل من 60%', label: 'راسب' }
];

const APP_STATE = {
  token: localStorage.getItem('uni_session_token') || '',
  user: null,
  subjects: [],
  events: [],
  files: [],
  videos: [],
  resources: [],
  software: [],
  notifications: [],
  appUpdate: null,
  firebaseConfig: null,
  driveApiKey: '',
  activeDownloadAbort: null,
  activeDownloadKey: null,
  activeDownloadMode: null,
  activeDownloadProgress: null,
  enrolledCounts: {},
  knownNotifMaxTs: 0,
  updatePromptShownCode: null,
  progressSet: new Set(),
  users: [],
  studentProfile: {
    selectedSubjects: [],
    semesters: []
  },
  scopeMode: 'mine',
  currentPage: 'home',
  notifFilter: 'all',
  onboardingCheckedThisLoad: false,
  selectedSubjectId: null,
  selectedAlarmEvent: null,
  countdownInterval: null,
  expiryWatcherInterval: null,
  offlineFilter: 'all',
  offlineIndex: {},
  activeMediaObjectUrl: null,
  offlinePdfDoc: null,
  offlinePdfScale: 1.35
};

const ASSESSMENT_TYPES = ['كويز', 'ميدترم', 'فاينل', 'تسليم تقرير'];
const FILE_CATEGORIES = ['محاضرات', 'سكاشن', 'كورسات', 'امتحانات فاينل', 'امتحانات ميدترم', 'كويزات', 'روابط PDF خارجية'];
const VIDEO_CATEGORIES = ['محاضرات', 'سكاشن', 'كورسات'];
const MAX_UPLOAD_MB = 25;

/* ============================================================================
 * دالة الاتصال الموحّدة مع Google Apps Script API
 * ============================================================================ */
async function callApi(action, payload = {}) {
  const response = await fetch(API_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: action,
      token: APP_STATE.token,
      payload: payload
    })
  });

  if (!response.ok) {
    throw new Error('تعذر الاتصال بالخادم (HTTP ' + response.status + ')');
  }

  return await response.json();
}

/* ============================================================================
 * التشغيل الفوري فائق السرعة (الوضع النهاري أساسي + كاش محلي + تحديث صامت)
 * ============================================================================ */
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initSoundEngine();
  renderRegulationRefTable();
  initOfflineEngine();
  startLiveExpiryWatcher();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  document.addEventListener('click', (e) => {
    const wrapper = document.getElementById('userMenuWrapper');
    const dropdown = document.getElementById('userDropdown');
    if (wrapper && dropdown && !wrapper.contains(e.target)) {
      dropdown.classList.add('hidden');
    }
  });

  window.addEventListener('hashchange', handleInitialHashRoute);

  if (APP_STATE.token) {
    const hydrated = hydrateFromLocalCache();
    loadAppData(!hydrated);
  } else {
    showAuthScreen();
  }
});

function hydrateFromLocalCache() {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return false;
    const cached = JSON.parse(raw);
    if (!cached || cached._token !== APP_STATE.token || !cached.user) return false;

    applyAppDataToState(cached, false);
    document.getElementById('authSection').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    handleInitialHashRoute();
    return true;
  } catch (e) {
    return false;
  }
}

function saveToLocalCache(data) {
  try {
    const toStore = Object.assign({}, data, { _token: APP_STATE.token, _savedAt: Date.now() });
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(toStore));
  } catch (e) {}
}

function persistCurrentStateToCache() {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const cached = JSON.parse(raw);
    cached.studentProfile = APP_STATE.studentProfile;
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cached));
  } catch (e) {}
}

function handleInitialHashRoute() {
  const hash = (window.location.hash || '').replace('#', '').trim();
  if (['home', 'portal', 'schedule', 'subjects', 'hub', 'admin'].includes(hash)) {
    navigateTo(hash);
  }
}

function setSyncState(syncing) {
  const btn = document.getElementById('refreshBtn');
  const dot = document.getElementById('syncStatusDot');
  const txt = document.getElementById('syncStatusText');
  if (btn) btn.classList.toggle('spinning', syncing);
  if (dot) dot.classList.toggle('syncing', syncing);
  if (txt) txt.textContent = syncing ? 'جاري المزامنة...' : 'متصل ومحدّث';
}

/* الوضع النهاري هو الأساسي افتراضياً */
function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY) || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  updateThemeIcon(saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  const next = current === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(THEME_STORAGE_KEY, next);
  updateThemeIcon(next);
}

function updateThemeIcon(theme) {
  const btn = document.getElementById('themeToggleBtn');
  if (btn) {
    btn.innerHTML = theme === 'dark'
      ? '<i class="fa-solid fa-sun"></i>'
      : '<i class="fa-solid fa-moon"></i>';
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#0f172a' : '#f5f7fa');
  }
}

/* ============================================================================
 * مساعدات الصلاحيات (Super Admin / Subject Admin / Courses / Selected Subjects)
 * ============================================================================ */
function isUserAdmin() {
  return !!(APP_STATE.user && (APP_STATE.user.isAdmin || APP_STATE.user.role === 'Admin'));
}

function isUserSuperAdmin() {
  return !!(APP_STATE.user && APP_STATE.user.isSuperAdmin);
}

function canUserViewCourses() {
  return !!(APP_STATE.user && (APP_STATE.user.isSuperAdmin || APP_STATE.user.canViewCourses));
}

function getManageableSubjects() {
  if (!isUserAdmin()) return [];
  if (isUserSuperAdmin()) return APP_STATE.subjects;
  const allowed = APP_STATE.user.adminSubjects || [];
  return APP_STATE.subjects.filter(s => allowed.includes(s.ID));
}

function canManageSubject(subjectId) {
  if (!isUserAdmin()) return false;
  if (isUserSuperAdmin()) return true;
  return (APP_STATE.user.adminSubjects || []).includes(subjectId);
}

function getEffectiveSelectedSubjectIds() {
  const validIds = new Set(APP_STATE.subjects.map(s => s.ID));
  return (APP_STATE.studentProfile.selectedSubjects || []).filter(id => validIds.has(id));
}

function getVisibleSubjectsForUser(forceAll = false) {
  const selected = getEffectiveSelectedSubjectIds();
  if (forceAll || APP_STATE.scopeMode === 'all' || selected.length === 0) {
    return APP_STATE.subjects;
  }
  return APP_STATE.subjects.filter(s => selected.includes(s.ID));
}

function getVisibleEventsForUser(forceAll = false) {
  const selected = getEffectiveSelectedSubjectIds();
  if (forceAll || APP_STATE.scopeMode === 'all' || selected.length === 0) {
    return APP_STATE.events;
  }
  return APP_STATE.events.filter(ev => selected.includes(ev.SubjectID));
}

function setGlobalScopeMode(mode) {
  APP_STATE.scopeMode = mode;
  document.querySelectorAll('.scope-opt').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.scope === mode);
  });
  populateFilterSubjectDropdown();
  renderSchedulePage();
  renderSubjectsPage();
}

/* ============================================================================
 * قائمة المستخدم بالأعلى + تغيير كلمة المرور
 * ============================================================================ */
function toggleUserDropdown(e) {
  if (e) e.stopPropagation();
  document.getElementById('userDropdown').classList.toggle('hidden');
}

function openChangePasswordModal() {
  document.getElementById('userDropdown').classList.add('hidden');
  document.getElementById('changePasswordForm').reset();
  document.getElementById('passwordModal').classList.remove('hidden');
}

function closeChangePasswordModal() {
  document.getElementById('passwordModal').classList.add('hidden');
}

async function handleChangePassword(e) {
  e.preventDefault();
  const currentPassword = document.getElementById('curPassInput').value;
  const newPassword = document.getElementById('newPassInput').value;
  const confirmPassword = document.getElementById('confirmPassInput').value;

  if (newPassword.length < 6) return showToast('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.', 'error');
  if (newPassword !== confirmPassword) return showToast('تأكيد كلمة المرور الجديدة غير متطابق.', 'error');

  showLoader('جاري تحديث كلمة المرور...');
  try {
    const res = await callApi('changePassword', { currentPassword, newPassword });
    hideLoader();
    if (res.success) {
      closeChangePasswordModal();
      showToast(res.message || 'تم تغيير كلمة المرور بنجاح.', 'success');
    } else {
      showToast(res.message || 'تعذر تغيير كلمة المرور.', 'error');
    }
  } catch (err) {
    hideLoader();
    showToast(err.message, 'error');
  }
}

/* ============================================================================
 * أدوات مساعدة + التحميل الذكي + منبه وتذكير الموبايل
 * ============================================================================ */
function showLoader(text, cancellable = false) {
  document.getElementById('loaderText').textContent = text || 'جاري التحميل...';
  const cancelBtn = document.getElementById('loaderCancelBtn');
  if (cancelBtn) cancelBtn.classList.toggle('hidden', !cancellable);
  document.getElementById('globalLoader').classList.remove('hidden');
}

function hideLoader() {
  document.getElementById('globalLoader').classList.add('hidden');
  const cancelBtn = document.getElementById('loaderCancelBtn');
  if (cancelBtn) cancelBtn.classList.add('hidden');
  APP_STATE.activeDownloadAbort = null;
}

function cancelActiveDownload() {
  const key = APP_STATE.activeDownloadKey;
  const mode = APP_STATE.activeDownloadMode;
  if (APP_STATE.activeDownloadAbort) {
    try { APP_STATE.activeDownloadAbort.abort(); } catch (e) {}
    APP_STATE.activeDownloadAbort = null;
  }
  if (mode === 'android' && key && window.AndroidApp && typeof window.AndroidApp.cancelOfflineDownload === 'function') {
    try { window.AndroidApp.cancelOfflineDownload(key); } catch (e) {}
  }
  hideDownloadProgressBar();
  hideLoader();
  showToast('تم إلغاء التحميل.', 'info');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = 'toast toast-' + type;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4200);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsArg(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '&quot;')
    .replace(/\r?\n/g, ' ');
}

function formatArabicTime(timeStr) {
  if (!timeStr) return 'غير محدد';
  const parts = String(timeStr).split(':');
  if (parts.length < 2) return timeStr;
  let h = Number(parts[0]);
  const m = String(parts[1]).padStart(2, '0');
  if (isNaN(h)) return timeStr;
  const period = h >= 12 ? 'م' : 'ص';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${m} ${period}`;
}

function formatRemainingArabic(ms) {
  if (ms <= 0) return 'حان الموعد';
  const hours = Math.floor(ms / 3600000);
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  if (days >= 1) return `${days} يوم و ${remHours} ساعة`;
  const mins = Math.floor((ms % 3600000) / 60000);
  return hours > 0 ? `${hours} ساعة و ${mins} دقيقة` : `${mins} دقيقة`;
}

function downloadStudyFile(url, subjectName, category, title) {
  const cleanTitle = String(title || 'file').trim();
  const fileName = cleanTitle.toLowerCase().endsWith('.pdf') ? cleanTitle : (cleanTitle + '.pdf');

  if (window.AndroidApp && typeof window.AndroidApp.downloadFile === 'function') {
    window.AndroidApp.downloadFile(url, subjectName, category, fileName);
    showToast(`بدأ التحميل في مجلد: ${subjectName} / ${category}`, 'success');
    return;
  }

  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.download = `[${subjectName} - ${category}] ${fileName}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function openAlarmModal(eventId) {
  const ev = APP_STATE.events.find(e => e.ID === eventId);
  if (!ev) return;
  APP_STATE.selectedAlarmEvent = ev;

  const subName = getSubjectName(ev.SubjectID);
  document.getElementById('alarmEventSummary').innerHTML =
    `<strong>${escapeHtml(ev.Type)} — ${escapeHtml(subName)}</strong>` +
    `<div>${escapeHtml(ev.DayName || '')} ${escapeHtml(ev.Date)} | الساعة ${escapeHtml(formatArabicTime(ev.Time))}</div>` +
    (ev.ExamScope ? `<div style="margin-top:4px;color:var(--primary);font-weight:700;">المقرر: ${escapeHtml(ev.ExamScope)}</div>` : '');

  let suggested = '07:30';
  if (ev.Time && ev.Time.includes(':')) {
    const p = ev.Time.split(':');
    const h = Math.max(0, Number(p[0]) - 2);
    suggested = `${String(h).padStart(2, '0')}:${String(p[1] || '00').padStart(2, '0')}`;
  }
  document.getElementById('alarmTimeInput').value = suggested;
  document.getElementById('alarmGoogleCalLink').href = buildGoogleCalendarUrl(ev);
  document.getElementById('alarmModal').classList.remove('hidden');
}

function closeAlarmModal() {
  document.getElementById('alarmModal').classList.add('hidden');
}

function triggerPhoneAlarm() {
  const ev = APP_STATE.selectedAlarmEvent;
  if (!ev) return;
  const timeVal = document.getElementById('alarmTimeInput').value || '07:30';
  const [hh, mm] = timeVal.split(':').map(Number);
  const label = `${ev.Type} - ${getSubjectName(ev.SubjectID)}`;

  if (window.AndroidApp && typeof window.AndroidApp.setPhoneAlarm === 'function') {
    window.AndroidApp.setPhoneAlarm(hh, mm, label);
    closeAlarmModal();
    showToast(`تم فتح منبه الهاتف للساعة ${formatArabicTime(timeVal)}`, 'success');
  } else {
    showToast('ميزة منبه الساعة المباشر تعمل داخل تطبيق الأندرويد. يمكنك استخدام تقويم جوجل بالأسفل.', 'info');
  }
}

function triggerAppNotificationReminder() {
  const ev = APP_STATE.selectedAlarmEvent;
  if (!ev) return;
  const subName = getSubjectName(ev.SubjectID);
  const evDate = parseEventDateTime(ev.Date, ev.Time || '09:00');
  const timeVal = document.getElementById('alarmTimeInput').value || '07:30';
  const [hh, mm] = timeVal.split(':').map(Number);

  const triggerDt = new Date(evDate.getFullYear(), evDate.getMonth(), evDate.getDate(), hh, mm, 0);
  if (triggerDt.getTime() <= Date.now()) triggerDt.setTime(Date.now() + 60 * 1000);

  const title = `تذكير: ${ev.Type} — ${subName}`;
  const body = ev.Type === 'تسليم تقرير'
    ? `هل أنجزت التقرير المطلوب؟ موعد التسليم ${ev.Date} الساعة ${formatArabicTime(ev.Time)}. ${ev.ExamScope || ''}`
    : `استعد لموعد ${ev.Type} يوم ${ev.DayName || ''} ${ev.Date} الساعة ${formatArabicTime(ev.Time)}. ${ev.ExamScope || ''}`;

  if (window.AndroidApp && typeof window.AndroidApp.scheduleEventReminder === 'function') {
    window.AndroidApp.scheduleEventReminder(ev.ID, title, body, triggerDt.getTime());
    closeAlarmModal();
    showToast('تم جدولة تذكير التطبيق بنجاح!', 'success');
  } else {
    showToast('للحصول على إشعارات وتذكيرات الهاتف افتح المنصة من تطبيق الأندرويد.', 'info');
  }
}

function parseEventDateTime(dateStr, timeStr) {
  if (!dateStr) return new Date(0);
  const d = dateStr.split('-');
  const t = (timeStr || '23:59').split(':');
  return new Date(Number(d[0]), Number(d[1]) - 1, Number(d[2]), Number(t[0] || 0), Number(t[1] || 0));
}

function getSubjectObj(subjectId) {
  return APP_STATE.subjects.find(s => s.ID === subjectId) || null;
}

function getSubjectName(subjectId) {
  if (subjectId === 'GENERAL') return 'عام لكل المواد';
  const sub = getSubjectObj(subjectId);
  return sub ? sub.Name : 'مادة غير معروفة';
}

function getEventBadgeClass(type) {
  const map = {
    'فاينل': 'badge-final', 'ميدترم': 'badge-midterm', 'كويز': 'badge-quiz',
    'تسليم تقرير': 'badge-report', 'محاضرة': 'badge-lecture',
    'سكشن': 'badge-section', 'كورس': 'badge-course'
  };
  return map[type] || 'badge-lecture';
}

function buildGoogleCalendarUrl(ev) {
  const subName = getSubjectName(ev.SubjectID);
  const start = parseEventDateTime(ev.Date, ev.Time || '09:00');
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const fmt = dt => dt.getFullYear() +
    String(dt.getMonth() + 1).padStart(2, '0') +
    String(dt.getDate()).padStart(2, '0') + 'T' +
    String(dt.getHours()).padStart(2, '0') +
    String(dt.getMinutes()).padStart(2, '0') + '00';

  const title = `[${ev.Type}] ${subName}`;
  const details = `المادة: ${subName}\nالنوع: ${ev.Type}` +
    (ev.ExamScope ? `\nالجزء المقرر: ${ev.ExamScope}` : '') +
    (ev.Notes ? `\nملاحظات: ${ev.Notes}` : '') +
    `\nرابط المنصة: https://energy-2027.vercel.app/#schedule`;

  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${fmt(start)}/${fmt(end)}&details=${encodeURIComponent(details)}`;
}

/* ============================================================================
 * أخذ صورة عالية الدقة لجدول أهم المواعيد والامتحانات (ويب + تطبيق أندرويد)
 * ============================================================================ */
function getEventsListForCapture(source) {
  const now = Date.now();
  if (source === 'portal') {
    const selected = getEffectiveSelectedSubjectIds();
    const base = selected.length > 0
      ? APP_STATE.events.filter(ev => selected.includes(ev.SubjectID))
      : APP_STATE.events;
    return base
      .map(ev => ({ ...ev, _dt: parseEventDateTime(ev.Date, ev.Time) }))
      .filter(ev => ev._dt.getTime() > now)
      .sort((a, b) => a._dt - b._dt);
  }
  if (source === 'schedule') {
    const subFilter = document.getElementById('filterEventSubject').value;
    const typeFilter = document.getElementById('filterEventType').value;
    const showPast = document.getElementById('filterShowPast').checked;
    return getVisibleEventsForUser(false)
      .map(ev => ({ ...ev, _dt: parseEventDateTime(ev.Date, ev.Time) }))
      .filter(ev => {
        if (subFilter !== 'ALL' && ev.SubjectID !== subFilter) return false;
        if (typeFilter !== 'ALL' && ev.Type !== typeFilter) return false;
        if (!showPast && ev._dt.getTime() <= now) return false;
        return true;
      })
      .sort((a, b) => a._dt - b._dt);
  }
  return getSortedUpcomingEvents(true).slice(0, 20);
}

async function captureScheduleAsImage(source = 'home') {
  if (typeof html2canvas === 'undefined') {
    return showToast('مكتبة حفظ الصور لم تُحمّل بعد، يرجى التحقق من الاتصال.', 'error');
  }

  const eventsList = getEventsListForCapture(source);
  if (!eventsList || eventsList.length === 0) {
    return showToast('لا توجد مواعيد في الجدول لأخذ صورة لها.', 'info');
  }

  showLoader('جاري تجهيز صورة الجدول بجودة عالية...');

  const todayStr = new Date().toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
  const selectedIds = getEffectiveSelectedSubjectIds();
  const scopeLabel = (APP_STATE.scopeMode === 'all' || selectedIds.length === 0)
    ? 'جميع مواد الدفعة'
    : `المواد المسجلة (${selectedIds.length} مواد)`;

  const titleMap = {
    home: 'جدول أهم المواعيد والامتحانات القادمة',
    schedule: 'الجدول الدراسي والامتحانات',
    portal: 'جدولي الدراسي الشخصي'
  };

  const rowsHtml = eventsList.map(ev => {
    const sub = getSubjectObj(ev.SubjectID);
    const subName = sub ? sub.Name : 'مادة غير معروفة';
    const subCode = sub && sub.Code ? ` (${sub.Code})` : '';
    const scopeText = ev.ExamScope ? escapeHtml(ev.ExamScope) : '—';
    const notesHtml = ev.Notes ? `<div style="margin-top:4px;font-size:0.76rem;color:#64748b;">ملاحظة: ${escapeHtml(ev.Notes)}</div>` : '';
    return `
      <tr>
        <td style="white-space:nowrap;"><strong>${escapeHtml(ev.DayName || '—')}</strong><br><span style="color:#64748b;font-size:0.78rem;">${escapeHtml(ev.Date)}</span></td>
        <td style="white-space:nowrap;font-weight:700;">${escapeHtml(formatArabicTime(ev.Time))}</td>
        <td><strong>${escapeHtml(subName)}</strong><span style="color:#64748b;font-size:0.76rem;">${escapeHtml(subCode)}</span></td>
        <td style="white-space:nowrap;"><span class="badge ${getEventBadgeClass(ev.Type)}">${escapeHtml(ev.Type)}</span></td>
        <td>${scopeText}${notesHtml}</td>
      </tr>`;
  }).join('');

  const poster = document.createElement('div');
  poster.className = 'schedule-export-poster';
  poster.innerHTML = `
    <div class="export-poster-head">
      <div class="export-poster-brand">
        <img src="logo.png" alt="الشعار">
        <div>
          <h2>${titleMap[source] || 'جدول المواعيد والامتحانات'}</h2>
          <p>منصة هندسة الطاقة والنظم الكهربية — كلية الهندسة جامعة طنطا</p>
        </div>
      </div>
      <div class="export-poster-meta">
        <div>الطالب: ${escapeHtml(APP_STATE.user ? APP_STATE.user.name : '')}</div>
        <div>النطاق: ${escapeHtml(scopeLabel)}</div>
        <div>تاريخ الصورة: ${todayStr}</div>
      </div>
    </div>
    <table class="export-poster-table">
      <thead>
        <tr>
          <th>اليوم والتاريخ</th>
          <th>الوقت</th>
          <th>المادة</th>
          <th>النوع</th>
          <th>الجزء المقرر / المطلوب</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="export-poster-foot">
      <span>عدد المواعيد بالجدول: ${eventsList.length}</span>
      <span>energy-2027.vercel.app</span>
    </div>
  `;

  document.body.appendChild(poster);

  try {
    await new Promise(r => setTimeout(r, 120));
    const canvas = await html2canvas(poster, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false
    });
    poster.remove();
    hideLoader();

    const dataUrl = canvas.toDataURL('image/png');
    const fileDate = new Date().toISOString().slice(0, 10);
    const fileName = `schedule-energy-2027-${fileDate}.png`;

    if (window.AndroidApp && typeof window.AndroidApp.saveImageFromBase64 === 'function') {
      const base64Only = dataUrl.split(',')[1];
      window.AndroidApp.saveImageFromBase64(base64Only, fileName);
      showToast('تم حفظ صورة الجدول في معرض الصور (Pictures/Energy-2027) بنجاح!', 'success');
      return;
    }

    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('تم حفظ صورة الجدول على جهازك بنجاح!', 'success');
  } catch (err) {
    poster.remove();
    hideLoader();
    showToast('تعذر حفظ الصورة: ' + err.message, 'error');
  }
}

/* ============================================================================
 * سجل الإشعارات المرسلة المحفوظة (الزر العلوي + النافذة + جدول الأدمن)
 * ============================================================================ */
function getLastSeenNotifTime() {
  return Number(localStorage.getItem(NOTIF_SEEN_KEY) || 0);
}

function isNotificationExpired(n, nowMs = Date.now()) {
  if (!n) return true;
  const exp = Number(n.ExpiresAtMs || 0);
  return exp > 0 && nowMs >= exp;
}

function getActiveNotifications(nowMs = Date.now()) {
  return (APP_STATE.notifications || []).filter(n => !isNotificationExpired(n, nowMs));
}

function updateNotificationsBadge() {
  const lastSeen = getLastSeenNotifTime();
  const active = getActiveNotifications();
  const unread = active.filter(n => Number(n.Timestamp || 0) > lastSeen).length;
  const badge = document.getElementById('notifUnreadBadge');
  if (!badge) return;
  badge.textContent = unread > 99 ? '99+' : String(unread);
  badge.classList.toggle('hidden', unread === 0);
}

function openNotificationsModal() {
  renderNotificationsModalList();
  document.getElementById('notificationsModal').classList.remove('hidden');
  markAllNotificationsRead(true);
}

function closeNotificationsModal() {
  document.getElementById('notificationsModal').classList.add('hidden');
}

function setNotifFilter(filterType) {
  APP_STATE.notifFilter = filterType;
  document.querySelectorAll('.notif-filter-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.nfilter === filterType);
  });
  renderNotificationsModalList();
}

function markAllNotificationsRead(silent = false) {
  const newest = getActiveNotifications().reduce((max, n) => Math.max(max, Number(n.Timestamp || 0)), Date.now());
  localStorage.setItem(NOTIF_SEEN_KEY, String(newest));
  updateNotificationsBadge();
  if (!silent) {
    renderNotificationsModalList();
    showToast('تم تحديد جميع الإشعارات كمقروءة.', 'info');
  }
}

function getNotifIconClass(type) {
  const map = {
    announcement: 'fa-solid fa-bullhorn',
    event: 'fa-regular fa-calendar-check',
    file: 'fa-regular fa-file-pdf',
    video: 'fa-solid fa-circle-play',
    resource: 'fa-solid fa-link',
    software: 'fa-solid fa-microchip',
    subject: 'fa-solid fa-book-open'
  };
  return map[type] || 'fa-regular fa-bell';
}

function renderNotificationsModalList() {
  const box = document.getElementById('notificationsModalList');
  const countEl = document.getElementById('notificationsCountLabel');
  const lastSeen = getLastSeenNotifTime();
  const filter = APP_STATE.notifFilter || 'all';

  const nowMs = Date.now();
  const list = getActiveNotifications(nowMs).filter(n => {
    if (filter === 'all') return true;
    if (filter === 'announcement') return n.Type === 'announcement';
    if (filter === 'event') return n.Type === 'event';
    if (filter === 'content') return ['file', 'video', 'resource', 'software', 'subject'].includes(n.Type);
    return true;
  });

  if (countEl) countEl.textContent = `${list.length} إشعار سارٍ`;

  if (!list.length) {
    box.innerHTML = '<div class="empty-state"><i class="fa-regular fa-bell-slash"></i><p>لا توجد إشعارات سارية حالياً في هذا القسم.</p></div>';
    return;
  }

  box.innerHTML = list.map(n => {
    const isUnread = Number(n.Timestamp || 0) > lastSeen;
    const target = n.TargetPage || 'home';
    const expMs = Number(n.ExpiresAtMs || 0);
    const expHtml = expMs > nowMs
      ? `<span class="notif-expiry-tag"><i class="fa-regular fa-hourglass-half"></i> ينتهي خلال ${escapeHtml(formatRemainingArabic(expMs - nowMs))}</span>`
      : '';
    return `
      <div class="notif-item-card type-${escapeHtml(n.Type || 'update')} ${isUnread ? 'unread' : ''}"
           onclick="closeNotificationsModal(); navigateTo('${escapeJsArg(target)}');">
        <div class="notif-item-icon"><i class="${getNotifIconClass(n.Type)}"></i></div>
        <div class="notif-item-content">
          <div class="notif-item-head">
            <strong>${escapeHtml(n.Title)}</strong>
            <time>${escapeHtml(n.CreatedAt || '')}</time>
          </div>
          <p>${escapeHtml(n.Body)}</p>
          ${expHtml}
        </div>
      </div>`;
  }).join('');
}

async function deleteNotification(notifId) {
  if (!confirm('هل تريد حذف هذا الإشعار من السجل نهائياً؟')) return;
  showLoader('جاري حذف الإشعار...');
  try {
    const res = await callApi('deleteNotification', { id: notifId });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) loadAppData(false);
  } catch (err) {
    hideLoader();
    showToast(err.message, 'error');
  }
}

/* ============================================================================
 * نافذة تحديد المواد الترحيبية عند أول دخول (Onboarding Modal)
 * ============================================================================ */
function checkAndPromptSubjectSelection() {
  if (APP_STATE.onboardingCheckedThisLoad) return;
  APP_STATE.onboardingCheckedThisLoad = true;

  const selected = getEffectiveSelectedSubjectIds();
  const dismissed = sessionStorage.getItem('epse_onboarding_dismissed') === '1';

  if (APP_STATE.subjects.length > 0 && selected.length === 0 && !dismissed) {
    openOnboardingSubjectsModal(false);
  }
}

function openOnboardingSubjectsModal(manual = false) {
  if (manual) sessionStorage.removeItem('epse_onboarding_dismissed');
  const uName = document.getElementById('onboardingUserName');
  if (uName && APP_STATE.user) uName.textContent = APP_STATE.user.name;

  const searchEl = document.getElementById('onboardingSearchInput');
  if (searchEl) searchEl.value = '';

  renderOnboardingSubjectsGrid();
  document.getElementById('onboardingSubjectsModal').classList.remove('hidden');
}

function dismissOnboardingSubjects() {
  sessionStorage.setItem('epse_onboarding_dismissed', '1');
  document.getElementById('onboardingSubjectsModal').classList.add('hidden');
}

function renderOnboardingSubjectsGrid() {
  const grid = document.getElementById('onboardingSubjectsGrid');
  if (!APP_STATE.subjects.length) {
    grid.innerHTML = '<div class="empty-state full-width"><p>لا توجد مواد مضافة حالياً.</p></div>';
    return;
  }

  const selectedSet = new Set(APP_STATE.studentProfile.selectedSubjects || []);
  grid.innerHTML = APP_STATE.subjects.map(sub => {
    const isSel = selectedSet.has(sub.ID);
    const p = calcSubjectProgress(sub.ID);
    return `
      <label class="subject-pick-card onboarding-pick-item ${isSel ? 'selected' : ''}"
             data-search="${escapeHtml((sub.Name + ' ' + (sub.Code || '')).toLowerCase())}"
             onclick="setTimeout(syncOnboardingVisuals, 0)">
        <input type="checkbox" class="onboarding-sub-cb" value="${sub.ID}" ${isSel ? 'checked' : ''}>
        <span class="pick-check-indicator"><i class="fa-solid fa-check"></i></span>
        <div class="pick-card-body">
          <strong>${escapeHtml(sub.Name)}</strong>
          <div class="pick-card-meta">
            ${sub.Code ? `<span class="pick-code-tag">${escapeHtml(sub.Code)}</span>` : ''}
            <span>${p.filesCount} ملف</span>
            <span>${p.videosCount} فيديو</span>
          </div>
        </div>
      </label>`;
  }).join('');

  syncOnboardingVisuals();
}

function filterOnboardingSubjects() {
  const q = (document.getElementById('onboardingSearchInput').value || '').trim().toLowerCase();
  document.querySelectorAll('.onboarding-pick-item').forEach(card => {
    const txt = card.dataset.search || '';
    card.classList.toggle('hidden', q !== '' && !txt.includes(q));
  });
}

function syncOnboardingVisuals() {
  let count = 0;
  document.querySelectorAll('.onboarding-sub-cb').forEach(cb => {
    const card = cb.closest('.subject-pick-card');
    if (card) card.classList.toggle('selected', cb.checked);
    if (cb.checked) count++;
  });
  const badge = document.getElementById('onboardingCountBadge');
  if (badge) badge.textContent = `تم اختيار ${count} مادة`;
}

function selectAllOnboardingSubjects(checked) {
  document.querySelectorAll('.onboarding-pick-item:not(.hidden) .onboarding-sub-cb').forEach(cb => {
    cb.checked = checked;
  });
  syncOnboardingVisuals();
}

async function saveOnboardingSubjects() {
  const chosen = Array.from(document.querySelectorAll('.onboarding-sub-cb:checked')).map(cb => cb.value);
  if (chosen.length === 0) {
    return showToast('اختر مادة واحدة على الأقل، أو اضغط "تخطي الآن" لعرض كل المواد.', 'info');
  }

  APP_STATE.studentProfile.selectedSubjects = chosen;
  persistCurrentStateToCache();
  document.getElementById('onboardingSubjectsModal').classList.add('hidden');
  populateFilterSubjectDropdown();
  renderAllViews();

  showLoader('جاري حفظ موادك المسجلة...');
  try {
    const res = await callApi('saveStudentProfile', { selectedSubjects: chosen });
    hideLoader();
    showToast(res.success ? `تم حفظ (${chosen.length}) مادة وتخصيص المنصة لك بنجاح!` : res.message, res.success ? 'success' : 'error');
  } catch (err) {
    hideLoader();
    showToast('تم الحفظ محلياً، وتعذر الحفظ السحابي: ' + err.message, 'error');
  }
}

/* ============================================================================
 * تسجيل الدخول وإنشاء الحساب
 * ============================================================================ */
function switchAuthTab(tab) {
  const isLogin = tab === 'login';
  document.getElementById('tabLoginBtn').classList.toggle('active', isLogin);
  document.getElementById('tabRegisterBtn').classList.toggle('active', !isLogin);
  document.getElementById('loginForm').classList.toggle('hidden', !isLogin);
  document.getElementById('registerForm').classList.toggle('hidden', isLogin);
}

function showAuthScreen() {
  document.getElementById('authSection').classList.remove('hidden');
  document.getElementById('appShell').classList.add('hidden');
  if (APP_STATE.countdownInterval) clearInterval(APP_STATE.countdownInterval);
}

async function handleLogin(e) {
  e.preventDefault();
  showLoader('جاري تسجيل الدخول...');
  try {
    const res = await callApi('login', {
      email: document.getElementById('loginEmail').value,
      password: document.getElementById('loginPassword').value
    });
    hideLoader();
    if (res.success) {
      APP_STATE.token = res.token;
      APP_STATE.onboardingCheckedThisLoad = false;
      sessionStorage.removeItem('epse_onboarding_dismissed');
      localStorage.setItem('uni_session_token', res.token);
      showToast('أهلاً بك ' + res.user.name, 'success');
      loadAppData(true);
    } else {
      showToast(res.message, 'error');
    }
  } catch (err) {
    hideLoader();
    showToast(err.message, 'error');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  showLoader('جاري إنشاء الحساب...');
  try {
    const res = await callApi('register', {
      name: document.getElementById('regName').value,
      email: document.getElementById('regEmail').value,
      password: document.getElementById('regPassword').value
    });
    hideLoader();
    if (res.success) {
      showToast(res.message, 'success');
      document.getElementById('registerForm').reset();
      switchAuthTab('login');
    } else {
      showToast(res.message, 'error');
    }
  } catch (err) {
    hideLoader();
    showToast(err.message, 'error');
  }
}

function handleLogout() {
  document.getElementById('userDropdown').classList.add('hidden');
  const oldToken = APP_STATE.token;
  localStorage.removeItem('uni_session_token');
  localStorage.removeItem(CACHE_STORAGE_KEY);
  sessionStorage.removeItem('epse_onboarding_dismissed');
  APP_STATE.token = '';
  APP_STATE.user = null;
  APP_STATE.onboardingCheckedThisLoad = false;
  teardownAllFirebaseChatListeners();
  showAuthScreen();
  if (oldToken) {
    fetch(API_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'logout', token: oldToken, payload: {} })
    }).catch(() => {});
  }
  showToast('تم تسجيل الخروج بنجاح', 'info');
}

/* ============================================================================
 * تحميل البيانات وتحديث الواجهة
 * ============================================================================ */
function applyAppDataToState(res, allowOnboardingPrompt = true) {
  APP_STATE.user = res.user;
  APP_STATE.subjects = res.subjects || [];
  APP_STATE.events = res.events || [];
  APP_STATE.files = res.files || [];
  APP_STATE.videos = res.videos || [];
  APP_STATE.resources = res.resources || [];
  APP_STATE.software = res.software || [];
  const nextNotifs = res.notifications || [];
  const nextMaxTs = nextNotifs.reduce((m, n) => Math.max(m, Number(n.Timestamp || 0)), 0);
  if (APP_STATE.knownNotifMaxTs > 0 && nextMaxTs > APP_STATE.knownNotifMaxTs) {
    SoundEngine.playNotificationAlert();
  }
  if (nextMaxTs > APP_STATE.knownNotifMaxTs) {
    APP_STATE.knownNotifMaxTs = nextMaxTs;
  }
  APP_STATE.notifications = nextNotifs;
  APP_STATE.appUpdate = res.appUpdate || null;
  APP_STATE.firebaseConfig = res.firebaseConfig || null;
  APP_STATE.driveApiKey = String(res.driveApiKey || '').trim();
  APP_STATE.enrolledCounts = res.enrolledCounts || {};
  APP_STATE.users = res.users || [];
  APP_STATE.progressSet = new Set((res.progress || []).map(p => p.ItemType + ':' + p.ItemID));

  const prof = res.studentProfile || { selectedSubjects: [], semesters: [] };
  APP_STATE.studentProfile = {
    selectedSubjects: Array.isArray(prof.selectedSubjects) ? prof.selectedSubjects : [],
    semesters: Array.isArray(prof.semesters) && prof.semesters.length > 0
      ? prof.semesters
      : [{ id: 'sem_1', name: 'الفصل الدراسي الأول', courses: [] }]
  };

  setupUserShell();
  populateSubjectDropdowns();
  initFirebaseChatIfConfigured();
  renderAllViews();

  evaluateAppUpdateUI(allowOnboardingPrompt);
  if (allowOnboardingPrompt) {
    checkAndPromptSubjectSelection();
  }
}

async function loadAppData(blocking = false) {
  if (blocking) showLoader('جاري تحميل بيانات المنصة...');
  setSyncState(true);
  try {
    const res = await callApi('getAppData');
    if (blocking) hideLoader();
    setSyncState(false);

    if (!res.success) {
      if (res.authError) {
        localStorage.removeItem('uni_session_token');
        localStorage.removeItem(CACHE_STORAGE_KEY);
        APP_STATE.token = '';
        showAuthScreen();
      }
      showToast(res.message, 'error');
      return;
    }

    saveToLocalCache(res);
    applyAppDataToState(res, true);

    document.getElementById('authSection').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    handleInitialHashRoute();
  } catch (err) {
    if (blocking) hideLoader();
    setSyncState(false);
    if (blocking) showToast('فشل تحميل البيانات: ' + err.message, 'error');
  }
}

function refreshData(manual = false) {
  loadAppData(false);
  if (manual) showToast('جاري تحديث البيانات في الخلفية...', 'info');
}

function setupUserShell() {
  const u = APP_STATE.user;
  const initial = (u.name || 'م').trim().charAt(0);
  const isAdmin = isUserAdmin();
  const isSuper = isUserSuperAdmin();
  const canCourses = canUserViewCourses();

  let roleLabel = 'طالب جامعي';
  if (isSuper) roleLabel = 'مسؤول عام';
  else if (isAdmin) roleLabel = 'أدمن مواد محددة';

  document.getElementById('topbarUserName').textContent = u.name;
  document.getElementById('topbarUserRole').textContent = roleLabel;
  document.getElementById('topbarAvatar').textContent = initial;
  document.getElementById('dropdownUserName').textContent = u.name;
  document.getElementById('dropdownUserEmail').textContent = u.email;
  document.getElementById('portalStudentName').textContent = u.name;

  document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', !isAdmin));
  document.querySelectorAll('.super-admin-only').forEach(el => el.classList.toggle('hidden', !isSuper));

  document.querySelectorAll('.course-option').forEach(opt => {
    opt.disabled = !canCourses;
    opt.hidden = !canCourses;
  });

  const subAdminBanner = document.getElementById('subjectAdminBanner');
  if (isAdmin && !isSuper) {
    const names = getManageableSubjects().map(s => `<span class="perm-sub-tag">${escapeHtml(s.Name)}</span>`).join('');
    subAdminBanner.innerHTML = `<i class="fa-solid fa-user-shield" style="color:var(--primary)"></i> <span>صلاحيتك الحالية: <strong>أدمن على مواد محددة</strong></span> <div class="perm-sub-tags">${names || 'لم يتم تحديد مواد بعد'}</div>`;
    subAdminBanner.classList.remove('hidden');
  } else {
    subAdminBanner.classList.add('hidden');
  }

  if (isSuper) {
    const pendingCount = APP_STATE.users.filter(usr => usr.Status === 'Pending').length;
    ['pendingBadgeSidebar', 'pendingBadgeTab'].forEach(id => {
      const b = document.getElementById(id);
      if (b) {
        b.textContent = pendingCount;
        b.classList.toggle('hidden', pendingCount === 0);
      }
    });
  }
}

function navigateTo(page) {
  if (page === 'admin' && !isUserAdmin()) return;
  if (page !== 'subject-detail') {
    detachActiveChatRoom();
  }
  APP_STATE.currentPage = page;

  document.querySelectorAll('.page-section').forEach(sec => sec.classList.add('hidden'));
  const target = document.getElementById('page-' + page);
  if (target) target.classList.remove('hidden');

  if (page === 'admin') {
    const activeTab = document.querySelector('.admin-tabs .inner-tab.active');
    if (!isUserSuperAdmin() && (!activeTab || activeTab.classList.contains('super-admin-only'))) {
      switchAdminTab('events');
    } else if (isUserSuperAdmin() && !activeTab) {
      switchAdminTab('subjects');
    }
  }

  const navPage = page === 'subject-detail' ? 'subjects' : page;
  document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === navPage);
  });

  const titles = {
    home: 'الصفحة الرئيسية',
    portal: 'صفحتي الدراسية والـ GPA',
    schedule: 'جدول المواعيد والامتحانات',
    subjects: 'المواد الدراسية والمكتبة',
    'subject-detail': 'تفاصيل المادة الدراسية',
    hub: 'البرامج الهندسية والمصادر',
    admin: 'لوحة تحكم الأدمن'
  };
  document.getElementById('pageTitle').textContent = titles[page] || 'منصة هندسة الطاقة والنظم الكهربية';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderAllViews() {
  updateNotificationsBadge();
  renderHomePage();
  renderPortalPage();
  renderSchedulePage();
  renderSubjectsPage();
  renderHubPage();
  if (APP_STATE.currentPage === 'subject-detail' && APP_STATE.selectedSubjectId) {
    renderSubjectDetail(APP_STATE.selectedSubjectId);
  }
  if (isUserAdmin()) {
    renderAdminTables();
  }
}

/* ============================================================================
 * محرك حساب التقديرات والـ GPA التراكمي بدقة 100% وفق مادة (16)
 * ============================================================================ */
function gradeInfoFromPercent(pct) {
  const num = Number(pct);
  if (isNaN(num)) return GRADE_SCALE[GRADE_SCALE.length - 1];
  for (const item of GRADE_SCALE) {
    if (num >= item.minPct) return item;
  }
  return GRADE_SCALE[GRADE_SCALE.length - 1];
}

function gradeInfoFromSymbol(sym) {
  return GRADE_SCALE.find(g => g.grade === sym) || GRADE_SCALE[GRADE_SCALE.length - 1];
}

function getStandingFromGpa(gpa) {
  if (gpa >= 3.7) return { text: 'امتياز', color: '#2c7a67' };
  if (gpa >= 3.0) return { text: 'جيد جداً', color: '#2b547e' };
  if (gpa >= 2.3) return { text: 'جيد', color: '#a86c1b' };
  if (gpa >= 2.0) return { text: 'مقبول', color: '#b4742a' };
  if (gpa > 0)    return { text: 'إنذار أكاديمي', color: '#b83b3b' };
  return { text: 'لم يُحسب بعد', color: '#94a3b8' };
}

function computeTranscriptSummary() {
  const semesters = APP_STATE.studentProfile.semesters || [];
  let cumHours = 0;
  let cumPassedHours = 0;
  let cumPoints = 0;

  const semStats = semesters.map(sem => {
    let sHours = 0;
    let sPassed = 0;
    let sPoints = 0;
    const rows = (sem.courses || []).map(c => {
      const hrs = Math.max(0, Number(c.hours) || 0);
      const info = gradeInfoFromSymbol(c.grade || 'A');
      const coursePoints = Number((hrs * info.points).toFixed(2));
      if (hrs > 0) {
        sHours += hrs;
        sPoints += coursePoints;
        if (info.points > 0) sPassed += hrs;
      }
      return {
        name: c.name || '',
        hours: hrs,
        percent: c.percent !== undefined && c.percent !== '' ? c.percent : '',
        grade: info.grade,
        unitPoints: info.points,
        coursePoints: coursePoints
      };
    });

    const semGpa = sHours > 0 ? (sPoints / sHours) : 0;
    cumHours += sHours;
    cumPassedHours += sPassed;
    cumPoints += sPoints;

    return {
      id: sem.id,
      name: sem.name || 'فصل دراسي',
      rows,
      totalHours: sHours,
      passedHours: sPassed,
      totalPoints: Number(sPoints.toFixed(2)),
      gpa: semGpa
    };
  });

  const cumGpa = cumHours > 0 ? (cumPoints / cumHours) : 0;
  return {
    semesters: semStats,
    totalHours: cumHours,
    passedHours: cumPassedHours,
    totalPoints: Number(cumPoints.toFixed(2)),
    cgpa: cumGpa,
    standing: getStandingFromGpa(cumGpa)
  };
}

function renderRegulationRefTable() {
  const tbody = document.getElementById('regulationRefTbody');
  if (!tbody) return;
  tbody.innerHTML = GRADE_SCALE.map(g => `
    <tr>
      <td><strong style="font-size:0.94rem;color:var(--primary);">${g.grade}</strong></td>
      <td><strong>${g.points.toFixed(1)}</strong></td>
      <td>${g.rangeText}</td>
      <td>${g.label}</td>
    </tr>`).join('');
}

/* ============================================================================
 * صفحتي الدراسية (اختيار المواد المطور + جدولي + حاسبة التقديرات + التقرير التراكمي)
 * ============================================================================ */
function switchPortalTab(tabName) {
  document.querySelectorAll('.portal-tabs .inner-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.portaltab === tabName));
  document.querySelectorAll('.portaltab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('portaltab-' + tabName).classList.remove('hidden');
  if (tabName === 'report') renderCumulativeReport();
}

function renderPortalPage() {
  const summary = computeTranscriptSummary();
  const selectedIds = getEffectiveSelectedSubjectIds();

  const cgpaText = summary.cgpa.toFixed(2);
  document.getElementById('portalSelectedCount').textContent = selectedIds.length || APP_STATE.subjects.length;
  document.getElementById('portalTotalHours').textContent = summary.totalHours;
  document.getElementById('portalPassedHours').textContent = summary.passedHours;
  document.getElementById('portalTotalPoints').textContent = summary.totalPoints.toFixed(1);
  document.getElementById('portalGpaNumber').textContent = cgpaText;
  document.getElementById('portalGpaStanding').textContent = summary.standing.text;
  document.getElementById('toolbarCgpaVal').textContent = cgpaText;
  document.getElementById('statHomeGpa').textContent = cgpaText;
  document.getElementById('sidebarGpaValue').textContent = cgpaText;
  document.getElementById('sidebarGpaGrade').textContent = summary.standing.text;

  const ring = document.getElementById('portalGpaRing');
  if (ring) {
    const pct = Math.min(1, Math.max(0, summary.cgpa / 4.0));
    ring.style.strokeDashoffset = (314.16 * (1 - pct)).toFixed(2);
    ring.style.stroke = summary.standing.color;
  }

  renderMySubjectsPicker();
  renderPortalMySchedule();
  renderSemestersEditor();
  renderCumulativeReport();
}

function renderMySubjectsPicker() {
  const grid = document.getElementById('mySubjectsPickerGrid');
  if (!APP_STATE.subjects.length) {
    grid.innerHTML = '<div class="empty-state full-width"><p>لا توجد مواد مسجلة على المنصة بعد.</p></div>';
    return;
  }
  const selectedSet = new Set(APP_STATE.studentProfile.selectedSubjects || []);
  grid.innerHTML = APP_STATE.subjects.map(sub => {
    const isSel = selectedSet.has(sub.ID);
    const p = calcSubjectProgress(sub.ID);
    return `
      <label class="subject-pick-card ${isSel ? 'selected' : ''}" onclick="setTimeout(syncPickerVisuals, 0)">
        <input type="checkbox" class="my-sub-checkbox" value="${sub.ID}" ${isSel ? 'checked' : ''}>
        <span class="pick-check-indicator"><i class="fa-solid fa-check"></i></span>
        <div class="pick-card-body">
          <strong>${escapeHtml(sub.Name)}</strong>
          <div class="pick-card-meta">
            ${sub.Code ? `<span class="pick-code-tag">${escapeHtml(sub.Code)}</span>` : ''}
            <span>${p.filesCount} ملف</span>
            <span>${p.videosCount} فيديو</span>
          </div>
        </div>
      </label>`;
  }).join('');
  syncPickerVisuals();
}

function syncPickerVisuals() {
  let count = 0;
  document.querySelectorAll('.my-sub-checkbox').forEach(cb => {
    const card = cb.closest('.subject-pick-card');
    if (card) card.classList.toggle('selected', cb.checked);
    if (cb.checked) count++;
  });
  const counterEl = document.getElementById('portalPickerCounter');
  if (counterEl) {
    counterEl.textContent = count > 0
      ? `تم اختيار ${count} من ${APP_STATE.subjects.length} مادة — اضغط "حفظ موادي" لتطبيق التخصيص`
      : 'اختر المواد التي تدرسها حالياً لتنظيم جدولك ومكتبتك';
  }
}

function selectAllMySubjects(checked) {
  document.querySelectorAll('.my-sub-checkbox').forEach(cb => { cb.checked = checked; });
  syncPickerVisuals();
}

async function saveMySelectedSubjects() {
  const chosen = Array.from(document.querySelectorAll('.my-sub-checkbox:checked')).map(cb => cb.value);
  APP_STATE.studentProfile.selectedSubjects = chosen;
  persistCurrentStateToCache();

  populateFilterSubjectDropdown();
  renderAllViews();

  showLoader('جاري حفظ موادك المسجلة...');
  try {
    const res = await callApi('saveStudentProfile', { selectedSubjects: chosen });
    hideLoader();
    showToast(res.success ? `تم حفظ (${chosen.length}) مادة في صفحتك الدراسية بنجاح!` : res.message, res.success ? 'success' : 'error');
  } catch (err) {
    hideLoader();
    showToast('تم الحفظ محلياً، وتعذر الحفظ السحابي: ' + err.message, 'error');
  }
}

function renderPortalMySchedule() {
  const selected = getEffectiveSelectedSubjectIds();
  const baseEvents = selected.length > 0
    ? APP_STATE.events.filter(ev => selected.includes(ev.SubjectID))
    : APP_STATE.events;

  const now = Date.now();
  const upcoming = baseEvents
    .map(ev => ({ ...ev, _dt: parseEventDateTime(ev.Date, ev.Time) }))
    .filter(ev => ev._dt.getTime() > now)
    .sort((a, b) => a._dt - b._dt);

  document.getElementById('portalMyScheduleTable').innerHTML = renderEventsTableHtml(upcoming, {
    emptyText: selected.length > 0
      ? 'لا توجد مواعيد قادمة لموادك المختارة حالياً.'
      : 'اختر موادك من الأعلى ليظهر لك جدولك الشخصي المنظم هنا.'
  });
}

/* --- محرر الفصول وتقديرات المواد --- */
function renderSemestersEditor() {
  const container = document.getElementById('semestersContainer');
  const summary = computeTranscriptSummary();

  container.innerHTML = summary.semesters.map((sem, sIdx) => `
    <div class="semester-card">
      <div class="semester-header">
        <input type="text" class="semester-title-input" value="${escapeHtml(sem.name)}"
          onchange="updateSemesterName(${sIdx}, this.value)" placeholder="اسم الفصل الدراسي">
        <div class="semester-actions">
          <button class="btn btn-outline btn-xs" onclick="importMySubjectsIntoSemester(${sIdx})">
            <i class="fa-solid fa-file-import"></i> استيراد موادي المسجلة
          </button>
          <button class="btn btn-primary btn-xs" onclick="addCourseToSemester(${sIdx})">
            <i class="fa-solid fa-plus"></i> إضافة مقرر
          </button>
          ${summary.semesters.length > 1 ? `
          <button class="btn btn-danger btn-xs" onclick="removeSemester(${sIdx})" title="حذف الفصل">
            <i class="fa-solid fa-trash"></i>
          </button>` : ''}
        </div>
      </div>

      <div class="schedule-table-wrap">
        <table class="gpa-edit-table">
          <thead>
            <tr>
              <th style="min-width:190px;">المقرر الدراسي</th>
              <th>الساعات المعتمدة</th>
              <th>النسبة المئوية (%)</th>
              <th>التقدير (مادة 16)</th>
              <th>نقطة التقدير</th>
              <th>نقاط المقرر (الساعات×النقطة)</th>
              <th>حذف</th>
            </tr>
          </thead>
          <tbody>
            ${sem.rows.length === 0 ? `
              <tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:20px;">
                اضغط "استيراد موادي المسجلة" أو "إضافة مقرر" لبدء حساب معدل هذا الفصل.
              </td></tr>
            ` : sem.rows.map((c, cIdx) => `
              <tr>
                <td>
                  <input type="text" class="gpa-input" value="${escapeHtml(c.name)}"
                    placeholder="اسم المادة..." onchange="updateCourseField(${sIdx}, ${cIdx}, 'name', this.value)">
                </td>
                <td>
                  <input type="number" class="gpa-input narrow" min="0" max="12" step="0.5" value="${c.hours}"
                    onchange="updateCourseField(${sIdx}, ${cIdx}, 'hours', this.value)">
                </td>
                <td>
                  <input type="number" class="gpa-input narrow" min="0" max="100" step="0.5" value="${c.percent}"
                    placeholder="مثال 88" onchange="updateCoursePercent(${sIdx}, ${cIdx}, this.value)">
                </td>
                <td>
                  <select class="gpa-input" style="min-width:115px;" onchange="updateCourseGrade(${sIdx}, ${cIdx}, this.value)">
                    ${GRADE_SCALE.map(g => `<option value="${g.grade}" ${g.grade === c.grade ? 'selected' : ''}>${g.grade} (${g.points.toFixed(1)})</option>`).join('')}
                  </select>
                </td>
                <td><strong>${c.unitPoints.toFixed(1)}</strong></td>
                <td><span class="gpa-points-pill">${c.coursePoints.toFixed(2)}</span></td>
                <td>
                  <button class="btn btn-danger btn-xs" onclick="removeCourseFromSemester(${sIdx}, ${cIdx})">
                    <i class="fa-solid fa-xmark"></i>
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="semester-footer">
        <div class="semester-summary-stats">
          <span>إجمالي الساعات: <strong>${sem.totalHours}</strong></span>
          <span>إجمالي نقاط الفصل: <strong>${sem.totalPoints.toFixed(2)}</strong></span>
        </div>
        <div class="semester-gpa-pill">
          المعدل الفصلي (Semester GPA): ${sem.gpa.toFixed(2)}
        </div>
      </div>
    </div>
  `).join('');
}

function addSemesterBlock() {
  const count = APP_STATE.studentProfile.semesters.length + 1;
  const names = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
  const label = names[count - 1] ? `الفصل الدراسي ${names[count - 1]}` : `الفصل الدراسي ${count}`;
  APP_STATE.studentProfile.semesters.push({ id: 'sem_' + Date.now(), name: label, courses: [] });
  persistCurrentStateToCache();
  renderPortalPage();
}

function removeSemester(sIdx) {
  if (!confirm('هل تريد حذف هذا الفصل الدراسي من حاسبة الـ GPA؟')) return;
  APP_STATE.studentProfile.semesters.splice(sIdx, 1);
  persistCurrentStateToCache();
  renderPortalPage();
}

function updateSemesterName(sIdx, val) {
  APP_STATE.studentProfile.semesters[sIdx].name = val;
  persistCurrentStateToCache();
  renderCumulativeReport();
}

function addCourseToSemester(sIdx) {
  APP_STATE.studentProfile.semesters[sIdx].courses.push({
    name: '',
    hours: 3,
    percent: '',
    grade: 'A'
  });
  persistCurrentStateToCache();
  renderPortalPage();
}

function importMySubjectsIntoSemester(sIdx) {
  const subs = getVisibleSubjectsForUser(false);
  if (!subs.length) return showToast('لا توجد مواد مسجلة للاستيراد.', 'info');
  const sem = APP_STATE.studentProfile.semesters[sIdx];
  const existingNames = new Set((sem.courses || []).map(c => c.name));
  let added = 0;
  subs.forEach(s => {
    if (!existingNames.has(s.Name)) {
      sem.courses.push({ name: s.Name, hours: 3, percent: '', grade: 'A' });
      added++;
    }
  });
  persistCurrentStateToCache();
  renderPortalPage();
  showToast(added > 0 ? `تم استيراد ${added} مقرر بنجاح.` : 'جميع موادك مضافة بالفعل لهذا الفصل.', 'success');
}

function removeCourseFromSemester(sIdx, cIdx) {
  APP_STATE.studentProfile.semesters[sIdx].courses.splice(cIdx, 1);
  persistCurrentStateToCache();
  renderPortalPage();
}

function updateCourseField(sIdx, cIdx, field, val) {
  const c = APP_STATE.studentProfile.semesters[sIdx].courses[cIdx];
  if (!c) return;
  c[field] = field === 'hours' ? Math.max(0, Number(val) || 0) : val;
  persistCurrentStateToCache();
  renderPortalPage();
}

function updateCoursePercent(sIdx, cIdx, val) {
  const c = APP_STATE.studentProfile.semesters[sIdx].courses[cIdx];
  if (!c) return;
  if (val === '' || val === null) {
    c.percent = '';
  } else {
    const p = Math.max(0, Math.min(100, Number(val)));
    c.percent = p;
    c.grade = gradeInfoFromPercent(p).grade;
  }
  persistCurrentStateToCache();
  renderPortalPage();
}

function updateCourseGrade(sIdx, cIdx, gradeSym) {
  const c = APP_STATE.studentProfile.semesters[sIdx].courses[cIdx];
  if (!c) return;
  c.grade = gradeSym;
  c.percent = '';
  persistCurrentStateToCache();
  renderPortalPage();
}

async function saveTranscriptToCloud() {
  persistCurrentStateToCache();
  showLoader('جاري حفظ سجل التقديرات والتقرير التراكمي...');
  try {
    const res = await callApi('saveStudentProfile', {
      semesters: APP_STATE.studentProfile.semesters
    });
    hideLoader();
    showToast(res.success ? 'تم حفظ التقديرات والـ GPA التراكمي على حسابك بنجاح!' : res.message, res.success ? 'success' : 'error');
  } catch (err) {
    hideLoader();
    showToast('تعذر الحفظ على السيرفر: ' + err.message, 'error');
  }
}

/* --- التقرير التراكمي الشامل --- */
function renderCumulativeReport() {
  const box = document.getElementById('cumulativeReportSheet');
  if (!box || !APP_STATE.user) return;
  const summary = computeTranscriptSummary();
  const today = new Date().toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });

  const semBlocksHtml = summary.semesters.map(sem => {
    const rowsHtml = sem.rows.length
      ? sem.rows.map(r => `
          <tr>
            <td><strong>${escapeHtml(r.name || '—')}</strong></td>
            <td style="text-align:center;">${r.hours}</td>
            <td style="text-align:center;"><strong>${r.grade}</strong>${r.percent !== '' ? ` (${r.percent}%)` : ''}</td>
            <td style="text-align:center;">${r.unitPoints.toFixed(1)}</td>
            <td style="text-align:center;"><strong>${r.coursePoints.toFixed(2)}</strong></td>
          </tr>`).join('')
      : '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">لا توجد مقررات مسجلة في هذا الفصل.</td></tr>';

    return `
      <div class="transcript-semester-block">
        <div class="transcript-sem-title">
          <span><i class="fa-solid fa-bookmark"></i> سجل التقديرات — ${escapeHtml(sem.name)}</span>
          <span class="code-pill">المعدل الفصلي (Semester GPA) = ${sem.gpa.toFixed(2)}</span>
        </div>
        <div class="schedule-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>(1) المقرر — Course</th>
                <th style="text-align:center;">(2) الساعات المعتمدة</th>
                <th style="text-align:center;">(3) التقدير</th>
                <th style="text-align:center;">(4) نقطة التقدير المكافئة</th>
                <th style="text-align:center;">(5) نقاط التقدير (2×4)</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
              <tr style="background:var(--primary-soft);font-weight:800;">
                <td>الإجمالي (Total)</td>
                <td style="text-align:center;">${sem.totalHours}</td>
                <td></td>
                <td></td>
                <td style="text-align:center;">${sem.totalPoints.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="transcript-formula-box">
          متوسط نقاط التقدير الفصلي (Semester GPA) = مجموع نقاط الفصل (${sem.totalPoints.toFixed(2)}) ÷ مجموع ساعات الفصل (${sem.totalHours}) = <strong style="color:var(--primary);font-size:1rem;">${sem.gpa.toFixed(2)}</strong>
        </div>
      </div>`;
  }).join('');

  const pointsBreakdown = summary.semesters.map(s => s.totalPoints.toFixed(2)).join(' + ') || '0';
  const hoursBreakdown = summary.semesters.map(s => s.totalHours).join(' + ') || '0';

  box.innerHTML = `
    <div class="transcript-top">
      <div class="transcript-brand">
        <img src="logo.png" alt="شعار البرنامج">
        <div>
          <h3>التقرير الأكاديمي التراكمي (Cumulative Transcript)</h3>
          <p>برنامج هندسة الطاقة والنظم الكهربية — كلية الهندسة جامعة طنطا</p>
        </div>
      </div>
      <div class="transcript-meta">
        <div>اسم الطالب: <strong>${escapeHtml(APP_STATE.user.name)}</strong></div>
        <div>البريد: ${escapeHtml(APP_STATE.user.email)}</div>
        <div>تاريخ التقرير: ${today}</div>
      </div>
    </div>

    ${semBlocksHtml}

    <div class="transcript-formula-box">
      <div><strong>متوسط نقاط التقدير التراكمي (Cumulative GPA):</strong></div>
      <div style="margin-top:4px;">
        = (${pointsBreakdown}) ÷ (${hoursBreakdown})
        = (${summary.totalPoints.toFixed(2)}) ÷ (${summary.totalHours})
        = <strong style="color:var(--primary);font-size:1.1rem;">${summary.cgpa.toFixed(2)}</strong> (${summary.standing.text})
      </div>
    </div>

    <div class="transcript-final-summary">
      <div class="tfs-item">
        <span>المعدل التراكمي (Cumulative GPA)</span>
        <strong>${summary.cgpa.toFixed(2)} / 4.00</strong>
      </div>
      <div class="tfs-item">
        <span>التقدير العام المكافئ</span>
        <strong>${summary.standing.text}</strong>
      </div>
      <div class="tfs-item">
        <span>إجمالي الساعات المسجلة</span>
        <strong>${summary.totalHours} ساعة</strong>
      </div>
      <div class="tfs-item">
        <span>الساعات المجتازة (ناجح)</span>
        <strong>${summary.passedHours} ساعة</strong>
      </div>
      <div class="tfs-item">
        <span>مجموع نقاط الساعات المعتمدة</span>
        <strong>${summary.totalPoints.toFixed(2)}</strong>
      </div>
    </div>`;
}

function printCumulativeReport() {
  renderCumulativeReport();
  window.print();
}

/* ============================================================================
 * عرض المواعيد كجدول هادئ ومنظم
 * ============================================================================ */
function renderEventsTableHtml(eventsList, options = {}) {
  const hideSubjectCol = !!options.hideSubjectCol;
  if (!eventsList || eventsList.length === 0) {
    return `<div class="empty-state"><i class="fa-regular fa-calendar-check"></i><p>${options.emptyText || 'لا توجد مواعيد مسجلة حالياً.'}</p></div>`;
  }

  const now = Date.now();
  const rowsHtml = eventsList.map(ev => {
    const dt = ev._dt || parseEventDateTime(ev.Date, ev.Time);
    const hoursLeft = (dt.getTime() - now) / 3600000;
    const isUrgent = hoursLeft > 0 && hoursLeft <= 48;
    const isAssessment = ASSESSMENT_TYPES.includes(ev.Type);
    const isDone = APP_STATE.progressSet.has('Event:' + ev.ID);
    const sub = getSubjectObj(ev.SubjectID);
    const subName = sub ? sub.Name : 'مادة غير معروفة';
    const subCode = sub && sub.Code ? sub.Code : '';

    return `
      <tr class="${isUrgent && !isDone ? 'row-urgent' : ''} ${isDone ? 'row-done' : ''}">
        <td>
          <div class="cell-day">
            <strong>${escapeHtml(ev.DayName || '—')}</strong>
            <span>${escapeHtml(ev.Date)}</span>
            ${isUrgent && !isDone ? `<span class="badge-urgent">متبقي ${escapeHtml(formatRemainingArabic(dt.getTime() - now))}</span>` : ''}
          </div>
        </td>
        <td>
          <span class="time-pill"><i class="fa-regular fa-clock"></i> ${escapeHtml(formatArabicTime(ev.Time))}</span>
        </td>
        ${!hideSubjectCol ? `
        <td>
          <div class="cell-subject">
            <strong>${escapeHtml(subName)}</strong>
            ${subCode ? `<small>${escapeHtml(subCode)}</small>` : ''}
          </div>
        </td>` : ''}
        <td>
          <span class="badge ${getEventBadgeClass(ev.Type)}">${escapeHtml(ev.Type)}</span>
        </td>
        <td class="cell-scope">
          ${ev.ExamScope ? `<div class="scope-main">${escapeHtml(ev.ExamScope)}</div>` : '<span class="scope-empty">—</span>'}
          ${ev.Notes ? `<div class="scope-notes"><i class="fa-regular fa-note-sticky"></i> ${escapeHtml(ev.Notes)}</div>` : ''}
        </td>
        <td>
          <div class="event-row-actions">
            <button class="btn btn-outline btn-xs" onclick="openAlarmModal('${ev.ID}')" title="ضبط منبه أو تذكير">
              <i class="fa-regular fa-bell"></i> منبه
            </button>
            ${isAssessment ? `
            <button class="done-toggle-btn ${isDone ? 'is-done' : ''}" onclick="toggleEventDone('${ev.ID}', ${!isDone})" title="تحديد حالة الإنجاز">
              <i class="fa-solid ${isDone ? 'fa-circle-check' : 'fa-regular fa-circle'}"></i>
              <span>${isDone ? 'تم' : 'إنجاز؟'}</span>
            </button>` : ''}
          </div>
        </td>
      </tr>`;
  }).join('');

  return `
    <div class="schedule-table-wrap">
      <table class="schedule-table">
        <thead>
          <tr>
            <th>اليوم والتاريخ</th>
            <th>الوقت</th>
            ${!hideSubjectCol ? '<th>المادة</th>' : ''}
            <th>النوع</th>
            <th>الجزء المقرر / المطلوب</th>
            <th>المنبه والإنجاز</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;
}

async function toggleEventDone(eventId, isCompleted) {
  const key = 'Event:' + eventId;
  if (isCompleted) APP_STATE.progressSet.add(key);
  else APP_STATE.progressSet.delete(key);

  if (window.AndroidApp && typeof window.AndroidApp.markEventDone === 'function') {
    window.AndroidApp.markEventDone(eventId, isCompleted);
  }

  renderHomePage();
  renderSchedulePage();
  renderPortalMySchedule();
  if (APP_STATE.currentPage === 'subject-detail' && APP_STATE.selectedSubjectId) {
    renderSubjectDetail(APP_STATE.selectedSubjectId);
  }
  showToast(isCompleted ? 'تم تسجيل إنجاز هذا الموعد بنجاح.' : 'تمت إعادة الموعد لقائمة قيد التنفيذ.', isCompleted ? 'success' : 'info');

  try {
    await callApi('toggleProgress', { itemType: 'Event', itemId: eventId, isCompleted });
  } catch (err) {
    showToast('تعذر حفظ الحالة على السيرفر: ' + err.message, 'error');
  }
}

/* ============================================================================
 * الصفحة الرئيسية: قائمة واحدة بسيطة ومنظمة تجمع (أقرب موعد + العاجل + التقارير)
 * ============================================================================ */
function getSortedUpcomingEvents(respectSelection = true) {
  const now = Date.now();
  const source = respectSelection ? getVisibleEventsForUser(false) : APP_STATE.events;
  return source
    .map(ev => ({ ...ev, _dt: parseEventDateTime(ev.Date, ev.Time) }))
    .filter(ev => ev._dt.getTime() > now)
    .sort((a, b) => a._dt - b._dt);
}

function renderHomePage() {
  const now = Date.now();
  const selectedIds = getEffectiveSelectedSubjectIds();
  const mySubjects = getVisibleSubjectsForUser(false);
  const upcoming = getSortedUpcomingEvents(true);
  const nextAssessment = upcoming.find(ev => ASSESSMENT_TYPES.includes(ev.Type) && ev._dt.getTime() > now);

  startCountdown(nextAssessment || null);

  // إظهار دعوة هادئة لاختيار المواد إذا تخطّى الطالب النافذة الترحيبية
  const promptEl = document.getElementById('setupSubjectsPrompt');
  promptEl.classList.toggle('hidden', selectedIds.length > 0 || APP_STATE.subjects.length === 0);

  document.getElementById('statSubjectsLabel').textContent = selectedIds.length > 0 ? 'موادي المسجلة' : 'المواد الدراسية';
  document.getElementById('homeScheduleSubtitle').textContent = selectedIds.length > 0
    ? `يعرض مواعيد موادك المختارة فقط (${selectedIds.length} مواد) — يمكنك التعديل من صفحتي الدراسية`
    : 'مرتبة زمنياً من الأقرب للأبعد مع الجزء المقرر لكل حدث';

  // بناء القائمة الموحدة للعناصر العاجلة (< 48 ساعة) + متابعة التقارير (< 72 ساعة)
  const limit48h = now + (48 * 3600000);
  const limit72h = now + (72 * 3600000);
  const priorityItems = upcoming.filter(ev => {
    if (!ASSESSMENT_TYPES.includes(ev.Type)) return false;
    if (APP_STATE.progressSet.has('Event:' + ev.ID)) return false;
    const t = ev._dt.getTime();
    if (t <= now) return false;
    const isUrgent = t <= limit48h;
    const isPendingReport = ev.Type === 'تسليم تقرير' && t <= limit72h;
    return isUrgent || isPendingReport;
  });

  const priorityListEl = document.getElementById('homeFocusPriorityList');
  if (priorityItems.length === 0) {
    priorityListEl.innerHTML = `
      <div class="focus-quiet-empty">
        <i class="fa-solid fa-circle-check"></i>
        <span>لا توجد تنبيهات عاجلة خلال 48 ساعة أو تقارير معلقة حالياً — جدولك هادئ ومنظم.</span>
      </div>`;
  } else {
    priorityListEl.innerHTML = priorityItems.map(ev => {
      const remMs = ev._dt.getTime() - now;
      const isUrgent = remMs <= (48 * 3600000);
      const isReport = ev.Type === 'تسليم تقرير';
      const subName = getSubjectName(ev.SubjectID);
      const rowCls = isUrgent ? 'is-urgent' : 'is-report';
      const pillHtml = isUrgent
        ? `<span class="focus-pill urgent">عاجل • متبقي ${escapeHtml(formatRemainingArabic(remMs))}</span>`
        : `<span class="focus-pill report">تذكير تقرير • متبقي ${escapeHtml(formatRemainingArabic(remMs))}</span>`;
      const descLine = isReport
        ? `هل أنجزت التقرير المطلوب؟ موعد التسليم: ${escapeHtml(ev.DayName || '')} ${escapeHtml(ev.Date)} (${escapeHtml(formatArabicTime(ev.Time))})${ev.ExamScope ? ' — ' + escapeHtml(ev.ExamScope) : ''}`
        : `${escapeHtml(ev.DayName || '')} ${escapeHtml(ev.Date)} — الساعة ${escapeHtml(formatArabicTime(ev.Time))}${ev.ExamScope ? ' | المقرر: ' + escapeHtml(ev.ExamScope) : ''}`;

      return `
        <div class="focus-row ${rowCls}">
          <div class="focus-row-main">
            <div class="focus-row-top">
              <strong>${escapeHtml(ev.Type)} — ${escapeHtml(subName)}</strong>
              ${pillHtml}
            </div>
            <div class="focus-row-sub">${descLine}</div>
          </div>
          <div class="focus-row-actions">
            <button class="btn btn-success btn-xs" onclick="toggleEventDone('${ev.ID}', true)">
              <i class="fa-solid fa-check"></i> ${isReport ? 'أنجزته' : 'تم الاستعداد'}
            </button>
            <button class="btn btn-outline btn-xs" onclick="openAlarmModal('${ev.ID}')">
              <i class="fa-regular fa-bell"></i> منبه
            </button>
          </div>
        </div>`;
    }).join('');
  }

  document.getElementById('statSubjectsCount').textContent = mySubjects.length;
  document.getElementById('statUpcomingCount').textContent = upcoming.length;

  const mySubIdSet = new Set(mySubjects.map(s => s.ID));
  const myFiles = APP_STATE.files.filter(f => mySubIdSet.has(f.SubjectID));
  const myVideos = APP_STATE.videos.filter(v => mySubIdSet.has(v.SubjectID));
  const totalItems = myFiles.length + myVideos.length;
  let completed = 0;
  myFiles.forEach(f => { if (APP_STATE.progressSet.has('File:' + f.ID)) completed++; });
  myVideos.forEach(v => { if (APP_STATE.progressSet.has('Video:' + v.ID)) completed++; });
  document.getElementById('statOverallProgress').textContent = (totalItems > 0 ? Math.round((completed / totalItems) * 100) : 0) + '%';

  document.getElementById('homeUpcomingList').innerHTML = renderEventsTableHtml(upcoming.slice(0, 12), {
    emptyText: 'لا توجد مواعيد أو امتحانات قادمة حالياً.'
  });
}

function startCountdown(nextEvent) {
  if (APP_STATE.countdownInterval) clearInterval(APP_STATE.countdownInterval);
  const titleEl = document.getElementById('countdownTitle');
  const metaEl = document.getElementById('countdownMeta');
  const scopeEl = document.getElementById('countdownScope');
  const alarmBtn = document.getElementById('focusNextAlarmBtn');

  if (!nextEvent) {
    titleEl.textContent = 'لا توجد اختبارات أو تسليمات قادمة حالياً';
    metaEl.textContent = 'استغل الوقت في مراجعة المحاضرات وتحديث تقديراتك في صفحتي الدراسية.';
    scopeEl.classList.add('hidden');
    if (alarmBtn) alarmBtn.classList.add('hidden');
    ['cdDays', 'cdHours', 'cdMinutes', 'cdSeconds'].forEach(id => document.getElementById(id).textContent = '00');
    return;
  }

  titleEl.textContent = `${nextEvent.Type} — ${getSubjectName(nextEvent.SubjectID)}`;
  metaEl.textContent = `${nextEvent.DayName || ''} | ${nextEvent.Date} — الساعة ${formatArabicTime(nextEvent.Time)}`;
  if (nextEvent.ExamScope) {
    scopeEl.textContent = 'الجزء المقرر: ' + nextEvent.ExamScope;
    scopeEl.classList.remove('hidden');
  } else {
    scopeEl.classList.add('hidden');
  }
  if (alarmBtn) {
    alarmBtn.dataset.eventId = nextEvent.ID;
    alarmBtn.classList.remove('hidden');
  }

  const updateTick = () => {
    const diff = nextEvent._dt.getTime() - Date.now();
    if (diff <= 0) {
      ['cdDays', 'cdHours', 'cdMinutes', 'cdSeconds'].forEach(id => document.getElementById(id).textContent = '00');
      clearInterval(APP_STATE.countdownInterval);
      setTimeout(() => {
        if (APP_STATE.user) {
          renderHomePage();
          renderSchedulePage();
          renderPortalMySchedule();
        }
      }, 1200);
      return;
    }
    document.getElementById('cdDays').textContent = String(Math.floor(diff / 86400000)).padStart(2, '0');
    document.getElementById('cdHours').textContent = String(Math.floor((diff / 3600000) % 24)).padStart(2, '0');
    document.getElementById('cdMinutes').textContent = String(Math.floor((diff / 60000) % 60)).padStart(2, '0');
    document.getElementById('cdSeconds').textContent = String(Math.floor((diff / 1000) % 60)).padStart(2, '0');
  };

  updateTick();
  APP_STATE.countdownInterval = setInterval(updateTick, 1000);
}

function renderSchedulePage() {
  const subFilter = document.getElementById('filterEventSubject').value;
  const typeFilter = document.getElementById('filterEventType').value;
  const showPast = document.getElementById('filterShowPast').checked;
  const now = Date.now();

  const source = getVisibleEventsForUser(false);
  const filtered = source
    .map(ev => ({ ...ev, _dt: parseEventDateTime(ev.Date, ev.Time) }))
    .filter(ev => {
      if (subFilter !== 'ALL' && ev.SubjectID !== subFilter) return false;
      if (typeFilter !== 'ALL' && ev.Type !== typeFilter) return false;
      if (!showPast && ev._dt.getTime() <= now) return false;
      return true;
    })
    .sort((a, b) => a._dt - b._dt);

  document.getElementById('scheduleEventsList').innerHTML = renderEventsTableHtml(filtered, {
    emptyText: 'لا توجد مواعيد مطابقة للفلتر المحدد.'
  });
}

/* ============================================================================
 * صفحة البرامج الهندسية والمصادر الخارجية
 * ============================================================================ */
function switchHubTab(tabName) {
  document.querySelectorAll('.hub-tabs .inner-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.hubtab === tabName));
  document.querySelectorAll('.hubtab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('hubtab-' + tabName).classList.remove('hidden');
}

function renderHubPage() {
  const swBox = document.getElementById('hubtab-software');
  if (!APP_STATE.software.length) {
    swBox.innerHTML = '<div class="panel-card"><div class="empty-state"><i class="fa-solid fa-microchip"></i><p>لم يتم إضافة برامج هندسية بعد.</p></div></div>';
  } else {
    swBox.innerHTML = '<div class="hub-grid">' + APP_STATE.software.map(sw => {
      const guideYt = extractYoutubeId(sw.GuideUrl);
      return `
        <div class="hub-card software-card">
          <div>
            <div class="subject-card-head">
              <h3><i class="fa-solid fa-laptop-code" style="color:var(--purple)"></i> ${escapeHtml(sw.Name)}</h3>
              <span class="code-pill purple">${escapeHtml(sw.Category || 'برنامج هندسي')}</span>
            </div>
            ${sw.Version ? `<small style="color:var(--primary);font-weight:700;">الإصدار: ${escapeHtml(sw.Version)}</small>` : ''}
            <p>${escapeHtml(sw.Description || 'برنامج هندسي مخصص لطلاب هندسة الطاقة والنظم الكهربية.')}</p>
          </div>
          <div class="hub-card-actions">
            <a href="${escapeHtml(sw.DownloadUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">
              <i class="fa-solid fa-download"></i> تحميل البرنامج
            </a>
            ${sw.GuideUrl ? (
              guideYt
                ? `<button class="btn btn-outline btn-sm" onclick="openYoutubeModal('شرح تثبيت ${escapeJsArg(sw.Name)}', '${escapeJsArg(guideYt)}', '${escapeJsArg(sw.GuideUrl)}')"><i class="fa-brands fa-youtube" style="color:#b93838"></i> شرح التثبيت</button>`
                : `<a href="${escapeHtml(sw.GuideUrl)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm"><i class="fa-solid fa-circle-info"></i> شرح التثبيت</a>`
            ) : ''}
          </div>
        </div>`;
    }).join('') + '</div>';
  }

  const playlists = APP_STATE.resources.filter(r => r.ResourceType !== 'رابط PDF خارجي');
  const plBox = document.getElementById('hubtab-playlists');
  plBox.innerHTML = playlists.length
    ? '<div class="hub-grid">' + playlists.map(renderResourceCardHtml).join('') + '</div>'
    : '<div class="panel-card"><div class="empty-state"><i class="fa-brands fa-youtube"></i><p>لم يتم إضافة بلاي ليست أو روابط شرح خارجية بعد.</p></div></div>';

  const extPdfRes = APP_STATE.resources.filter(r => r.ResourceType === 'رابط PDF خارجي');
  const extPdfFiles = APP_STATE.files.filter(f => f.Category === 'روابط PDF خارجية' || (!f.DriveFileID && f.DriveUrl));
  const pdfBox = document.getElementById('hubtab-extpdfs');

  if (!extPdfRes.length && !extPdfFiles.length) {
    pdfBox.innerHTML = '<div class="panel-card"><div class="empty-state"><i class="fa-solid fa-file-export"></i><p>لم يتم إضافة روابط خارجية لملفات PDF بعد.</p></div></div>';
  } else {
    const cardsA = extPdfRes.map(renderResourceCardHtml).join('');
    const cardsB = extPdfFiles.map(f => `
      <div class="hub-card extpdf-card">
        <div>
          <div class="subject-card-head">
            <h3><i class="fa-solid fa-file-pdf" style="color:#b83b3b"></i> ${escapeHtml(f.Title)}</h3>
            <span class="code-pill amber">${escapeHtml(getSubjectName(f.SubjectID))}</span>
          </div>
          <p>${escapeHtml(f.Category)}</p>
        </div>
        <div class="hub-card-actions">
          <a href="${escapeHtml(f.DriveUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">
            <i class="fa-solid fa-up-right-from-square"></i> فتح / تحميل الملف
          </a>
        </div>
      </div>`).join('');
    pdfBox.innerHTML = `<div class="hub-grid">${cardsA}${cardsB}</div>`;
  }
}

function renderResourceCardHtml(r) {
  const isPdf = r.ResourceType === 'رابط PDF خارجي';
  const listId = extractYoutubePlaylistId(r.Url);
  const ytId = extractYoutubeId(r.Url);
  const subName = getSubjectName(r.SubjectID);
  const cardCls = isPdf ? 'extpdf-card' : 'playlist-card';
  const pillCls = isPdf ? 'amber' : 'red';
  const icon = isPdf ? 'fa-solid fa-file-pdf' : (listId || ytId ? 'fa-brands fa-youtube' : 'fa-solid fa-globe');

  return `
    <div class="hub-card ${cardCls}">
      <div>
        <div class="subject-card-head">
          <h3><i class="${icon}" style="color:${isPdf ? '#a86c1b' : '#b93838'}"></i> ${escapeHtml(r.Title)}</h3>
          <span class="code-pill ${pillCls}">${escapeHtml(subName)}</span>
        </div>
        <small style="color:var(--text-muted);font-weight:700;">${escapeHtml(r.ResourceType)}</small>
        ${r.Description ? `<p>${escapeHtml(r.Description)}</p>` : ''}
      </div>
      <div class="hub-card-actions">
        ${listId ? `<button class="btn btn-yt btn-sm" onclick="openYoutubePlaylistModal('${escapeJsArg(r.Title)}', '${escapeJsArg(listId)}', '${escapeJsArg(r.Url)}')"><i class="fa-solid fa-play"></i> تشغيل البلاي ليست هنا</button>` : ''}
        ${!listId && ytId ? `<button class="btn btn-yt btn-sm" onclick="openYoutubeModal('${escapeJsArg(r.Title)}', '${escapeJsArg(ytId)}', '${escapeJsArg(r.Url)}')"><i class="fa-solid fa-play"></i> تشغيل هنا</button>` : ''}
        <a href="${escapeHtml(r.Url)}" target="_blank" rel="noopener" class="btn ${isPdf ? 'btn-primary' : 'btn-outline'} btn-sm">
          <i class="fa-solid fa-up-right-from-square"></i> ${isPdf ? 'فتح رابط PDF' : 'فتح الرابط'}
        </a>
      </div>
    </div>`;
}

/* ============================================================================
 * المواد الدراسية وتتبع المذاكرة
 * ============================================================================ */
function calcSubjectProgress(subjectId) {
  const subFiles = APP_STATE.files.filter(f => f.SubjectID === subjectId);
  const subVideos = APP_STATE.videos.filter(v => v.SubjectID === subjectId);
  const subRes = APP_STATE.resources.filter(r => r.SubjectID === subjectId);
  const total = subFiles.length + subVideos.length;
  let done = 0;
  subFiles.forEach(f => { if (APP_STATE.progressSet.has('File:' + f.ID)) done++; });
  subVideos.forEach(v => { if (APP_STATE.progressSet.has('Video:' + v.ID)) done++; });
  return { total, done, filesCount: subFiles.length, videosCount: subVideos.length, resCount: subRes.length, pct: total ? Math.round((done / total) * 100) : 0 };
}

function renderSubjectsPage() {
  const grid = document.getElementById('subjectsGrid');
  const visibleSubs = getVisibleSubjectsForUser(false);
  if (!visibleSubs.length) {
    grid.innerHTML = '<div class="empty-state full-width"><i class="fa-solid fa-book-open"></i><p>لا توجد مواد دراسية مضافة أو مختارة بعد.</p></div>';
    return;
  }

  grid.innerHTML = visibleSubs.map(sub => {
    const p = calcSubjectProgress(sub.ID);
    return `
      <div class="subject-card" onclick="openSubjectDetail('${sub.ID}')">
        <div>
          <div class="subject-card-head">
            <h3>${escapeHtml(sub.Name)}</h3>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              ${getSubjectUnreadChatCount(sub.ID) > 0 ? `<span class="subject-chat-unread-pill"><i class="fa-solid fa-comments"></i> ${getSubjectUnreadChatCount(sub.ID)}</span>` : ''}
              ${sub.Code ? `<span class="code-pill">${escapeHtml(sub.Code)}</span>` : ''}
            </div>
          </div>
          <p>${escapeHtml(sub.Description || 'اضغط لاستعراض المحاضرات والفيديوهات والبلاي ليست وجدول المادة')}</p>
        </div>
        <div>
          <div class="subject-counts">
            <span><i class="fa-solid fa-file-pdf" style="color:#b83b3b"></i> ${p.filesCount} ملف</span>
            <span><i class="fa-solid fa-circle-play" style="color:var(--primary)"></i> ${p.videosCount} فيديو</span>
            <span><i class="fa-brands fa-youtube" style="color:#b93838"></i> ${p.resCount} مصدر</span>
          </div>
          <div class="progress-wrapper" style="margin-top:10px;">
            <div class="progress-meta"><span>إنجاز المذاكرة</span><strong>${p.pct}% (${p.done}/${p.total})</strong></div>
            <div class="progress-track"><div class="progress-fill" style="width:${p.pct}%"></div></div>
          </div>
        </div>
      </div>`;
  }).join('');
}

function openSubjectDetail(subjectId) {
  APP_STATE.selectedSubjectId = subjectId;
  renderSubjectDetail(subjectId);
  switchSubjectTab('chat');
  navigateTo('subject-detail');
}

function renderSubjectDetail(subjectId) {
  const sub = APP_STATE.subjects.find(s => s.ID === subjectId);
  if (!sub) return;

  const p = calcSubjectProgress(subjectId);
  const canCourses = canUserViewCourses();
  document.getElementById('detailSubjectName').textContent = sub.Name;
  document.getElementById('detailSubjectCode').textContent = sub.Code || 'مادة دراسية';
  document.getElementById('detailSubjectDesc').textContent = sub.Description || '';
  document.getElementById('detailProgressText').textContent = `${p.pct}% (${p.done} من ${p.total})`;
  document.getElementById('detailProgressFill').style.width = p.pct + '%';

  renderSubjectChatTab(subjectId);
  const allowedFileCats = canCourses ? FILE_CATEGORIES : FILE_CATEGORIES.filter(c => c !== 'كورسات');
  const subFiles = APP_STATE.files.filter(f => f.SubjectID === subjectId);
  const pdfHtml = allowedFileCats.map(cat => {
    const items = subFiles.filter(f => f.Category === cat);
    if (!items.length) return '';
    return `
      <div class="category-block">
        <div class="category-title"><span><i class="fa-solid fa-folder-open"></i> ${cat}</span><small>${items.length} ملف</small></div>
        ${items.map(f => {
          const checked = APP_STATE.progressSet.has('File:' + f.ID);
          const dlUrl = f.DriveFileID ? `https://drive.google.com/uc?export=download&id=${f.DriveFileID}` : f.DriveUrl;
          return `
            <div class="resource-item ${checked ? 'completed' : ''}">
              <label class="resource-left">
                <input type="checkbox" class="resource-checkbox" ${checked ? 'checked' : ''} onchange="toggleItemProgress('File', '${f.ID}', this.checked)">
                <span class="resource-title">
                  <i class="fa-solid fa-file-pdf" style="color:#b83b3b"></i> ${escapeHtml(f.Title)}
                  ${isOfflineItemSaved('File', f.ID) ? `<span class="offline-saved-pill"><i class="fa-solid fa-circle-check"></i> محفوظ أوفلاين</span>` : ''}
                </span>
              </label>
              <div class="resource-actions">
                ${isOfflineItemSaved('File', f.ID)
                  ? `<button class="btn btn-success btn-sm" onclick="openOfflineMediaItem('File', '${f.ID}')">
                       <i class="fa-solid fa-book-open"></i> فتح أوفلاين
                     </button>
                     <button class="btn btn-outline btn-sm" onclick="removeOfflineMediaItem('File', '${f.ID}')" title="حذف النسخة المحفوظة من الجهاز">
                       <i class="fa-regular fa-trash-can"></i>
                     </button>`
                  : `<button class="btn btn-outline btn-sm" onclick="savePdfForOffline('${f.ID}')">
                       <i class="fa-solid fa-cloud-arrow-down"></i> حفظ أوفلاين
                     </button>
                     <button class="btn btn-outline btn-sm" onclick="openPdfPreview('${escapeJsArg(f.Title)}', '${escapeJsArg(f.DriveFileID)}', '${escapeJsArg(f.DriveUrl)}', '${f.ID}')">
                       <i class="fa-regular fa-eye"></i> معاينة
                     </button>`
                }
                <button class="btn btn-primary btn-sm" onclick="downloadStudyFile('${escapeJsArg(dlUrl)}', '${escapeJsArg(sub.Name)}', '${escapeJsArg(cat)}', '${escapeJsArg(f.Title)}')">
                  <i class="fa-solid fa-download"></i> تحميل
                </button>
              </div>
              ${renderInlineDownloadBarHtml('File:' + f.ID)}
            </div>`;
        }).join('')}
      </div>`;
  }).join('');
  document.getElementById('subtab-pdfs').innerHTML = pdfHtml || '<div class="panel-card"><div class="empty-state"><i class="fa-regular fa-file-pdf"></i><p>لا توجد ملفات PDF مرفوعة لهذه المادة بعد.</p></div></div>';

  const allowedVidCats = canCourses ? VIDEO_CATEGORIES : VIDEO_CATEGORIES.filter(c => c !== 'كورسات');
  const subVideos = APP_STATE.videos.filter(v => v.SubjectID === subjectId);
  const vidHtml = allowedVidCats.map(cat => {
    const items = subVideos.filter(v => v.Category === cat);
    if (!items.length) return '';
    return `
      <div class="category-block">
        <div class="category-title"><span><i class="fa-solid fa-clapperboard"></i> ${cat}</span><small>${items.length} فيديو</small></div>
        ${items.map(v => {
          const checked = APP_STATE.progressSet.has('Video:' + v.ID);
          const ytId = extractYoutubeId(v.VideoUrl);
          const listId = extractYoutubePlaylistId(v.VideoUrl);
          return `
            <div class="resource-item ${checked ? 'completed' : ''}">
              <label class="resource-left">
                <input type="checkbox" class="resource-checkbox" ${checked ? 'checked' : ''} onchange="toggleItemProgress('Video', '${v.ID}', this.checked)">
                <span class="resource-title">
                  <i class="fa-solid fa-circle-play" style="color:var(--primary)"></i> ${escapeHtml(v.Title)}
                  ${isOfflineItemSaved('Video', v.ID)
                    ? `<span class="offline-saved-pill"><i class="fa-solid fa-circle-check"></i> محفوظ أوفلاين</span>`
                    : (!getVideoOfflineSourceUrl(v) && (ytId || listId) ? `<span class="offline-yt-hint"><i class="fa-brands fa-youtube"></i> يوتيوب (أونلاين)</span>` : '')
                  }
                </span>
              </label>
              <div class="resource-actions">
                ${isOfflineItemSaved('Video', v.ID)
                  ? `<button class="btn btn-success btn-sm" onclick="openOfflineMediaItem('Video', '${v.ID}')">
                       <i class="fa-solid fa-play"></i> تشغيل أوفلاين
                     </button>
                     <button class="btn btn-outline btn-sm" onclick="removeOfflineMediaItem('Video', '${v.ID}')" title="حذف النسخة المحفوظة من الجهاز">
                       <i class="fa-regular fa-trash-can"></i>
                     </button>`
                  : (getVideoOfflineSourceUrl(v)
                    ? `<button class="btn btn-outline btn-sm" onclick="saveVideoForOffline('${v.ID}')">
                         <i class="fa-solid fa-cloud-arrow-down"></i> حفظ أوفلاين
                       </button>`
                    : '')
                }
                ${listId ? `<button class="btn btn-yt btn-sm" onclick="openYoutubePlaylistModal('${escapeJsArg(v.Title)}', '${escapeJsArg(listId)}', '${escapeJsArg(v.VideoUrl)}')"><i class="fa-solid fa-play"></i> تشغيل البلاي ليست</button>` : ''}
                ${!listId && ytId ? `<button class="btn btn-primary btn-sm" onclick="openYoutubeModal('${escapeJsArg(v.Title)}', '${escapeJsArg(ytId)}', '${escapeJsArg(v.VideoUrl)}')"><i class="fa-solid fa-play"></i> تشغيل هنا</button>` : ''}
                ${!listId && !ytId && getVideoOfflineSourceUrl(v) && !isOfflineItemSaved('Video', v.ID) ? `<button class="btn btn-primary btn-sm" onclick="openDirectVideoStream('${escapeJsArg(v.Title)}', '${escapeJsArg(getVideoOfflineSourceUrl(v))}')"><i class="fa-solid fa-play"></i> تشغيل</button>` : ''}
                <a href="${escapeHtml(v.VideoUrl)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">
                  <i class="fa-solid fa-up-right-from-square"></i> فتح الرابط
                </a>
              </div>
              ${renderInlineDownloadBarHtml('Video:' + v.ID)}
            </div>`;
        }).join('')}
      </div>`;
  }).join('');
  document.getElementById('subtab-videos').innerHTML = vidHtml || '<div class="panel-card"><div class="empty-state"><i class="fa-solid fa-video-slash"></i><p>لا توجد فيديوهات مضافة لهذه المادة بعد.</p></div></div>';

  const subResources = APP_STATE.resources.filter(r => r.SubjectID === subjectId);
  document.getElementById('subtab-resources').innerHTML = subResources.length
    ? `<div class="hub-grid">${subResources.map(renderResourceCardHtml).join('')}</div>`
    : '<div class="panel-card"><div class="empty-state"><i class="fa-brands fa-youtube"></i><p>لا توجد قوائم تشغيل (بلاي ليست) أو روابط خارجية مضافة لهذه المادة بعد.</p></div></div>';

  const subEvents = APP_STATE.events
    .filter(ev => ev.SubjectID === subjectId)
    .map(ev => ({ ...ev, _dt: parseEventDateTime(ev.Date, ev.Time) }))
    .sort((a, b) => a._dt - b._dt);
  document.getElementById('subtab-events').innerHTML = `<div class="panel-card">${renderEventsTableHtml(subEvents, {
    hideSubjectCol: true,
    emptyText: 'لا توجد مواعيد مسجلة لهذه المادة.'
  })}</div>`;
}

function switchSubjectTab(tabName) {
  document.querySelectorAll('#page-subject-detail .inner-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.subtab === tabName));
  document.querySelectorAll('.subtab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('subtab-' + tabName).classList.remove('hidden');
  if (tabName === 'chat' && APP_STATE.selectedSubjectId) {
    onSubjectChatTabVisible(APP_STATE.selectedSubjectId);
  }
}

async function toggleItemProgress(itemType, itemId, isCompleted) {
  const key = itemType + ':' + itemId;
  if (isCompleted) APP_STATE.progressSet.add(key);
  else APP_STATE.progressSet.delete(key);

  renderSubjectDetail(APP_STATE.selectedSubjectId);
  renderSubjectsPage();
  renderHomePage();

  try {
    await callApi('toggleProgress', { itemType, itemId, isCompleted });
  } catch (err) {
    showToast('تعذر حفظ حالة المذاكرة: ' + err.message, 'error');
  }
}

/* ============================================================================
 * معاينة PDF وتشغيل YouTube / Playlist
 * ============================================================================ */
function extractYoutubeId(url) {
  if (!url) return '';
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : '';
}

function extractYoutubePlaylistId(url) {
  if (!url) return '';
  const m = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

function openPdfPreview(title, driveFileId, driveUrl, fileId = '') {
  if (fileId && isOfflineItemSaved('File', fileId)) {
    return openOfflineMediaItem('File', fileId);
  }
  if (!navigator.onLine) {
    return showToast('أنت غير متصل بالإنترنت. افتح الملفات المحفوظة من "مكتبتي أوفلاين".', 'error');
  }
  const previewUrl = driveFileId ? `https://drive.google.com/file/d/${driveFileId}/preview` : driveUrl;
  document.getElementById('mediaModalTitle').textContent = title;
  const extLink = document.getElementById('mediaExternalLink');
  extLink.href = driveUrl || previewUrl;
  extLink.classList.remove('hidden');
  document.getElementById('mediaModalBody').innerHTML = `<iframe src="${previewUrl}" allow="autoplay"></iframe>`;
  document.getElementById('mediaModal').classList.remove('hidden');
}

function openYoutubeModal(title, ytId, originalUrl) {
  document.getElementById('mediaModalTitle').textContent = title;
  document.getElementById('mediaExternalLink').href = originalUrl;
  document.getElementById('mediaModalBody').innerHTML = `<iframe src="https://www.youtube.com/embed/${ytId}?autoplay=1" allowfullscreen allow="autoplay; encrypted-media"></iframe>`;
  document.getElementById('mediaModal').classList.remove('hidden');
}

function openYoutubePlaylistModal(title, listId, originalUrl) {
  document.getElementById('mediaModalTitle').textContent = title;
  document.getElementById('mediaExternalLink').href = originalUrl;
  document.getElementById('mediaModalBody').innerHTML = `<iframe src="https://www.youtube.com/embed/videoseries?list=${listId}" allowfullscreen allow="autoplay; encrypted-media"></iframe>`;
  document.getElementById('mediaModal').classList.remove('hidden');
}

function closeMediaModal() {
  document.getElementById('mediaModal').classList.add('hidden');
  document.getElementById('mediaModalBody').innerHTML = '';
  if (APP_STATE.activeMediaObjectUrl) {
    try { URL.revokeObjectURL(APP_STATE.activeMediaObjectUrl); } catch (e) {}
    APP_STATE.activeMediaObjectUrl = null;
  }
  APP_STATE.offlinePdfDoc = null;
}

/* ============================================================================
 * لوحة تحكم الأدمن
 * ============================================================================ */
function switchAdminTab(tabName) {
  if (!isUserSuperAdmin() && ['subjects', 'software', 'users', 'appupdate', 'chatsettings', 'offlinesettings'].includes(tabName)) return;
  document.querySelectorAll('.admin-tabs .inner-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.admintab === tabName));
  document.querySelectorAll('.admintab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('admintab-' + tabName).classList.remove('hidden');
}

function populateFilterSubjectDropdown() {
  const visibleSubs = getVisibleSubjectsForUser(false);
  const optionsHtml = visibleSubs.map(s =>
    `<option value="${s.ID}">${escapeHtml(s.Name)}${s.Code ? ' (' + escapeHtml(s.Code) + ')' : ''}</option>`
  ).join('');
  const filterSelect = document.getElementById('filterEventSubject');
  const prev = filterSelect.value || 'ALL';
  filterSelect.innerHTML = '<option value="ALL">جميع المواد</option>' + optionsHtml;
  filterSelect.value = visibleSubs.some(s => s.ID === prev) ? prev : 'ALL';
}

function populateSubjectDropdowns() {
  populateFilterSubjectDropdown();

  const manageableSubs = getManageableSubjects();
  const adminOptionsHtml = manageableSubs.map(s =>
    `<option value="${s.ID}">${escapeHtml(s.Name)}${s.Code ? ' (' + escapeHtml(s.Code) + ')' : ''}</option>`
  ).join('');

  ['evtSubjectId', 'fileSubjectId', 'vidSubjectId'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = adminOptionsHtml || '<option value="">لا توجد مواد مخصصة لك</option>';
  });

  const resSub = document.getElementById('resSubjectId');
  if (resSub) {
    resSub.innerHTML = (isUserSuperAdmin() ? '<option value="GENERAL">عام لكل المواد</option>' : '') + adminOptionsHtml;
  }
}

function autoFillArabicDay() {
  const val = document.getElementById('evtDate').value;
  if (!val) return;
  const p = val.split('-');
  const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  document.getElementById('evtDayName').value = days[new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay()];
}

function renderAdminTables() {
  const isSuper = isUserSuperAdmin();

  if (isSuper) {
    document.getElementById('adminSubjectsTbody').innerHTML = APP_STATE.subjects.map(s => `
      <tr>
        <td><strong>${escapeHtml(s.Name)}</strong></td>
        <td>${escapeHtml(s.Code)}</td>
        <td>${escapeHtml(s.Description)}</td>
        <td class="table-actions">
          <button class="btn btn-outline btn-sm" onclick="editSubject('${s.ID}')">تعديل</button>
          <button class="btn btn-danger btn-sm" onclick="deleteSubject('${s.ID}')">حذف</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="4" style="text-align:center">لا توجد مواد بعد.</td></tr>';
  }

  const managedEvents = APP_STATE.events.filter(e => canManageSubject(e.SubjectID));
  document.getElementById('adminEventsTbody').innerHTML = managedEvents.map(e => `
    <tr>
      <td><strong>${escapeHtml(getSubjectName(e.SubjectID))}</strong></td>
      <td><span class="badge ${getEventBadgeClass(e.Type)}">${escapeHtml(e.Type)}</span></td>
      <td>${escapeHtml(e.DayName)} ${escapeHtml(e.Date)} — ${escapeHtml(formatArabicTime(e.Time))}</td>
      <td>${escapeHtml(e.ExamScope)}</td>
      <td class="table-actions">
        <button class="btn btn-outline btn-sm" onclick="editEvent('${e.ID}')">تعديل</button>
        <button class="btn btn-danger btn-sm" onclick="deleteEvent('${e.ID}')">حذف</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد مواعيد لموادك بعد.</td></tr>';

  const managedFiles = APP_STATE.files.filter(f => canManageSubject(f.SubjectID));
  document.getElementById('adminFilesTbody').innerHTML = managedFiles.map(f => `
    <tr>
      <td><strong>${escapeHtml(f.Title)}</strong></td>
      <td>${escapeHtml(getSubjectName(f.SubjectID))}</td>
      <td>${escapeHtml(f.Category)}</td>
      <td>${escapeHtml(f.UploadedAt)}</td>
      <td class="table-actions">
        <a href="${escapeHtml(f.DriveUrl)}" target="_blank" class="btn btn-outline btn-sm">فتح</a>
        <button class="btn btn-danger btn-sm" onclick="deleteFile('${f.ID}')">حذف</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد ملفات لموادك بعد.</td></tr>';

  const managedVideos = APP_STATE.videos.filter(v => canManageSubject(v.SubjectID));
  document.getElementById('adminVideosTbody').innerHTML = managedVideos.map(v => `
    <tr>
      <td><strong>${escapeHtml(v.Title)}</strong></td>
      <td>${escapeHtml(getSubjectName(v.SubjectID))}</td>
      <td>${escapeHtml(v.Category)}</td>
      <td><a href="${escapeHtml(v.VideoUrl)}" target="_blank">رابط الفيديو</a></td>
      <td class="table-actions">
        <button class="btn btn-outline btn-sm" onclick="editVideo('${v.ID}')">تعديل</button>
        <button class="btn btn-danger btn-sm" onclick="deleteVideo('${v.ID}')">حذف</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد فيديوهات لموادك بعد.</td></tr>';

  const managedResources = APP_STATE.resources.filter(r => (r.SubjectID === 'GENERAL' && isSuper) || canManageSubject(r.SubjectID));
  document.getElementById('adminResourcesTbody').innerHTML = managedResources.map(r => `
    <tr>
      <td><strong>${escapeHtml(r.Title)}</strong></td>
      <td>${escapeHtml(r.ResourceType)}</td>
      <td>${escapeHtml(getSubjectName(r.SubjectID))}</td>
      <td><a href="${escapeHtml(r.Url)}" target="_blank">فتح الرابط</a></td>
      <td class="table-actions">
        <button class="btn btn-outline btn-sm" onclick="editResource('${r.ID}')">تعديل</button>
        <button class="btn btn-danger btn-sm" onclick="deleteResource('${r.ID}')">حذف</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد روابط خارجية بعد.</td></tr>';

  if (isSuper) {
    renderAdminAppUpdateSection();
    renderAdminFirebaseSection();
    renderAdminDriveApiSection();
    document.getElementById('adminSoftwareTbody').innerHTML = APP_STATE.software.map(sw => `
      <tr>
        <td><strong>${escapeHtml(sw.Name)}</strong></td>
        <td>${escapeHtml(sw.Category)}</td>
        <td>${escapeHtml(sw.Version || '—')}</td>
        <td><a href="${escapeHtml(sw.DownloadUrl)}" target="_blank">رابط التحميل</a></td>
        <td class="table-actions">
          <button class="btn btn-outline btn-sm" onclick="editSoftware('${sw.ID}')">تعديل</button>
          <button class="btn btn-danger btn-sm" onclick="deleteSoftware('${sw.ID}')">حذف</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد برامج هندسية بعد.</td></tr>';

    // سجل الإشعارات المرسلة المحفوظة في لوحة الإدارة
    const notifCountPill = document.getElementById('adminNotifCountPill');
    if (notifCountPill) notifCountPill.textContent = `${APP_STATE.notifications.length} إشعار`;
    const notifTbody = document.getElementById('adminNotificationsTbody');
    if (notifTbody) {
      const nowMs = Date.now();
      notifTbody.innerHTML = APP_STATE.notifications.map(n => {
        const expMs = Number(n.ExpiresAtMs || 0);
        let expBadge = '<span class="code-pill">دائم</span>';
        if (expMs > 0) {
          expBadge = expMs <= nowMs
            ? `<span class="code-pill red">منتهي ومخفي (${escapeHtml(n.ExpiresAt || '')})</span>`
            : `<span class="code-pill green">سارٍ حتى ${escapeHtml(n.ExpiresAt || '')}</span>`;
        }
        return `
        <tr style="${expMs > 0 && expMs <= nowMs ? 'opacity:0.58;' : ''}">
          <td><strong>${escapeHtml(n.Title)}</strong></td>
          <td>${escapeHtml(n.Body)}</td>
          <td style="white-space:nowrap;font-size:0.78rem;color:var(--text-muted);">${escapeHtml(n.CreatedAt || '')}</td>
          <td style="white-space:nowrap;">${expBadge}</td>
          <td>
            <button class="btn btn-danger btn-xs" onclick="deleteNotification('${n.ID}')">حذف</button>
          </td>
        </tr>`;
      }).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">لا توجد إشعارات محفوظة بعد.</td></tr>';
    }

    const statusLabels = { Active: 'مُفعّل', Pending: 'قيد المراجعة', Disabled: 'موقوف' };
    const sortedUsers = [...APP_STATE.users].sort((a, b) => (a.Status === 'Pending' ? -1 : b.Status === 'Pending' ? 1 : 0));

    document.getElementById('adminUsersTbody').innerHTML = sortedUsers.map(u => {
      const isMe = u.ID === APP_STATE.user.id;
      let roleBlock = '<span class="code-pill">طالب</span>';
      if (u.IsSuperAdmin) {
        roleBlock = '<span class="code-pill purple">مسؤول كامل (كل المواد)</span>';
      } else if (u.Role === 'Admin') {
        const subTags = (u.AdminSubjects || []).map(sid => `<span class="perm-sub-tag">${escapeHtml(getSubjectName(sid))}</span>`).join('');
        roleBlock = `<span class="code-pill amber">أدمن مواد محددة</span><div class="perm-sub-tags">${subTags}</div>`;
      }

      const coursesPill = u.CanViewCourses
        ? '<span class="code-pill green"><i class="fa-solid fa-check"></i> مفعّلة</span>'
        : '<span class="code-pill red"><i class="fa-solid fa-eye-slash"></i> مخفية</span>';

      return `
        <tr>
          <td>
            <strong>${escapeHtml(u.Name)}</strong>${isMe ? ' (أنت)' : ''}<br>
            <small style="color:var(--text-muted);">${escapeHtml(u.Email)}</small>
          </td>
          <td>${roleBlock}</td>
          <td>${coursesPill}</td>
          <td><span class="status-pill status-${u.Status}">${statusLabels[u.Status] || u.Status}</span></td>
          <td class="table-actions">
            ${u.Status !== 'Active' ? `<button class="btn btn-success btn-xs" onclick="updateUserAction('${u.ID}', 'approve')">تفعيل</button>` : ''}
            ${!isMe ? `<button class="btn btn-primary btn-xs" onclick="openPermissionsModal('${u.ID}')"><i class="fa-solid fa-user-shield"></i> صلاحيات والمواد</button>` : ''}
            ${!isMe && !u.IsSuperAdmin ? `<button class="btn btn-outline btn-xs" onclick="updateUserAction('${u.ID}', 'toggleCourses')">${u.CanViewCourses ? 'إخفاء الكورسات' : 'تفعيل الكورسات'}</button>` : ''}
            ${!isMe && u.Status === 'Active' ? `<button class="btn btn-warning btn-xs" onclick="updateUserAction('${u.ID}', 'disable')">إيقاف</button>` : ''}
            ${!isMe ? `<button class="btn btn-danger btn-xs" onclick="updateUserAction('${u.ID}', 'delete')">حذف</button>` : ''}
          </td>
        </tr>`;
    }).join('');
  }
}

/* --- نافذة الصلاحيات الدقيقة --- */
function openPermissionsModal(userId) {
  const u = APP_STATE.users.find(x => x.ID === userId);
  if (!u) return;

  document.getElementById('permUserId').value = u.ID;
  document.getElementById('permUserHeader').innerHTML =
    `<strong>${escapeHtml(u.Name)}</strong><div style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(u.Email)}</div>`;

  let mode = 'student';
  if (u.IsSuperAdmin) mode = 'super_admin';
  else if (u.Role === 'Admin') mode = 'subject_admin';

  document.querySelectorAll('input[name="permRoleMode"]').forEach(r => { r.checked = (r.value === mode); });
  document.getElementById('permCanViewCourses').checked = !!u.CanViewCourses;

  const assignedSet = new Set(u.AdminSubjects || []);
  document.getElementById('permSubjectsChecklist').innerHTML = APP_STATE.subjects.map(s => `
    <label class="perm-sub-check">
      <input type="checkbox" class="perm-sub-cb" value="${s.ID}" ${assignedSet.has(s.ID) ? 'checked' : ''}>
      <span>${escapeHtml(s.Name)}</span>
    </label>`).join('') || '<p style="color:var(--text-muted);">أضف مواد أولاً.</p>';

  onPermRoleModeChange();
  document.getElementById('permissionsModal').classList.remove('hidden');
}

function closePermissionsModal() {
  document.getElementById('permissionsModal').classList.add('hidden');
}

function onPermRoleModeChange() {
  const mode = document.querySelector('input[name="permRoleMode"]:checked')?.value || 'student';
  document.getElementById('permSubjectsBox').classList.toggle('hidden', mode !== 'subject_admin');
  if (mode === 'super_admin') {
    document.getElementById('permCanViewCourses').checked = true;
  }
}

async function handleSaveUserPermissions(e) {
  e.preventDefault();
  const userId = document.getElementById('permUserId').value;
  const mode = document.querySelector('input[name="permRoleMode"]:checked')?.value || 'student';
  const adminSubjects = Array.from(document.querySelectorAll('.perm-sub-cb:checked')).map(cb => cb.value);
  const canViewCourses = document.getElementById('permCanViewCourses').checked;

  if (mode === 'subject_admin' && adminSubjects.length === 0) {
    return showToast('يرجى تحديد مادة واحدة على الأقل لهذا الأدمن.', 'error');
  }

  showLoader('جاري حفظ صلاحيات المستخدم...');
  try {
    const res = await callApi('updateUser', {
      userId,
      userAction: 'setPermissions',
      role: mode === 'student' ? 'Student' : 'Admin',
      allSubjects: mode === 'super_admin',
      adminSubjects,
      canViewCourses
    });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      closePermissionsModal();
      loadAppData(false);
    }
  } catch (err) {
    hideLoader();
    showToast(err.message, 'error');
  }
}

/* --- بقية عمليات الأدمن --- */
async function handleSaveSubject(e) {
  e.preventDefault();
  showLoader('جاري حفظ المادة...');
  try {
    const res = await callApi('saveSubject', {
      id: document.getElementById('subEditId').value,
      name: document.getElementById('subName').value,
      code: document.getElementById('subCode').value,
      description: document.getElementById('subDesc').value
    });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) { resetSubjectForm(); loadAppData(false); }
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

function editSubject(id) {
  const s = APP_STATE.subjects.find(x => x.ID === id);
  if (!s) return;
  document.getElementById('subEditId').value = s.ID;
  document.getElementById('subName').value = s.Name;
  document.getElementById('subCode').value = s.Code;
  document.getElementById('subDesc').value = s.Description;
  document.getElementById('subjectFormTitle').innerHTML = '<i class="fa-solid fa-pen"></i> تعديل المادة: ' + escapeHtml(s.Name);
  document.getElementById('cancelSubEditBtn').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetSubjectForm() {
  document.getElementById('adminSubjectForm').reset();
  document.getElementById('subEditId').value = '';
  document.getElementById('subjectFormTitle').innerHTML = '<i class="fa-solid fa-plus-circle"></i> إضافة مادة دراسية جديدة';
  document.getElementById('cancelSubEditBtn').classList.add('hidden');
}

async function deleteSubject(id) {
  if (!confirm('هل أنت متأكد من حذف هذه المادة وكل محتوياتها المرتبطة؟')) return;
  showLoader('جاري حذف المادة...');
  try {
    const res = await callApi('deleteSubject', { id });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) loadAppData(false);
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

async function handleSaveEvent(e) {
  e.preventDefault();
  showLoader('جاري حفظ الموعد...');
  try {
    const res = await callApi('saveEvent', {
      id: document.getElementById('evtEditId').value,
      subjectId: document.getElementById('evtSubjectId').value,
      type: document.getElementById('evtType').value,
      date: document.getElementById('evtDate').value,
      dayName: document.getElementById('evtDayName').value,
      time: document.getElementById('evtTime').value,
      examScope: document.getElementById('evtScope').value,
      notes: document.getElementById('evtNotes').value,
      syncCalendar: document.getElementById('evtSyncCalendar').checked
    });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) { resetEventForm(); loadAppData(false); }
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

function editEvent(id) {
  const ev = APP_STATE.events.find(x => x.ID === id);
  if (!ev) return;
  document.getElementById('evtEditId').value = ev.ID;
  document.getElementById('evtSubjectId').value = ev.SubjectID;
  document.getElementById('evtType').value = ev.Type;
  document.getElementById('evtDate').value = ev.Date;
  document.getElementById('evtDayName').value = ev.DayName;
  document.getElementById('evtTime').value = ev.Time;
  document.getElementById('evtScope').value = ev.ExamScope;
  document.getElementById('evtNotes').value = ev.Notes;
  document.getElementById('eventFormTitle').innerHTML = '<i class="fa-solid fa-pen"></i> تعديل الموعد';
  document.getElementById('cancelEvtEditBtn').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetEventForm() {
  document.getElementById('adminEventForm').reset();
  document.getElementById('evtEditId').value = '';
  document.getElementById('eventFormTitle').innerHTML = '<i class="fa-solid fa-calendar-plus"></i> إضافة موعد / امتحان / تسليم تقرير';
  document.getElementById('cancelEvtEditBtn').classList.add('hidden');
}

async function deleteEvent(id) {
  if (!confirm('هل تريد حذف هذا الموعد؟')) return;
  showLoader('جاري حذف الموعد...');
  try {
    const res = await callApi('deleteEvent', { id });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) loadAppData(false);
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

function toggleFileUploadMode() {
  const mode = document.querySelector('input[name="fileUploadMode"]:checked').value;
  document.getElementById('fileInputGroup').classList.toggle('hidden', mode !== 'upload');
  document.getElementById('fileLinkGroup').classList.toggle('hidden', mode !== 'link');
}

async function handleUploadFile(e) {
  e.preventDefault();
  const mode = document.querySelector('input[name="fileUploadMode"]:checked').value;
  const payload = {
    mode,
    subjectId: document.getElementById('fileSubjectId').value,
    category: document.getElementById('fileCategory').value,
    title: document.getElementById('fileTitle').value
  };

  if (mode === 'link') {
    payload.driveUrl = document.getElementById('fileDriveUrl').value;
    if (!payload.driveUrl) return showToast('يرجى لصق رابط ملف الـ PDF أولاً.', 'error');
    return submitFilePayload(payload);
  }

  const file = document.getElementById('filePdfInput').files[0];
  if (!file) return showToast('يرجى اختيار ملف PDF من جهازك.', 'error');
  const sizeMB = file.size / (1024 * 1024);
  if (sizeMB > MAX_UPLOAD_MB) {
    return showToast(`حجم الملف (${sizeMB.toFixed(1)} MB) أكبر من ${MAX_UPLOAD_MB} MB. اختر "رابط خارجي لملف PDF".`, 'error');
  }

  showLoader('جاري قراءة الملف ورفعه إلى Google Drive...');
  const reader = new FileReader();
  reader.onload = evt => {
    payload.base64Data = evt.target.result.split(',')[1];
    payload.fileName = file.name;
    payload.mimeType = file.type || 'application/pdf';
    submitFilePayload(payload);
  };
  reader.onerror = () => { hideLoader(); showToast('فشل قراءة الملف.', 'error'); };
  reader.readAsDataURL(file);
}

async function submitFilePayload(payload) {
  showLoader('جاري حفظ الملف...');
  try {
    const res = await callApi('uploadFile', payload);
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      document.getElementById('adminFileForm').reset();
      toggleFileUploadMode();
      loadAppData(false);
    }
  } catch (err) { hideLoader(); showToast('حدث خطأ أثناء الرفع: ' + err.message, 'error'); }
}

async function deleteFile(id) {
  if (!confirm('هل تريد حذف هذا الملف نهائياً؟')) return;
  showLoader('جاري حذف الملف...');
  try {
    const res = await callApi('deleteFile', { id });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) loadAppData(false);
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

async function handleSaveVideo(e) {
  e.preventDefault();
  showLoader('جاري حفظ الفيديو...');
  try {
    const res = await callApi('saveVideo', {
      id: document.getElementById('vidEditId').value,
      subjectId: document.getElementById('vidSubjectId').value,
      category: document.getElementById('vidCategory').value,
      title: document.getElementById('vidTitle').value,
      videoUrl: document.getElementById('vidUrl').value,
      offlineUrl: (document.getElementById('vidOfflineUrl')?.value || '').trim()
    });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) { resetVideoForm(); loadAppData(false); }
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

function editVideo(id) {
  const v = APP_STATE.videos.find(x => x.ID === id);
  if (!v) return;
  document.getElementById('vidEditId').value = v.ID;
  document.getElementById('vidSubjectId').value = v.SubjectID;
  document.getElementById('vidCategory').value = v.Category;
  document.getElementById('vidTitle').value = v.Title;
  document.getElementById('vidUrl').value = v.VideoUrl;
  if (document.getElementById('vidOfflineUrl')) document.getElementById('vidOfflineUrl').value = v.OfflineUrl || '';
  document.getElementById('videoFormTitle').innerHTML = '<i class="fa-solid fa-pen"></i> تعديل الفيديو';
  document.getElementById('cancelVidEditBtn').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetVideoForm() {
  document.getElementById('adminVideoForm').reset();
  document.getElementById('vidEditId').value = '';
  document.getElementById('videoFormTitle').innerHTML = '<i class="fa-solid fa-video"></i> إضافة رابط فيديو جديد';
  document.getElementById('cancelVidEditBtn').classList.add('hidden');
}

async function deleteVideo(id) {
  if (!confirm('هل تريد حذف هذا الفيديو؟')) return;
  showLoader('جاري حذف الفيديو...');
  try {
    const res = await callApi('deleteVideo', { id });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) loadAppData(false);
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

async function handleSaveResource(e) {
  e.preventDefault();
  showLoader('جاري حفظ الرابط...');
  try {
    const res = await callApi('saveResource', {
      id: document.getElementById('resEditId').value,
      subjectId: document.getElementById('resSubjectId').value,
      resourceType: document.getElementById('resType').value,
      title: document.getElementById('resTitle').value,
      url: document.getElementById('resUrl').value,
      description: document.getElementById('resDesc').value
    });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) { resetResourceForm(); loadAppData(false); }
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

function editResource(id) {
  const r = APP_STATE.resources.find(x => x.ID === id);
  if (!r) return;
  document.getElementById('resEditId').value = r.ID;
  document.getElementById('resSubjectId').value = r.SubjectID;
  document.getElementById('resType').value = r.ResourceType;
  document.getElementById('resTitle').value = r.Title;
  document.getElementById('resUrl').value = r.Url;
  document.getElementById('resDesc').value = r.Description;
  document.getElementById('resFormTitle').innerHTML = '<i class="fa-solid fa-pen"></i> تعديل الرابط الخارجي';
  document.getElementById('cancelResEditBtn').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetResourceForm() {
  document.getElementById('adminResourceForm').reset();
  document.getElementById('resEditId').value = '';
  document.getElementById('resFormTitle').innerHTML = '<i class="fa-solid fa-link"></i> إضافة بلاي ليست يوتيوب أو رابط PDF خارجي';
  document.getElementById('cancelResEditBtn').classList.add('hidden');
}

async function deleteResource(id) {
  if (!confirm('هل تريد حذف هذا الرابط؟')) return;
  showLoader('جاري حذف الرابط...');
  try {
    const res = await callApi('deleteResource', { id });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) loadAppData(false);
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

async function handleSaveSoftware(e) {
  e.preventDefault();
  showLoader('جاري حفظ البرنامج الهندسي...');
  try {
    const res = await callApi('saveSoftware', {
      id: document.getElementById('swEditId').value,
      name: document.getElementById('swName').value,
      category: document.getElementById('swCategory').value,
      version: document.getElementById('swVersion').value,
      downloadUrl: document.getElementById('swDownloadUrl').value,
      guideUrl: document.getElementById('swGuideUrl').value,
      description: document.getElementById('swDesc').value
    });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) { resetSoftwareForm(); loadAppData(false); }
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

function editSoftware(id) {
  const sw = APP_STATE.software.find(x => x.ID === id);
  if (!sw) return;
  document.getElementById('swEditId').value = sw.ID;
  document.getElementById('swName').value = sw.Name;
  document.getElementById('swCategory').value = sw.Category;
  document.getElementById('swVersion').value = sw.Version;
  document.getElementById('swDownloadUrl').value = sw.DownloadUrl;
  document.getElementById('swGuideUrl').value = sw.GuideUrl;
  document.getElementById('swDesc').value = sw.Description;
  document.getElementById('swFormTitle').innerHTML = '<i class="fa-solid fa-pen"></i> تعديل البرنامج: ' + escapeHtml(sw.Name);
  document.getElementById('cancelSwEditBtn').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetSoftwareForm() {
  document.getElementById('adminSoftwareForm').reset();
  document.getElementById('swEditId').value = '';
  document.getElementById('swFormTitle').innerHTML = '<i class="fa-solid fa-microchip"></i> إضافة برنامج هندسي جديد';
  document.getElementById('cancelSwEditBtn').classList.add('hidden');
}

async function deleteSoftware(id) {
  if (!confirm('هل تريد حذف هذا البرنامج؟')) return;
  showLoader('جاري حذف البرنامج...');
  try {
    const res = await callApi('deleteSoftware', { id });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) loadAppData(false);
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

function onNotifExpiryModeChange() {
  const mode = document.getElementById('notifExpiryMode')?.value || '24';
  const grp = document.getElementById('notifCustomExpiryGroup');
  if (grp) grp.classList.toggle('hidden', mode !== 'custom');
}

async function handleSendCustomNotif(e) {
  e.preventDefault();
  const mode = document.getElementById('notifExpiryMode')?.value || '24';
  let expiresAtMs = 0;
  if (mode === 'custom') {
    const val = document.getElementById('notifCustomExpiry')?.value;
    if (!val) return showToast('يرجى تحديد تاريخ ووقت انتهاء التنبيه.', 'error');
    expiresAtMs = new Date(val).getTime();
    if (isNaN(expiresAtMs) || expiresAtMs <= Date.now()) {
      return showToast('يرجى اختيار وقت انتهاء في المستقبل.', 'error');
    }
  } else if (mode !== 'never') {
    const hrs = Number(mode);
    if (hrs > 0) expiresAtMs = Date.now() + Math.round(hrs * 3600 * 1000);
  }

  showLoader('جاري إرسال الإشعار لجميع الطلاب...');
  try {
    const res = await callApi('sendNotification', {
      title: document.getElementById('notifTitle').value,
      body: document.getElementById('notifBody').value,
      expiresAtMs: expiresAtMs
    });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      document.getElementById('adminNotifForm').reset();
      onNotifExpiryModeChange();
      loadAppData(false);
    }
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}

async function updateUserAction(userId, userAction) {
  if (userAction === 'delete' && !confirm('هل أنت متأكد من حذف هذا المستخدم نهائياً؟')) return;
  showLoader('جاري تنفيذ الإجراء...');
  try {
    const res = await callApi('updateUser', { userId, userAction });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) loadAppData(false);
  } catch (err) { hideLoader(); showToast(err.message, 'error'); }
}


/* ============================================================================
 * نظام التحديث الذكي لتطبيق الأندرويد (يظهر فقط لأصحاب النسخ القديمة)
 * ============================================================================ */
function getInstalledAndroidVersionInfo() {
  if (!window.AndroidApp) {
    return { isAndroid: false, versionCode: null, versionName: '', hasNativeUpdater: false };
  }
  const hasVerGetter = typeof window.AndroidApp.getAppVersionCode === 'function';
  const versionCode = hasVerGetter ? Number(window.AndroidApp.getAppVersionCode()) : 1;
  const versionName = (typeof window.AndroidApp.getAppVersionName === 'function')
    ? String(window.AndroidApp.getAppVersionName())
    : '1.0';
  const hasNativeUpdater = typeof window.AndroidApp.downloadAndInstallUpdate === 'function';
  return {
    isAndroid: true,
    versionCode: isNaN(versionCode) ? 1 : versionCode,
    versionName: versionName || '1.0',
    hasNativeUpdater: hasNativeUpdater
  };
}

function isAppUpdateAvailable() {
  const info = getInstalledAndroidVersionInfo();
  const cfg = APP_STATE.appUpdate;
  if (!info.isAndroid || !cfg || !cfg.apkUrl) return false;
  const latestCode = Number(cfg.latestVersionCode || 0);
  if (!latestCode || isNaN(latestCode)) return false;
  return latestCode > info.versionCode;
}

function evaluateAppUpdateUI(allowAutoPopup = true) {
  const info = getInstalledAndroidVersionInfo();
  const verRow = document.getElementById('dropdownAppVersionRow');
  const verText = document.getElementById('dropdownAppVersionText');
  if (verRow && verText) {
    verRow.classList.toggle('hidden', !info.isAndroid);
    if (info.isAndroid) verText.textContent = `v${info.versionName}`;
  }

  const updateAvailable = isAppUpdateAvailable();
  const topBtn = document.getElementById('topbarUpdateBtn');
  const dropBtn = document.getElementById('dropdownUpdateAppBtn');
  const dropLbl = document.getElementById('dropdownUpdateAppLabel');

  if (topBtn) topBtn.classList.toggle('hidden', !updateAvailable);
  if (dropBtn) dropBtn.classList.toggle('hidden', !updateAvailable);

  if (!updateAvailable) {
    const modal = document.getElementById('appUpdateModal');
    if (modal) modal.classList.add('hidden');
    return;
  }

  const cfg = APP_STATE.appUpdate;
  if (dropLbl) dropLbl.textContent = `تحديث التطبيق إلى v${cfg.latestVersionName}`;

  if (!allowAutoPopup) return;

  const latestCodeStr = String(cfg.latestVersionCode);
  const dismissedCode = sessionStorage.getItem('epse_dismissed_update_code');
  const shouldForce = !!cfg.forceUpdate;

  if (shouldForce || (dismissedCode !== latestCodeStr && APP_STATE.updatePromptShownCode !== latestCodeStr)) {
    APP_STATE.updatePromptShownCode = latestCodeStr;
    openAppUpdateModal();
  }
}

function openAppUpdateModal() {
  if (!isAppUpdateAvailable()) return;
  const info = getInstalledAndroidVersionInfo();
  const cfg = APP_STATE.appUpdate;

  document.getElementById('updModalCurrentVer').textContent = `v${info.versionName}`;
  document.getElementById('updModalLatestVer').textContent = `v${cfg.latestVersionName}`;

  const notesBox = document.getElementById('appUpdateNotesBox');
  if (cfg.releaseNotes && cfg.releaseNotes.trim()) {
    notesBox.textContent = cfg.releaseNotes;
    notesBox.classList.remove('hidden');
  } else {
    notesBox.classList.add('hidden');
  }

  const isForced = !!cfg.forceUpdate;
  document.getElementById('appUpdateForceNote').classList.toggle('hidden', !isForced);
  document.getElementById('dismissAppUpdateBtn').classList.toggle('hidden', isForced);
  document.getElementById('closeAppUpdateXBtn').classList.toggle('hidden', isForced);

  const btn = document.getElementById('startAppUpdateBtn');
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-download"></i> تحديث التطبيق الآن';
  }

  document.getElementById('appUpdateModal').classList.remove('hidden');
}

function dismissAppUpdateModal() {
  const cfg = APP_STATE.appUpdate;
  if (cfg && cfg.forceUpdate) return;
  if (cfg && cfg.latestVersionCode) {
    sessionStorage.setItem('epse_dismissed_update_code', String(cfg.latestVersionCode));
  }
  document.getElementById('appUpdateModal').classList.add('hidden');
}

function triggerAppUpdateInstall() {
  const cfg = APP_STATE.appUpdate;
  if (!cfg || !cfg.apkUrl) {
    return showToast('رابط ملف التحديث غير متوفر حالياً.', 'error');
  }

  const btn = document.getElementById('startAppUpdateBtn');
  if (window.AndroidApp && typeof window.AndroidApp.downloadAndInstallUpdate === 'function') {
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري تحميل التحديث وتجهيز التثبيت...';
    }
    window.AndroidApp.downloadAndInstallUpdate(cfg.apkUrl, String(cfg.latestVersionName || 'new'));
    showToast('بدأ تحميل التحديث، ستظهر شاشة التثبيت تلقائياً فور اكتمال التحميل.', 'success');
    setTimeout(() => {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-download"></i> إعادة محاولة التحديث';
      }
    }, 8000);
    return;
  }

  // توافق مع النسخ القديمة جداً (v1.0) التي لا تحتوي على المثبّت الداخلي بعد
  const a = document.createElement('a');
  a.href = cfg.apkUrl;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast('جاري فتح رابط تحميل الإصدار الجديد...', 'info');
}

function renderAdminAppUpdateSection() {
  const cfg = APP_STATE.appUpdate || {
    latestVersionCode: 2,
    latestVersionName: '2.0',
    apkUrl: '',
    releaseNotes: '',
    forceUpdate: false,
    updatedAt: ''
  };

  const badge = document.getElementById('adminPublishedVerBadge');
  if (badge) {
    badge.textContent = cfg.apkUrl
      ? `الإصدار v${cfg.latestVersionName} (كود ${cfg.latestVersionCode})`
      : 'لم يتم نشر رابط APK بعد';
  }

  const summaryEl = document.getElementById('adminCurrentUpdateSummary');
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="uas-item">
        <span>الإصدار المنشور حالياً</span>
        <strong>v${escapeHtml(cfg.latestVersionName)} (code: ${escapeHtml(cfg.latestVersionCode)})</strong>
      </div>
      <div class="uas-item">
        <span>نوع التحديث</span>
        <strong>${cfg.forceUpdate ? 'إجباري للنسخ الأقدم' : 'اختياري (قابل للتأجيل)'}</strong>
      </div>
      <div class="uas-item">
        <span>آخر تعديل</span>
        <strong>${escapeHtml(cfg.updatedAt || 'لم يُحفظ بعد')}</strong>
      </div>
      <div class="uas-item">
        <span>رابط ملف الـ APK</span>
        <strong>${cfg.apkUrl ? `<a href="${escapeHtml(cfg.apkUrl)}" target="_blank" rel="noopener">اختبار رابط التحميل</a>` : 'غير محدد'}</strong>
      </div>`;
  }

  const fCode = document.getElementById('updVersionCode');
  const fName = document.getElementById('updVersionName');
  const fUrl = document.getElementById('updApkUrl');
  const fNotes = document.getElementById('updReleaseNotes');
  const fForce = document.getElementById('updForceUpdate');
  if (fCode && !fCode.dataset.userEdited) fCode.value = cfg.latestVersionCode || 2;
  if (fName && !fName.dataset.userEdited) fName.value = cfg.latestVersionName || '2.0';
  if (fUrl && !fUrl.dataset.userEdited) fUrl.value = cfg.apkUrl || '';
  if (fNotes && !fNotes.dataset.userEdited) fNotes.value = cfg.releaseNotes || '';
  if (fForce) fForce.checked = !!cfg.forceUpdate;
}

async function handleSaveAppUpdate(e) {
  e.preventDefault();
  const payload = {
    latestVersionCode: Number(document.getElementById('updVersionCode').value),
    latestVersionName: document.getElementById('updVersionName').value.trim(),
    apkUrl: document.getElementById('updApkUrl').value.trim(),
    releaseNotes: document.getElementById('updReleaseNotes').value.trim(),
    forceUpdate: document.getElementById('updForceUpdate').checked,
    notifyUsers: document.getElementById('updNotifyUsers').checked
  };

  showLoader('جاري حفظ ونشر إعدادات التحديث...');
  try {
    const res = await callApi('saveAppUpdate', payload);
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      loadAppData(false);
    }
  } catch (err) {
    hideLoader();
    showToast(err.message, 'error');
  }
}


/* ============================================================================
 * محرك النغمات الصوتية الهادئة (Web Audio API — بدون ملفات خارجية)
 * ============================================================================ */
const SoundEngine = {
  ctx: null,
  enabled: true,

  init() {
    const saved = localStorage.getItem(SOUND_PREF_KEY);
    this.enabled = saved === null ? true : saved === 'true';
    const unlock = () => {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) this.ctx = new AC();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      } catch (e) {}
    };
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', unlock, { passive: true });
    this.updateButtons();
  },

  ensureContext() {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch (e) {
      return null;
    }
  },

  playTone(freq, startOffset, duration, peakGain = 0.09, type = 'sine') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch (e) {}
  },

  // نغمة رسالة واردة ناعمة وفخمة (E5 -> A5)
  playIncomingMessage() {
    this.playTone(659.25, 0.0, 0.14, 0.085, 'sine');
    this.playTone(880.00, 0.11, 0.22, 0.085, 'triangle');
  },

  // نغمة خفيفة جداً عند إرسال رسالة
  playOutgoingMessage() {
    this.playTone(540.0, 0.0, 0.075, 0.045, 'sine');
    this.playTone(720.0, 0.045, 0.08, 0.04, 'sine');
  },

  // نغمة إشعار عام (ثلاث نغمات متناغمة هادئة C5 -> E5 -> G5)
  playNotificationAlert() {
    this.playTone(523.25, 0.0, 0.15, 0.08, 'sine');
    this.playTone(659.25, 0.12, 0.15, 0.08, 'sine');
    this.playTone(783.99, 0.24, 0.28, 0.09, 'triangle');
  },

  // نقرة خفيفة للتفاعل (Reaction)
  playReactionTick() {
    this.playTone(920.0, 0.0, 0.055, 0.035, 'sine');
  },

  toggle() {
    this.enabled = !this.enabled;
    localStorage.setItem(SOUND_PREF_KEY, String(this.enabled));
    this.updateButtons();
    if (this.enabled) this.playIncomingMessage();
    showToast(this.enabled ? 'تم تفعيل نغمات الإشعارات والرسائل.' : 'تم كتم صوت الإشعارات والرسائل.', 'info');
  },

  updateButtons() {
    const iconHtml = this.enabled
      ? '<i class="fa-solid fa-volume-high"></i>'
      : '<i class="fa-solid fa-volume-xmark"></i>';
    const topBtn = document.getElementById('soundToggleTopBtn');
    if (topBtn) {
      topBtn.innerHTML = iconHtml;
      topBtn.title = this.enabled ? 'الصوت مُفعّل (اضغط للكتم)' : 'الصوت مكتوم (اضغط للتفعيل)';
    }
    const chatBtn = document.getElementById('chatSoundToggleBtn');
    if (chatBtn) {
      chatBtn.innerHTML = iconHtml;
      chatBtn.classList.toggle('active', this.enabled);
    }
  }
};

function initSoundEngine() {
  SoundEngine.init();
}

function toggleNotificationSound() {
  SoundEngine.toggle();
}

function testNotificationSound() {
  if (!SoundEngine.enabled) {
    SoundEngine.enabled = true;
    localStorage.setItem(SOUND_PREF_KEY, 'true');
    SoundEngine.updateButtons();
  }
  SoundEngine.playNotificationAlert();
  showToast('نغمة الإشعارات تعمل بنجاح!', 'success');
}

/* ============================================================================
 * محرك الدردشة الفورية لكل مادة عبر Firebase Realtime Database
 * ============================================================================ */
const CHAT_EMOJIS = ['👍', '❤️', '🔥', '👏', '😂', '🙏', '✅', '❓', '💡', '📚', '📝', '⚡', '🔌', '💻', '🎉', '👌'];
const QUICK_REACTIONS = ['👍', '❤️', '🔥', '👏', '😂', '❓'];
const SENDER_NAME_COLORS = ['#2b547e', '#2c7a67', '#7c4d8a', '#9c5a27', '#35688c', '#5b508a', '#8c4453', '#2e6f5e'];

const CHAT_STATE = {
  db: null,
  configSig: '',
  activeSubjectId: null,
  messagesRef: null,
  typingRef: null,
  presenceRef: null,
  myPresenceRef: null,
  myTypingRef: null,
  pinnedRef: null,
  messagesMap: {},
  messagesOrder: [],
  pinnedMessage: null,
  onlineUsers: {},
  typingUsers: {},
  replyTo: null,
  editingMsgId: null,
  searchQuery: '',
  searchOpen: false,
  emojiOpen: false,
  onlinePopoverOpen: false,
  activeReactionMsgId: null,
  initialRoomLoaded: false,
  unreadWhileScrolledUp: 0,
  typingTimer: null,
  bgListeners: {},
  bgUnreadCounts: {},
  pendingImage: null,
  mediaCache: {},
  mediaPendingFetch: {},
  isRecording: false,
  isRecPaused: false,
  mediaRecorder: null,
  recStream: null,
  recChunks: [],
  recStartedAt: 0,
  recElapsedMs: 0,
  recInterval: null,
  recAnalyser: null,
  recAudioCtx: null,
  recAnimFrame: null,
  recCancelFlag: false,
  activeAudio: null,
  activeAudioMsgId: null,
  audioSpeed: 1,
  lightboxDataUrl: '',
  lightboxFileName: ''
};

function getEffectiveFirebaseConfig() {
  if (APP_STATE.firebaseConfig && APP_STATE.firebaseConfig.enabled && APP_STATE.firebaseConfig.databaseURL && APP_STATE.firebaseConfig.apiKey) {
    return APP_STATE.firebaseConfig;
  }
  if (MANUAL_FIREBASE_CONFIG && MANUAL_FIREBASE_CONFIG.databaseURL && MANUAL_FIREBASE_CONFIG.apiKey) {
    return Object.assign({ enabled: true }, MANUAL_FIREBASE_CONFIG);
  }
  return null;
}

function canAccessSubjectChat(subjectId) {
  if (!APP_STATE.user || !subjectId) return false;
  if (isUserSuperAdmin() || canManageSubject(subjectId)) return true;
  return getEffectiveSelectedSubjectIds().includes(subjectId);
}

function getChatSeenMap() {
  try {
    return JSON.parse(localStorage.getItem(CHAT_SEEN_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}

function setSubjectChatSeen(subjectId, ts) {
  if (!subjectId) return;
  const map = getChatSeenMap();
  const nextTs = Math.max(Number(map[subjectId] || 0), Number(ts || Date.now()));
  map[subjectId] = nextTs;
  try { localStorage.setItem(CHAT_SEEN_KEY, JSON.stringify(map)); } catch (e) {}
  CHAT_STATE.bgUnreadCounts[subjectId] = 0;
  updateChatUnreadBadgesUI(subjectId);
}

function getSubjectUnreadChatCount(subjectId) {
  return Number(CHAT_STATE.bgUnreadCounts[subjectId] || 0);
}

function updateChatUnreadBadgesUI(subjectId) {
  if (APP_STATE.selectedSubjectId === subjectId) {
    const badge = document.getElementById('detailChatTabBadge');
    if (badge) {
      const c = getSubjectUnreadChatCount(subjectId);
      badge.textContent = c > 99 ? '99+' : String(c);
      badge.classList.toggle('hidden', c === 0);
    }
  }
  if (APP_STATE.currentPage === 'subjects') {
    renderSubjectsPage();
  }
}

function initFirebaseChatIfConfigured() {
  const cfg = getEffectiveFirebaseConfig();
  if (!cfg || typeof firebase === 'undefined') {
    teardownAllFirebaseChatListeners();
    CHAT_STATE.db = null;
    CHAT_STATE.configSig = '';
    return false;
  }

  const sig = `${cfg.apiKey}|${cfg.databaseURL}|${cfg.projectId}`;
  if (CHAT_STATE.db && CHAT_STATE.configSig === sig) {
    syncBackgroundChatListeners();
    return true;
  }

  teardownAllFirebaseChatListeners();

  try {
    const appName = 'epse_chat_' + sig.length + '_' + Date.now();
    const fbApp = firebase.initializeApp({
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
      databaseURL: cfg.databaseURL,
      projectId: cfg.projectId,
      appId: cfg.appId || ''
    }, appName);
    CHAT_STATE.db = fbApp.database();
    CHAT_STATE.configSig = sig;
    syncBackgroundChatListeners();
    return true;
  } catch (err) {
    CHAT_STATE.db = null;
    return false;
  }
}

function teardownAllFirebaseChatListeners() {
  detachActiveChatRoom();
  Object.keys(CHAT_STATE.bgListeners).forEach(sid => {
    try { CHAT_STATE.bgListeners[sid].ref.off('child_added', CHAT_STATE.bgListeners[sid].cb); } catch (e) {}
  });
  CHAT_STATE.bgListeners = {};
  CHAT_STATE.bgUnreadCounts = {};
}

/* مستمع خفيف في الخلفية لآخر رسالة في كل مادة مسجّل فيها الطالب */
function syncBackgroundChatListeners() {
  if (!CHAT_STATE.db || !APP_STATE.user) return;
  const enrolledIds = APP_STATE.subjects
    .map(s => s.ID)
    .filter(sid => canAccessSubjectChat(sid));
  const enrolledSet = new Set(enrolledIds);

  // إزالة أي مستمع لمادة أُلغي تسجيلها
  Object.keys(CHAT_STATE.bgListeners).forEach(sid => {
    if (!enrolledSet.has(sid)) {
      try { CHAT_STATE.bgListeners[sid].ref.off('child_added', CHAT_STATE.bgListeners[sid].cb); } catch (e) {}
      delete CHAT_STATE.bgListeners[sid];
      delete CHAT_STATE.bgUnreadCounts[sid];
    }
  });

  const seenMap = getChatSeenMap();

  enrolledIds.forEach(sid => {
    if (CHAT_STATE.bgListeners[sid]) return;
    const ref = CHAT_STATE.db.ref(`chatRooms/${sid}/messages`).orderByChild('ts').limitToLast(1);
    let initialized = false;
    const cb = (snap) => {
      const msg = snap.val();
      if (!msg || msg.deleted) return;
      const msgTs = Number(msg.ts || 0);
      const isMine = msg.uid === APP_STATE.user.id;
      const isViewingChatNow = (
        APP_STATE.currentPage === 'subject-detail' &&
        APP_STATE.selectedSubjectId === sid &&
        !document.getElementById('subtab-chat').classList.contains('hidden')
      );

      if (!initialized) {
        initialized = true;
        const lastSeen = Number(seenMap[sid] || 0);
        if (!isMine && msgTs > lastSeen && lastSeen > 0 && !isViewingChatNow) {
          CHAT_STATE.bgUnreadCounts[sid] = (CHAT_STATE.bgUnreadCounts[sid] || 0) + 1;
          updateChatUnreadBadgesUI(sid);
        }
        return;
      }

      if (isMine || isViewingChatNow) return;

      CHAT_STATE.bgUnreadCounts[sid] = (CHAT_STATE.bgUnreadCounts[sid] || 0) + 1;
      updateChatUnreadBadgesUI(sid);
      SoundEngine.playIncomingMessage();
      const previewKind = msg.mediaType === 'audio' ? 'رسالة صوتية' : (msg.mediaType === 'image' ? 'صورة جديدة' : 'رسالة جديدة'); showToast(`${previewKind} في ${getSubjectName(sid)} من ${msg.name}`, 'info');
    };
    ref.on('child_added', cb);
    CHAT_STATE.bgListeners[sid] = { ref, cb };
  });
}

function getSenderColor(uid) {
  let hash = 0;
  const s = String(uid || 'u');
  for (let i = 0; i < s.length; i++) hash = ((hash << 5) - hash) + s.charCodeAt(i);
  return SENDER_NAME_COLORS[Math.abs(hash) % SENDER_NAME_COLORS.length];
}

function formatChatTime(ts) {
  if (!ts) return '';
  const d = new Date(Number(ts));
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const period = h >= 12 ? 'م' : 'ص';
  h = h % 12 === 0 ? 12 : h % 12;
  return `${h}:${m} ${period}`;
}

function formatChatDateGroup(ts) {
  const d = new Date(Number(ts));
  const now = new Date();
  const dDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (dDay === today) return 'اليوم';
  if (dDay === today - 86400000) return 'أمس';
  return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function linkifyAndHighlightChatText(rawText, searchQuery = '') {
  let safe = escapeHtml(rawText || '');
  safe = safe.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener">$1</a>'
  );
  if (searchQuery && searchQuery.trim()) {
    const q = escapeHtml(searchQuery.trim()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      safe = safe.replace(new RegExp(`(${q})`, 'gi'), '<mark>$1</mark>');
    } catch (e) {}
  }
  return safe;
}

/* عرض واجهة تبويب الدردشة داخل صفحة المادة */
function renderSubjectChatTab(subjectId) {
  const container = document.getElementById('subtab-chat');
  if (!container) return;
  const sub = getSubjectObj(subjectId);
  if (!sub) return;

  // 1. التحقق من تسجيل المادة أولاً (المحادثة للمسجلين بالمادة فقط)
  if (!canAccessSubjectChat(subjectId)) {
    detachActiveChatRoom();
    container.innerHTML = `
      <div class="chat-gate-card">
        <div class="chat-gate-icon"><i class="fa-solid fa-lock"></i></div>
        <h4>دردشة المادة مخصصة للمسجلين بها فقط</h4>
        <p>
          للانضمام إلى محادثة زملائك في مادة <strong>${escapeHtml(sub.Name)}</strong>،
          يرجى إضافتها أولاً إلى قائمة موادك المسجلة هذا الفصل.
        </p>
        <button class="btn btn-primary" onclick="enrollAndOpenSubjectChat('${sub.ID}')">
          <i class="fa-solid fa-user-plus"></i> تسجيل المادة في موادي والدخول للدردشة
        </button>
      </div>`;
    return;
  }

  // 2. التحقق من إعداد Firebase
  if (!initFirebaseChatIfConfigured()) {
    detachActiveChatRoom();
    if (isUserSuperAdmin()) {
      container.innerHTML = `
        <div class="chat-gate-card">
          <div class="chat-gate-icon"><i class="fa-solid fa-comments"></i></div>
          <h4>فعّل دردشة المواد الفورية عبر Firebase</h4>
          <p>
            لم يتم ربط قاعدة بيانات Firebase Realtime Database بعد.
            أضف بيانات مشروع Firebase المجاني من لوحة التحكم لتعمل جميع غرف دردشة المواد فورياً.
          </p>
          <button class="btn btn-primary" onclick="navigateTo('admin'); switchAdminTab('chatsettings');">
            <i class="fa-solid fa-sliders"></i> إعداد ربط Firebase الآن
          </button>
        </div>`;
    } else {
      container.innerHTML = `
        <div class="chat-gate-card">
          <div class="chat-gate-icon"><i class="fa-regular fa-comments"></i></div>
          <h4>غرفة دردشة ${escapeHtml(sub.Name)}</h4>
          <p>جاري تجهيز وتفعيل الدردشة الفورية لهذه المادة من قِبل إدارة المنصة قريباً.</p>
        </div>`;
    }
    return;
  }

  // 3. بناء هيكل غرفة الدردشة إذا لم تكن مفتوحة بالفعل لنفس المادة
  if (CHAT_STATE.activeSubjectId === subjectId && document.getElementById('chatMessagesArea')) {
    return;
  }

  const monogram = (sub.Name || 'م').trim().charAt(0);
  const enrolledCount = Number(APP_STATE.enrolledCounts[subjectId] || 0);

  container.innerHTML = `
    <div class="chat-shell" id="subjectChatShell">
      <div class="chat-header">
        <div class="chat-header-info">
          <div class="chat-room-avatar">
            ${escapeHtml(monogram)}
            <span class="chat-online-dot"></span>
          </div>
          <div class="chat-header-meta">
            <h4>${escapeHtml(sub.Name)}${sub.Code ? ` (${escapeHtml(sub.Code)})` : ''}</h4>
            <div class="chat-header-sub" id="chatHeaderSub">
              ${enrolledCount > 0 ? `${enrolledCount} مسجل بالمادة • ` : ''}متصل الآن: 1
            </div>
          </div>
        </div>
        <div class="chat-header-actions">
          <button type="button" class="chat-online-pill" id="chatOnlineBtn" onclick="toggleChatOnlinePopover()" title="المتصلون الآن في الغرفة">
            <span class="dot"></span>
            <span id="chatOnlineCountNum">1</span>
            <span class="online-lbl">متصل</span>
          </button>
          <button type="button" class="chat-icon-btn" id="chatSearchToggleBtn" onclick="toggleChatSearchBar()" title="بحث في المحادثة">
            <i class="fa-solid fa-magnifying-glass"></i>
          </button>
          <button type="button" class="chat-icon-btn ${SoundEngine.enabled ? 'active' : ''}" id="chatSoundToggleBtn" onclick="toggleNotificationSound()" title="صوت الإشعارات">
            <i class="fa-solid ${SoundEngine.enabled ? 'fa-volume-high' : 'fa-volume-xmark'}"></i>
          </button>
        </div>
      </div>

      <!-- قائمة المتصلين الآن -->
      <div class="chat-online-popover hidden" id="chatOnlinePopover"></div>

      <!-- شريط البحث داخل المحادثة -->
      <div class="chat-search-bar hidden" id="chatSearchBar">
        <i class="fa-solid fa-magnifying-glass" style="color:var(--text-muted)"></i>
        <input type="text" id="chatSearchInput" placeholder="ابحث في رسائل هذه المادة..." oninput="onChatSearchInput(this.value)">
        <span class="chat-search-count" id="chatSearchCount"></span>
        <button type="button" class="chat-icon-btn" style="width:30px;height:30px;" onclick="toggleChatSearchBar(false)">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <!-- شريط الرسالة المثبتة (يظهر عند وجود رسالة مثبتة) -->
      <div class="chat-pinned-bar hidden" id="chatPinnedBar" onclick="jumpToChatMessage(CHAT_STATE.pinnedMessage && CHAT_STATE.pinnedMessage.id)">
        <div class="chat-pinned-left">
          <i class="fa-solid fa-thumbtack chat-pinned-icon"></i>
          <div class="chat-pinned-text">
            <small id="chatPinnedAuthor">رسالة مثبتة</small>
            <span id="chatPinnedPreview"></span>
          </div>
        </div>
        <button type="button" class="chat-icon-btn hidden" id="chatUnpinBtn" style="width:28px;height:28px;"
                onclick="event.stopPropagation(); unpinSubjectChatMessage();" title="إلغاء التثبيت">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <!-- ساحة الرسائل -->
      <div class="chat-messages-area" id="chatMessagesArea" onscroll="onChatMessagesScroll()" onclick="closeChatPopovers(event)">
        <div class="chat-empty-state">
          <div class="spinner-ring" style="width:28px;height:28px;margin-bottom:8px;"></div>
          <p>جاري الاتصال بغرفة الدردشة...</p>
        </div>
      </div>

      <!-- زر النزول السريع لآخر رسالة -->
      <button type="button" class="chat-scroll-bottom-btn hidden" id="chatScrollBottomBtn" onclick="scrollChatToBottom(true)" title="الانتقال لأحدث رسالة">
        <i class="fa-solid fa-chevron-down"></i>
        <span class="chat-scroll-badge hidden" id="chatScrollUnreadBadge">0</span>
      </button>

      <!-- شريط الرد أو التعديل -->
      <div class="chat-context-strip hidden" id="chatContextStrip">
        <div class="chat-context-body">
          <strong id="chatContextTitle">الرد على ...</strong>
          <span id="chatContextSnippet"></span>
        </div>
        <button type="button" class="chat-icon-btn" style="width:30px;height:30px;" onclick="cancelChatContext()" title="إلغاء">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <!-- لوحة الإيموجي السريعة -->
      <div class="chat-emoji-panel hidden" id="chatEmojiPanel">
        ${CHAT_EMOJIS.map(em => `<button type="button" class="chat-emoji-btn" onclick="insertChatEmoji('${em}')">${em}</button>`).join('')}
      </div>

      <!-- معاينة الصورة قبل الإرسال -->
      <div class="chat-img-preview-strip hidden" id="chatImgPreviewStrip">
        <div class="chat-img-preview-left">
          <img id="chatImgPreviewThumb" class="chat-img-preview-thumb" src="" alt="معاينة">
          <div class="chat-img-preview-info">
            <strong id="chatImgPreviewName">صورة جاهزة للإرسال</strong>
            <small id="chatImgPreviewMeta">أضف تعليقاً اختيارياً ثم اضغط إرسال</small>
          </div>
        </div>
        <button type="button" class="chat-icon-btn" style="width:32px;height:32px;" onclick="clearPendingChatImage()" title="إلغاء الصورة">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <!-- شريط التسجيل الصوتي المباشر (يظهر أثناء التسجيل) -->
      <div class="chat-recording-bar hidden" id="chatRecordingBar">
        <div class="chat-rec-status">
          <span class="chat-rec-dot" id="chatRecDot"></span>
          <span class="chat-rec-timer" id="chatRecTimer">00:00</span>
        </div>
        <div class="chat-rec-wave" id="chatRecWave">
          ${Array.from({ length: 24 }, () => '<span></span>').join('')}
        </div>
        <div class="chat-rec-actions">
          <button type="button" class="chat-rec-cancel-btn" onclick="cancelVoiceRecording()" title="إلغاء التسجيل">
            <i class="fa-regular fa-trash-can"></i>
          </button>
          <button type="button" class="chat-rec-pause-btn" id="chatRecPauseBtn" onclick="togglePauseVoiceRecording()" title="إيقاف مؤقت / استئناف">
            <i class="fa-solid fa-pause"></i>
          </button>
          <button type="button" class="chat-send-btn" onclick="finishAndSendVoiceRecording()" title="إرسال الرسالة الصوتية">
            <i class="fa-solid fa-paper-plane"></i>
          </button>
        </div>
      </div>

      <!-- صندوق كتابة وإرسال الرسالة -->
      <div class="chat-composer" id="chatComposerBar">
        <input type="file" id="chatImageInput" accept="image/*" class="hidden" onchange="handleChatImageSelected(event)">
        <button type="button" class="chat-attach-btn" onclick="triggerChatImagePicker()" title="إرسال صورة">
          <i class="fa-regular fa-image"></i>
        </button>
        <div class="chat-input-box">
          <button type="button" class="chat-emoji-trigger" id="chatEmojiToggleBtn" onclick="toggleChatEmojiPanel()" title="رموز تعبيرية">
            <i class="fa-regular fa-face-smile"></i>
          </button>
          <textarea id="chatInputTextarea" class="chat-textarea" rows="1"
            placeholder="اكتب رسالة لزملائك في ${escapeHtml(sub.Name)}..."
            oninput="onChatInputChange(this)"
            onkeydown="onChatInputKeydown(event)"
            onpaste="onChatInputPaste(event)"></textarea>
        </div>
        <button type="button" class="chat-mic-btn" id="chatMicBtn" onclick="startVoiceRecording()" title="تسجيل رسالة صوتية">
          <i class="fa-solid fa-microphone"></i>
        </button>
        <button type="button" class="chat-send-btn hidden" id="chatSendBtn" onclick="sendChatMessage()" title="إرسال">
          <i class="fa-solid fa-paper-plane"></i>
        </button>
      </div>
    </div>
  `;

  connectToSubjectChatRoom(subjectId);
}

async function enrollAndOpenSubjectChat(subjectId) {
  const current = new Set(APP_STATE.studentProfile.selectedSubjects || []);
  current.add(subjectId);
  const nextList = Array.from(current);
  APP_STATE.studentProfile.selectedSubjects = nextList;
  APP_STATE.enrolledCounts[subjectId] = Number(APP_STATE.enrolledCounts[subjectId] || 0) + 1;
  persistCurrentStateToCache();

  showLoader('جاري تسجيل المادة وفتح الدردشة...');
  try {
    const res = await callApi('saveStudentProfile', { selectedSubjects: nextList });
    hideLoader();
    if (res.success) {
      showToast('تم تسجيل المادة في موادك بنجاح، أهلاً بك في الدردشة!', 'success');
      populateFilterSubjectDropdown();
      syncBackgroundChatListeners();
      renderSubjectDetail(subjectId);
      switchSubjectTab('chat');
    } else {
      showToast(res.message || 'تعذر حفظ المادة.', 'error');
    }
  } catch (err) {
    hideLoader();
    showToast('تعذر الاتصال بالخادم: ' + err.message, 'error');
  }
}

function detachActiveChatRoom() {
  if (CHAT_STATE.messagesRef) {
    try { CHAT_STATE.messagesRef.off(); } catch (e) {}
    CHAT_STATE.messagesRef = null;
  }
  if (CHAT_STATE.typingRef) {
    try { CHAT_STATE.typingRef.off(); } catch (e) {}
    CHAT_STATE.typingRef = null;
  }
  if (CHAT_STATE.presenceRef) {
    try { CHAT_STATE.presenceRef.off(); } catch (e) {}
    CHAT_STATE.presenceRef = null;
  }
  if (CHAT_STATE.pinnedRef) {
    try { CHAT_STATE.pinnedRef.off(); } catch (e) {}
    CHAT_STATE.pinnedRef = null;
  }
  if (CHAT_STATE.myPresenceRef) {
    try { CHAT_STATE.myPresenceRef.remove(); } catch (e) {}
    CHAT_STATE.myPresenceRef = null;
  }
  if (CHAT_STATE.myTypingRef) {
    try { CHAT_STATE.myTypingRef.remove(); } catch (e) {}
    CHAT_STATE.myTypingRef = null;
  }
  if (CHAT_STATE.typingTimer) {
    clearTimeout(CHAT_STATE.typingTimer);
    CHAT_STATE.typingTimer = null;
  }
  CHAT_STATE.activeSubjectId = null;
  CHAT_STATE.messagesMap = {};
  CHAT_STATE.messagesOrder = [];
  CHAT_STATE.pinnedMessage = null;
  CHAT_STATE.onlineUsers = {};
  CHAT_STATE.typingUsers = {};
  CHAT_STATE.replyTo = null;
  CHAT_STATE.editingMsgId = null;
  CHAT_STATE.searchQuery = '';
  CHAT_STATE.searchOpen = false;
  CHAT_STATE.emojiOpen = false;
  CHAT_STATE.onlinePopoverOpen = false;
  CHAT_STATE.activeReactionMsgId = null;
  CHAT_STATE.initialRoomLoaded = false;
  CHAT_STATE.unreadWhileScrolledUp = 0;
  stopAndCleanupVoiceRecorder(true);
  stopActiveVoicePlayback();
  CHAT_STATE.pendingImage = null;
}

function connectToSubjectChatRoom(subjectId) {
  detachActiveChatRoom();
  if (!CHAT_STATE.db || !APP_STATE.user) return;

  CHAT_STATE.activeSubjectId = subjectId;
  const u = APP_STATE.user;
  const basePath = `chatRooms/${subjectId}`;

  // 1. تسجيل الحضور اللحظي (Presence)
  CHAT_STATE.myPresenceRef = CHAT_STATE.db.ref(`${basePath}/presence/${u.id}`);
  try {
    CHAT_STATE.myPresenceRef.onDisconnect().remove();
    CHAT_STATE.myPresenceRef.set({
      name: u.name,
      role: isUserSuperAdmin() ? 'super' : (canManageSubject(subjectId) ? 'admin' : 'student'),
      ts: firebase.database.ServerValue.TIMESTAMP
    });
  } catch (e) {}

  CHAT_STATE.presenceRef = CHAT_STATE.db.ref(`${basePath}/presence`);
  CHAT_STATE.presenceRef.on('value', snap => {
    CHAT_STATE.onlineUsers = snap.val() || {};
    renderChatHeaderStatus();
  });

  // 2. مؤشر الكتابة (Typing Indicator)
  CHAT_STATE.myTypingRef = CHAT_STATE.db.ref(`${basePath}/typing/${u.id}`);
  try { CHAT_STATE.myTypingRef.onDisconnect().remove(); } catch (e) {}

  CHAT_STATE.typingRef = CHAT_STATE.db.ref(`${basePath}/typing`);
  CHAT_STATE.typingRef.on('value', snap => {
    CHAT_STATE.typingUsers = snap.val() || {};
    renderChatHeaderStatus();
  });

  // 3. الرسالة المثبتة (Pinned Message)
  CHAT_STATE.pinnedRef = CHAT_STATE.db.ref(`${basePath}/pinned`);
  CHAT_STATE.pinnedRef.on('value', snap => {
    CHAT_STATE.pinnedMessage = snap.val() || null;
    renderChatPinnedBar();
  });

  // 4. الرسائل الفورية (آخر 150 رسالة)
  CHAT_STATE.messagesRef = CHAT_STATE.db.ref(`${basePath}/messages`).orderByChild('ts').limitToLast(150);

  CHAT_STATE.messagesRef.once('value').then(snap => {
    if (CHAT_STATE.activeSubjectId !== subjectId) return;
    CHAT_STATE.messagesMap = {};
    CHAT_STATE.messagesOrder = [];
    snap.forEach(child => {
      const val = child.val();
      if (val) {
        val.id = child.key;
        CHAT_STATE.messagesMap[child.key] = val;
        CHAT_STATE.messagesOrder.push(child.key);
      }
    });
    CHAT_STATE.initialRoomLoaded = true;
    renderChatMessagesList(true);
    setSubjectChatSeen(subjectId, Date.now());
  }).catch(err => {
    const area = document.getElementById('chatMessagesArea');
    if (area) {
      area.innerHTML = `
        <div class="chat-empty-state">
          <i class="fa-solid fa-triangle-exclamation" style="color:var(--danger)"></i>
          <h5>تعذر الاتصال بغرفة الدردشة</h5>
          <p>${escapeHtml(err.message || 'تحقق من إعدادات وقواعد Firebase Realtime Database.')}</p>
        </div>`;
    }
  });

  CHAT_STATE.messagesRef.on('child_added', snap => {
    if (!CHAT_STATE.initialRoomLoaded || CHAT_STATE.activeSubjectId !== subjectId) return;
    const key = snap.key;
    if (CHAT_STATE.messagesMap[key]) return;
    const val = snap.val();
    if (!val) return;
    val.id = key;
    CHAT_STATE.messagesMap[key] = val;
    CHAT_STATE.messagesOrder.push(key);

    const isMine = val.uid === APP_STATE.user.id;
    const nearBottom = isChatNearBottom();

    renderChatMessagesList(nearBottom || isMine);

    const chatTabVisible = !document.getElementById('subtab-chat').classList.contains('hidden');
    if (!isMine) {
      SoundEngine.playIncomingMessage();
      if (!nearBottom && chatTabVisible) {
        CHAT_STATE.unreadWhileScrolledUp++;
        updateChatScrollBtn();
      } else if (chatTabVisible) {
        setSubjectChatSeen(subjectId, val.ts || Date.now());
      }
    } else if (chatTabVisible) {
      setSubjectChatSeen(subjectId, val.ts || Date.now());
    }
  });

  CHAT_STATE.messagesRef.on('child_changed', snap => {
    if (CHAT_STATE.activeSubjectId !== subjectId) return;
    const val = snap.val();
    if (!val) return;
    val.id = snap.key;
    CHAT_STATE.messagesMap[snap.key] = val;
    renderChatMessagesList(false);
  });

  CHAT_STATE.messagesRef.on('child_removed', snap => {
    if (CHAT_STATE.activeSubjectId !== subjectId) return;
    delete CHAT_STATE.messagesMap[snap.key];
    CHAT_STATE.messagesOrder = CHAT_STATE.messagesOrder.filter(k => k !== snap.key);
    renderChatMessagesList(false);
  });
}

function onSubjectChatTabVisible(subjectId) {
  if (!canAccessSubjectChat(subjectId)) return;
  setSubjectChatSeen(subjectId, Date.now());
  setTimeout(() => scrollChatToBottom(false), 60);
}

function renderChatHeaderStatus() {
  const subEl = document.getElementById('chatHeaderSub');
  const countNum = document.getElementById('chatOnlineCountNum');
  const popover = document.getElementById('chatOnlinePopover');
  if (!subEl) return;

  const onlineEntries = Object.entries(CHAT_STATE.onlineUsers || {});
  const onlineCount = Math.max(1, onlineEntries.length);
  if (countNum) countNum.textContent = String(onlineCount);

  if (popover) {
    popover.innerHTML = `<h5>المتصلون الآن (${onlineCount})</h5>` +
      (onlineEntries.length
        ? onlineEntries.map(([uid, info]) => `
            <div class="chat-online-member">
              <span class="dot"></span>
              <span>${escapeHtml(info.name || 'طالب')}${uid === APP_STATE.user.id ? ' (أنت)' : ''}</span>
            </div>`).join('')
        : `<div class="chat-online-member"><span class="dot"></span><span>${escapeHtml(APP_STATE.user.name)} (أنت)</span></div>`);
  }

  // فحص من يكتب الآن (خلال آخر 6 ثوانٍ)
  const now = Date.now();
  const typers = Object.entries(CHAT_STATE.typingUsers || {})
    .filter(([uid, info]) => uid !== APP_STATE.user.id && info && info.name && (now - Number(info.ts || 0) < 7000))
    .map(([, info]) => info.name.split(' ')[0]);

  if (typers.length > 0) {
    const label = typers.length === 1
      ? `${escapeHtml(typers[0])} يكتب الآن`
      : `${escapeHtml(typers.slice(0, 2).join(' و '))} يكتبان الآن`;
    subEl.classList.add('is-typing');
    subEl.innerHTML = `${label} <span class="typing-dots"><i></i><i></i><i></i></span>`;
  } else {
    subEl.classList.remove('is-typing');
    const enrolled = Number(APP_STATE.enrolledCounts[CHAT_STATE.activeSubjectId] || 0);
    subEl.textContent = (enrolled > 0 ? `${enrolled} مسجل بالمادة • ` : '') + `متصل الآن: ${onlineCount}`;
  }
}

function renderChatPinnedBar() {
  const bar = document.getElementById('chatPinnedBar');
  if (!bar) return;
  const p = CHAT_STATE.pinnedMessage;
  if (!p || !p.id) {
    bar.classList.add('hidden');
    return;
  }
  document.getElementById('chatPinnedAuthor').textContent = `رسالة مثبتة — ${p.senderName || ''}`;
  document.getElementById('chatPinnedPreview').textContent = p.text || '';
  const unpinBtn = document.getElementById('chatUnpinBtn');
  if (unpinBtn) {
    unpinBtn.classList.toggle('hidden', !canManageSubject(CHAT_STATE.activeSubjectId));
  }
  bar.classList.remove('hidden');
}

function renderChatMessagesList(autoScroll = false) {
  const area = document.getElementById('chatMessagesArea');
  if (!area) return;

  const query = (CHAT_STATE.searchQuery || '').trim().toLowerCase();
  const allMsgs = CHAT_STATE.messagesOrder
    .map(id => CHAT_STATE.messagesMap[id])
    .filter(Boolean)
    .sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0));

  const visibleMsgs = query
    ? allMsgs.filter(m => !m.deleted && ((m.text || '').toLowerCase().includes(query) || (m.name || '').toLowerCase().includes(query)))
    : allMsgs;

  const countEl = document.getElementById('chatSearchCount');
  if (countEl) {
    countEl.textContent = query ? `${visibleMsgs.length} نتيجة` : '';
  }

  if (visibleMsgs.length === 0) {
    area.innerHTML = query
      ? `<div class="chat-empty-state"><i class="fa-solid fa-magnifying-glass"></i><h5>لا توجد نتائج مطابقة</h5><p>لم يتم العثور على رسائل تحتوي على "${escapeHtml(CHAT_STATE.searchQuery)}"</p></div>`
      : `<div class="chat-empty-state"><i class="fa-regular fa-comments"></i><h5>ابدأ المحادثة مع زملائك</h5><p>هذه الغرفة مخصصة للطلاب المسجلين في المادة فقط. اسأل، شارك ملخصاً، أو ناقش المحاضرة!</p></div>`;
    return;
  }

  const myUid = APP_STATE.user.id;
  const isAdminHere = canManageSubject(CHAT_STATE.activeSubjectId);
  let lastDateLabel = '';
  let prevUid = null;
  let prevTs = 0;

  const htmlParts = [];

  visibleMsgs.forEach(m => {
    const dateLabel = formatChatDateGroup(m.ts || Date.now());
    if (dateLabel !== lastDateLabel) {
      htmlParts.push(`<div class="chat-date-divider"><span>${escapeHtml(dateLabel)}</span></div>`);
      lastDateLabel = dateLabel;
      prevUid = null;
    }

    const isMine = m.uid === myUid;
    const isGrouped = prevUid === m.uid && (Number(m.ts || 0) - prevTs) < 5 * 60 * 1000;
    prevUid = m.uid;
    prevTs = Number(m.ts || 0);

    const avatarColor = getSenderColor(m.uid);
    const initial = (m.name || 'ط').trim().charAt(0);
    const roleTag = m.role === 'super'
      ? '<span class="chat-role-badge super">مسؤول عام</span>'
      : (m.role === 'admin' ? '<span class="chat-role-badge">أدمن المادة</span>' : '');

    // الاقتباس / الرد
    const quoteHtml = (m.replyTo && !m.deleted) ? `
      <div class="chat-quote-box" onclick="event.stopPropagation(); jumpToChatMessage('${escapeJsArg(m.replyTo.id)}');">
        <strong>${escapeHtml(m.replyTo.name || 'رسالة')}</strong>
        <span>${escapeHtml(m.replyTo.text || '')}</span>
      </div>` : '';

    // التفاعلات
    const reactionsObj = m.reactions || {};
    const reactionPills = Object.keys(reactionsObj).map(emoji => {
      const usersMap = reactionsObj[emoji] || {};
      const uids = Object.keys(usersMap).filter(k => usersMap[k]);
      if (!uids.length) return '';
      const iReacted = !!usersMap[myUid];
      return `<button type="button" class="chat-reaction-pill ${iReacted ? 'reacted' : ''}" onclick="event.stopPropagation(); toggleMessageReaction('${m.id}', '${emoji}')">${emoji} <span>${uids.length}</span></button>`;
    }).filter(Boolean).join('');

    const showReactTray = CHAT_STATE.activeReactionMsgId === m.id && !m.deleted;
    const reactTrayHtml = showReactTray ? `
      <div class="chat-react-tray" onclick="event.stopPropagation()">
        ${QUICK_REACTIONS.map(em => `<button type="button" class="chat-react-opt" onclick="toggleMessageReaction('${m.id}', '${em}')">${em}</button>`).join('')}
      </div>` : '';

    const actionsHtml = !m.deleted ? `
      <div class="chat-msg-actions" onclick="event.stopPropagation()">
        <button type="button" class="chat-act-btn" onclick="openReactionTrayFor('${m.id}')" title="تفاعل"><i class="fa-regular fa-face-smile"></i></button>
        <button type="button" class="chat-act-btn" onclick="startReplyToMessage('${m.id}')" title="رد"><i class="fa-solid fa-reply"></i></button>
        ${m.text ? `<button type="button" class="chat-act-btn" onclick="copyChatMessageText('${m.id}')" title="نسخ"><i class="fa-regular fa-copy"></i></button>` : ''}
        ${(isMine && m.mediaType !== 'audio') ? `<button type="button" class="chat-act-btn" onclick="startEditChatMessage('${m.id}')" title="تعديل"><i class="fa-solid fa-pen"></i></button>` : ''}
        ${isAdminHere ? `<button type="button" class="chat-act-btn" onclick="pinSubjectChatMessage('${m.id}')" title="تثبيت أعلى الدردشة"><i class="fa-solid fa-thumbtack"></i></button>` : ''}
        ${(isMine || isAdminHere) ? `<button type="button" class="chat-act-btn danger" onclick="deleteChatMessage('${m.id}')" title="حذف"><i class="fa-regular fa-trash-can"></i></button>` : ''}
      </div>` : '';

    const bodyContent = m.deleted
      ? `<div class="chat-msg-text"><i class="fa-solid fa-ban" style="font-size:0.75rem;margin-left:5px;"></i>تم حذف هذه الرسالة</div>`
      : renderChatMessageBodyHtml(m);

    htmlParts.push(`
      <div class="chat-msg-row ${isMine ? 'is-mine' : 'is-other'} ${isGrouped ? 'grouped' : ''} ${showReactTray ? 'actions-open' : ''}"
           id="chatmsg-${m.id}"
           onclick="toggleMobileMsgActions(event, '${m.id}')">
        ${!isMine ? `<div class="chat-msg-avatar ${isGrouped ? 'spacer' : ''}" style="background:${avatarColor}">${escapeHtml(initial)}</div>` : ''}
        <div class="chat-bubble-wrap">
          ${actionsHtml}
          <div class="chat-bubble ${m.deleted ? 'is-deleted' : ''}">
            ${(!isMine && !isGrouped) ? `
              <div class="chat-sender-head">
                <span class="chat-sender-name" style="color:${avatarColor}">${escapeHtml(m.name || 'طالب')}</span>
                ${roleTag}
              </div>` : ''}
            ${quoteHtml}
            ${bodyContent}
            <div class="chat-msg-meta">
              ${m.edited && !m.deleted ? '<span>معدّلة</span>' : ''}
              <span>${formatChatTime(m.ts)}</span>
              ${isMine && !m.deleted ? '<i class="fa-solid fa-check-double chat-ticks"></i>' : ''}
            </div>
          </div>
          ${reactTrayHtml}
          ${reactionPills ? `<div class="chat-reactions-row">${reactionPills}</div>` : ''}
        </div>
      </div>`);
  });

  area.innerHTML = htmlParts.join('');
  hydrateVisibleChatMedia(visibleMsgs);
  if (autoScroll) {
    scrollChatToBottom(false);
  }
}

function toggleMobileMsgActions(e, msgId) {
  if (e.target.closest('a, button, .chat-quote-box')) return;
  const row = document.getElementById('chatmsg-' + msgId);
  if (!row) return;
  const wasOpen = row.classList.contains('actions-open');
  document.querySelectorAll('.chat-msg-row.actions-open').forEach(r => r.classList.remove('actions-open'));
  if (!wasOpen) row.classList.add('actions-open');
}

function closeChatPopovers(e) {
  if (e && e.target.closest('.chat-msg-row, .chat-online-popover')) return;
  if (CHAT_STATE.activeReactionMsgId) {
    CHAT_STATE.activeReactionMsgId = null;
    renderChatMessagesList(false);
  }
  document.querySelectorAll('.chat-msg-row.actions-open').forEach(r => r.classList.remove('actions-open'));
  const pop = document.getElementById('chatOnlinePopover');
  if (pop) pop.classList.add('hidden');
  CHAT_STATE.onlinePopoverOpen = false;
}

function isChatNearBottom() {
  const area = document.getElementById('chatMessagesArea');
  if (!area) return true;
  return (area.scrollHeight - area.scrollTop - area.clientHeight) < 120;
}

function onChatMessagesScroll() {
  const near = isChatNearBottom();
  if (near) {
    CHAT_STATE.unreadWhileScrolledUp = 0;
    if (CHAT_STATE.activeSubjectId) {
      setSubjectChatSeen(CHAT_STATE.activeSubjectId, Date.now());
    }
  }
  updateChatScrollBtn();
}

function updateChatScrollBtn() {
  const btn = document.getElementById('chatScrollBottomBtn');
  const badge = document.getElementById('chatScrollUnreadBadge');
  if (!btn) return;
  const show = !isChatNearBottom();
  btn.classList.toggle('hidden', !show);
  if (badge) {
    const c = CHAT_STATE.unreadWhileScrolledUp;
    badge.textContent = String(c);
    badge.classList.toggle('hidden', c === 0);
  }
}

function scrollChatToBottom(smooth = true) {
  const area = document.getElementById('chatMessagesArea');
  if (!area) return;
  area.scrollTo({ top: area.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  CHAT_STATE.unreadWhileScrolledUp = 0;
  updateChatScrollBtn();
}

function jumpToChatMessage(msgId) {
  if (!msgId) return;
  const el = document.getElementById('chatmsg-' + msgId);
  if (!el) return showToast('الرسالة الأصلية غير موجودة في الرسائل المحمّلة حالياً.', 'info');
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('pulse-highlight');
  setTimeout(() => el.classList.remove('pulse-highlight'), 1400);
}

/* إدخال وإرسال الرسائل */
function onChatInputChange(ta) {
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 110) + 'px';
  updateChatComposerActionBtn();

  if (CHAT_STATE.myTypingRef && APP_STATE.user) {
    if (ta.value.trim().length > 0) {
      CHAT_STATE.myTypingRef.set({ name: APP_STATE.user.name, ts: Date.now() }).catch(() => {});
      if (CHAT_STATE.typingTimer) clearTimeout(CHAT_STATE.typingTimer);
      CHAT_STATE.typingTimer = setTimeout(() => {
        if (CHAT_STATE.myTypingRef) CHAT_STATE.myTypingRef.remove().catch(() => {});
      }, 3200);
    } else {
      CHAT_STATE.myTypingRef.remove().catch(() => {});
    }
  }
}

function onChatInputKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
}

async function sendChatMessage() {
  const ta = document.getElementById('chatInputTextarea');
  if (!ta || !CHAT_STATE.db || !CHAT_STATE.activeSubjectId || !APP_STATE.user) return;
  const text = ta.value.trim();
  const pendingImg = CHAT_STATE.pendingImage;
  if (!text && !pendingImg) return;

  const subjectId = CHAT_STATE.activeSubjectId;
  if (!canAccessSubjectChat(subjectId)) {
    return showToast('يجب تسجيل المادة أولاً للمشاركة في الدردشة.', 'error');
  }

  // إيقاف مؤشر الكتابة فوراً
  if (CHAT_STATE.myTypingRef) CHAT_STATE.myTypingRef.remove().catch(() => {});

  // وضع تعديل رسالة موجودة
  if (CHAT_STATE.editingMsgId) {
    const editId = CHAT_STATE.editingMsgId;
    cancelChatContext();
    ta.value = '';
    ta.style.height = 'auto';
    updateChatComposerActionBtn();
    try {
      await CHAT_STATE.db.ref(`chatRooms/${subjectId}/messages/${editId}`).update({
        text: text,
        edited: true
      });
      SoundEngine.playOutgoingMessage();
    } catch (err) {
      showToast('تعذر تعديل الرسالة: ' + err.message, 'error');
    }
    return;
  }

  const u = APP_STATE.user;
  const roleStr = isUserSuperAdmin() ? 'super' : (canManageSubject(subjectId) ? 'admin' : 'student');
  const replyCopy = CHAT_STATE.replyTo ? Object.assign({}, CHAT_STATE.replyTo) : null;

  cancelChatContext();
  clearPendingChatImage();
  ta.value = '';
  ta.style.height = 'auto';
  updateChatComposerActionBtn();
  if (CHAT_STATE.emojiOpen) toggleChatEmojiPanel(false);

  const sendBtn = document.getElementById('chatSendBtn');
  if (sendBtn) sendBtn.disabled = true;

  try {
    const payload = {
      uid: u.id,
      name: u.name,
      role: roleStr,
      text: text,
      ts: Date.now(),
      edited: false,
      deleted: false
    };
    if (replyCopy) payload.replyTo = replyCopy;

    if (pendingImg) {
      const mediaId = 'img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      await CHAT_STATE.db.ref(`chatRooms/${subjectId}/media/${mediaId}`).set({
        type: 'image',
        mime: pendingImg.mime || 'image/jpeg',
        data: pendingImg.dataUrl,
        w: pendingImg.width || 0,
        h: pendingImg.height || 0,
        ts: Date.now()
      });
      CHAT_STATE.mediaCache[mediaId] = { type: 'image', data: pendingImg.dataUrl, mime: pendingImg.mime || 'image/jpeg' };
      payload.mediaType = 'image';
      payload.mediaId = mediaId;
    }

    await CHAT_STATE.db.ref(`chatRooms/${subjectId}/messages`).push(payload);
    SoundEngine.playOutgoingMessage();
    scrollChatToBottom(true);
  } catch (err) {
    showToast('فشل إرسال الرسالة: ' + err.message, 'error');
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}

/* الرد والتعديل والحذف والتثبيت والتفاعلات */
function getChatMessagePreviewText(m) {
  if (!m) return '';
  if (m.mediaType === 'image') return m.text ? ('📷 صورة: ' + m.text) : '📷 صورة';
  if (m.mediaType === 'audio') return `🎤 رسالة صوتية (${formatSecondsMMSS(m.mediaDuration || 0)})`;
  return m.text || '';
}

function startReplyToMessage(msgId) {
  const m = CHAT_STATE.messagesMap[msgId];
  if (!m || m.deleted) return;
  CHAT_STATE.editingMsgId = null;
  CHAT_STATE.replyTo = {
    id: m.id,
    name: m.name || 'طالب',
    text: getChatMessagePreviewText(m).slice(0, 120)
  };
  showChatContextStrip(`الرد على ${m.name}`, CHAT_STATE.replyTo.text);
  const ta = document.getElementById('chatInputTextarea');
  if (ta) ta.focus();
}

function startEditChatMessage(msgId) {
  const m = CHAT_STATE.messagesMap[msgId];
  if (!m || m.deleted || m.uid !== APP_STATE.user.id) return;
  CHAT_STATE.replyTo = null;
  CHAT_STATE.editingMsgId = msgId;
  showChatContextStrip('تعديل رسالتك', (m.text || '').slice(0, 120));
  const ta = document.getElementById('chatInputTextarea');
  if (ta) {
    ta.value = m.text || '';
    onChatInputChange(ta);
    ta.focus();
  }
}

function showChatContextStrip(title, snippet) {
  document.getElementById('chatContextTitle').textContent = title;
  document.getElementById('chatContextSnippet').textContent = snippet;
  document.getElementById('chatContextStrip').classList.remove('hidden');
}

function cancelChatContext() {
  CHAT_STATE.replyTo = null;
  CHAT_STATE.editingMsgId = null;
  const strip = document.getElementById('chatContextStrip');
  if (strip) strip.classList.add('hidden');
  updateChatComposerActionBtn();
}

function openReactionTrayFor(msgId) {
  CHAT_STATE.activeReactionMsgId = CHAT_STATE.activeReactionMsgId === msgId ? null : msgId;
  renderChatMessagesList(false);
}

async function toggleMessageReaction(msgId, emoji) {
  if (!CHAT_STATE.db || !CHAT_STATE.activeSubjectId || !APP_STATE.user) return;
  const m = CHAT_STATE.messagesMap[msgId];
  if (!m || m.deleted) return;
  const myUid = APP_STATE.user.id;
  const already = !!(m.reactions && m.reactions[emoji] && m.reactions[emoji][myUid]);
  CHAT_STATE.activeReactionMsgId = null;
  try {
    const ref = CHAT_STATE.db.ref(`chatRooms/${CHAT_STATE.activeSubjectId}/messages/${msgId}/reactions/${emoji}/${myUid}`);
    if (already) await ref.remove();
    else {
      await ref.set(true);
      SoundEngine.playReactionTick();
    }
  } catch (err) {
    showToast('تعذر حفظ التفاعل.', 'error');
  }
}

function copyChatMessageText(msgId) {
  const m = CHAT_STATE.messagesMap[msgId];
  if (!m || !m.text) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(m.text).then(() => showToast('تم نسخ نص الرسالة.', 'success')).catch(() => {});
  }
}

async function deleteChatMessage(msgId) {
  const m = CHAT_STATE.messagesMap[msgId];
  if (!m || !CHAT_STATE.db || !CHAT_STATE.activeSubjectId) return;
  if (m.uid !== APP_STATE.user.id && !canManageSubject(CHAT_STATE.activeSubjectId)) return;
  if (!confirm('هل تريد حذف هذه الرسالة؟')) return;
  try {
    if (m.mediaId) {
      CHAT_STATE.db.ref(`chatRooms/${CHAT_STATE.activeSubjectId}/media/${m.mediaId}`).remove().catch(() => {});
      delete CHAT_STATE.mediaCache[m.mediaId];
    }
    if (CHAT_STATE.activeAudioMsgId === msgId) stopActiveVoicePlayback();
    await CHAT_STATE.db.ref(`chatRooms/${CHAT_STATE.activeSubjectId}/messages/${msgId}`).update({
      deleted: true,
      text: '',
      mediaType: null,
      mediaId: null,
      reactions: null
    });
    if (CHAT_STATE.pinnedMessage && CHAT_STATE.pinnedMessage.id === msgId) {
      await unpinSubjectChatMessage();
    }
    showToast('تم حذف الرسالة.', 'info');
  } catch (err) {
    showToast('تعذر حذف الرسالة: ' + err.message, 'error');
  }
}

async function pinSubjectChatMessage(msgId) {
  if (!canManageSubject(CHAT_STATE.activeSubjectId) || !CHAT_STATE.db) return;
  const m = CHAT_STATE.messagesMap[msgId];
  if (!m || m.deleted) return;
  try {
    await CHAT_STATE.db.ref(`chatRooms/${CHAT_STATE.activeSubjectId}/pinned`).set({
      id: m.id,
      senderName: m.name || '',
      text: getChatMessagePreviewText(m).slice(0, 140),
      pinnedBy: APP_STATE.user.name,
      ts: Date.now()
    });
    showToast('تم تثبيت الرسالة أعلى غرفة الدردشة.', 'success');
  } catch (err) {
    showToast('تعذر تثبيت الرسالة.', 'error');
  }
}

async function unpinSubjectChatMessage() {
  if (!canManageSubject(CHAT_STATE.activeSubjectId) || !CHAT_STATE.db) return;
  try {
    await CHAT_STATE.db.ref(`chatRooms/${CHAT_STATE.activeSubjectId}/pinned`).remove();
    showToast('تم إلغاء تثبيت الرسالة.', 'info');
  } catch (err) {}
}

/* أدوات واجهة الدردشة (الإيموجي + البحث + المتصلون) */
function toggleChatEmojiPanel(force) {
  const panel = document.getElementById('chatEmojiPanel');
  const btn = document.getElementById('chatEmojiToggleBtn');
  if (!panel) return;
  CHAT_STATE.emojiOpen = typeof force === 'boolean' ? force : !CHAT_STATE.emojiOpen;
  panel.classList.toggle('hidden', !CHAT_STATE.emojiOpen);
  if (btn) btn.classList.toggle('active', CHAT_STATE.emojiOpen);
}

function insertChatEmoji(emoji) {
  const ta = document.getElementById('chatInputTextarea');
  if (!ta) return;
  const start = ta.selectionStart || ta.value.length;
  const end = ta.selectionEnd || ta.value.length;
  ta.value = ta.value.slice(0, start) + emoji + ta.value.slice(end);
  ta.focus();
  ta.selectionStart = ta.selectionEnd = start + emoji.length;
  onChatInputChange(ta);
}

function toggleChatSearchBar(force) {
  const bar = document.getElementById('chatSearchBar');
  const btn = document.getElementById('chatSearchToggleBtn');
  const inp = document.getElementById('chatSearchInput');
  if (!bar) return;
  CHAT_STATE.searchOpen = typeof force === 'boolean' ? force : !CHAT_STATE.searchOpen;
  bar.classList.toggle('hidden', !CHAT_STATE.searchOpen);
  if (btn) btn.classList.toggle('active', CHAT_STATE.searchOpen);
  if (CHAT_STATE.searchOpen && inp) {
    inp.focus();
  } else {
    CHAT_STATE.searchQuery = '';
    if (inp) inp.value = '';
    renderChatMessagesList(false);
  }
}

function onChatSearchInput(val) {
  CHAT_STATE.searchQuery = val || '';
  renderChatMessagesList(false);
}

function toggleChatOnlinePopover() {
  const pop = document.getElementById('chatOnlinePopover');
  if (!pop) return;
  CHAT_STATE.onlinePopoverOpen = !CHAT_STATE.onlinePopoverOpen;
  pop.classList.toggle('hidden', !CHAT_STATE.onlinePopoverOpen);
}

/* ============================================================================
 * إعدادات Firebase في لوحة تحكم الأدمن (Super Admin فقط)
 * ============================================================================ */
function renderAdminFirebaseSection() {
  const cfg = APP_STATE.firebaseConfig || {};
  const badge = document.getElementById('adminFbStatusBadge');
  if (badge) {
    if (cfg.enabled && cfg.databaseURL) {
      badge.textContent = 'متصل ومُفعّل';
      badge.className = 'code-pill green';
    } else {
      badge.textContent = 'غير مُفعّل بعد';
      badge.className = 'code-pill amber';
    }
  }

  const map = {
    fbApiKey: cfg.apiKey || '',
    fbProjectId: cfg.projectId || '',
    fbDatabaseUrl: cfg.databaseURL || '',
    fbAuthDomain: cfg.authDomain || '',
    fbAppId: cfg.appId || ''
  };
  Object.keys(map).forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.value) el.value = map[id];
  });
  const enEl = document.getElementById('fbEnabled');
  if (enEl && cfg.apiKey) enEl.checked = cfg.enabled !== false;
}

function parsePastedFirebaseConfig() {
  const raw = (document.getElementById('fbRawPaste').value || '').trim();
  if (!raw) return showToast('الصق كود firebaseConfig أولاً في المربع.', 'info');

  const extract = (key) => {
    const m = raw.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
    return m ? m[1].trim() : '';
  };

  const apiKey = extract('apiKey');
  const authDomain = extract('authDomain');
  const databaseURL = extract('databaseURL');
  const projectId = extract('projectId');
  const appId = extract('appId');

  if (!apiKey && !databaseURL && !projectId) {
    return showToast('لم يتم التعرف على حقول firebaseConfig في النص الملصق.', 'error');
  }

  if (apiKey) document.getElementById('fbApiKey').value = apiKey;
  if (authDomain) document.getElementById('fbAuthDomain').value = authDomain;
  if (databaseURL) document.getElementById('fbDatabaseUrl').value = databaseURL;
  if (projectId) document.getElementById('fbProjectId').value = projectId;
  if (appId) document.getElementById('fbAppId').value = appId;

  showToast('تم استخراج بيانات Firebase بنجاح! راجع الحقول ثم اضغط "حفظ وتفعيل الدردشة".', 'success');
}

async function handleSaveFirebaseConfig(e) {
  e.preventDefault();
  const payload = {
    apiKey: document.getElementById('fbApiKey').value.trim(),
    projectId: document.getElementById('fbProjectId').value.trim(),
    databaseURL: document.getElementById('fbDatabaseUrl').value.trim(),
    authDomain: document.getElementById('fbAuthDomain').value.trim(),
    appId: document.getElementById('fbAppId').value.trim(),
    enabled: document.getElementById('fbEnabled').checked
  };

  showLoader('جاري حفظ إعدادات الدردشة الفورية...');
  try {
    const res = await callApi('saveFirebaseConfig', payload);
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      APP_STATE.firebaseConfig = res.firebaseConfig;
      initFirebaseChatIfConfigured();
      loadAppData(false);
    }
  } catch (err) {
    hideLoader();
    showToast(err.message, 'error');
  }
}

async function testFirebaseChatConnection() {
  const apiKey = document.getElementById('fbApiKey').value.trim();
  const projectId = document.getElementById('fbProjectId').value.trim();
  const databaseURL = document.getElementById('fbDatabaseUrl').value.trim();
  if (!apiKey || !databaseURL || !projectId) {
    return showToast('أدخل apiKey و projectId و databaseURL أولاً لاختبار الاتصال.', 'error');
  }
  if (typeof firebase === 'undefined') {
    return showToast('مكتبة Firebase لم تُحمّل بعد، تحقق من اتصال الإنترنت.', 'error');
  }

  showLoader('جاري اختبار الاتصال بقاعدة بيانات Firebase...');
  try {
    const testApp = firebase.initializeApp({ apiKey, databaseURL, projectId }, 'epse_test_' + Date.now());
    const testDb = testApp.database();
    await testDb.ref('chatRooms/_ping_test').set({ ts: Date.now() });
    await testDb.ref('chatRooms/_ping_test').remove();
    testApp.delete().catch(() => {});
    hideLoader();
    SoundEngine.playNotificationAlert();
    showToast('الاتصال بـ Firebase ناجح 100%! يمكنك الآن الحفظ والتفعيل.', 'success');
  } catch (err) {
    hideLoader();
    showToast('فشل الاتصال بـ Firebase: ' + (err.message || 'تأكد من رابط قاعدة البيانات وقواعد Rules.'), 'error');
  }
}

function copyFirebaseRules() {
  const pre = document.getElementById('firebaseRulesPre');
  if (!pre) return;
  const txt = pre.textContent;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => showToast('تم نسخ قواعد Firebase بنجاح!', 'success')).catch(() => {});
  }
}


/* ============================================================================
 * وسائط الدردشة: إرسال وضغط الصور + تسجيل وإرسال الرسائل الصوتية + المشغّل المخصص (v6.1)
 * ============================================================================ */
function formatSecondsMMSS(totalSec) {
  const s = Math.max(0, Math.round(Number(totalSec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function updateChatComposerActionBtn() {
  const ta = document.getElementById('chatInputTextarea');
  const micBtn = document.getElementById('chatMicBtn');
  const sendBtn = document.getElementById('chatSendBtn');
  if (!micBtn || !sendBtn) return;
  const hasContent = (ta && ta.value.trim().length > 0) || !!CHAT_STATE.pendingImage || !!CHAT_STATE.editingMsgId;
  micBtn.classList.toggle('hidden', hasContent);
  sendBtn.classList.toggle('hidden', !hasContent);
}

function getDeterministicWaveHeights(seedStr, count = 26) {
  let h = 2166136261;
  const s = String(seedStr || 'voice');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars = [];
  for (let i = 0; i < count; i++) {
    h = Math.imul(h ^ (i + 17), 16777619);
    const pct = 28 + (Math.abs(h) % 72);
    bars.push(pct);
  }
  return bars;
}

function renderChatMessageBodyHtml(m) {
  const parts = [];

  if (m.mediaType === 'image' && m.mediaId) {
    const cached = CHAT_STATE.mediaCache[m.mediaId];
    if (cached && cached.data) {
      parts.push(`
        <div class="chat-media-image-wrap" onclick="event.stopPropagation(); openChatImageLightbox('${escapeJsArg(m.mediaId)}', '${escapeJsArg(m.name || '')}', '${escapeJsArg(m.text || '')}')">
          <img class="chat-media-image" src="${cached.data}" alt="صورة" loading="lazy">
        </div>`);
    } else {
      parts.push(`
        <div class="chat-media-image-wrap" id="chatmedia-${m.id}" onclick="event.stopPropagation(); openChatImageLightbox('${escapeJsArg(m.mediaId)}', '${escapeJsArg(m.name || '')}', '${escapeJsArg(m.text || '')}')">
          <div class="chat-media-loading">
            <div class="spinner-ring" style="width:22px;height:22px;margin:0;"></div>
            <span>جاري تحميل الصورة...</span>
          </div>
        </div>`);
    }
  } else if (m.mediaType === 'audio' && m.mediaId) {
    const isPlaying = CHAT_STATE.activeAudioMsgId === m.id && CHAT_STATE.activeAudio && !CHAT_STATE.activeAudio.paused;
    const durSec = Number(m.mediaDuration || 0);
    const heights = getDeterministicWaveHeights(m.id, 26);
    const barsHtml = heights.map((h, idx) =>
      `<span class="voice-wave-bar" data-idx="${idx}" style="height:${h}%"></span>`
    ).join('');
    parts.push(`
      <div class="chat-voice-player" id="voiceplayer-${m.id}" onclick="event.stopPropagation()">
        <button type="button" class="voice-play-btn" id="voicebtn-${m.id}" onclick="toggleVoiceMessagePlayback('${m.id}', '${escapeJsArg(m.mediaId)}')" title="تشغيل / إيقاف">
          <i class="fa-solid ${isPlaying ? 'fa-pause' : 'fa-play'}"></i>
        </button>
        <div class="voice-player-mid">
          <div class="voice-wave-track" id="voicewave-${m.id}" onclick="seekVoiceMessage(event, '${m.id}')">
            ${barsHtml}
          </div>
          <div class="voice-player-foot">
            <span id="voicetime-${m.id}">${formatSecondsMMSS(durSec)}</span>
            <button type="button" class="voice-speed-btn" id="voicespeed-${m.id}" onclick="cycleVoicePlaybackSpeed()" title="تغيير سرعة التشغيل">${CHAT_STATE.audioSpeed}x</button>
          </div>
        </div>
      </div>`);
  }

  if (m.text) {
    parts.push(`<div class="chat-msg-text">${linkifyAndHighlightChatText(m.text, CHAT_STATE.searchQuery)}</div>`);
  }

  return parts.join('') || '<div class="chat-msg-text"></div>';
}

function hydrateVisibleChatMedia(msgs) {
  if (!CHAT_STATE.db || !CHAT_STATE.activeSubjectId) return;
  const subjectId = CHAT_STATE.activeSubjectId;
  msgs.forEach(m => {
    if (m.deleted || m.mediaType !== 'image' || !m.mediaId) return;
    if (CHAT_STATE.mediaCache[m.mediaId] || CHAT_STATE.mediaPendingFetch[m.mediaId]) return;

    CHAT_STATE.mediaPendingFetch[m.mediaId] = true;
    CHAT_STATE.db.ref(`chatRooms/${subjectId}/media/${m.mediaId}`).once('value').then(snap => {
      delete CHAT_STATE.mediaPendingFetch[m.mediaId];
      const val = snap.val();
      if (!val || !val.data) return;
      CHAT_STATE.mediaCache[m.mediaId] = val;
      const box = document.getElementById('chatmedia-' + m.id);
      if (box) {
        box.innerHTML = `<img class="chat-media-image" src="${val.data}" alt="صورة" loading="lazy">`;
      }
    }).catch(() => {
      delete CHAT_STATE.mediaPendingFetch[m.mediaId];
    });
  });
}

/* --- اختيار وضغط وإرسال الصور --- */
function triggerChatImagePicker() {
  const inp = document.getElementById('chatImageInput');
  if (inp) {
    inp.value = '';
    inp.click();
  }
}

function handleChatImageSelected(e) {
  const file = e && e.target && e.target.files ? e.target.files[0] : null;
  if (!file) return;
  processChatImageFile(file);
}

function onChatInputPaste(e) {
  const items = e && e.clipboardData ? e.clipboardData.items : null;
  if (!items) return;
  for (let i = 0; i < items.length; i++) {
    if (items[i].type && items[i].type.startsWith('image/')) {
      const file = items[i].getAsFile();
      if (file) {
        e.preventDefault();
        processChatImageFile(file);
        return;
      }
    }
  }
}

async function processChatImageFile(file) {
  if (!file.type || !file.type.startsWith('image/')) {
    return showToast('يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).', 'error');
  }
  if (file.size > 15 * 1024 * 1024) {
    return showToast('حجم الصورة كبير جداً (الحد الأقصى 15 ميجابايت).', 'error');
  }

  try {
    const compressed = await compressImageForChat(file, 1100, 0.74);
    CHAT_STATE.pendingImage = {
      dataUrl: compressed.dataUrl,
      mime: 'image/jpeg',
      width: compressed.width,
      height: compressed.height,
      name: file.name || 'صورة'
    };

    const strip = document.getElementById('chatImgPreviewStrip');
    const thumb = document.getElementById('chatImgPreviewThumb');
    const nameEl = document.getElementById('chatImgPreviewName');
    const metaEl = document.getElementById('chatImgPreviewMeta');
    if (thumb) thumb.src = compressed.dataUrl;
    if (nameEl) nameEl.textContent = file.name || 'صورة جاهزة للإرسال';
    if (metaEl) metaEl.textContent = `الحجم بعد التحسين: ${compressed.sizeKB} KB — أضف تعليقاً أو اضغط إرسال`;
    if (strip) strip.classList.remove('hidden');

    updateChatComposerActionBtn();
    const ta = document.getElementById('chatInputTextarea');
    if (ta) ta.focus();
  } catch (err) {
    showToast('تعذر معالجة الصورة: ' + err.message, 'error');
  }
}

function clearPendingChatImage() {
  CHAT_STATE.pendingImage = null;
  const strip = document.getElementById('chatImgPreviewStrip');
  const thumb = document.getElementById('chatImgPreviewThumb');
  if (strip) strip.classList.add('hidden');
  if (thumb) thumb.src = '';
  updateChatComposerActionBtn();
}

function compressImageForChat(file, maxDim = 1100, quality = 0.74) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('فشل قراءة الصورة'));
    reader.onload = ev => {
      const img = new Image();
      img.onerror = () => reject(new Error('صيغة صورة غير مدعومة'));
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 750000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.56);
        }
        const sizeKB = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
        resolve({ dataUrl, width: w, height: h, sizeKB });
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/* --- عارض الصور بملء الشاشة (Lightbox) --- */
async function openChatImageLightbox(mediaId, senderName, caption) {
  let cached = CHAT_STATE.mediaCache[mediaId];
  if ((!cached || !cached.data) && CHAT_STATE.db && CHAT_STATE.activeSubjectId) {
    showLoader('جاري تحميل الصورة...');
    try {
      const snap = await CHAT_STATE.db.ref(`chatRooms/${CHAT_STATE.activeSubjectId}/media/${mediaId}`).once('value');
      cached = snap.val();
      if (cached && cached.data) CHAT_STATE.mediaCache[mediaId] = cached;
    } catch (e) {}
    hideLoader();
  }
  if (!cached || !cached.data) {
    return showToast('تعذر تحميل الصورة.', 'error');
  }

  CHAT_STATE.lightboxDataUrl = cached.data;
  CHAT_STATE.lightboxFileName = `chat-photo-${Date.now()}.jpg`;
  document.getElementById('lightboxSenderName').textContent = senderName ? `صورة من ${senderName}` : 'معاينة الصورة';
  document.getElementById('lightboxCaptionText').textContent = caption || '';
  document.getElementById('lightboxImgEl').src = cached.data;
  document.getElementById('chatImageLightbox').classList.remove('hidden');
}

function closeChatImageLightbox() {
  document.getElementById('chatImageLightbox').classList.add('hidden');
  document.getElementById('lightboxImgEl').src = '';
}

function downloadLightboxImage() {
  const dataUrl = CHAT_STATE.lightboxDataUrl;
  if (!dataUrl) return;
  const fname = CHAT_STATE.lightboxFileName || 'chat-image.jpg';

  if (window.AndroidApp && typeof window.AndroidApp.saveImageFromBase64 === 'function') {
    const base64Only = dataUrl.split(',')[1];
    window.AndroidApp.saveImageFromBase64(base64Only, fname);
    showToast('تم حفظ الصورة في معرض الصور (Pictures/Energy-2027).', 'success');
    return;
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fname;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast('تم حفظ الصورة على جهازك.', 'success');
}

/* --- تسجيل وإرسال الرسائل الصوتية (Voice Notes) --- */
function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg'
  ];
  for (const m of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch (e) {}
  }
  return '';
}

async function startVoiceRecording() {
  if (CHAT_STATE.isRecording) return;
  if (!CHAT_STATE.db || !CHAT_STATE.activeSubjectId || !APP_STATE.user) return;
  if (!canAccessSubjectChat(CHAT_STATE.activeSubjectId)) {
    return showToast('يجب تسجيل المادة أولاً للمشاركة في الدردشة.', 'error');
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    return showToast('التسجيل الصوتي غير مدعوم على هذا المتصفح أو يحتاج تحديث التطبيق.', 'error');
  }

  stopActiveVoicePlayback();

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickSupportedAudioMime();
    const options = { audioBitsPerSecond: 24000 };
    if (mime) options.mimeType = mime;

    let recorder;
    try {
      recorder = new MediaRecorder(stream, options);
    } catch (e) {
      recorder = new MediaRecorder(stream);
    }

    CHAT_STATE.recStream = stream;
    CHAT_STATE.mediaRecorder = recorder;
    CHAT_STATE.recChunks = [];
    CHAT_STATE.isRecording = true;
    CHAT_STATE.isRecPaused = false;
    CHAT_STATE.recCancelFlag = false;
    CHAT_STATE.recElapsedMs = 0;
    CHAT_STATE.recStartedAt = Date.now();

    recorder.ondataavailable = ev => {
      if (ev.data && ev.data.size > 0) CHAT_STATE.recChunks.push(ev.data);
    };

    recorder.onstop = () => {
      const wasCanceled = CHAT_STATE.recCancelFlag;
      const chunks = CHAT_STATE.recChunks.slice();
      const totalMs = CHAT_STATE.recElapsedMs + (CHAT_STATE.isRecPaused ? 0 : (Date.now() - CHAT_STATE.recStartedAt));
      const actualMime = recorder.mimeType || mime || 'audio/webm';
      cleanupVoiceRecorderResources();

      if (wasCanceled || !chunks.length) return;
      const durSec = Math.max(1, Math.round(totalMs / 1000));
      const blob = new Blob(chunks, { type: actualMime });
      uploadAndSendVoiceBlob(blob, durSec, actualMime);
    };

    recorder.start(250);

    // إظهار شريط التسجيل الحي وإخفاء صندوق الكتابة مؤقتاً
    const comp = document.getElementById('chatComposerBar');
    const recBar = document.getElementById('chatRecordingBar');
    if (comp) comp.classList.add('hidden');
    if (recBar) recBar.classList.remove('hidden');
    if (CHAT_STATE.emojiOpen) toggleChatEmojiPanel(false);

    // مؤقت التسجيل (حد أقصى دقيقتين = 120 ثانية)
    const timerEl = document.getElementById('chatRecTimer');
    if (timerEl) timerEl.textContent = '00:00';
    CHAT_STATE.recInterval = setInterval(() => {
      if (!CHAT_STATE.isRecording || CHAT_STATE.isRecPaused) return;
      const ms = CHAT_STATE.recElapsedMs + (Date.now() - CHAT_STATE.recStartedAt);
      const sec = Math.floor(ms / 1000);
      if (timerEl) timerEl.textContent = formatSecondsMMSS(sec);
      if (sec >= 120) {
        showToast('تم الوصول للحد الأقصى للتسجيل (دقيقتان) وجاري الإرسال...', 'info');
        finishAndSendVoiceRecording();
      }
    }, 250);

    startLiveRecWaveform(stream);
  } catch (err) {
    cleanupVoiceRecorderResources();
    showToast('يرجى السماح بإذن الميكروفون لتسجيل الرسائل الصوتية.', 'error');
  }
}

function startLiveRecWaveform(stream) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    src.connect(analyser);
    CHAT_STATE.recAudioCtx = ctx;
    CHAT_STATE.recAnalyser = analyser;

    const dataArr = new Uint8Array(analyser.frequencyBinCount);
    const animate = () => {
      if (!CHAT_STATE.isRecording) return;
      CHAT_STATE.recAnimFrame = requestAnimationFrame(animate);
      const bars = document.querySelectorAll('#chatRecWave span');
      if (!bars.length) return;
      if (CHAT_STATE.isRecPaused) {
        bars.forEach(b => { b.style.height = '5px'; });
        return;
      }
      analyser.getByteFrequencyData(dataArr);
      bars.forEach((b, i) => {
        const val = dataArr[i % dataArr.length] || 0;
        const px = Math.max(5, Math.min(28, Math.round((val / 255) * 28)));
        b.style.height = px + 'px';
      });
    };
    animate();
  } catch (e) {}
}

function togglePauseVoiceRecording() {
  const rec = CHAT_STATE.mediaRecorder;
  if (!rec || !CHAT_STATE.isRecording) return;
  const btn = document.getElementById('chatRecPauseBtn');
  const dot = document.getElementById('chatRecDot');

  try {
    if (!CHAT_STATE.isRecPaused && rec.state === 'recording') {
      rec.pause();
      CHAT_STATE.recElapsedMs += (Date.now() - CHAT_STATE.recStartedAt);
      CHAT_STATE.isRecPaused = true;
      if (btn) btn.innerHTML = '<i class="fa-solid fa-play"></i>';
      if (dot) dot.classList.add('paused');
    } else if (CHAT_STATE.isRecPaused && rec.state === 'paused') {
      rec.resume();
      CHAT_STATE.recStartedAt = Date.now();
      CHAT_STATE.isRecPaused = false;
      if (btn) btn.innerHTML = '<i class="fa-solid fa-pause"></i>';
      if (dot) dot.classList.remove('paused');
    }
  } catch (e) {}
}

function cancelVoiceRecording() {
  stopAndCleanupVoiceRecorder(true);
  showToast('تم إلغاء التسجيل الصوتي.', 'info');
}

function finishAndSendVoiceRecording() {
  stopAndCleanupVoiceRecorder(false);
}

function stopAndCleanupVoiceRecorder(cancel = true) {
  CHAT_STATE.recCancelFlag = cancel;
  if (CHAT_STATE.mediaRecorder && CHAT_STATE.mediaRecorder.state !== 'inactive') {
    try { CHAT_STATE.mediaRecorder.stop(); } catch (e) { cleanupVoiceRecorderResources(); }
  } else {
    cleanupVoiceRecorderResources();
  }
}

function cleanupVoiceRecorderResources() {
  CHAT_STATE.isRecording = false;
  CHAT_STATE.isRecPaused = false;
  if (CHAT_STATE.recInterval) {
    clearInterval(CHAT_STATE.recInterval);
    CHAT_STATE.recInterval = null;
  }
  if (CHAT_STATE.recAnimFrame) {
    cancelAnimationFrame(CHAT_STATE.recAnimFrame);
    CHAT_STATE.recAnimFrame = null;
  }
  if (CHAT_STATE.recAudioCtx) {
    try { CHAT_STATE.recAudioCtx.close(); } catch (e) {}
    CHAT_STATE.recAudioCtx = null;
    CHAT_STATE.recAnalyser = null;
  }
  if (CHAT_STATE.recStream) {
    try { CHAT_STATE.recStream.getTracks().forEach(t => t.stop()); } catch (e) {}
    CHAT_STATE.recStream = null;
  }
  CHAT_STATE.mediaRecorder = null;
  CHAT_STATE.recChunks = [];

  const recBar = document.getElementById('chatRecordingBar');
  const comp = document.getElementById('chatComposerBar');
  const dot = document.getElementById('chatRecDot');
  const pBtn = document.getElementById('chatRecPauseBtn');
  if (recBar) recBar.classList.add('hidden');
  if (comp) comp.classList.remove('hidden');
  if (dot) dot.classList.remove('paused');
  if (pBtn) pBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر تحويل التسجيل الصوتي'));
    reader.onload = ev => resolve(ev.target.result);
    reader.readAsDataURL(blob);
  });
}

async function uploadAndSendVoiceBlob(blob, durationSec, mimeType) {
  if (!CHAT_STATE.db || !CHAT_STATE.activeSubjectId || !APP_STATE.user) return;
  if (blob.size > 3.5 * 1024 * 1024) {
    return showToast('حجم التسجيل الصوتي كبير جداً، حاول تسجيل رسالة أقصر.', 'error');
  }

  const subjectId = CHAT_STATE.activeSubjectId;
  const u = APP_STATE.user;
  const roleStr = isUserSuperAdmin() ? 'super' : (canManageSubject(subjectId) ? 'admin' : 'student');
  const replyCopy = CHAT_STATE.replyTo ? Object.assign({}, CHAT_STATE.replyTo) : null;
  cancelChatContext();

  try {
    const dataUrl = await blobToDataUrl(blob);
    const mediaId = 'aud_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);

    await CHAT_STATE.db.ref(`chatRooms/${subjectId}/media/${mediaId}`).set({
      type: 'audio',
      mime: mimeType || 'audio/webm',
      data: dataUrl,
      duration: durationSec,
      ts: Date.now()
    });
    CHAT_STATE.mediaCache[mediaId] = { type: 'audio', data: dataUrl, mime: mimeType || 'audio/webm' };

    const payload = {
      uid: u.id,
      name: u.name,
      role: roleStr,
      text: '',
      mediaType: 'audio',
      mediaId: mediaId,
      mediaDuration: durationSec,
      ts: Date.now(),
      edited: false,
      deleted: false
    };
    if (replyCopy) payload.replyTo = replyCopy;

    await CHAT_STATE.db.ref(`chatRooms/${subjectId}/messages`).push(payload);
    SoundEngine.playOutgoingMessage();
    scrollChatToBottom(true);
  } catch (err) {
    showToast('فشل إرسال الرسالة الصوتية: ' + err.message, 'error');
  }
}

/* --- مشغّل الرسائل الصوتية المخصص داخل الفقاعة --- */
function stopActiveVoicePlayback() {
  if (CHAT_STATE.activeAudio) {
    try { CHAT_STATE.activeAudio.pause(); } catch (e) {}
    CHAT_STATE.activeAudio = null;
  }
  if (CHAT_STATE.activeAudioMsgId) {
    const prevId = CHAT_STATE.activeAudioMsgId;
    CHAT_STATE.activeAudioMsgId = null;
    updateVoicePlayerVisual(prevId, false, 0, null);
  }
}

async function toggleVoiceMessagePlayback(msgId, mediaId) {
  // إذا كان نفس التسجيل يعمل حالياً -> إيقاف مؤقت / استئناف
  if (CHAT_STATE.activeAudioMsgId === msgId && CHAT_STATE.activeAudio) {
    const audio = CHAT_STATE.activeAudio;
    if (audio.paused) {
      audio.play().catch(() => {});
      updateVoicePlayerVisual(msgId, true);
    } else {
      audio.pause();
      updateVoicePlayerVisual(msgId, false);
    }
    return;
  }

  stopActiveVoicePlayback();

  const btn = document.getElementById('voicebtn-' + msgId);
  let cached = CHAT_STATE.mediaCache[mediaId];
  if ((!cached || !cached.data) && CHAT_STATE.db && CHAT_STATE.activeSubjectId) {
    if (btn) btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    try {
      const snap = await CHAT_STATE.db.ref(`chatRooms/${CHAT_STATE.activeSubjectId}/media/${mediaId}`).once('value');
      cached = snap.val();
      if (cached && cached.data) CHAT_STATE.mediaCache[mediaId] = cached;
    } catch (e) {}
  }

  if (!cached || !cached.data) {
    if (btn) btn.innerHTML = '<i class="fa-solid fa-play"></i>';
    return showToast('تعذر تحميل الرسالة الصوتية.', 'error');
  }

  try {
    const audio = new Audio(cached.data);
    audio.playbackRate = CHAT_STATE.audioSpeed || 1;
    CHAT_STATE.activeAudio = audio;
    CHAT_STATE.activeAudioMsgId = msgId;

    audio.ontimeupdate = () => {
      if (CHAT_STATE.activeAudioMsgId !== msgId) return;
      const m = CHAT_STATE.messagesMap[msgId];
      const total = (audio.duration && isFinite(audio.duration)) ? audio.duration : Number((m && m.mediaDuration) || 1);
      const ratio = total > 0 ? Math.min(1, audio.currentTime / total) : 0;
      updateVoicePlayerVisual(msgId, !audio.paused, ratio, audio.currentTime);
    };

    audio.onended = () => {
      if (CHAT_STATE.activeAudioMsgId !== msgId) return;
      const m = CHAT_STATE.messagesMap[msgId];
      CHAT_STATE.activeAudio = null;
      CHAT_STATE.activeAudioMsgId = null;
      updateVoicePlayerVisual(msgId, false, 0, Number((m && m.mediaDuration) || 0));
    };

    await audio.play();
    updateVoicePlayerVisual(msgId, true);
  } catch (err) {
    stopActiveVoicePlayback();
    showToast('تعذر تشغيل الرسالة الصوتية على هذا الجهاز.', 'error');
  }
}

function updateVoicePlayerVisual(msgId, isPlaying, progressRatio = null, displaySec = null) {
  const btn = document.getElementById('voicebtn-' + msgId);
  if (btn) btn.innerHTML = `<i class="fa-solid ${isPlaying ? 'fa-pause' : 'fa-play'}"></i>`;

  if (progressRatio !== null) {
    const bars = document.querySelectorAll(`#voicewave-${msgId} .voice-wave-bar`);
    const playedCount = Math.round(progressRatio * bars.length);
    bars.forEach((b, i) => b.classList.toggle('played', i < playedCount));
  }

  if (displaySec !== null) {
    const timeEl = document.getElementById('voicetime-' + msgId);
    if (timeEl) timeEl.textContent = formatSecondsMMSS(displaySec);
  }
}

function seekVoiceMessage(e, msgId) {
  if (CHAT_STATE.activeAudioMsgId !== msgId || !CHAT_STATE.activeAudio) return;
  const track = document.getElementById('voicewave-' + msgId);
  if (!track) return;
  const rect = track.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const audio = CHAT_STATE.activeAudio;
  if (audio.duration && isFinite(audio.duration)) {
    audio.currentTime = ratio * audio.duration;
  }
}

function cycleVoicePlaybackSpeed() {
  const speeds = [1, 1.5, 2];
  const idx = speeds.indexOf(CHAT_STATE.audioSpeed);
  CHAT_STATE.audioSpeed = speeds[(idx + 1) % speeds.length];
  if (CHAT_STATE.activeAudio) {
    CHAT_STATE.activeAudio.playbackRate = CHAT_STATE.audioSpeed;
  }
  document.querySelectorAll('.voice-speed-btn').forEach(btn => {
    btn.textContent = `${CHAT_STATE.audioSpeed}x`;
  });
}


/* ============================================================================
 * المراقب الحي لانتهاء التنبيهات والمواعيد (يُخفي أي تنبيه فور انتهاء وقته — v6.2)
 * ============================================================================ */
function startLiveExpiryWatcher() {
  if (APP_STATE.expiryWatcherInterval) clearInterval(APP_STATE.expiryWatcherInterval);
  APP_STATE.expiryWatcherInterval = setInterval(() => {
    if (!APP_STATE.user) return;
    updateNotificationsBadge();
    const modal = document.getElementById('notificationsModal');
    if (modal && !modal.classList.contains('hidden')) {
      renderNotificationsModalList();
    }
    if (APP_STATE.currentPage === 'home') {
      renderHomePage();
    } else if (APP_STATE.currentPage === 'schedule') {
      renderSchedulePage();
    } else if (APP_STATE.currentPage === 'portal') {
      renderPortalMySchedule();
    }
  }, 30000);
}

/* ============================================================================
 * محرك العمل أوفلاين (IndexedDB + PDF.js + HTML5 Video + جسر الأندرويد — v6.2)
 * يعمل بسلاسة على الآيفون (Safari / PWA)، المتصفحات، وتطبيق الأندرويد
 * ============================================================================ */
const OFFLINE_DB_NAME = 'epse_offline_library_v1';
const OFFLINE_STORE = 'items';
let _offlineDbPromise = null;

function openOfflineDB() {
  if (_offlineDbPromise) return _offlineDbPromise;
  _offlineDbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('المتصفح لا يدعم التخزين أوفلاين (IndexedDB).'));
    }
    const req = indexedDB.open(OFFLINE_DB_NAME, 1);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORE)) {
        db.createObjectStore(OFFLINE_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('تعذر فتح قاعدة بيانات أوفلاين.'));
  });
  return _offlineDbPromise;
}

async function idbPutOfflineItem(record) {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readwrite');
    tx.objectStore(OFFLINE_STORE).put(record);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('فشل الحفظ على ذاكرة الجهاز.'));
  });
}

async function idbGetOfflineItem(key) {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readonly');
    const req = tx.objectStore(OFFLINE_STORE).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbDeleteOfflineItem(key) {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readwrite');
    tx.objectStore(OFFLINE_STORE).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbClearAllOfflineItems() {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readwrite');
    tx.objectStore(OFFLINE_STORE).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetAllOfflineMeta() {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readonly');
    const store = tx.objectStore(OFFLINE_STORE);
    const items = [];
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = e => {
      const cursor = e.target.result;
      if (cursor) {
        const v = cursor.value;
        items.push({
          key: v.key,
          itemType: v.itemType,
          itemId: v.itemId,
          subjectId: v.subjectId || '',
          subjectName: v.subjectName || '',
          category: v.category || '',
          title: v.title || '',
          mimeType: v.mimeType || '',
          sizeBytes: Number(v.sizeBytes || 0),
          savedAt: Number(v.savedAt || 0),
          storageMode: v.storageMode || 'idb'
        });
        cursor.continue();
      } else {
        resolve(items);
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  });
}

function initOfflineEngine() {
  if (typeof pdfjsLib !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }
  updateOnlineStatusUI();
  window.addEventListener('online', () => {
    updateOnlineStatusUI();
    showToast('عاد الاتصال بالإنترنت، جاري تحديث البيانات...', 'success');
    if (APP_STATE.token) loadAppData(false);
  });
  window.addEventListener('offline', () => {
    updateOnlineStatusUI();
    showToast('انقطع الاتصال بالإنترنت — تم تفعيل وضع أوفلاين.', 'info');
  });

  // Callbacks من تطبيق الأندرويد لمتابعة شريط تقدم التحميل (%) واكتمال الحفظ أوفلاين
  window.onAndroidOfflineProgress = (key, title, pct, downloadedBytes, totalBytes, statusText) => {
    updateDownloadProgressBar(
      key,
      title,
      Number(pct),
      Number(downloadedBytes || 0),
      Number(totalBytes || 0),
      statusText || 'جاري التحميل أوفلاين على الهاتف...',
      'android'
    );
  };
  window.onAndroidOfflineSaved = (key, title, sizeBytes) => {
    completeDownloadProgressBar(key, title, Number(sizeBytes || 0));
    refreshOfflineIndex().then(() => {
      showToast(`تم حفظ "${title}" للتشغيل أوفلاين على الهاتف!`, 'success');
    });
  };
  window.onAndroidOfflineFailed = (key, errMsg) => {
    if (APP_STATE.activeDownloadKey === key) hideDownloadProgressBar();
    showToast(errMsg || 'تعذر حفظ الملف أوفلاين على الهاتف.', 'error');
  };
  window.onAndroidUpdateProgress = (pct, downloadedBytes, totalBytes) => {
    updateDownloadProgressBar(
      'AppUpdate',
      'تحديث تطبيق منصة هندسة الطاقة',
      Number(pct),
      Number(downloadedBytes || 0),
      Number(totalBytes || 0),
      'جاري تحميل التحديث الجديد...',
      'android-update'
    );
  };
  window.onAndroidUpdateFinished = (success) => {
    if (success) {
      completeDownloadProgressBar('AppUpdate', 'تحديث التطبيق جاهز للتثبيت', 0);
    } else {
      hideDownloadProgressBar();
    }
  };

  refreshOfflineIndex();
}

function updateOnlineStatusUI() {
  const isOffline = !navigator.onLine;
  const banner = document.getElementById('offlineStatusBanner');
  if (banner) banner.classList.toggle('hidden', !isOffline);
  const dot = document.getElementById('syncStatusDot');
  const txt = document.getElementById('syncStatusText');
  if (dot && txt) {
    if (isOffline) {
      dot.classList.add('syncing');
      txt.textContent = 'وضع أوفلاين';
    } else {
      dot.classList.remove('syncing');
      txt.textContent = 'متصل ومحدّث';
    }
  }
}

async function refreshOfflineIndex() {
  const map = {};
  try {
    const idbItems = await idbGetAllOfflineMeta();
    idbItems.forEach(item => { map[item.key] = item; });
  } catch (e) {}

  // دمج الملفات المحفوظة عبر الذاكرة المحلية لتطبيق الأندرويد (للفيديوهات الكبيرة)
  if (window.AndroidApp && typeof window.AndroidApp.listOfflineMediaJson === 'function') {
    try {
      const raw = window.AndroidApp.listOfflineMediaJson();
      const arr = JSON.parse(raw || '[]');
      arr.forEach(item => {
        if (item && item.key) {
          map[item.key] = Object.assign({ storageMode: 'android' }, item);
        }
      });
    } catch (e) {}
  }

  APP_STATE.offlineIndex = map;
  const count = Object.keys(map).length;
  const badge = document.getElementById('offlineSavedBadge');
  if (badge) {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.classList.toggle('hidden', count === 0);
  }

  if (APP_STATE.currentPage === 'subject-detail' && APP_STATE.selectedSubjectId) {
    renderSubjectDetail(APP_STATE.selectedSubjectId);
  }
  const offModal = document.getElementById('offlineLibraryModal');
  if (offModal && !offModal.classList.contains('hidden')) {
    renderOfflineLibraryList();
  }
}

function isOfflineItemSaved(itemType, itemId) {
  return !!APP_STATE.offlineIndex[`${itemType}:${itemId}`];
}

function getVideoOfflineSourceUrl(v) {
  if (!v) return '';
  if (v.OfflineUrl && String(v.OfflineUrl).trim()) return String(v.OfflineUrl).trim();
  const u = String(v.VideoUrl || '').trim();
  if (!u) return '';
  if (extractYoutubeId(u) || extractYoutubePlaylistId(u) || /youtube\.com|youtu\.be/i.test(u)) {
    return '';
  }
  return u;
}

function base64ToBlob(base64, mimeType) {
  const bin = atob(base64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

function formatBytesSize(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / (1024 * 1024)).toFixed(2) + ' MB';
}

function extractDriveIdClient(url) {
  if (!url) return '';
  const patterns = [/\/file\/d\/([a-zA-Z0-9_-]+)/, /\/d\/([a-zA-Z0-9_-]+)/, /[?&]id=([a-zA-Z0-9_-]+)/];
  for (const p of patterns) {
    const m = String(url).match(p);
    if (m && m[1]) return m[1];
  }
  return '';
}

function buildDriveMediaApiUrl(driveId, apiKey) {
  return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?alt=media&key=${encodeURIComponent(apiKey)}`;
}

function buildDriveDirectFallbackUrl(driveId) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`;
}

async function fetchBlobWithProgress(url, onProgress, options = {}) {
  const fetchOpts = { mode: 'cors' };
  if (options.signal) fetchOpts.signal = options.signal;
  const resp = await fetch(url, fetchOpts);
  if (!resp.ok) {
    let errDetail = 'HTTP ' + resp.status;
    try {
      const txt = await resp.text();
      const parsed = JSON.parse(txt);
      if (parsed && parsed.error && parsed.error.message) errDetail = parsed.error.message;
    } catch (e) {}
    throw new Error('فشل التحميل (' + errDetail + ')');
  }
  const total = Number(resp.headers.get('content-length') || options.knownTotalBytes || 0);
  const contentType = resp.headers.get('content-type') || options.fallbackMime || 'application/octet-stream';

  if (resp.body && typeof resp.body.getReader === 'function') {
    const reader = resp.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (onProgress) {
        const pct = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0;
        onProgress(pct, received, total);
      }
    }
    return new Blob(chunks, { type: contentType });
  }
  return await resp.blob();
}

async function fetchDriveFileViaApiKey(driveId, fallbackMime, title, signal, progressKey = '') {
  const apiKey = String(APP_STATE.driveApiKey || '').trim();
  if (!apiKey) throw new Error('مفتاح Google Drive API غير مضبوط.');

  // 1. جلب بيانات الملف (الحجم والنوع) للتأكد من صلاحية المشاركة وحساب النسبة المئوية بدقة
  let knownSize = 0;
  let mimeType = fallbackMime || 'application/octet-stream';
  const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,name,size,mimeType&key=${encodeURIComponent(apiKey)}`;
  const metaResp = await fetch(metaUrl, { mode: 'cors', signal });
  if (!metaResp.ok) {
    let msg = 'HTTP ' + metaResp.status;
    try {
      const j = await metaResp.json();
      if (j && j.error && j.error.message) msg = j.error.message;
    } catch (e) {}
    if (metaResp.status === 404) {
      throw new Error('الملف غير متاح للعامة على Google Drive — تأكد من ضبط المشاركة إلى "أي شخص لديه الرابط (عارض)".');
    }
    if (metaResp.status === 403 || metaResp.status === 400) {
      throw new Error('تحقق من تفعيل Google Drive API وصحة المفتاح وقيود الدومين: ' + msg);
    }
    throw new Error('تعذر قراءة بيانات الملف من Drive: ' + msg);
  }
  const meta = await metaResp.json();
  if (meta && meta.size) knownSize = Number(meta.size);
  if (meta && meta.mimeType) mimeType = meta.mimeType;

  if (progressKey) {
    updateDownloadProgressBar(progressKey, title, 0, 0, knownSize, 'جاري التحميل المباشر...', 'web');
  }

  // 2. تحميل مباشر من سيرفرات جوجل لجهاز المستخدم مع تحديث شريط النسبة المئوية (%)
  const mediaUrl = buildDriveMediaApiUrl(driveId, apiKey);
  let lastPaint = 0;
  const blob = await fetchBlobWithProgress(
    mediaUrl,
    (pct, rec, tot) => {
      const now = Date.now();
      if (now - lastPaint < 110 && pct < 100) return;
      lastPaint = now;
      if (progressKey) {
        updateDownloadProgressBar(progressKey, title, tot > 0 ? pct : -1, rec, tot, 'جاري التحميل أوفلاين...', 'web');
      }
    },
    { signal, knownTotalBytes: knownSize, fallbackMime: mimeType }
  );

  if (blob.type && blob.type.includes('text/html') && blob.size < 200000) {
    throw new Error('استجاب Google Drive بصفحة خطأ بدلاً من الملف. تأكد من صلاحية المشاركة العامة للملف.');
  }
  return blob;
}

/* --- حفظ ملف PDF أوفلاين (ويب + آيفون + أندرويد مع شريط نسبة مئوية حي %) --- */
async function savePdfForOffline(fileId) {
  if (!navigator.onLine) return showToast('اتصل بالإنترنت أولاً لحفظ الملف أوفلاين.', 'error');
  const f = APP_STATE.files.find(x => x.ID === fileId);
  if (!f) return;

  const key = `File:${f.ID}`;
  const subName = getSubjectName(f.SubjectID);
  const driveId = f.DriveFileID || extractDriveIdClient(f.DriveUrl);
  const apiKey = String(APP_STATE.driveApiKey || '').trim();

  const controller = new AbortController();
  APP_STATE.activeDownloadAbort = controller;
  updateDownloadProgressBar(key, f.Title, -1, 0, 0, 'جاري تجهيز تحميل ملف PDF...', 'web');

  try {
    let blob = null;
    if (driveId) {
      if (apiKey) {
        try {
          blob = await fetchDriveFileViaApiKey(driveId, 'application/pdf', f.Title, controller.signal, key);
        } catch (driveApiErr) {
          if (controller.signal.aborted) return;
          updateDownloadProgressBar(key, f.Title, -1, 0, 0, 'جاري السحب عبر الخادم الاحتياطي...', 'web');
          const res = await callApi('getFileContent', { fileId: f.ID });
          if (res.success) {
            blob = base64ToBlob(res.base64Data, res.mimeType || 'application/pdf');
          } else {
            throw driveApiErr;
          }
        }
      } else {
        const res = await callApi('getFileContent', { fileId: f.ID });
        if (!res.success) {
          hideDownloadProgressBar();
          if (res.tooLarge && window.AndroidApp && typeof window.AndroidApp.downloadOfflineMedia === 'function') {
            updateDownloadProgressBar(key, f.Title, -1, 0, 0, 'بدأ التحميل المباشر على الهاتف...', 'android');
            window.AndroidApp.downloadOfflineMedia(key, 'File', f.ID, f.SubjectID, subName, f.Category, f.Title, buildDriveDirectFallbackUrl(driveId), 'application/pdf');
            return;
          }
          return showToast(res.message || 'تعذر تحميل الملف. لتفعيل الأحجام الكبيرة أضف Google Drive API Key من لوحة الأدمن.', 'error');
        }
        blob = base64ToBlob(res.base64Data, res.mimeType || 'application/pdf');
      }
    } else if (f.DriveUrl) {
      try {
        let lastPaint = 0;
        blob = await fetchBlobWithProgress(
          f.DriveUrl,
          (pct, rec, tot) => {
            const now = Date.now();
            if (now - lastPaint < 110 && pct < 100) return;
            lastPaint = now;
            updateDownloadProgressBar(key, f.Title, tot > 0 ? pct : -1, rec, tot, 'جاري التحميل أوفلاين...', 'web');
          },
          { signal: controller.signal, fallbackMime: 'application/pdf' }
        );
      } catch (corsErr) {
        if (controller.signal.aborted) return;
        hideDownloadProgressBar();
        if (window.AndroidApp && typeof window.AndroidApp.downloadOfflineMedia === 'function') {
          updateDownloadProgressBar(key, f.Title, -1, 0, 0, 'بدأ التحميل المباشر على الهاتف...', 'android');
          window.AndroidApp.downloadOfflineMedia(key, 'File', f.ID, f.SubjectID, subName, f.Category, f.Title, f.DriveUrl, 'application/pdf');
          return;
        }
        return showToast('المصدر الخارجي يمنع الحفظ المباشر من المتصفح. يمكنك تحميله ثم استيراده في "مكتبتي أوفلاين".', 'error');
      }
    }

    if (controller.signal.aborted) return;
    if (!blob) throw new Error('لم يتم الحصول على بيانات الملف.');

    updateDownloadProgressBar(key, f.Title, 99, blob.size, blob.size, 'جاري الحفظ على ذاكرة الجهاز...', 'web');

    await idbPutOfflineItem({
      key,
      itemType: 'File',
      itemId: f.ID,
      subjectId: f.SubjectID,
      subjectName: subName,
      category: f.Category || 'ملفات PDF',
      title: f.Title,
      mimeType: 'application/pdf',
      sizeBytes: blob.size,
      savedAt: Date.now(),
      storageMode: 'idb',
      blob
    });

    completeDownloadProgressBar(key, f.Title, blob.size);
    await refreshOfflineIndex();
    showToast(`تم حفظ "${f.Title}" أوفلاين بنجاح (${formatBytesSize(blob.size)})!`, 'success');
  } catch (err) {
    if (controller.signal.aborted) return;
    hideDownloadProgressBar();
    showToast('تعذر حفظ الملف أوفلاين: ' + err.message, 'error');
  }
}

/* --- حفظ فيديو أوفلاين (MP4 مباشر أو Google Drive بأي حجم — ويب + آيفون + أندرويد مع شريط %) --- */
async function saveVideoForOffline(videoId) {
  if (!navigator.onLine) return showToast('اتصل بالإنترنت أولاً لحفظ الفيديو أوفلاين.', 'error');
  const v = APP_STATE.videos.find(x => x.ID === videoId);
  if (!v) return;

  const srcUrl = getVideoOfflineSourceUrl(v);
  if (!srcUrl) {
    return showToast('روابط يوتيوب لا يمكن حفظها أوفلاين داخل المتصفح. أضف رابط MP4 مباشر أو Google Drive للفيديو من لوحة الأدمن.', 'info');
  }

  const key = `Video:${v.ID}`;
  const subName = getSubjectName(v.SubjectID);
  const driveId = extractDriveIdClient(srcUrl);
  const apiKey = String(APP_STATE.driveApiKey || '').trim();

  // على تطبيق الأندرويد: التحميل الأصلي في الخلفية بأي حجم + عرض شريط النسبة المئوية الحي (%)
  if (window.AndroidApp && typeof window.AndroidApp.downloadOfflineMedia === 'function') {
    const dlUrl = driveId
      ? (apiKey ? buildDriveMediaApiUrl(driveId, apiKey) : buildDriveDirectFallbackUrl(driveId))
      : srcUrl;
    updateDownloadProgressBar(key, v.Title, -1, 0, 0, 'جاري الاتصال وبدء التحميل على الهاتف...', 'android');
    window.AndroidApp.downloadOfflineMedia(key, 'Video', v.ID, v.SubjectID, subName, v.Category || 'فيديو', v.Title, dlUrl, 'video/mp4');
    return;
  }

  // على المتصفح والآيفون (Safari / PWA): التحميل المباشر مع شريط % وحفظه في IndexedDB
  const controller = new AbortController();
  APP_STATE.activeDownloadAbort = controller;
  updateDownloadProgressBar(key, v.Title, -1, 0, 0, 'جاري تجهيز تحميل الفيديو...', 'web');

  try {
    let blob = null;
    if (driveId) {
      if (apiKey) {
        blob = await fetchDriveFileViaApiKey(driveId, 'video/mp4', v.Title, controller.signal, key);
      } else {
        const res = await callApi('getFileContent', { videoId: v.ID, driveFileId: driveId });
        if (!res.success) {
          hideDownloadProgressBar();
          const hint = res.tooLarge
            ? `حجم الفيديو (${res.sizeMB} MB) أكبر من 35 MB. لتفعيله أوفلاين على المتصفح والآيفون أضف مفتاح Google Drive API المجاني من لوحة الأدمن ← إعدادات أوفلاين (Drive).`
            : (res.message || 'تعذر تحميل الفيديو من Google Drive.');
          return showToast(hint, 'error');
        }
        blob = base64ToBlob(res.base64Data, res.mimeType || 'video/mp4');
      }
    } else {
      let lastPaint = 0;
      blob = await fetchBlobWithProgress(
        srcUrl,
        (pct, rec, tot) => {
          const now = Date.now();
          if (now - lastPaint < 110 && pct < 100) return;
          lastPaint = now;
          updateDownloadProgressBar(key, v.Title, tot > 0 ? pct : -1, rec, tot, 'جاري تحميل الفيديو أوفلاين...', 'web');
        },
        { signal: controller.signal, fallbackMime: 'video/mp4' }
      );
    }

    if (controller.signal.aborted) return;
    if (!blob) throw new Error('لم يتم الحصول على بيانات الفيديو.');

    updateDownloadProgressBar(key, v.Title, 99, blob.size, blob.size, 'جاري حفظ الفيديو على ذاكرة الجهاز...', 'web');

    await idbPutOfflineItem({
      key,
      itemType: 'Video',
      itemId: v.ID,
      subjectId: v.SubjectID,
      subjectName: subName,
      category: v.Category || 'فيديوهات',
      title: v.Title,
      mimeType: blob.type || 'video/mp4',
      sizeBytes: blob.size,
      savedAt: Date.now(),
      storageMode: 'idb',
      blob
    });

    completeDownloadProgressBar(key, v.Title, blob.size);
    await refreshOfflineIndex();
    showToast(`تم حفظ الفيديو "${v.Title}" للتشغيل أوفلاين (${formatBytesSize(blob.size)})!`, 'success');
  } catch (err) {
    if (controller.signal.aborted) return;
    hideDownloadProgressBar();
    showToast('تعذر حفظ الفيديو أوفلاين: ' + err.message, 'error');
  }
}

/* --- تشغيل مباشر لفيديو MP4 أونلاين --- */
function openDirectVideoStream(title, url) {
  const driveId = extractDriveIdClient(url);
  document.getElementById('mediaModalTitle').textContent = title;
  const extLink = document.getElementById('mediaExternalLink');
  extLink.href = url;
  extLink.classList.remove('hidden');

  if (driveId) {
    document.getElementById('mediaModalBody').innerHTML =
      `<iframe src="https://drive.google.com/file/d/${driveId}/preview" allow="autoplay; fullscreen"></iframe>`;
  } else {
    document.getElementById('mediaModalBody').innerHTML = `
      <div class="offline-video-wrap">
        <video controls autoplay playsinline webkit-playsinline src="${escapeHtml(url)}"></video>
      </div>`;
  }
  document.getElementById('mediaModal').classList.remove('hidden');
}

/* --- فتح / تشغيل أي ملف PDF أو فيديو محفوظ أوفلاين (يعمل بدون إنترنت 100%) --- */
async function openOfflineMediaItem(itemType, itemId) {
  const key = `${itemType}:${itemId}`;
  const meta = APP_STATE.offlineIndex[key];

  // إذا كان محفوظاً في الذاكرة الأصلية لتطبيق الأندرويد
  if (meta && meta.storageMode === 'android' && window.AndroidApp && typeof window.AndroidApp.openOfflineMedia === 'function') {
    window.AndroidApp.openOfflineMedia(key);
    return;
  }

  try {
    const rec = await idbGetOfflineItem(key);
    if (!rec || !rec.blob) {
      showToast('لم يتم العثور على الملف المحفوظ على هذا الجهاز.', 'error');
      await refreshOfflineIndex();
      return;
    }

    if (APP_STATE.activeMediaObjectUrl) {
      try { URL.revokeObjectURL(APP_STATE.activeMediaObjectUrl); } catch (e) {}
      APP_STATE.activeMediaObjectUrl = null;
    }

    document.getElementById('mediaModalTitle').textContent = `${rec.title} (أوفلاين)`;
    const extLink = document.getElementById('mediaExternalLink');
    extLink.classList.add('hidden');

    if (rec.itemType === 'Video' || (rec.mimeType && rec.mimeType.startsWith('video/'))) {
      const objUrl = URL.createObjectURL(rec.blob);
      APP_STATE.activeMediaObjectUrl = objUrl;
      document.getElementById('mediaModalBody').innerHTML = `
        <div class="offline-video-wrap">
          <video controls autoplay playsinline webkit-playsinline preload="metadata" src="${objUrl}"></video>
        </div>`;
      document.getElementById('mediaModal').classList.remove('hidden');
      return;
    }

    // عرض ملف PDF أوفلاين باستخدام PDF.js Canvas (يعمل 100% على آيفون وأندرويد ومتصفح)
    await openOfflinePdfCanvasModal(rec.blob, rec.title);
  } catch (err) {
    showToast('تعذر فتح الملف أوفلاين: ' + err.message, 'error');
  }
}

async function openOfflinePdfCanvasModal(pdfBlob, title) {
  const body = document.getElementById('mediaModalBody');
  const objUrl = URL.createObjectURL(pdfBlob);
  APP_STATE.activeMediaObjectUrl = objUrl;

  if (typeof pdfjsLib === 'undefined') {
    // Fallback إذا لم تُحمّل مكتبة PDF.js بعد
    body.innerHTML = `<iframe src="${objUrl}"></iframe>`;
    document.getElementById('mediaModal').classList.remove('hidden');
    return;
  }

  APP_STATE.offlinePdfScale = window.innerWidth < 768 ? 1.15 : 1.45;
  body.innerHTML = `
    <div class="offline-pdf-viewer">
      <div class="offline-pdf-toolbar">
        <div class="offline-pdf-toolbar-group">
          <span id="offlinePdfPageInfo">جاري فتح الملف...</span>
        </div>
        <div class="offline-pdf-toolbar-group">
          <button type="button" class="pdf-tool-btn" onclick="zoomOfflinePdf(-0.2)" title="تصغير"><i class="fa-solid fa-magnifying-glass-minus"></i></button>
          <button type="button" class="pdf-tool-btn" onclick="zoomOfflinePdf(0.2)" title="تكبير"><i class="fa-solid fa-magnifying-glass-plus"></i></button>
        </div>
      </div>
      <div class="offline-pdf-pages" id="offlinePdfPagesContainer">
        <div class="spinner-ring" style="margin-top:40px;"></div>
      </div>
    </div>`;
  document.getElementById('mediaModal').classList.remove('hidden');

  try {
    const arrBuf = await pdfBlob.arrayBuffer();
    const pdfDoc = await pdfjsLib.getDocument({ data: arrBuf }).promise;
    APP_STATE.offlinePdfDoc = pdfDoc;
    await renderAllOfflinePdfPages();
  } catch (err) {
    body.innerHTML = `<iframe src="${objUrl}"></iframe>`;
  }
}

async function renderAllOfflinePdfPages() {
  const pdfDoc = APP_STATE.offlinePdfDoc;
  const container = document.getElementById('offlinePdfPagesContainer');
  const infoEl = document.getElementById('offlinePdfPageInfo');
  if (!pdfDoc || !container) return;

  const numPages = pdfDoc.numPages;
  if (infoEl) infoEl.textContent = `عدد الصفحات: ${numPages} • وضع أوفلاين`;
  container.innerHTML = '';

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (let p = 1; p <= numPages; p++) {
    if (APP_STATE.offlinePdfDoc !== pdfDoc) return; // أُغلق العارض
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: APP_STATE.offlinePdfScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = Math.floor(viewport.width) + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    container.appendChild(canvas);
    await page.render({ canvasContext: ctx, viewport }).promise;
  }
}

function zoomOfflinePdf(delta) {
  if (!APP_STATE.offlinePdfDoc) return;
  APP_STATE.offlinePdfScale = Math.max(0.7, Math.min(2.6, APP_STATE.offlinePdfScale + delta));
  renderAllOfflinePdfPages();
}

/* --- حذف ملف محفوظ أوفلاين --- */
async function removeOfflineMediaItem(itemType, itemId) {
  const key = `${itemType}:${itemId}`;
  if (!confirm('هل تريد حذف النسخة المحفوظة أوفلاين من هذا الجهاز؟')) return;
  const meta = APP_STATE.offlineIndex[key];
  if (meta && meta.storageMode === 'android' && window.AndroidApp && typeof window.AndroidApp.deleteOfflineMedia === 'function') {
    window.AndroidApp.deleteOfflineMedia(key);
  }
  try { await idbDeleteOfflineItem(key); } catch (e) {}
  await refreshOfflineIndex();
  showToast('تم حذف النسخة المحفوظة أوفلاين وتوفير المساحة.', 'info');
}

/* --- نافذة مكتبتي أوفلاين + استيراد ملف/فيديو من الجهاز --- */
function openOfflineLibraryModal() {
  refreshOfflineIndex().then(() => {
    renderOfflineLibraryList();
    document.getElementById('offlineLibraryModal').classList.remove('hidden');
  });
}

function closeOfflineLibraryModal() {
  document.getElementById('offlineLibraryModal').classList.add('hidden');
}

function setOfflineFilter(f) {
  APP_STATE.offlineFilter = f;
  document.querySelectorAll('[data-offfilter]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.offfilter === f);
  });
  renderOfflineLibraryList();
}

function renderOfflineLibraryList() {
  const box = document.getElementById('offlineLibraryList');
  const usageEl = document.getElementById('offlineStorageUsageLabel');
  if (!box) return;

  const all = Object.values(APP_STATE.offlineIndex || {}).sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0));
  const totalBytes = all.reduce((s, x) => s + Number(x.sizeBytes || 0), 0);
  if (usageEl) usageEl.textContent = `المحفوظات: ${all.length} • المساحة: ${formatBytesSize(totalBytes)}`;

  const filter = APP_STATE.offlineFilter || 'all';
  const list = all.filter(x => filter === 'all' || x.itemType === filter);

  if (!list.length) {
    box.innerHTML = `
      <div class="empty-state">
        <i class="fa-solid fa-cloud-arrow-down"></i>
        <p>لا توجد ملفات أو فيديوهات محفوظة أوفلاين بعد.<br>اضغط <strong>«حفظ أوفلاين»</strong> بجانب أي ملف PDF أو فيديو داخل المواد، أو استورد ملفاً من جهازك.</p>
      </div>`;
    return;
  }

  box.innerHTML = list.map(item => {
    const isVid = item.itemType === 'Video';
    return `
      <div class="offline-lib-item">
        <div class="offline-lib-info">
          <div class="offline-lib-icon ${isVid ? 'is-vid' : 'is-pdf'}">
            <i class="fa-solid ${isVid ? 'fa-circle-play' : 'fa-file-pdf'}"></i>
          </div>
          <div class="offline-lib-meta">
            <strong>${escapeHtml(item.title)}</strong>
            <small>${escapeHtml(item.subjectName || 'محفوظ محلياً')} • ${escapeHtml(item.category || (isVid ? 'فيديو' : 'PDF'))} • ${formatBytesSize(item.sizeBytes)}</small>
          </div>
        </div>
        <div class="offline-lib-actions">
          <button type="button" class="btn btn-success btn-xs" onclick="closeOfflineLibraryModal(); openOfflineMediaItem('${escapeJsArg(item.itemType)}', '${escapeJsArg(item.itemId)}');">
            <i class="fa-solid ${isVid ? 'fa-play' : 'fa-book-open'}"></i> ${isVid ? 'تشغيل' : 'فتح'}
          </button>
          <button type="button" class="btn btn-danger btn-xs" onclick="removeOfflineMediaItem('${escapeJsArg(item.itemType)}', '${escapeJsArg(item.itemId)}')">
            <i class="fa-regular fa-trash-can"></i>
          </button>
        </div>
      </div>`;
  }).join('');
}

async function handleImportLocalOfflineFile(e) {
  const file = e && e.target && e.target.files ? e.target.files[0] : null;
  if (e && e.target) e.target.value = '';
  if (!file) return;

  const isVid = file.type && file.type.startsWith('video/');
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isVid && !isPdf) {
    return showToast('يرجى اختيار ملف PDF أو فيديو (MP4 / WebM / MOV).', 'error');
  }

  const itemType = isVid ? 'Video' : 'File';
  const itemId = 'local_' + Date.now();
  const key = `${itemType}:${itemId}`;

  showLoader('جاري حفظ الملف في مكتبتك أوفلاين...');
  try {
    await idbPutOfflineItem({
      key,
      itemType,
      itemId,
      subjectId: '',
      subjectName: 'ملف مستورد من جهازك',
      category: isVid ? 'فيديو محلي' : 'PDF محلي',
      title: file.name.replace(/\.[^/.]+$/, ''),
      mimeType: file.type || (isVid ? 'video/mp4' : 'application/pdf'),
      sizeBytes: file.size,
      savedAt: Date.now(),
      storageMode: 'idb',
      blob: file
    });
    hideLoader();
    await refreshOfflineIndex();
    showToast(`تمت إضافة "${file.name}" إلى مكتبتك أوفلاين بنجاح!`, 'success');
  } catch (err) {
    hideLoader();
    showToast('تعذر حفظ الملف على الجهاز: ' + err.message, 'error');
  }
}

async function clearAllOfflineMedia() {
  if (!confirm('هل تريد حذف جميع الملفات والفيديوهات المحفوظة أوفلاين من هذا الجهاز؟')) return;
  if (window.AndroidApp && typeof window.AndroidApp.clearAllOfflineMedia === 'function') {
    window.AndroidApp.clearAllOfflineMedia();
  }
  try { await idbClearAllOfflineItems(); } catch (e) {}
  await refreshOfflineIndex();
  showToast('تم تفريغ الذاكرة المحفوظة أوفلاين بنجاح.', 'info');
}


/* ============================================================================
 * إعدادات Google Drive API Key في لوحة الأدمن (للأحجام الكبيرة أوفلاين — v6.3)
 * ============================================================================ */
function renderAdminDriveApiSection() {
  const key = String(APP_STATE.driveApiKey || '').trim();
  const badge = document.getElementById('adminDriveKeyStatusBadge');
  if (badge) {
    if (key) {
      badge.textContent = 'مُفعّل — يدعم الأحجام الكبيرة (150MB+)';
      badge.className = 'code-pill green';
    } else {
      badge.textContent = 'غير مضبوط (الحد 35 MB)';
      badge.className = 'code-pill amber';
    }
  }
  const inp = document.getElementById('driveApiKeyInput');
  if (inp && !inp.value && key) {
    inp.value = key;
  }
}

async function handleSaveDriveApiKey(e) {
  e.preventDefault();
  const apiKey = (document.getElementById('driveApiKeyInput')?.value || '').trim();
  showLoader('جاري حفظ إعدادات Google Drive API...');
  try {
    const res = await callApi('saveDriveApiKey', { apiKey });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      APP_STATE.driveApiKey = res.driveApiKey || '';
      renderAdminDriveApiSection();
      loadAppData(false);
    }
  } catch (err) {
    hideLoader();
    showToast(err.message, 'error');
  }
}

async function testDriveApiKeyConnection() {
  const apiKey = (document.getElementById('driveApiKeyInput')?.value || '').trim();
  if (!apiKey) {
    return showToast('أدخل مفتاح Google Drive API Key أولاً.', 'error');
  }

  let testDriveId = extractDriveIdClient(document.getElementById('driveTestFileInput')?.value || '');
  if (!testDriveId) {
    const rawTest = (document.getElementById('driveTestFileInput')?.value || '').trim();
    if (rawTest && /^[a-zA-Z0-9_-]{15,}$/.test(rawTest)) testDriveId = rawTest;
  }
  if (!testDriveId) {
    const sampleFile = APP_STATE.files.find(f => f.DriveFileID || extractDriveIdClient(f.DriveUrl));
    if (sampleFile) testDriveId = sampleFile.DriveFileID || extractDriveIdClient(sampleFile.DriveUrl);
  }
  if (!testDriveId) {
    const sampleVid = APP_STATE.videos.find(v => extractDriveIdClient(v.OfflineUrl || v.VideoUrl));
    if (sampleVid) testDriveId = extractDriveIdClient(sampleVid.OfflineUrl || sampleVid.VideoUrl);
  }

  if (!testDriveId) {
    return showToast('الصق رابط أي ملف أو فيديو عام على Google Drive في خانة الاختبار للتجربة.', 'info');
  }

  showLoader('جاري اختبار مفتاح Google Drive API...');
  try {
    const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(testDriveId)}?fields=id,name,size,mimeType&key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(metaUrl, { mode: 'cors' });
    const data = await resp.json();
    hideLoader();
    if (!resp.ok || data.error) {
      const errMsg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + resp.status);
      return showToast('فشل الاختبار: ' + errMsg, 'error');
    }
    SoundEngine.playNotificationAlert();
    const sizeText = data.size ? formatBytesSize(Number(data.size)) : 'حجم غير محدد';
    showToast(`المفتاح يعمل بنجاح 100%! تم قراءة الملف "${data.name}" (${sizeText}). اضغط الآن "حفظ وتفعيل التحميل الكبير".`, 'success');
  } catch (err) {
    hideLoader();
    showToast('فشل الاتصال بـ Google Drive API: ' + err.message, 'error');
  }
}


/* ============================================================================
 * محرك شريط تقدم التحميل الحي بالنسبة المئوية (%) — ويب + آيفون + أندرويد (v6.4)
 * ============================================================================ */
let _dlHideTimer = null;

function sanitizeDomKey(key) {
  return String(key || '').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function renderInlineDownloadBarHtml(key) {
  const active = APP_STATE.activeDownloadProgress;
  const domId = 'dl-inline-' + sanitizeDomKey(key);
  if (!active || active.key !== key) {
    return `<div id="${domId}" class="item-inline-progress hidden"></div>`;
  }
  const hasPct = active.pct >= 0;
  const pctLabel = hasPct ? `${active.pct}%` : 'جاري التحميل...';
  const sizeStr = active.totalBytes > 0
    ? `${formatBytesSize(active.receivedBytes)} / ${formatBytesSize(active.totalBytes)}`
    : (active.receivedBytes > 0 ? formatBytesSize(active.receivedBytes) : '');
  return `
    <div id="${domId}" class="item-inline-progress">
      <div class="item-inline-prog-head">
        <span><i class="fa-solid fa-cloud-arrow-down"></i> ${escapeHtml(active.statusText || 'جاري التحميل...')} ${sizeStr ? '(' + sizeStr + ')' : ''}</span>
        <span>${pctLabel}</span>
      </div>
      <div class="item-inline-prog-track">
        <div class="item-inline-prog-fill ${hasPct ? '' : 'indeterminate'}" style="width:${hasPct ? active.pct : 35}%"></div>
      </div>
    </div>`;
}

function updateDownloadProgressBar(key, title, pct, receivedBytes = 0, totalBytes = 0, statusText = 'جاري التحميل...', mode = 'web') {
  if (_dlHideTimer) {
    clearTimeout(_dlHideTimer);
    _dlHideTimer = null;
  }

  const prevKey = APP_STATE.activeDownloadKey;
  if (prevKey && prevKey !== key) {
    const oldInline = document.getElementById('dl-inline-' + sanitizeDomKey(prevKey));
    if (oldInline) oldInline.classList.add('hidden');
  }

  const cleanPct = (typeof pct === 'number' && !isNaN(pct) && pct >= 0) ? Math.min(100, Math.round(pct)) : -1;
  APP_STATE.activeDownloadKey = key;
  APP_STATE.activeDownloadMode = mode;
  APP_STATE.activeDownloadProgress = { key, title, pct: cleanPct, receivedBytes, totalBytes, statusText };

  const card = document.getElementById('downloadProgressCard');
  const titleEl = document.getElementById('dlProgTitle');
  const statusEl = document.getElementById('dlProgStatus');
  const pctEl = document.getElementById('dlProgPct');
  const fillEl = document.getElementById('dlProgFill');
  const sizeEl = document.getElementById('dlProgSizeText');
  const cancelBtn = document.getElementById('dlProgCancelBtn');

  if (titleEl) titleEl.textContent = title || 'جاري التحميل...';
  if (statusEl) statusEl.textContent = statusText || 'جاري التحميل...';
  if (pctEl) pctEl.textContent = cleanPct >= 0 ? `${cleanPct}%` : '...';
  if (fillEl) {
    fillEl.classList.remove('is-done');
    fillEl.classList.toggle('indeterminate', cleanPct < 0);
    if (cleanPct >= 0) fillEl.style.width = cleanPct + '%';
  }
  if (sizeEl) {
    if (totalBytes > 0) {
      sizeEl.textContent = `${formatBytesSize(receivedBytes)} / ${formatBytesSize(totalBytes)}`;
    } else if (receivedBytes > 0) {
      sizeEl.textContent = `تم تحميل ${formatBytesSize(receivedBytes)}`;
    } else {
      sizeEl.textContent = 'جاري الاتصال بالخادم...';
    }
  }
  if (cancelBtn) {
    cancelBtn.classList.toggle('hidden', mode === 'android-update');
  }
  if (card) card.classList.remove('hidden');

  // تحديث الشريط المصغّر المدمج داخل بطاقة الفيديو/الملف مباشرة
  const inlineBox = document.getElementById('dl-inline-' + sanitizeDomKey(key));
  if (inlineBox) {
    const sizeStr = totalBytes > 0
      ? `${formatBytesSize(receivedBytes)} / ${formatBytesSize(totalBytes)}`
      : (receivedBytes > 0 ? formatBytesSize(receivedBytes) : '');
    inlineBox.classList.remove('hidden');
    inlineBox.innerHTML = `
      <div class="item-inline-prog-head">
        <span><i class="fa-solid fa-cloud-arrow-down"></i> ${escapeHtml(statusText || 'جاري التحميل...')} ${sizeStr ? '(' + sizeStr + ')' : ''}</span>
        <span>${cleanPct >= 0 ? cleanPct + '%' : '...'}</span>
      </div>
      <div class="item-inline-prog-track">
        <div class="item-inline-prog-fill ${cleanPct >= 0 ? '' : 'indeterminate'}" style="width:${cleanPct >= 0 ? cleanPct : 35}%"></div>
      </div>`;
  }
}

function completeDownloadProgressBar(key, title, sizeBytes = 0) {
  updateDownloadProgressBar(key, title, 100, sizeBytes, sizeBytes, 'اكتمل التحميل والحفظ بنجاح ✓', APP_STATE.activeDownloadMode || 'web');
  const fillEl = document.getElementById('dlProgFill');
  if (fillEl) {
    fillEl.classList.remove('indeterminate');
    fillEl.classList.add('is-done');
    fillEl.style.width = '100%';
  }
  _dlHideTimer = setTimeout(() => {
    hideDownloadProgressBar();
  }, 1800);
}

function hideDownloadProgressBar() {
  if (_dlHideTimer) {
    clearTimeout(_dlHideTimer);
    _dlHideTimer = null;
  }
  const prevKey = APP_STATE.activeDownloadKey;
  if (prevKey) {
    const inlineBox = document.getElementById('dl-inline-' + sanitizeDomKey(prevKey));
    if (inlineBox) inlineBox.classList.add('hidden');
  }
  APP_STATE.activeDownloadKey = null;
  APP_STATE.activeDownloadMode = null;
  APP_STATE.activeDownloadProgress = null;
  APP_STATE.activeDownloadAbort = null;
  const card = document.getElementById('downloadProgressCard');
  if (card) card.classList.add('hidden');
}
