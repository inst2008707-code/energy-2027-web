const API_URL = 'https://script.google.com/macros/s/AKfycbweDiY7uinVooKWMujU-5MoOqJy8ZK06cxNHZ28LGw0mZd-AQDmVKY084gPZBWPSliU/exec';
const CACHE_STORAGE_KEY = 'epse_app_cache_v4';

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
  progressSet: new Set(),
  users: [],
  studentProfile: {
    selectedSubjects: [],
    semesters: []
  },
  scopeMode: 'mine', // 'mine' = موادي المختارة | 'all' = كل مواد الدفعة
  currentPage: 'home',
  selectedSubjectId: null,
  selectedAlarmEvent: null,
  countdownInterval: null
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
 * التشغيل الفوري فائق السرعة (0ms من الكاش المحلي + تحديث صامت في الخلفية)
 * ============================================================================ */
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  renderRegulationRefTable();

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

    applyAppDataToState(cached);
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

function initTheme() {
  const saved = localStorage.getItem('uni_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  updateThemeIcon(saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('uni_theme', next);
  updateThemeIcon(next);
}

function updateThemeIcon(theme) {
  const btn = document.getElementById('themeToggleBtn');
  if (btn) {
    btn.innerHTML = theme === 'dark'
      ? '<i class="fa-solid fa-sun"></i>'
      : '<i class="fa-solid fa-moon"></i>';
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
function showLoader(text) {
  document.getElementById('loaderText').textContent = text || 'جاري التحميل...';
  document.getElementById('globalLoader').classList.remove('hidden');
}

function hideLoader() {
  document.getElementById('globalLoader').classList.add('hidden');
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
    (ev.ExamScope ? `<div style="margin-top:4px;color:var(--accent);font-weight:700;">المقرر: ${escapeHtml(ev.ExamScope)}</div>` : '');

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

  const title = `⏰ تذكير: ${ev.Type} — ${subName}`;
  const body = ev.Type === 'تسليم تقرير'
    ? `انت عملت التقرير ده ولا لسه؟ موعد التسليم ${ev.Date} الساعة ${formatArabicTime(ev.Time)}. ${ev.ExamScope || ''}`
    : `استعد! موعد ${ev.Type} يوم ${ev.DayName || ''} ${ev.Date} الساعة ${formatArabicTime(ev.Time)}. ${ev.ExamScope || ''}`;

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
  APP_STATE.token = '';
  APP_STATE.user = null;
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
function applyAppDataToState(res) {
  APP_STATE.user = res.user;
  APP_STATE.subjects = res.subjects || [];
  APP_STATE.events = res.events || [];
  APP_STATE.files = res.files || [];
  APP_STATE.videos = res.videos || [];
  APP_STATE.resources = res.resources || [];
  APP_STATE.software = res.software || [];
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
  renderAllViews();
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
    applyAppDataToState(res);

    document.getElementById('authSection').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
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

  // إظهار لوحة الأدمن للـ Super Admin و Subject Admin
  document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', !isAdmin));
  // إخفاء تبويبات الـ Super Admin عن أدمن المواد المحددة
  document.querySelectorAll('.super-admin-only').forEach(el => el.classList.toggle('hidden', !isSuper));

  // إخفاء خيارات الكورسات من الفلاتر والقوائم لمن ليس له صلاحية الكورسات
  document.querySelectorAll('.course-option').forEach(opt => {
    opt.disabled = !canCourses;
    opt.hidden = !canCourses;
  });

  // بانر توضيحي لأدمن المواد المحددة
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
  APP_STATE.currentPage = page;

  document.querySelectorAll('.page-section').forEach(sec => sec.classList.add('hidden'));
  const target = document.getElementById('page-' + page);
  if (target) target.classList.remove('hidden');

  if (page === 'admin') {
    // إذا كان أدمن مواد محددة، نفتح له تبويب المواعيد افتراضياً بدلاً من تبويب المواد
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
  renderUrgentBanner();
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
  if (gpa >= 3.7) return { text: 'امتياز', color: '#10b981' };
  if (gpa >= 3.0) return { text: 'جيد جداً', color: '#3b82f6' };
  if (gpa >= 2.3) return { text: 'جيد', color: '#f59e0b' };
  if (gpa >= 2.0) return { text: 'مقبول', color: '#fb923c' };
  if (gpa > 0)    return { text: 'إنذار أكاديمي', color: '#ef4444' };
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
      <td><strong style="font-size:0.95rem;color:var(--primary);">${g.grade}</strong></td>
      <td><strong>${g.points.toFixed(1)}</strong></td>
      <td>${g.rangeText}</td>
      <td>${g.label}</td>
    </tr>`).join('');
}

/* ============================================================================
 * صفحتي الدراسية (اختيار المواد + جدولي + حاسبة التقديرات + التقرير التراكمي)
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

  // تحديث مؤشرات الـ GPA في كل المنصة (الشريط الجانبي + الرئيسية + صفحتي)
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

  // تحديث الدائرة المتحركة SVG (المحيط = 2 * pi * 50 = 314.16)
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
    return `
      <label class="picker-card ${isSel ? 'selected' : ''}" onclick="setTimeout(syncPickerVisuals, 0)">
        <input type="checkbox" class="my-sub-checkbox" value="${sub.ID}" ${isSel ? 'checked' : ''}>
        <div class="picker-card-text">
          <strong>${escapeHtml(sub.Name)}</strong>
          ${sub.Code ? `<small>${escapeHtml(sub.Code)}</small>` : ''}
        </div>
      </label>`;
  }).join('');
}

function syncPickerVisuals() {
  document.querySelectorAll('.my-sub-checkbox').forEach(cb => {
    const card = cb.closest('.picker-card');
    if (card) card.classList.toggle('selected', cb.checked);
  });
}

function selectAllMySubjects(checked) {
  document.querySelectorAll('.my-sub-checkbox').forEach(cb => { cb.checked = checked; });
  syncPickerVisuals();
}

async function saveMySelectedSubjects() {
  const chosen = Array.from(document.querySelectorAll('.my-sub-checkbox:checked')).map(cb => cb.value);
  APP_STATE.studentProfile.selectedSubjects = chosen;
  persistCurrentStateToCache();

  // تحديث فوري لكل الصفحات بناءً على المواد المختارة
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
    .filter(ev => ev._dt.getTime() >= now - 3600000)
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
  const gradeOptions = GRADE_SCALE.map(g => `<option value="${g.grade}">${g.grade} (${g.points.toFixed(1)})</option>`).join('');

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

/* --- التقرير التراكمي الشامل (مطابق لمعادلات وجداول اللائحة) --- */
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
              <tr style="background:var(--primary-soft);font-weight:900;">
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
          متوسط نقاط التقدير الفصلي (Semester GPA) = مجموع نقاط الفصل (${sem.totalPoints.toFixed(2)}) ÷ مجموع ساعات الفصل (${sem.totalHours}) = <strong style="color:var(--primary);font-size:1.05rem;">${sem.gpa.toFixed(2)}</strong>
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

    <div class="transcript-formula-box" style="border-right-color:var(--accent);">
      <div><strong>متوسط نقاط التقدير التراكمي (Cumulative GPA):</strong></div>
      <div style="margin-top:4px;">
        = (مجموع نقاط جميع المقررات المسجلة) ÷ (مجموع الساعات المعتمدة المسجلة)
        = (${pointsBreakdown}) ÷ (${hoursBreakdown})
        = (${summary.totalPoints.toFixed(2)}) ÷ (${summary.totalHours})
        = <strong style="color:var(--accent);font-size:1.15rem;">${summary.cgpa.toFixed(2)}</strong> (${summary.standing.text})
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
 * عرض المواعيد كجدول احترافي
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
            ${isUrgent && !isDone ? `<span class="badge-urgent"><i class="fa-solid fa-bell"></i> متبقي ${escapeHtml(formatRemainingArabic(dt.getTime() - now))}</span>` : ''}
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
              <i class="fa-solid fa-bell" style="color:var(--accent)"></i> منبه
            </button>
            ${isAssessment ? `
            <button class="done-toggle-btn ${isDone ? 'is-done' : ''}" onclick="toggleEventDone('${ev.ID}', ${!isDone})" title="تحديد حالة الإنجاز">
              <i class="fa-solid ${isDone ? 'fa-circle-check' : 'fa-regular fa-circle'}"></i>
              <span>${isDone ? 'خلصته' : 'عملته؟'}</span>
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
  showToast(isCompleted ? 'عاش! تم تسجيل إنجاز هذا الموعد بنجاح 🎉' : 'تمت إعادة الموعد لقائمة قيد التنفيذ.', isCompleted ? 'success' : 'info');

  try {
    await callApi('toggleProgress', { itemType: 'Event', itemId: eventId, isCompleted });
  } catch (err) {
    showToast('تعذر حفظ الحالة على السيرفر: ' + err.message, 'error');
  }
}

/* ============================================================================
 * الصفحة الرئيسية والجدول (مُفلترة تلقائياً حسب المواد المختارة للطالب)
 * ============================================================================ */
function getSortedUpcomingEvents(respectSelection = true) {
  const now = Date.now();
  const source = respectSelection ? getVisibleEventsForUser(false) : APP_STATE.events;
  return source
    .map(ev => ({ ...ev, _dt: parseEventDateTime(ev.Date, ev.Time) }))
    .filter(ev => ev._dt.getTime() >= now - 3600000)
    .sort((a, b) => a._dt - b._dt);
}

function renderUrgentBanner() {
  const now = Date.now();
  const limit48h = now + (48 * 60 * 60 * 1000);
  const urgent = getSortedUpcomingEvents(true).filter(ev =>
    ASSESSMENT_TYPES.includes(ev.Type) &&
    !APP_STATE.progressSet.has('Event:' + ev.ID) &&
    ev._dt.getTime() >= now && ev._dt.getTime() <= limit48h
  );

  const bar = document.getElementById('urgentAlertBar');
  if (urgent.length > 0) {
    const first = urgent[0];
    document.getElementById('urgentAlertText').textContent =
      `تنبيه عاجل: لديك ${urgent.length} موعد/تسليم خلال أقل من 48 ساعة! الأقرب: ${first.Type} — ${getSubjectName(first.SubjectID)} (متبقي ${formatRemainingArabic(first._dt.getTime() - now)})`;
    bar.classList.remove('hidden');
  } else {
    bar.classList.add('hidden');
  }
}

function renderHomePage() {
  const now = Date.now();
  const selectedIds = getEffectiveSelectedSubjectIds();
  const mySubjects = getVisibleSubjectsForUser(false);
  const upcoming = getSortedUpcomingEvents(true);
  const nextAssessment = upcoming.find(ev => ASSESSMENT_TYPES.includes(ev.Type) && ev._dt.getTime() > now);

  startCountdown(nextAssessment || null);

  // إظهار دعوة اختيار المواد فقط إذا لم يختر الطالب مواده بعد وتوجد مواد
  const promptEl = document.getElementById('setupSubjectsPrompt');
  promptEl.classList.toggle('hidden', selectedIds.length > 0 || APP_STATE.subjects.length === 0);

  document.getElementById('statSubjectsLabel').textContent = selectedIds.length > 0 ? 'موادي المسجلة' : 'المواد الدراسية';
  document.getElementById('homeScheduleSubtitle').textContent = selectedIds.length > 0
    ? `يعرض مواعيد موادك المختارة فقط (${selectedIds.length} مواد) — يمكنك التعديل من صفحتي الدراسية`
    : 'مرتبة زمنياً من الأقرب للأبعد مع الجزء المقرر لكل حدث';

  // بطاقة سؤال متابعة التقرير القريب
  const checkinBox = document.getElementById('reportCheckinCard');
  const pendingReport = upcoming.find(ev =>
    ev.Type === 'تسليم تقرير' &&
    !APP_STATE.progressSet.has('Event:' + ev.ID) &&
    ev._dt.getTime() > now &&
    (ev._dt.getTime() - now) <= (72 * 3600000)
  );
  if (pendingReport) {
    const rem = formatRemainingArabic(pendingReport._dt.getTime() - now);
    checkinBox.innerHTML = `
      <div class="checkin-info">
        <h4><i class="fa-solid fa-clipboard-question" style="color:var(--warning)"></i> انت عملت تقرير "${escapeHtml(getSubjectName(pendingReport.SubjectID))}" ولا لسه؟</h4>
        <p>متبقي <strong>${escapeHtml(rem)}</strong> على موعد التسليم (${escapeHtml(pendingReport.Date)}). ${pendingReport.ExamScope ? 'المطلوب: ' + escapeHtml(pendingReport.ExamScope) : ''}</p>
      </div>
      <div class="checkin-actions">
        <button class="btn btn-success btn-sm" onclick="toggleEventDone('${pendingReport.ID}', true)">
          <i class="fa-solid fa-check"></i> أيوة خلّصته
        </button>
        <button class="btn btn-outline btn-sm" onclick="openAlarmModal('${pendingReport.ID}')">
          <i class="fa-solid fa-bell"></i> لسه، اضبط لي منبه
        </button>
      </div>`;
    checkinBox.classList.remove('hidden');
  } else {
    checkinBox.classList.add('hidden');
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

  if (!nextEvent) {
    titleEl.textContent = 'لا توجد اختبارات أو تسليمات قادمة حالياً';
    metaEl.textContent = 'استغل الوقت في مراجعة المحاضرات وتحديث تقديراتك في صفحتي الدراسية!';
    scopeEl.classList.add('hidden');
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

  const updateTick = () => {
    const diff = nextEvent._dt.getTime() - Date.now();
    if (diff <= 0) {
      ['cdDays', 'cdHours', 'cdMinutes', 'cdSeconds'].forEach(id => document.getElementById(id).textContent = '00');
      clearInterval(APP_STATE.countdownInterval);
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
      if (!showPast && ev._dt.getTime() < now - 3600000) return false;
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
                ? `<button class="btn btn-outline btn-sm" onclick="openYoutubeModal('شرح تثبيت ${escapeJsArg(sw.Name)}', '${escapeJsArg(guideYt)}', '${escapeJsArg(sw.GuideUrl)}')"><i class="fa-brands fa-youtube" style="color:#dc2626"></i> شرح التثبيت</button>`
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
            <h3><i class="fa-solid fa-file-pdf" style="color:#dc2626"></i> ${escapeHtml(f.Title)}</h3>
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
          <h3><i class="${icon}" style="color:${isPdf ? '#d97706' : '#dc2626'}"></i> ${escapeHtml(r.Title)}</h3>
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
            ${sub.Code ? `<span class="code-pill">${escapeHtml(sub.Code)}</span>` : ''}
          </div>
          <p>${escapeHtml(sub.Description || 'اضغط لاستعراض المحاضرات والفيديوهات والبلاي ليست وجدول المادة')}</p>
        </div>
        <div>
          <div class="subject-counts">
            <span><i class="fa-solid fa-file-pdf" style="color:#dc2626"></i> ${p.filesCount} ملف</span>
            <span><i class="fa-solid fa-circle-play" style="color:#2563eb"></i> ${p.videosCount} فيديو</span>
            <span><i class="fa-brands fa-youtube" style="color:#dc2626"></i> ${p.resCount} مصدر</span>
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
  switchSubjectTab('pdfs');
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
                <span class="resource-title"><i class="fa-solid fa-file-pdf" style="color:#dc2626"></i> ${escapeHtml(f.Title)}</span>
              </label>
              <div class="resource-actions">
                <button class="btn btn-outline btn-sm" onclick="openPdfPreview('${escapeJsArg(f.Title)}', '${escapeJsArg(f.DriveFileID)}', '${escapeJsArg(f.DriveUrl)}')">
                  <i class="fa-regular fa-eye"></i> معاينة
                </button>
                <button class="btn btn-primary btn-sm" onclick="downloadStudyFile('${escapeJsArg(dlUrl)}', '${escapeJsArg(sub.Name)}', '${escapeJsArg(cat)}', '${escapeJsArg(f.Title)}')">
                  <i class="fa-solid fa-download"></i> تحميل
                </button>
              </div>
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
                <span class="resource-title"><i class="fa-solid fa-circle-play" style="color:#2563eb"></i> ${escapeHtml(v.Title)}</span>
              </label>
              <div class="resource-actions">
                ${listId ? `<button class="btn btn-yt btn-sm" onclick="openYoutubePlaylistModal('${escapeJsArg(v.Title)}', '${escapeJsArg(listId)}', '${escapeJsArg(v.VideoUrl)}')"><i class="fa-solid fa-play"></i> تشغيل البلاي ليست</button>` : ''}
                ${!listId && ytId ? `<button class="btn btn-primary btn-sm" onclick="openYoutubeModal('${escapeJsArg(v.Title)}', '${escapeJsArg(ytId)}', '${escapeJsArg(v.VideoUrl)}')"><i class="fa-solid fa-play"></i> تشغيل هنا</button>` : ''}
                <a href="${escapeHtml(v.VideoUrl)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">
                  <i class="fa-solid fa-up-right-from-square"></i> فتح الرابط
                </a>
              </div>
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

function openPdfPreview(title, driveFileId, driveUrl) {
  const previewUrl = driveFileId ? `https://drive.google.com/file/d/${driveFileId}/preview` : driveUrl;
  document.getElementById('mediaModalTitle').textContent = title;
  document.getElementById('mediaExternalLink').href = driveUrl || previewUrl;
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
}

/* ============================================================================
 * لوحة تحكم الأدمن (مع تقييد Subject Admin بمواده فقط + نافذة صلاحيات المستخدمين)
 * ============================================================================ */
function switchAdminTab(tabName) {
  if (!isUserSuperAdmin() && ['subjects', 'software', 'users'].includes(tabName)) return;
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

  // فلترة الجداول للأدمن الجزئي ليرى فقط عناصر المواد المخصصة له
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

/* --- نافذة الصلاحيات الدقيقة (تحديد مواد الأدمن + الكورسات) --- */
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
      videoUrl: document.getElementById('vidUrl').value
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

async function handleSendCustomNotif(e) {
  e.preventDefault();
  showLoader('جاري إرسال الإشعار لجميع الطلاب...');
  try {
    const res = await callApi('sendNotification', {
      title: document.getElementById('notifTitle').value,
      body: document.getElementById('notifBody').value
    });
    hideLoader();
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      document.getElementById('adminNotifForm').reset();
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
