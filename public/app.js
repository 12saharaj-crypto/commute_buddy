const HUBS = [
  'Banashankari Metro',
  'Majestic KBS',
  'Jayanagar 4th Block',
  'Silk Board Junction'
];

const appState = {
  user: readStoredUser(),
  authMode: 'login',
  activeView: 'feed',
  selectedHub: '',
  rides: [],
  myRides: []
};

const elements = {
  authBackdrop: document.querySelector('#auth-backdrop'),
  authForm: document.querySelector('#auth-form'),
  authMessage: document.querySelector('#auth-message'),
  authClose: document.querySelector('#auth-close'),
  loginTab: document.querySelector('#login-tab'),
  registerTab: document.querySelector('#register-tab'),
  feedRides: document.querySelector('#feed-rides'),
  feedCount: document.querySelector('#feed-count'),
  myRides: document.querySelector('#my-rides'),
  mineCount: document.querySelector('#mine-count'),
  postForm: document.querySelector('#post-form'),
  postMessage: document.querySelector('#post-message'),
  modeFilter: document.querySelector('#mode-filter'),
  timeFilter: document.querySelector('#time-filter'),
  toastRegion: document.querySelector('#toast-region')
};

function readStoredUser() {
  try {
    const stored = JSON.parse(localStorage.getItem('commutebuddy_user') || 'null');
    return stored && Number.isInteger(Number(stored.id)) && stored.college_email ? stored : null;
  } catch (error) {
    console.error('Could not read the saved CommuteBuddy profile.', error);
    localStorage.removeItem('commutebuddy_user');
    return null;
  }
}

function setStoredUser(user) {
  localStorage.setItem('commutebuddy_user', JSON.stringify(user));
  appState.user = user;
  updateProfile();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
}

function showAuth(mode = 'login', dismissible = true) {
  setAuthMode(mode);
  elements.authBackdrop.hidden = false;
  elements.authClose.hidden = !dismissible;
  document.body.classList.add('modal-open');
  window.setTimeout(() => elements.authForm.elements.college_email.focus(), 0);
}

function hideAuth() {
  if (!appState.user) return;
  elements.authBackdrop.hidden = true;
  document.body.classList.remove('modal-open');
}

function setAuthMode(mode) {
  appState.authMode = mode;
  const registering = mode === 'register';
  elements.loginTab.classList.toggle('active', !registering);
  elements.registerTab.classList.toggle('active', registering);
  elements.loginTab.setAttribute('aria-selected', String(!registering));
  elements.registerTab.setAttribute('aria-selected', String(registering));
  document.querySelectorAll('.register-field').forEach((field) => {
    field.hidden = !registering;
    const input = field.querySelector('input');
    input.required = registering;
  });
  elements.authForm.elements.password.autocomplete = registering ? 'new-password' : 'current-password';
  elements.authForm.querySelector('.auth-submit').innerHTML = registering
    ? 'Create account <span>→</span>'
    : 'Sign in <span>→</span>';
  elements.authMessage.textContent = '';
}

function updateProfile() {
  const user = appState.user;
  const name = user ? user.name : 'Guest';
  const email = user ? user.college_email : 'Sign in to get started';
  document.querySelector('#user-name').textContent = name;
  document.querySelector('#user-email').textContent = email;
  document.querySelector('#user-avatar').textContent = initials(name);
  document.querySelector('#mobile-avatar').textContent = initials(name);
  document.querySelector('#signout-button').hidden = !user;
}

