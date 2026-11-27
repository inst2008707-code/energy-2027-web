const API_URL = 'https://script.google.com/macros/s/AKfycbweDiY7uinVooKWMujU-5MoOqJy8ZK06cxNHZ28LGw0mZd-AQDmVKY084gPZBWPSliU/exec';
const CACHE_STORAGE_KEY = 'epse_app_cache_v3';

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
  progressSet: new Set(),
  users: [],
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
    // 1) العرض الفوري من الكاش المحلي في أقل من 50 مللي ثانية
    const hydrated = hydrateFromLocalCache();
    // 2) تحديث صامت من السيرفر في الخلفية (أو مع لودر لو أول مرة بدون كاش)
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

function handleInitialHashRoute() {
  const hash = (window.location.hash || '').replace('#', '').trim();
  if (['home', 'schedule', 'subjects', 'hub', 'admin'].includes(hash)) {
    navigateTo(hash);
  }
}

function setSyncState(syncing) {
  const btn = document.getElementById('refreshBtn');
  const dot = document.getElementById('syncStatusDot');
  const txt = document.getElementById('syncStatusText');
  if (btn) btn.classList.toggle('spinning', syncing);
  if (dot) dot.classList.toggle('syncing', syncing);
  if (txt) txt.textContent = syncing ? 'جاري المزامنة في الخلفية...' : 'البيانات محدثة';
}

