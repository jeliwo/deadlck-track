/* Characters page: roster cards, hero overview dialog, and a win-rate tier list */
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* "The Doorman" and "Doorman", "Mo & Krill" and "Mo&Krill" all match */
const norm = n => String(n || '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
const cardSrc = n => encodeURI(`img/${String(n).replace(/ /g, '_')}_card.png`);
const TIERS = ['S', 'A', 'B', 'C', 'D'];

const infoByKey = new Map(Object.entries(HERO_INFO).map(([k, v]) => [norm(k), v]));
const dialog = $('hero-dialog');
let tierByKey = new Map(), tiersPromise = null;

async function getJSON(path) {
  const r = await fetch(API_BASE + path);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Server error (${r.status})`);
  return r.json();
}
function loadTiers() {
  return tiersPromise || (tiersPromise = getJSON('/api/heroes/tiers').then(rows => {
    tierByKey = new Map(rows.map(h => [norm(h.name), h])); return rows;
  }).catch(e => { tiersPromise = null; throw e; }));
}

/* ---------- win-rate chip on every roster card ---------- */
function addChips() {
  document.querySelectorAll('.heroes .card').forEach(card => {
    const h = tierByKey.get(norm(card.querySelector('img')?.alt));
    if (h && !card.querySelector('.wr-chip')) card.insertAdjacentHTML('beforeend', `<span class="wr-chip t-${h.tier}" title="${h.winRate}% win rate over ${h.matches.toLocaleString()} matches">${h.tier} · ${h.winRate}%</span>`);
  });
}

/* ---------- hero overview dialog ---------- */
function openHero(name) {
  const key = norm(name);
  const words = infoByKey.get(key);
  const t = tierByKey.get(key);
  dialog.innerHTML = `<button class="hd-close" type="button" aria-label="Close">✕</button>
    <div class="hd-body">
      <img class="hd-img" src="${cardSrc(name)}" alt="${esc(name)}">
      <div>
        <h2>${esc(name)}</h2>
        ${t ? `<div class="hd-meta"><span class="wr-chip inline t-${t.tier}">Tier ${t.tier} · ${t.winRate}% win rate</span></div>` : ''}
        ${words ? `<ul class="hd-words">${words.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p>Overview coming soon.</p>'}
      </div>
    </div>`;
  if (!dialog.open) dialog.showModal();
}
dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest('.hd-close')) dialog.close(); });   // backdrop or X
document.querySelector('.heroes').addEventListener('click', e => {
  const card = e.target.closest('.card'); if (card) openHero(card.querySelector('img')?.alt || card.textContent.trim());
});
document.getElementById('tier-list').addEventListener('click', e => {
  const b = e.target.closest('.tier-hero'); if (b) openHero(b.dataset.name);
});

/* ---------- tier list ---------- */
async function drawTiers() {
  const box = $('tier-list');
  box.innerHTML = '<p class="note">Loading win rates…</p>';
  try {
    const rows = await loadTiers();
    box.innerHTML = TIERS.map(t => {
      const heroes = rows.filter(h => h.tier === t);
      return `<div class="tier-row t-${t}"><div class="tier-label">${t}</div><div class="tier-heroes">${
        heroes.map(h => `<button class="tier-hero" type="button" data-name="${esc(h.name)}" title="${h.matches.toLocaleString()} matches">
          <img src="${cardSrc(h.name)}" alt="${esc(h.name)}" loading="lazy"><span>${esc(h.name)}</span><small>${h.winRate}%</small></button>`).join('') || '<span class="note">No heroes in this tier</span>'
      }</div></div>`;
    }).join('') + `<p class="note">Ranked by win rate across all recorded matches. Heroes with very few games are left out.</p>`;
    addChips();
  } catch (ex) {
    box.innerHTML = `<div class="panel notice">Could not load the tier list (${esc(ex.message)}).</div>`;
  }
}

/* ---------- Roster / Tier list tabs ---------- */
document.querySelectorAll('[data-view-btn]').forEach(btn => btn.onclick = () => {
  const v = btn.dataset.viewBtn;
  document.querySelectorAll('[data-view-btn]').forEach(b => b.classList.toggle('active', b === btn));
  document.querySelector('.heroes').hidden = v !== 'roster';
  $('tier-list').hidden = v !== 'tiers';
  if (v === 'tiers') drawTiers();
});

loadTiers().then(addChips).catch(() => { /* chips are optional */ });
document.addEventListener('error', e => { if (e.target.tagName === 'IMG' && e.target.closest('.tier-hero')) e.target.style.visibility = 'hidden'; }, true);
