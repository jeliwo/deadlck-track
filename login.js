/* login / account page. Login itself happens on Auth0's page; this file only starts it and shows the account view. */
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

/* only go back to pages on this site (e.g. player.html?id=123), never to another website */
const next = (() => { const n = params.get('next') || ''; return /^[\w-]+\.html(\?[\w=&%.-]*)?$/i.test(n) ? n : 'index.html'; })();

$('login-btn').onclick  = () => Auth.login(next);
$('signup-btn').onclick = () => Auth.signup(next);
$('logout').onclick     = () => Auth.logout();

$('unclaim').onclick = async () => {
  try { Auth.setUser((await Auth.api('/api/auth/me', { method: 'PUT', body: { accountId: null } })).user); location.reload(); }
  catch (ex) { $('acc-hint').textContent = ex.message; }
};

async function showAccount() {
  const user = Auth.user;
  $('logged-out').hidden = true; $('logged-in').hidden = false;
  $('auth-title').textContent = 'Your account';
  $('acc-name').textContent = user.username || ''; $('acc-email').textContent = user.email || '';
  if (user.accountId) {
    $('acc-claim').innerHTML = `<a href="player.html?id=${user.accountId}">Account ${user.accountId}</a>`;
    $('unclaim').hidden = false;
    $('acc-hint').textContent = 'Open any other player and press Compare to see them next to your claimed profile.';
    Auth.api(`/api/players/${user.accountId}/steam`).then(d => {
      const p = [].concat(d)[0];
      if (p?.personaname) $('acc-claim').firstChild.textContent = `${p.personaname} (${user.accountId})`;
    }).catch(() => {});
  }
}

Auth.ready.then(() => {
  if (Auth.token && Auth.user) showAccount();
  else if (params.get('mode') === 'register') Auth.signup(next);   // old "register" links still work
});
Auth.ready.then(() => { if (Auth.error) $('auth-error').textContent = Auth.error; });
