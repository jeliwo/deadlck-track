/* ---------- game vs game, same hero ----------
   1. "Compare with..." on an opened match remembers that game, then you pick any other game on the same hero.
   2. Pick a main hero and every game on that hero gets a "vs mine" button: hover to peek, click for the full view.
   Loads after player.js and reuses its helpers. Match data comes from /api/matches/:id (cached). */
(() => {
const PICK_KEY = 'dl_vs_pick';
const readPick = () => { try { return JSON.parse(sessionStorage.getItem(PICK_KEY)); } catch { return null; } };
const writePick = p => { try { p ? sessionStorage.setItem(PICK_KEY, JSON.stringify(p)) : sessionStorage.removeItem(PICK_KEY); } catch { /* storage blocked */ } };

const claimedId = () => Auth.user?.accountId ? String(Auth.user.accountId) : null;
const mainHero = () => claimedId() ? Number(Auth.user.mainHeroId) || null : null;
const heroNameOf = id => CURRENT_HEROES[id] || `Hero ${id}`;
const same = (a, b) => !!a && !!b && String(a.matchId) === String(b.matchId) && String(a.accountId) === String(b.accountId);

/* one player's side of one match */
async function side(ref) {
  const m = await getMatch(Number(ref.matchId));
  const p = m.players.find(x => String(x.accountId) === String(ref.accountId));
  if (!p) throw new Error('That player is not in this match');
  const perMin = v => m.durationS ? Math.round(v / (m.durationS / 60)) : 0;
  return { ...p, matchId: m.matchId, durationS: m.durationS, startTime: m.startTime,
    won: m.winningTeam == null ? null : m.winningTeam === p.team,
    kda: (p.kills + p.assists) / Math.max(1, p.deaths), damagePerMin: perMin(p.damage) };
}

/* ---------- your reference game for your main hero: the pinned one, else your latest (Street Brawl last) ---------- */
let mine = null, mineKey = '';
function myRef() {
  const hero = mainHero(), me = claimedId();
  if (!hero) return Promise.resolve(null);
  const key = `${me}:${hero}:${Auth.user.mainMatchId || ''}`;
  if (key !== mineKey) {
    mineKey = key;
    mine = Auth.user.mainMatchId
      ? Promise.resolve({ matchId: Auth.user.mainMatchId, accountId: me })
      : latestGame(me, hero).then(id => id && { matchId: id, accountId: me });
    mine.catch(() => { mineKey = ''; });
  }
  return mine;
}
async function latestGame(accountId, heroId) {
  const games = (await get(`/api/players/${accountId}/match-history`))
    .filter(g => g.hero_id === heroId).sort((a, b) => b.start_time - a.start_time);
  return (games.find(g => g.game_mode !== 4) || games[0])?.match_id || null;
}

/* ---------- full comparison ---------- */
const lead = (x, y, lower) => x === y ? '' : (lower ? x < y : x > y) ? 'lead' : '';
const num = v => Math.round(v).toLocaleString();
const STATS = [   // [label, key, format, lower is better]
  ['KDA', 'kda', v => v.toFixed(2)], ['Kills', 'kills', num], ['Deaths', 'deaths', num, true], ['Assists', 'assists', num],
  ['Souls', 'souls', num], ['Souls / min', 'soulsPerMin', num],
  ['Damage', 'damage', num], ['Damage / min', 'damagePerMin', num],
  ['Objective damage', 'objDamage', num], ['Healing', 'healing', num],
  ['Kill participation', 'killParticipation', pct], ['Accuracy', 'accuracy', pct], ['Headshot rate', 'headshotPct', pct]
];

async function openCompare(refA, refB) {
  hidePeek();
  modal.hidden = false; document.body.classList.add('modal-open');
  modal.innerHTML = '<div class="mm gc"><div class="mm-msg">Comparing games…</div></div>';
  try {
    const [A, B, assets] = await Promise.all([side(refA), side(refB), loadItemAssets()]);
    const people = new Map((await get(`/api/players/lookup?ids=${[...new Set([A.accountId, B.accountId])].join(',')}`).catch(() => [])).map(x => [x.accountId, x]));
    const isMe = g => String(g.accountId) === claimedId();
    const name = g => people.get(g.accountId)?.name || `Account ${g.accountId}`;
    const who = g => { const h = heroNameOf(g.heroId); return `<span class="gc-who"><img class="mm-hero" src="img/heroes/${heroSlug(h)}.png" data-fallback="${cardSrc(h)}" alt="">
      <span><b>${esc(name(g))}${isMe(g) ? ' (you)' : ''}</b><small>${esc(h)} · ${mmss(g.durationS)}${g.startTime ? ' · ' + new Date(g.startTime * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}</small></span></span>`; };
    const res = g => g.won == null ? '<span>--</span>' : `<span class="${g.won ? 'good' : 'bad'}">${g.won ? 'Win' : 'Loss'}</span>`;
    const stat = ([label, k, fmt, lower]) => {
      const x = A[k], y = B[k], ok = x != null && y != null;
      return `<div class="gc-row"><span>${label}</span><span class="${ok ? lead(x, y, lower) : ''}">${x == null ? '--' : fmt(x)}</span><span class="${ok ? lead(y, x, lower) : ''}">${y == null ? '--' : fmt(y)}</span></div>`;
    };
    const build = (g, other) => `<span class="gc-build">${g.items.map(i => `<span class="gc-slot ${other.items.includes(i) ? 'both' : ''}">${itemIcon(i, assets)}</span>`).join('') || '<small>No items</small>'}</span>`;
    const shared = A.items.filter(i => B.items.includes(i)).length;
    modal.innerHTML = `<div class="mm gc">
      <div class="mm-top"><div><small>Same hero, two games</small><h2>${esc(heroNameOf(A.heroId))} vs ${esc(heroNameOf(B.heroId))}</h2></div>
        <div class="mm-actions"><button class="mm-close" type="button" aria-label="Close">✕</button></div></div>
      <div class="gc-body">
        <div class="gc-row gc-head"><span></span>${who(A)}${who(B)}</div>
        <div class="gc-row gc-builds"><span>Build<small>${shared} shared, outlined in gold. Shown in buy order.</small></span>${build(A, B)}${build(B, A)}</div>
        <div class="gc-row"><span>Result</span>${res(A)}${res(B)}</div>
        ${STATS.map(stat).join('')}
        <div class="cmp-note">Green = better. Totals grow with match length, so check the per-minute rows when the games differ a lot.</div>
      </div></div>`;
  } catch (err) {
    modal.innerHTML = `<div class="mm gc"><div class="mm-msg">Could not compare these games (${esc(err.message)}).<br><small>Valve limits how many new matches can be downloaded, so try again in a bit.</small><br><button class="btn mm-close" type="button">Close</button></div></div>`;
  }
  modal.querySelector('.mm-close').onclick = closeMatch;
}

/* ---------- hover peek ---------- */
const peek = Object.assign(document.createElement('div'), { id: 'vs-peek', hidden: true });
document.body.appendChild(peek);
let peekBtn = null;
function hidePeek() { peekBtn = null; peek.hidden = true; }
function placePeek(btn) {
  const r = btn.getBoundingClientRect(), w = peek.offsetWidth, h = peek.offsetHeight;
  peek.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  peek.style.top = Math.max(8, r.bottom + 8 + h > innerHeight ? r.top - h - 8 : r.bottom + 8) + 'px';
}
async function showPeek(btn) {
  if (peekBtn === btn) return;
  peekBtn = btn;
  peek.innerHTML = '<small>Loading…</small>'; peek.hidden = false; placePeek(btn);
  try {
    const ref = await myRef();
    const [A, B, assets] = await Promise.all([side(ref), side(btn.dataset), loadItemAssets()]);
    if (peekBtn !== btn) return;
    const rows = [STATS[0], STATS[5], STATS[7], STATS[1], STATS[2], STATS[3]].map(([l, k, f, lower]) =>
      `<span>${l}</span><b class="${lead(A[k], B[k], lower)}">${f(A[k])}</b><b class="${lead(B[k], A[k], lower)}">${f(B[k])}</b>`).join('');
    const icons = ids => ids.map(i => itemIcon(i, assets)).join('') || '<small>Nothing</small>';
    peek.innerHTML = `<div class="pk-grid"><span></span><em>Yours</em><em>Theirs</em>${rows}<span>Length</span><b>${mmss(A.durationS)}</b><b>${mmss(B.durationS)}</b></div>
      <p>Only they bought</p><div class="pk-items">${icons(B.items.filter(i => !A.items.includes(i)))}</div>
      <p>Only you bought</p><div class="pk-items">${icons(A.items.filter(i => !B.items.includes(i)))}</div>
      <small>Click for the full comparison</small>`;
  } catch { if (peekBtn === btn) peek.innerHTML = '<small>Could not load this comparison. Try again in a bit.</small>'; }
  if (peekBtn === btn) placePeek(btn);
}
document.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const b = e.target.closest?.('.vs-mine'); if (b) showPeek(b); });
document.addEventListener('pointerout', e => { const b = e.target.closest?.('.vs-mine'); if (b && !b.contains(e.relatedTarget)) hidePeek(); });
document.addEventListener('focusin', e => { if (e.target.matches?.('.vs-mine:focus-visible')) showPeek(e.target); });
document.addEventListener('focusout', hidePeek);
document.addEventListener('scroll', hidePeek, true);

