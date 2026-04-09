// ── STATE ─────────────────────────────────────────────────────────────────────
let currentUser = null;
let sessionTimer = null;
let sessionCountdown = null;
let SESSION_TIMEOUT = 10 * 60 * 1000; // 10 minutes
let WARNING_BEFORE = 60 * 1000;       // warn 1 min before

// ── SESSION CHECK ─────────────────────────────────────────────────────────────
async function checkSession() {
  try {
    const res = await fetch('/api/session');
    const data = await res.json();
    currentUser = data.loggedIn ? data : null;
    updateNav();
    if (data.loggedIn) startSessionTimer();
    return data.loggedIn;
  } catch (e) {
    return false;
  }
}

function getCurrentUser() {
  return currentUser;
}

function updateNav() {
  const guestLinks = document.querySelectorAll('.nav-guest');
  const authLinks = document.querySelectorAll('.nav-auth');
  const userNameEl = document.getElementById('nav-username');
  if (currentUser) {
    guestLinks.forEach(el => el.style.display = 'none');
    authLinks.forEach(el => el.style.display = '');
    if (userNameEl) userNameEl.textContent = currentUser.name;
  } else {
    guestLinks.forEach(el => el.style.display = '');
    authLinks.forEach(el => el.style.display = 'none');
  }
}

// ── SESSION TIMEOUT ───────────────────────────────────────────────────────────
function startSessionTimer() {
  stopSessionTimer();
  sessionTimer = setTimeout(() => showSessionWarning(), SESSION_TIMEOUT - WARNING_BEFORE);
}

function stopSessionTimer() {
  clearTimeout(sessionTimer);
  clearInterval(sessionCountdown);
}

function resetSessionTimer() {
  if (currentUser) startSessionTimer();
}

document.addEventListener('mousemove', resetSessionTimer);
document.addEventListener('keypress', resetSessionTimer);
document.addEventListener('click', resetSessionTimer);

function showSessionWarning() {
  const overlay = document.getElementById('session-modal');
  if (!overlay) return;
  overlay.classList.add('show');
  let secs = 60;
  document.getElementById('session-timer').textContent = secs;
  sessionCountdown = setInterval(() => {
    secs--;
    const timerEl = document.getElementById('session-timer');
    if (timerEl) timerEl.textContent = secs;
    if (secs <= 0) {
      clearInterval(sessionCountdown);
      overlay.classList.remove('show');
      logout(true);
    }
  }, 1000);
}

async function extendSession() {
  const overlay = document.getElementById('session-modal');
  if (overlay) overlay.classList.remove('show');
  clearInterval(sessionCountdown);
  await fetch('/api/session'); // ping server to reset
  startSessionTimer();
}

async function logout(expired = false) {
  await fetch('/api/logout', { method: 'POST' });
  currentUser = null;
  stopSessionTimer();
  if (expired) {
    window.location.href = 'index.html?sessionExpired=1';
  } else {
    window.location.href = 'index.html';
  }
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function showError(fieldId, msg) {
  const field = document.getElementById(fieldId);
  if (!field) return;
  field.classList.add('is-invalid');
  let fb = field.nextElementSibling;
  if (!fb || !fb.classList.contains('invalid-feedback')) {
    fb = document.createElement('div');
    fb.className = 'invalid-feedback';
    field.parentNode.insertBefore(fb, field.nextSibling);
  }
  fb.textContent = msg;
}

function clearErrors(formId) {
  const form = document.getElementById(formId);
  if (!form) return;
  form.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));
  form.querySelectorAll('.invalid-feedback').forEach(el => el.remove());
  const msgEl = form.querySelector('#login-msg, #signup-msg, #contact-msg');
  if (msgEl) msgEl.innerHTML = '';
}

function showAlert(id, msg, type) {
  const el = document.getElementById(id);
  if (el) {
    el.innerHTML = `<div class="alert-custom alert-${type}-custom">${msg}</div>`;
    setTimeout(() => el.innerHTML = '', 4000);
  }
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}

// ── SESSION EXPIRED BANNER (index.html) ───────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  if (params.get('sessionExpired')) {
    showAlert('session-expired-alert', 'Session expired. Please login again.', 'danger');
    // Clean URL
    history.replaceState({}, '', window.location.pathname);
  }
});