function setView(view) {
  if (!appState.user) {
    showAuth();
    return;
  }
  appState.activeView = view;
  document.querySelectorAll('.view-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `${view}-view`);
  });
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === view);
  });
  const titles = { feed: 'Find a ride', post: 'Post a ride', mine: 'My rides' };
  document.querySelector('#breadcrumb-current').textContent = titles[view];
  if (view === 'feed') loadRides();
  if (view === 'mine') loadMyRides();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
  });
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status}).`);
  }
  return data;
}

function formatTime(value) {
  if (!value) return 'Time TBD';
  const [hours, minutes] = String(value).slice(0, 5).split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return escapeHtml(value);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(date);
}

function formatFare(value) {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(amount)
    : '—';
}

function modeSymbol(mode) {
  return { 'Auto Pool': '↗', 'Cab Share': '▰', 'Two-Wheeler': '◉', Car: '▰' }[mode] || '↗';
}

function whatsappPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits[0] === '0') return `91${digits.slice(1)}`;
  return digits;
}

function rideCard(ride, options = {}) {
  const full = ride.status === 'FULL' || Number(ride.available_seats) <= 0;
  const cancelled = ride.status === 'CANCELLED';
  const origin = escapeHtml(ride.origin_hub);
  const destination = escapeHtml(ride.destination);
  const time = formatTime(ride.departure_time);
  const rideText = `Hi! I saw your CommuteBuddy post from ${ride.origin_hub} to ${ride.destination} at ${time}. Do you still have a seat open?`;
  const phone = whatsappPhone(ride.whatsapp_phone);
  const whatsappUrl = `https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent(rideText)}`;
  const seatText = full ? 'FULL' : `${Number(ride.available_seats)} ${Number(ride.available_seats) === 1 ? 'seat' : 'seats'} left`;
  const creator = options.mine ? appState.user?.name : ride.creator_name;
  const isMine = Number(ride.creator_user_id) === Number(appState.user?.id);

  return `
    <article class="ride-card">
      <div class="ride-card-top">
        <span class="mode-tag"><span class="mode-symbol">${modeSymbol(escapeHtml(ride.mode))}</span>${escapeHtml(ride.mode)}</span>
        ${options.mine
          ? `<span class="status-label ${cancelled ? 'cancelled' : full ? 'full' : ''}">${cancelled ? 'CANCELLED' : full ? 'FULL' : 'ACTIVE'}</span>`
          : `<span class="seat-badge ${full ? 'full' : 'available'}">${seatText}</span>`}
      </div>
      <div class="route-row">
        <div class="route-point"><span>From</span><strong title="${origin}">${origin}</strong></div>
        <span class="route-arrow" aria-hidden="true"></span>
        <div class="route-point"><span>To</span><strong title="${destination}">${destination}</strong></div>
      </div>
      <div class="ride-meta">
        <span class="meta-item"><span class="meta-icon">◷</span>${time}</span>
        <span class="meta-item"><span class="meta-icon">▦</span>${escapeHtml(ride.days)}</span>
      </div>
      <div class="fare-line"><strong>₹${formatFare(ride.estimated_cost_per_seat)}</strong><span>per head</span><span class="fare-note">UPI / cash offline</span></div>
      ${ride.notes ? `<p class="ride-note">${escapeHtml(ride.notes)}</p>` : ''}
      <div class="ride-card-bottom">
        <div class="creator"><span class="creator-avatar">${escapeHtml(initials(creator))}</span><span>${escapeHtml(creator || 'Student')}</span></div>
        ${options.mine
          ? `<div class="mine-actions">
              <button class="small-action" type="button" data-action="seat" data-id="${Number(ride.id)}" ${full || cancelled ? 'disabled' : ''}>Seat Taken (-1)</button>
              <button class="small-action mark-full" type="button" data-action="full" data-id="${Number(ride.id)}" ${full || cancelled ? 'disabled' : ''}>Mark Full</button>
            </div>`
          : full
            ? `<span class="status-label full">No seats</span>`
            : `<a class="whatsapp-button" href="${whatsappUrl}" target="_blank" rel="noopener noreferrer" aria-label="Chat with ${escapeHtml(creator || 'ride creator')} on WhatsApp"><span class="whatsapp-icon">◉</span>Chat on WhatsApp</a>`}
      </div>
      ${!options.mine && isMine ? '<p class="ride-note">This is your ride post.</p>' : ''}
    </article>`;
}

function emptyState(title, message, actionLabel = '', actionView = '') {
  return `<div class="empty-state"><span class="empty-icon">⌕</span><strong>${escapeHtml(title)}</strong><p>${escapeHtml(message)}</p>${actionLabel ? `<button class="primary-button" data-go="${actionView}" type="button" style="margin-top:15px">${escapeHtml(actionLabel)}</button>` : ''}</div>`;
}

async function loadRides() {
  elements.feedCount.textContent = 'Loading rides...';
  elements.feedRides.innerHTML = '';
  const params = new URLSearchParams();
  if (appState.selectedHub) params.set('origin_hub', appState.selectedHub);
  if (elements.modeFilter.value) params.set('mode', elements.modeFilter.value);
  if (elements.timeFilter.value) params.set('time', elements.timeFilter.value);

  try {
    const data = await apiRequest(`/api/rides${params.size ? `?${params}` : ''}`);
    appState.rides = data.rides || [];
    elements.feedCount.textContent = `${appState.rides.length} ${appState.rides.length === 1 ? 'ride' : 'rides'} available`;
    elements.feedRides.innerHTML = appState.rides.length
      ? appState.rides.map((ride) => rideCard(ride)).join('')
      : emptyState('No rides on this route yet', 'Try another hub or filter, or be the first to share a ride.', 'Post a ride', 'post');
  } catch (error) {
    elements.feedCount.textContent = 'Could not load rides';
    elements.feedRides.innerHTML = emptyState('We couldn’t load the rides', error.message);
  }
}

async function loadMyRides() {
  if (!appState.user) return;
  elements.mineCount.textContent = 'Loading...';
  elements.myRides.innerHTML = '';
  try {
    const data = await apiRequest(`/api/rides/my/${encodeURIComponent(appState.user.id)}`);
    appState.myRides = data.rides || [];
    const count = appState.myRides.length;
    elements.mineCount.textContent = `${count} ${count === 1 ? 'ride' : 'rides'}`;
    elements.myRides.innerHTML = count
      ? appState.myRides.map((ride) => rideCard(ride, { mine: true })).join('')
      : emptyState('Your ride board starts here', 'Post a ride and find a campus companion.', 'Post a ride', 'post');
  } catch (error) {
    elements.mineCount.textContent = 'Could not load rides';
    elements.myRides.innerHTML = emptyState('We couldn’t load your rides', error.message);
  }
}

function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = `toast${isError ? ' error' : ''}`;
  toast.textContent = message;
  elements.toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 4000);
}

async function submitAuth(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('.auth-submit');
  const values = Object.fromEntries(new FormData(form).entries());
  const registering = appState.authMode === 'register';
  const payload = registering
    ? values
    : { college_email: values.college_email, password: values.password };
  const endpoint = registering ? '/api/auth/register' : '/api/auth/login';
  button.disabled = true;
  elements.authMessage.textContent = '';

  try {
    const data = await apiRequest(endpoint, { method: 'POST', body: JSON.stringify(payload) });
    setStoredUser(data.user);
    elements.authBackdrop.hidden = true;
    document.body.classList.remove('modal-open');
    form.reset();
    showToast(`Welcome${data.user.name ? `, ${data.user.name.split(' ')[0]}` : ''}!`);
    setView(appState.activeView);
  } catch (error) {
    elements.authMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function submitRide(event) {
  event.preventDefault();
  if (!appState.user) {
    showAuth();
    return;
  }
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const values = Object.fromEntries(new FormData(form).entries());
  values.creator_user_id = Number(appState.user.id);
  values.available_seats = Number(values.available_seats);
  values.estimated_cost_per_seat = Number(values.estimated_cost_per_seat);
  button.disabled = true;
  elements.postMessage.textContent = '';

  try {
    await apiRequest('/api/rides', { method: 'POST', body: JSON.stringify(values) });
    form.reset();
    form.elements.destination.value = 'Campus Main Gate';
    showToast('Your ride is on the board!');
    setView('mine');
  } catch (error) {
    elements.postMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function updateSeat(rideId) {
  try {
    const data = await apiRequest(`/api/rides/${rideId}/accept-seat`, { method: 'PATCH' });
    showToast(data.ride.status === 'FULL' ? 'Ride is full now.' : 'Seat count updated.');
    await loadMyRides();
  } catch (error) {
    showToast(error.message, true);
    await loadMyRides();
  }
}

async function markRideFull(rideId) {
  try {
    await apiRequest(`/api/rides/${rideId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ userId: Number(appState.user.id), status: 'FULL' })
    });
    showToast('Ride marked as full.');
    await loadMyRides();
  } catch (error) {
    showToast(error.message, true);
  }
}