/* ---------- buttons on match rows and scoreboard rows ---------- */
const vsButton = (kind, ref, text) => `<button type="button" class="row-vs ${kind}" data-match-id="${ref.matchId}" data-account-id="${ref.accountId}">${text}</button>`;
/* which button (if any) a given player's game should carry */
async function buttonFor(ref, heroId) {
  const pick = readPick();
  if (pick) return pick.heroId === heroId && !same(pick, ref) ? vsButton('vs-pick', ref, 'Compare this game') : '';
  if (heroId !== mainHero()) return '';
  const m = await myRef().catch(() => null);
  return m && !same(m, ref) ? vsButton('vs-mine', ref, 'vs mine') : '';
}

let filtered = false;
window.onMatchesDrawn = () => {
  const pick = readPick(), filter = $('hero-filter');
  if (pick && !filtered && [...filter.options].some(o => o.value === pick.heroName)) {
    filtered = true; filter.value = pick.heroName; return drawMatches();
  }
  document.querySelectorAll('.mrow[data-match]').forEach(async row => {
    const ref = { matchId: row.dataset.match, accountId: PROFILE_ID };
    const html = await buttonFor(ref, Number(row.dataset.hero));
    row.querySelector('.row-vs')?.remove();
    row.insertAdjacentHTML('beforeend', html);
  });
  drawBar();
};

