/* Favorites page: list, nickname/notes edit, remove. Talks to /api/favorites through Auth.api */
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tierOf = b => Math.floor((Number(b) || 0) / 10);
const badgeImg = t => `img/Rank_${RANK_NAMES[t]}_Badge.png`;

let favs = [];            // [{ _id, accountId, nickname, notes }]
let info = new Map();     // accountId -> { name, avatar, badge, subrank }
let editingId = null;     // which card is in edit mode

function card(f) {
  const p = info.get(f.accountId) || {};
  const steamName = p.name || null;
  const title = f.nickname || steamName || `Player ${f.accountId}`;
  const tier = tierOf(p.badge);
  const rank = tier ? `<img src="${badgeImg(tier)}" alt="" loading="lazy"> ${RANK_NAMES[tier]} ${p.subrank || ''}` : 'Unranked';
  const avatar = p.avatar ? `<img class="fav-av" src="${esc(p.avatar)}" alt="" loading="lazy">` : `<span class="fav-av ph">?</span>`;

  if (editingId === f._id) return `
    <div class="fcard editing" data-id="${f._id}">
      ${avatar}
      <div class="fc-edit">
        <input class="e-nick" maxlength="30" placeholder="Nickname (optional)" value="${esc(f.nickname)}" aria-label="Nickname">
        <textarea class="e-notes" maxlength="280" rows="3" placeholder="Notes (optional, 280 characters max)" aria-label="Notes">${esc(f.notes)}</textarea>
      </div>
      <div class="fc-actions">
        <button class="btn" data-act="save" type="button">Save</button>
        <button class="btn ghost" data-act="cancel" type="button">Cancel</button>
      </div>
    </div>`;

  return `
    <div class="fcard" data-id="${f._id}">
      ${avatar}
      <div>
        <div class="fc-name">${esc(title)}</div>
        <div class="fc-sub">${f.nickname && steamName ? `<span>${esc(steamName)}</span>·` : ''}<span class="fc-rank">${rank}</span></div>
        ${f.notes ? `<div class="fc-notes">${esc(f.notes)}</div>` : ''}
      </div>
      <div class="fc-actions">
        <a class="btn" href="player.html?id=${f.accountId}">View</a>
        <button class="btn ghost" data-act="edit" type="button">Edit</button>
        <button class="btn ghost danger" data-act="remove" type="button">Remove</button>
      </div>
    </div>`;
}

function render() {
  $('list').innerHTML = favs.length ? favs.map(card).join('')
    : `<div class="panel notice">No favorites yet. Open any player's page and press <b>☆ Favorite</b>.</div>`;
}

async function loadInfo() {
  const ids = [...new Set(favs.map(f => f.accountId))];
  for (let i = 0; i < ids.length; i += 12) {                       // the lookup route takes at most 12 ids
    try {
      const rows = await Auth.api('/api/players/lookup?ids=' + ids.slice(i, i + 12).join(','));
      rows.forEach(r => info.set(r.accountId, r));
    } catch { /* names/ranks are optional: the card still shows */ }
  }
}

$('list').addEventListener('click', async e => {
  const btn = e.target.closest('[data-act]'); if (!btn) return;
  const el = btn.closest('.fcard'), f = favs.find(x => x._id === el.dataset.id); if (!f) return;
  $('fav-error').textContent = '';
  try {
    if (btn.dataset.act === 'edit') { editingId = f._id; render(); }
    else if (btn.dataset.act === 'cancel') { editingId = null; render(); }
    else if (btn.dataset.act === 'save') {
      const updated = await Auth.api('/api/favorites/' + f._id, { method: 'PUT',
        body: { nickname: el.querySelector('.e-nick').value, notes: el.querySelector('.e-notes').value } });
      Object.assign(f, updated); editingId = null; render();
    } else if (btn.dataset.act === 'remove') {
      if (!confirm('Remove this player from your favorites?')) return;
      await Auth.api('/api/favorites/' + f._id, { method: 'DELETE' });
      favs = favs.filter(x => x !== f); render();
    }
  } catch (ex) { $('fav-error').textContent = ex.details?.join?.(', ') || ex.message; }
});

async function start() {
  await Auth.ready;
  if (!Auth.token) { $('need-login').hidden = false; return; }
  $('fav-app').hidden = false;
  try { favs = await Auth.api('/api/favorites'); }
  catch (ex) {
    if (ex.status === 401) { Auth.token = null; return start(); }
    $('list').innerHTML = `<p class="form-error">${esc(ex.message)}</p>`; return;
  }
  render();                  // show the list right away, then fill in names and ranks
  await loadInfo(); render();
}
start();