function initTheme() {
  const saved = localStorage.getItem('uni_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  updateThemeIcon(saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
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
  if (days >= 1) {
    return `${days} يوم و ${remHours} ساعة`;
  }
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

  // اقتراح وقت المنبه (ساعتين قبل الموعد أو 07:30 صباحاً)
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
  const subName = getSubjectName(ev.SubjectID);
  const label = `${ev.Type} - ${subName}`;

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

  // ضبط التذكير في يوم الحدث (أو قبله بساعتين) عند الوقت المحدد
  const triggerDt = new Date(evDate.getFullYear(), evDate.getMonth(), evDate.getDate(), hh, mm, 0);
  if (triggerDt.getTime() <= Date.now()) {
    triggerDt.setTime(Date.now() + 60 * 1000); // بعد دقيقة واحدة للاختبار إذا كان الوقت قد فات
  }

  const title = `⏰ تذكير: ${ev.Type} — ${subName}`;
  const body = ev.Type === 'تسليم تقرير'
    ? `هل خلّصت التقرير ده ولا لسه؟ موعد التسليم ${ev.Date} الساعة ${formatArabicTime(ev.Time)}. ${ev.ExamScope || ''}`
    : `استعد! موعد ${ev.Type} يوم ${ev.DayName || ''} ${ev.Date} الساعة ${formatArabicTime(ev.Time)}. ${ev.ExamScope || ''}`;

  if (window.AndroidApp && typeof window.AndroidApp.scheduleEventReminder === 'function') {
    window.AndroidApp.scheduleEventReminder(ev.ID, title, body, triggerDt.getTime());
    closeAlarmModal();
    showToast('تم جدولة تذكير التطبيق! عند الضغط عليه سيفتح تطبيق المنصة مباشرة.', 'success');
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
 * تحميل البيانات وتحديث الواجهة (بدون تعطيل المستخدم)
 * ============================================================================ */
function applyAppDataToState(res) {
  APP_STATE.user = res.user;
  APP_STATE.subjects = res.subjects || [];
  APP_STATE.events = res.events || [];
  APP_STATE.files = res.files || [];
  APP_STATE.videos = res.videos || [];
  APP_STATE.resources = res.resources || [];
  APP_STATE.software = res.software || [];
  APP_STATE.notifications = res.notifications || [];
  APP_STATE.users = res.users || [];
  APP_STATE.progressSet = new Set((res.progress || []).map(p => p.ItemType + ':' + p.ItemID));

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
  const roleLabel = u.role === 'Admin' ? 'مسؤول المنصة' : 'طالب';

  document.getElementById('topbarUserName').textContent = u.name;
  document.getElementById('topbarUserRole').textContent = roleLabel;
  document.getElementById('topbarAvatar').textContent = initial;
  document.getElementById('dropdownUserName').textContent = u.name;
  document.getElementById('dropdownUserEmail').textContent = u.email;

  const isAdmin = u.role === 'Admin';
  document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', !isAdmin));

  if (isAdmin) {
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
  if (page === 'admin' && (!APP_STATE.user || APP_STATE.user.role !== 'Admin')) return;
  APP_STATE.currentPage = page;

  document.querySelectorAll('.page-section').forEach(sec => sec.classList.add('hidden'));
  const target = document.getElementById('page-' + page);
  if (target) target.classList.remove('hidden');

  const navPage = page === 'subject-detail' ? 'subjects' : page;
  document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === navPage);
  });

  const titles = {
    home: 'الصفحة الرئيسية',
    schedule: 'جدول المواعيد والامتحانات',
    subjects: 'المواد الدراسية والمكتبة',
    'subject-detail': 'تفاصيل المادة الدراسية',
    hub: 'البرامج الهندسية والمصادر الخارجية',
    admin: 'لوحة تحكم الأدمن'
  };
  document.getElementById('pageTitle').textContent = titles[page] || 'منصة هندسة الطاقة والنظم الكهربية';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderAllViews() {
  renderUrgentBanner();
  renderHomePage();
  renderSchedulePage();
  renderSubjectsPage();
  renderHubPage();
  if (APP_STATE.currentPage === 'subject-detail' && APP_STATE.selectedSubjectId) {
    renderSubjectDetail(APP_STATE.selectedSubjectId);
  }
  if (APP_STATE.user && APP_STATE.user.role === 'Admin') {
    renderAdminTables();
  }
}

/* ============================================================================
 * عرض المواعيد كجدول احترافي (اليوم | الوقت | المادة | النوع | المقرر | المنبه والإنجاز)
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

  // مزامنة الحالة مع تطبيق الأندرويد لإيقاف تذكير "عملت التقرير ولا لسه؟"
  if (window.AndroidApp && typeof window.AndroidApp.markEventDone === 'function') {
    window.AndroidApp.markEventDone(eventId, isCompleted);
  }

  renderHomePage();
  renderSchedulePage();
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
 * الصفحة الرئيسية والجدول
 * ============================================================================ */
function getSortedUpcomingEvents() {
  const now = Date.now();
  return APP_STATE.events
    .map(ev => ({ ...ev, _dt: parseEventDateTime(ev.Date, ev.Time) }))
    .filter(ev => ev._dt.getTime() >= now - 3600000)
    .sort((a, b) => a._dt - b._dt);
}

function renderUrgentBanner() {
  const now = Date.now();
  const limit48h = now + (48 * 60 * 60 * 1000);
  const urgent = getSortedUpcomingEvents().filter(ev =>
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
  const upcoming = getSortedUpcomingEvents();
  const nextAssessment = upcoming.find(ev => ASSESSMENT_TYPES.includes(ev.Type) && ev._dt.getTime() > now);
  startCountdown(nextAssessment || null);

  // بطاقة سؤال متابعة التقرير القريب داخل الرئيسية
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

  document.getElementById('statSubjectsCount').textContent = APP_STATE.subjects.length;
  document.getElementById('statUpcomingCount').textContent = upcoming.length;
  document.getElementById('statHubCount').textContent = APP_STATE.software.length + APP_STATE.resources.length;

  const totalItems = APP_STATE.files.length + APP_STATE.videos.length;
  let completed = 0;
  APP_STATE.files.forEach(f => { if (APP_STATE.progressSet.has('File:' + f.ID)) completed++; });
  APP_STATE.videos.forEach(v => { if (APP_STATE.progressSet.has('Video:' + v.ID)) completed++; });
  document.getElementById('statOverallProgress').textContent = (totalItems > 0 ? Math.round((completed / totalItems) * 100) : 0) + '%';

  document.getElementById('homeUpcomingList').innerHTML = renderEventsTableHtml(upcoming.slice(0, 12), {
    emptyText: 'لا توجد مواعيد أو امتحانات قادمة حالياً.'
  });

  const notifList = document.getElementById('homeNotificationsList');
  if (!APP_STATE.notifications.length) {
    notifList.innerHTML = '<div class="empty-state" style="padding:20px;"><p>لا توجد تحديثات جديدة حالياً.</p></div>';
  } else {
    notifList.innerHTML = APP_STATE.notifications.slice(0, 6).map(n => `
      <div class="notif-row">
        <div class="notif-row-icon"><i class="fa-solid fa-bell"></i></div>
        <div class="notif-row-body">
          <strong>${escapeHtml(n.Title)}</strong>
          <p>${escapeHtml(n.Body)}</p>
          <small>${escapeHtml(n.CreatedAt || '')}</small>
        </div>
      </div>`).join('');
  }
}

function startCountdown(nextEvent) {
  if (APP_STATE.countdownInterval) clearInterval(APP_STATE.countdownInterval);
  const titleEl = document.getElementById('countdownTitle');
  const metaEl = document.getElementById('countdownMeta');
  const scopeEl = document.getElementById('countdownScope');

  if (!nextEvent) {
    titleEl.textContent = 'لا توجد اختبارات أو تسليمات قادمة حالياً';
    metaEl.textContent = 'استغل الوقت في مراجعة المحاضرات والبلاي ليست الإضافية!';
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

  const filtered = APP_STATE.events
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
 * صفحة البرامج الهندسية والمصادر الخارجية (بلاي ليست + روابط PDF خارجية)
 * ============================================================================ */
function switchHubTab(tabName) {
  document.querySelectorAll('.hub-tabs .inner-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.hubtab === tabName));
  document.querySelectorAll('.hubtab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('hubtab-' + tabName).classList.remove('hidden');
}

function renderHubPage() {
  // 1) البرامج الهندسية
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

  // 2) البلاي ليست والشروحات الإضافية
  const playlists = APP_STATE.resources.filter(r => r.ResourceType !== 'رابط PDF خارجي');
  const plBox = document.getElementById('hubtab-playlists');
  if (!playlists.length) {
    plBox.innerHTML = '<div class="panel-card"><div class="empty-state"><i class="fa-brands fa-youtube"></i><p>لم يتم إضافة بلاي ليست أو روابط شرح خارجية بعد.</p></div></div>';
  } else {
    plBox.innerHTML = '<div class="hub-grid">' + playlists.map(renderResourceCardHtml).join('') + '</div>';
  }

  // 3) روابط PDF الخارجية (المجمعة من Resources + تصنيف روابط PDF خارجية في Files)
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
  if (!APP_STATE.subjects.length) {
    grid.innerHTML = '<div class="empty-state full-width"><i class="fa-solid fa-book-open"></i><p>لم يتم إضافة مواد دراسية بعد.</p></div>';
    return;
  }

  grid.innerHTML = APP_STATE.subjects.map(sub => {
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
  document.getElementById('detailSubjectName').textContent = sub.Name;
  document.getElementById('detailSubjectCode').textContent = sub.Code || 'مادة دراسية';
  document.getElementById('detailSubjectDesc').textContent = sub.Description || '';
  document.getElementById('detailProgressText').textContent = `${p.pct}% (${p.done} من ${p.total})`;
  document.getElementById('detailProgressFill').style.width = p.pct + '%';

  // 1) ملفات PDF (شاملة روابط PDF الخارجية)
  const subFiles = APP_STATE.files.filter(f => f.SubjectID === subjectId);
  const pdfHtml = FILE_CATEGORIES.map(cat => {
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

  // 2) الفيديوهات
  const subVideos = APP_STATE.videos.filter(v => v.SubjectID === subjectId);
  const vidHtml = VIDEO_CATEGORIES.map(cat => {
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

  // 3) البلاي ليست والروابط الخارجية للمادة
  const subResources = APP_STATE.resources.filter(r => r.SubjectID === subjectId);
  document.getElementById('subtab-resources').innerHTML = subResources.length
    ? `<div class="hub-grid">${subResources.map(renderResourceCardHtml).join('')}</div>`
    : '<div class="panel-card"><div class="empty-state"><i class="fa-brands fa-youtube"></i><p>لا توجد قوائم تشغيل (بلاي ليست) أو روابط خارجية مضافة لهذه المادة بعد.</p></div></div>';

  // 4) مواعيد المادة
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
 * معاينة PDF وتشغيل فيديو / بلاي ليست YouTube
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
 * لوحة تحكم الأدمن (Admin CRUD الكامل)
 * ============================================================================ */
function switchAdminTab(tabName) {
  document.querySelectorAll('.admin-tabs .inner-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.admintab === tabName));
  document.querySelectorAll('.admintab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('admintab-' + tabName).classList.remove('hidden');
}

function populateSubjectDropdowns() {
  const optionsHtml = APP_STATE.subjects.map(s =>
    `<option value="${s.ID}">${escapeHtml(s.Name)}${s.Code ? ' (' + escapeHtml(s.Code) + ')' : ''}</option>`
  ).join('');

  const filterSelect = document.getElementById('filterEventSubject');
  const prev = filterSelect.value || 'ALL';
  filterSelect.innerHTML = '<option value="ALL">جميع المواد</option>' + optionsHtml;
  filterSelect.value = prev;

  ['evtSubjectId', 'fileSubjectId', 'vidSubjectId'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = optionsHtml || '<option value="">أضف مادة أولاً</option>';
  });

  const resSub = document.getElementById('resSubjectId');
  if (resSub) {
    resSub.innerHTML = '<option value="GENERAL">عام لكل المواد</option>' + optionsHtml;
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

  document.getElementById('adminEventsTbody').innerHTML = APP_STATE.events.map(e => `
    <tr>
      <td><strong>${escapeHtml(getSubjectName(e.SubjectID))}</strong></td>
      <td><span class="badge ${getEventBadgeClass(e.Type)}">${escapeHtml(e.Type)}</span></td>
      <td>${escapeHtml(e.DayName)} ${escapeHtml(e.Date)} — ${escapeHtml(formatArabicTime(e.Time))}</td>
      <td>${escapeHtml(e.ExamScope)}</td>
      <td class="table-actions">
        <button class="btn btn-outline btn-sm" onclick="editEvent('${e.ID}')">تعديل</button>
        <button class="btn btn-danger btn-sm" onclick="deleteEvent('${e.ID}')">حذف</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد مواعيد بعد.</td></tr>';

  document.getElementById('adminFilesTbody').innerHTML = APP_STATE.files.map(f => `
    <tr>
      <td><strong>${escapeHtml(f.Title)}</strong></td>
      <td>${escapeHtml(getSubjectName(f.SubjectID))}</td>
      <td>${escapeHtml(f.Category)}</td>
      <td>${escapeHtml(f.UploadedAt)}</td>
      <td class="table-actions">
        <a href="${escapeHtml(f.DriveUrl)}" target="_blank" class="btn btn-outline btn-sm">فتح</a>
        <button class="btn btn-danger btn-sm" onclick="deleteFile('${f.ID}')">حذف</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد ملفات بعد.</td></tr>';

  document.getElementById('adminVideosTbody').innerHTML = APP_STATE.videos.map(v => `
    <tr>
      <td><strong>${escapeHtml(v.Title)}</strong></td>
      <td>${escapeHtml(getSubjectName(v.SubjectID))}</td>
      <td>${escapeHtml(v.Category)}</td>
      <td><a href="${escapeHtml(v.VideoUrl)}" target="_blank">رابط الفيديو</a></td>
      <td class="table-actions">
        <button class="btn btn-outline btn-sm" onclick="editVideo('${v.ID}')">تعديل</button>
        <button class="btn btn-danger btn-sm" onclick="deleteVideo('${v.ID}')">حذف</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد فيديوهات بعد.</td></tr>';

  document.getElementById('adminResourcesTbody').innerHTML = APP_STATE.resources.map(r => `
    <tr>
      <td><strong>${escapeHtml(r.Title)}</strong></td>
      <td>${escapeHtml(r.ResourceType)}</td>
      <td>${escapeHtml(getSubjectName(r.SubjectID))}</td>
      <td><a href="${escapeHtml(r.Url)}" target="_blank">فتح الرابط</a></td>
      <td class="table-actions">
        <button class="btn btn-outline btn-sm" onclick="editResource('${r.ID}')">تعديل</button>
        <button class="btn btn-danger btn-sm" onclick="deleteResource('${r.ID}')">حذف</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" style="text-align:center">لا توجد روابط خارجية أو بلاي ليست بعد.</td></tr>';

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
    return `
      <tr>
        <td><strong>${escapeHtml(u.Name)}</strong>${isMe ? ' (أنت)' : ''}</td>
        <td>${escapeHtml(u.Email)}</td>
        <td>${u.Role === 'Admin' ? 'مسؤول (Admin)' : 'طالب'}</td>
        <td><span class="status-pill status-${u.Status}">${statusLabels[u.Status] || u.Status}</span></td>
        <td class="table-actions">
          ${u.Status !== 'Active' ? `<button class="btn btn-success btn-sm" onclick="updateUserAction('${u.ID}', 'approve')">تفعيل</button>` : ''}
          ${!isMe && u.Status === 'Active' ? `<button class="btn btn-warning btn-sm" onclick="updateUserAction('${u.ID}', 'disable')">إيقاف</button>` : ''}
          ${!isMe && u.Role !== 'Admin' ? `<button class="btn btn-outline btn-sm" onclick="updateUserAction('${u.ID}', 'makeAdmin')">ترقية لأدمن</button>` : ''}
          ${!isMe && u.Role === 'Admin' ? `<button class="btn btn-outline btn-sm" onclick="updateUserAction('${u.ID}', 'makeStudent')">تحويل لطالب</button>` : ''}
          ${!isMe ? `<button class="btn btn-danger btn-sm" onclick="updateUserAction('${u.ID}', 'delete')">حذف</button>` : ''}
        </td>
      </tr>`;
  }).join('');
}

/* --- Admin Handlers --- */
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
  showLoader('جاري حفظ الملف وإشعار الطلاب...');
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
  document.getElementById('resFormTitle').innerHTML = '<i class="fa-solid fa-link"></i> إضافة بلاي ليست يوتيوب أو رابط PDF خارجي أو مصدر إضافي';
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
