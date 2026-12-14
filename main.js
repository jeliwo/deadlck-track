/* shared: login state, sidebar, home search, item tooltip */
/* ===== Auth0 settings: paste your values from the Auth0 dashboard ===== */
const AUTH0 = {
  domain:   'dev-fzxkvdf62o0d8n5j.us.auth0.com',          // Applications > your app > Settings > Domain (no https://)
  clientId: 'CetrTDyN6b1n4F8Ll2iRllDvG2e7p6IE',                    // same page
  audience: 'https://deadlock-tracker/api'       // the Identifier you gave your API in Auth0
};

/* Login state. Every page must wait for `await Auth.ready` before reading Auth.token / Auth.user.
   Auth.token = Auth0 access token (or null), Auth.user = { username, email, accountId, ... } or null */
const Auth = {
  client: null, token: null, user: null,
  setUser(u) { Auth.user = { ...Auth.user, ...u }; },
  login(next) { return Auth.client.loginWithRedirect({ appState: { next: next || 'index.html' }, authorizationParams: { screen_hint: 'login' } }); },
  signup(next) { return Auth.client.loginWithRedirect({ appState: { next: next || 'index.html' }, authorizationParams: { screen_hint: 'signup' } }); },
  logout() { return Auth.client.logout({ logoutParams: { returnTo: location.origin + '/index.html' } }); },
  /* fetch against the Express server, adds the Auth0 token, throws Error(message) on failure */
  async api(path, opts) { await Auth.ready; return Auth._call(path, opts); },
  async _call(path, { method = 'GET', body } = {}) {
    let token = null;
    if (Auth.client && Auth.token) { try { token = await Auth.client.getTokenSilently(); Auth.token = token; } catch { Auth.token = null; } }
    const res = await fetch(API_BASE + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = res.status === 204 ? null : await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data?.error || `Request failed (${res.status})`), { status: res.status, details: data?.details });
    return data;
  }
};
Auth.ready = (async () => {
  try {
    const qs = new URLSearchParams(location.search);
    if (qs.get('error')) {                                   // Auth0 sent us back with an error: remember it so the login page can show it
      Auth.error = qs.get('error_description') || qs.get('error');
      console.error('Auth0:', Auth.error);
      history.replaceState({}, '', location.pathname);
    }
    Auth.client = await auth0.createAuth0Client({
      domain: AUTH0.domain, clientId: AUTH0.clientId, cacheLocation: 'localstorage',
      authorizationParams: { audience: AUTH0.audience, redirect_uri: location.origin + '/login.html' }
    });
    /* coming back from the Auth0 login page: finish the login, then go back to where the user was */
    if (/[?&]code=/.test(location.search) && /[?&]state=/.test(location.search)) {
      const { appState } = await Auth.client.handleRedirectCallback();
      const n = appState?.next || 'index.html';
      location.replace(/^[\w-]+\.html(\?[\w=&%.-]*)?$/i.test(n) ? n : 'index.html');
      return new Promise(() => {});                         // page is navigating away
    }
    if (await Auth.client.isAuthenticated()) {
      Auth.token = await Auth.client.getTokenSilently();
      const a0 = await Auth.client.getUser();
      Auth.user = { username: a0.nickname || a0.name || a0.email, email: a0.email, picture: a0.picture };
      try { Auth.setUser((await Auth._call('/api/auth/me')).user); } catch { /* server offline: still logged in */ }
    }
  } catch (err) { console.error('Auth0 setup failed:', err); Auth.token = null; Auth.user = null; }
})();

(function(){
  const page = location.pathname.split('/').pop() || 'index.html';
  const svg = p => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const ICONS = {
    "Characters":'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
    "Items":'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    "Builds":'<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z"/>',
    "Favorites":'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z"/>',
    "Ranks":'<path d="M6 20V10M12 20V4M18 20v-7"/>',
    "account":'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18c1.5-2.2 3.2-3 5.5-3s4 .8 5.5 3"/>'
  };
  document.getElementById('sidebar').innerHTML =
    '<a class="logo" href="index.html"><img class="mark" src="img/Deadlock_Logo.png" alt=""><span class="label">DEADLOCK<br>TRACKER</span></a><nav>' +
    NAV.map(([n,h]) => `<a href="${h}" class="${h===page?'active':''}">${svg(ICONS[n])}<span class="label">${n}</span></a>`).join('') +
    `</nav><a class="account" href="login.html" id="account">${svg(ICONS.account)}<span class="label">Account</span></a>`;
  Auth.ready.then(() => { const l = document.querySelector('#account .label'); if (l) l.textContent = Auth.token && Auth.user ? Auth.user.username : 'Log in / register'; });
  const form = document.getElementById('search-form');
  if (form) form.onsubmit = e => {
    e.preventDefault();
    const v = form.q.value.trim();
    if (v) location.href = 'player.html?name=' + encodeURIComponent(v);
  };
})();

/* instant tooltip: any element with data-tip="Title" (and optionally data-tip-sub="smaller line").
   Used for item icons everywhere. It follows the cursor and appears immediately, unlike the browser's slow title="" tooltip. */
const itip = document.createElement('div'); itip.id = 'itip'; document.body.appendChild(itip);
let itipEl = null;
function placeTip(x, y) {
  const w = itip.offsetWidth, h = itip.offsetHeight;
  itip.style.left = Math.max(8, Math.min(x + 16, innerWidth - w - 8)) + 'px';
  itip.style.top  = (y + 20 + h > innerHeight ? y - h - 14 : y + 20) + 'px';          // flip above the cursor near the bottom edge
}
function hideTip() { itipEl = null; itip.style.display = 'none'; }
document.addEventListener('pointerover', e => {
  const el = e.target.closest?.('[data-tip]');
  if (el === itipEl) return;
  if (!el) return hideTip();
  itipEl = el;
  itip.replaceChildren(Object.assign(document.createElement('b'), { textContent: el.dataset.tip }));
  if (el.dataset.tipSub) itip.append(Object.assign(document.createElement('small'), { textContent: el.dataset.tipSub }));
  itip.style.display = 'block'; placeTip(e.clientX, e.clientY);
});
document.addEventListener('pointermove', e => { if (itipEl) placeTip(e.clientX, e.clientY); });
document.addEventListener('pointerout', e => { if (!e.relatedTarget) hideTip(); });       // cursor left the window
document.addEventListener('scroll', hideTip, true);

/* tooltip: any element with data-item="<index into ITEMS>" */
const tip = document.createElement('div'); tip.id = 'tooltip'; document.body.appendChild(tip);
document.addEventListener('mouseover', e => {
  const el = e.target.closest('[data-item]'); if (!el) return;
  const i = +el.dataset.item, it = ITEMS[i];
  const own = document.body.classList.contains('comparing')
    ? `<div class="own">${YOU_BUILD.includes(i) ? 'Also in your build' : 'Not in your build'}</div>` : '';
  tip.innerHTML = `<div class="t-head"><b>${it.name}</b>${it.cost.toLocaleString()} souls</div>
    <div class="t-body">${it.stats.join('<br>')}<p>${it.desc}${it.cd?' ('+it.cd+' cooldown)':''}</p>${own}</div>`;
  tip.style.display = 'block';
});
document.addEventListener('mousemove', e => {
  tip.style.left = Math.min(e.clientX + 16, innerWidth - 300) + 'px';
  tip.style.top = Math.min(e.clientY + 16, innerHeight - tip.offsetHeight - 10) + 'px';
});
document.addEventListener('mouseout', e => { if (e.target.closest('[data-item]')) tip.style.display = 'none'; });