document.querySelectorAll('[data-view]').forEach((button) => {
  button.addEventListener('click', () => setView(button.dataset.view));
});

document.addEventListener('click', (event) => {
  const actionButton = event.target.closest('[data-go]');
  if (actionButton) setView(actionButton.dataset.go);

  const seatButton = event.target.closest('[data-action="seat"]');
  if (seatButton) updateSeat(Number(seatButton.dataset.id));

  const fullButton = event.target.closest('[data-action="full"]');
  if (fullButton) markRideFull(Number(fullButton.dataset.id));
});

document.querySelectorAll('.hub-chip').forEach((button) => {
  button.addEventListener('click', () => {
    appState.selectedHub = button.dataset.hub;
    document.querySelectorAll('.hub-chip').forEach((chip) => chip.classList.toggle('selected', chip === button));
    loadRides();
  });
});

elements.modeFilter.addEventListener('change', loadRides);
elements.timeFilter.addEventListener('change', loadRides);
elements.authForm.addEventListener('submit', submitAuth);
elements.postForm.addEventListener('submit', submitRide);
elements.loginTab.addEventListener('click', () => setAuthMode('login'));
elements.registerTab.addEventListener('click', () => setAuthMode('register'));
elements.authClose.addEventListener('click', hideAuth);
elements.authBackdrop.addEventListener('click', (event) => {
  if (event.target === elements.authBackdrop) hideAuth();
});
document.querySelector('#profile-button').addEventListener('click', () => {
  if (appState.user) document.querySelector('#signout-button').hidden = !document.querySelector('#signout-button').hidden;
  else showAuth();
});
document.querySelector('#mobile-profile').addEventListener('click', () => {
  if (!appState.user) showAuth();
  else showToast(`${appState.user.name} · ${appState.user.college_email}`);
});
document.querySelector('#signout-button').addEventListener('click', () => {
  localStorage.removeItem('commutebuddy_user');
  appState.user = null;
  updateProfile();
  showAuth('login', false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !elements.authBackdrop.hidden) hideAuth();
});

updateProfile();
if (!appState.user) showAuth('login', false);
else loadRides();