window.onMatchOpened = async m => {
  const viewed = m.players.find(p => String(p.accountId) === String(PROFILE_ID));
  const own = m.players.find(p => String(p.accountId) === claimedId());
  const subject = own || viewed;
  const actions = modal.querySelector('.mm-actions');
  if (!actions) return;
  actions.querySelectorAll('.mm-vs,.mm-main').forEach(x => x.remove());
  if (subject) {
    const hero = heroNameOf(subject.heroId);
    const start = Object.assign(document.createElement('button'), { type: 'button', className: 'btn mm-vs', textContent: 'Compare with…', title: `Pick another ${hero} game to compare with this one` });
    start.onclick = () => {
      writePick({ matchId: m.matchId, accountId: subject.accountId, heroId: subject.heroId, heroName: hero, mine: !!own });
      filtered = false; closeMatch(); window.onMatchesDrawn(); $('matches-overview').scrollIntoView({ behavior: 'smooth' });
    };
    actions.prepend(start);
  }
  if (own) {
    const pinned = String(Auth.user.mainMatchId) === String(m.matchId);
    const pin = Object.assign(document.createElement('button'), { type: 'button', className: 'mm-main', textContent: pinned ? '★ Your main build' : `☆ Set as my main ${heroNameOf(own.heroId)} build`, disabled: pinned });
    pin.onclick = () => saveMain(own.heroId, m.matchId).then(() => window.onMatchOpened(m));
    actions.prepend(pin);
  }
  for (const row of modal.querySelectorAll('.mm-row[data-acct]')) {
    const p = m.players.find(x => String(x.accountId) === row.dataset.acct);
    const html = await buttonFor({ matchId: m.matchId, accountId: p.accountId }, p.heroId);
    row.querySelector('.row-vs')?.remove();
    row.querySelector('.mm-player').insertAdjacentHTML('beforeend', html);
  }
};

