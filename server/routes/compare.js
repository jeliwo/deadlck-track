const router = require('express').Router();
const { getSnapshot, rates } = require('../services/snapshots');
const { getMatch } = require('../services/matches');
const { wrap, toAccountId, toPosInt } = require('../middleware/helpers');

// GET /api/compare?me=<accountId>&them=<accountId>
router.get('/', wrap(async (req, res) => {
  const me = toAccountId(req.query.me), them = toAccountId(req.query.them);
  if (!me || !them) return res.status(400).json({ error: 'Both ?me= and ?them= must be valid account ids' });

  const [a, b] = await Promise.all([getSnapshot(me), getSnapshot(them)]);
  const ra = rates(a.snapshot.stats), rb = rates(b.snapshot.stats);
  const diff = Object.fromEntries(Object.keys(ra).map(k => [k, +(ra[k] - rb[k]).toFixed(2)]));   // positive = you are ahead

  res.json({
    me:   { accountId: me,   stats: a.snapshot.stats, ...ra, fetchedAt: a.snapshot.fetchedAt },
    them: { accountId: them, stats: b.snapshot.stats, ...rb, fetchedAt: b.snapshot.fetchedAt },
    diff
  });
}));

/* ---------- game vs game ----------
   GET /api/compare/matches?a=<matchId>:<accountId>&b=<matchId>:<accountId>
   Compares one player's performance in two specific games: result, KDA, souls, and final builds.
   The two games can be from the same player or from different players. */
const parseRef = s => { const [m, a] = String(s || '').split(':'); return { matchId: toPosInt(m), accountId: toAccountId(a) }; };
const kdaOf = p => +((p.kills + p.assists) / Math.max(1, p.deaths)).toFixed(2);

router.get('/matches', wrap(async (req, res) => {
  const refs = [parseRef(req.query.a), parseRef(req.query.b)];
  if (refs.some(r => !r.matchId || !r.accountId)) return res.status(400).json({ error: 'Use ?a=matchId:accountId&b=matchId:accountId' });

  const [a, b] = await Promise.all(refs.map(async r => {
    const m = await getMatch(r.matchId);
    const p = m.players.find(x => x.accountId === r.accountId);
    if (!p) throw Object.assign(new Error(`Player ${r.accountId} was not found in match ${r.matchId}`), { status: 404 });
    return {
      matchId: m.matchId, accountId: p.accountId, heroId: p.heroId, durationS: m.durationS, startTime: m.startTime,
      won: m.winningTeam == null ? null : m.winningTeam === p.team,
      kills: p.kills, deaths: p.deaths, assists: p.assists, kda: kdaOf(p),
      souls: p.souls, soulsPerMin: p.soulsPerMin, items: p.items
    };
  }));

  res.json({
    a, b,
    diff: { kda: +(a.kda - b.kda).toFixed(2), souls: a.souls - b.souls, soulsPerMin: a.soulsPerMin - b.soulsPerMin },   // positive = game A is ahead
    items: {
      shared: a.items.filter(i => b.items.includes(i)),
      onlyA:  a.items.filter(i => !b.items.includes(i)),
      onlyB:  b.items.filter(i => !a.items.includes(i))
    }
  });
}));

module.exports = router;