document.addEventListener('click', e => {
  const b = e.target.closest('.row-vs'); if (!b) return;
  const other = { matchId: b.dataset.matchId, accountId: b.dataset.accountId };
  if (b.classList.contains('vs-pick')) {
    const pick = readPick(); writePick(null); $('hero-filter').value = ''; drawMatches();
    openCompare(pick, other);
  } else myRef().then(ref => openCompare(ref, other));
});

/* ---------- "now pick a game" bar ---------- */
const bar = Object.assign(document.createElement('div'), { id: 'gcmp-bar', hidden: true });
document.body.appendChild(bar);
function drawBar() {
  const pick = readPick();
  bar.hidden = !pick;
  if (!pick) return;
  const none = CURRENT && !CURRENT.matches.some(m => m.heroId === pick.heroId);
  const typed = bar.querySelector('input')?.value || '';
  bar.innerHTML = `<span><b>${pick.mine ? 'Your' : 'This'} ${esc(pick.heroName)} game is picked.</b> ${none ? `No ${esc(pick.heroName)} games here.` : `Choose another ${esc(pick.heroName)} game, or find a player:`}</span>
    <form><input name="q" placeholder="Player name or ID" aria-label="Player name or ID" required><button class="btn" type="submit">Find</button></form>
    <button class="btn ghost" type="button" data-cancel>Cancel</button>`;
  bar.querySelector('input').value = typed;
  bar.querySelector('form').onsubmit = e => { e.preventDefault(); const v = e.target.q.value.trim(); if (v) location.href = 'player.html?name=' + encodeURIComponent(v); };
  bar.querySelector('[data-cancel]').onclick = () => { writePick(null); $('hero-filter').value = ''; drawMatches(); };
}

/* ---------- main hero picker (saved on your account) ---------- */
const picker = Object.assign(document.createElement('label'), { className: 'main-pick', hidden: true });
picker.innerHTML = 'Your main <select></select><span class="note"></span>';
$('compare-note').after(picker);
const select = picker.querySelector('select'), note = picker.querySelector('.note');
async function saveMain(heroId, matchId = null) {
  try {
    Auth.setUser((await Auth.api('/api/auth/me', { method: 'PUT', body: { mainHeroId: heroId, mainMatchId: matchId } })).user);
    refresh();
  } catch (ex) { toast(esc(ex.message)); }
}
function refresh() {
  select.value = mainHero() || '';
  note.textContent = !mainHero() ? 'Pick one to get “vs mine” on other games.'
    : Auth.user.mainMatchId ? 'Comparing against your pinned game.' : 'Comparing against your latest game.';
  if (Auth.user.mainMatchId) note.insertAdjacentHTML('beforeend', ' <button type="button" class="link">Use latest instead</button>');
  note.querySelector('button')?.addEventListener('click', e => { e.preventDefault(); saveMain(mainHero()); });
  if (CURRENT) drawMatches();
}
select.onchange = () => saveMain(Number(select.value) || null);

(async () => {
  await Auth.ready;
  if (!Auth.token) return;
  try { Auth.setUser((await Auth.api('/api/auth/me')).user); } catch { return; }
  if (!claimedId()) return;
  const [heroes, stats] = await Promise.all([
    get('/api/assets/heroes').catch(() => []),
    get(`/api/players/${claimedId()}/hero-stats`).catch(() => [])
  ]);
  const played = new Map(stats.map(s => [s.hero_id, s.matches_played]));
  heroes.forEach(h => CURRENT_HEROES[h.id] ??= h.name);
  select.innerHTML = '<option value="">None</option>' + heroes.filter(h => played.get(h.id) || h.id === mainHero())
    .sort((a, b) => (played.get(b.id) || 0) - (played.get(a.id) || 0)).map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('');
  picker.hidden = false;
  refresh();
})();

/* ---------- hero by hero, inside "Compare with my profile" ---------- */
const HERO_STATS = [   // [label, value from a hero-stats row, decimals, lower is better]
  ['Games', s => s.matches_played, 0, null], ['Win rate %', s => s.wins / s.matches_played * 100, 1],
  ['KDA', s => (s.kills + s.assists) / Math.max(1, s.deaths), 2],
  ['Kills / match', s => s.kills / s.matches_played, 1], ['Deaths / match', s => s.deaths / s.matches_played, 1, true],
  ['Assists / match', s => s.assists / s.matches_played, 1],
  ['Souls / min', s => s.networth_per_min, 0], ['Damage / min', s => s.damage_per_min, 0],
  ['Objective damage / min', s => s.obj_damage_per_min, 0], ['Last hits / min', s => s.last_hits_per_min, 1],
  ['Accuracy %', s => s.accuracy == null ? null : s.accuracy * 100, 1], ['Headshot rate %', s => s.crit_shot_rate == null ? null : s.crit_shot_rate * 100, 1]
];
window.onProfileCompared = async (panel, meId, themId, youName, themName) => {
  try {
    const [a, b] = await Promise.all([meId, themId].map(id => get(`/api/players/${id}/hero-stats`)));
    const theirs = new Map(b.map(s => [s.hero_id, s]));
    const both = a.filter(s => s.matches_played && theirs.get(s.hero_id)?.matches_played)
      .sort((x, y) => Math.min(y.matches_played, theirs.get(y.hero_id).matches_played) - Math.min(x.matches_played, theirs.get(x.hero_id).matches_played));
    const box = document.createElement('div');
    panel.appendChild(box);
    if (!both.length) { box.innerHTML = '<div class="cmp-note">You have no heroes in common yet.</div>'; return; }
    let hero = both.some(s => s.hero_id === mainHero()) ? mainHero() : both[0].hero_id;
    const draw = () => {
      const x = both.find(s => s.hero_id === hero), y = theirs.get(hero);
      const rows = HERO_STATS.map(([label, f, d, lower]) => {
        const p = f(x), q = f(y);
        if (p == null || q == null) return '';
        const cls = (m, n) => lower === null ? '' : lead(+m.toFixed(d), +n.toFixed(d), lower);
        return `<div class="cmp-row"><span>${label}</span><span class="${cls(p, q)}">${p.toFixed(d)}</span><span class="${cls(q, p)}">${q.toFixed(d)}</span></div>`;
      }).join('');
      box.innerHTML = `<div class="cmp-row cmp-hero"><label>Hero <select>${both.map(s => `<option value="${s.hero_id}" ${s.hero_id === hero ? 'selected' : ''}>${esc(heroNameOf(s.hero_id))}</option>`).join('')}</select></label><span>${esc(youName)}</span><span>${esc(themName)}</span></div>
        ${rows}<div class="cmp-note"><button type="button" class="btn">Compare our latest ${esc(heroNameOf(hero))} games</button></div>`;
      box.querySelector('select').onchange = e => { hero = Number(e.target.value); draw(); };
      box.querySelector('button').onclick = async e => {
        e.target.disabled = true;
        try {
          const [g, h] = await Promise.all([latestGame(meId, hero), latestGame(themId, hero)]);
          if (!g || !h) return toast('No recent game on that hero for both of you.');
          await openCompare({ matchId: g, accountId: meId }, { matchId: h, accountId: themId });
        } catch (ex) { toast(esc(ex.message)); }
        finally { e.target.disabled = false; }
      };
    };
    draw();
  } catch (ex) { panel.insertAdjacentHTML('beforeend', `<div class="cmp-note">Could not load hero stats (${esc(ex.message)}).</div>`); }
};

window.onMatchesDrawn();
if (!modal.hidden && openMatchId) getMatch(openMatchId).then(window.onMatchOpened);
})();
