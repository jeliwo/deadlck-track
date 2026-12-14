const router = require('express').Router();
const { getMatch, getRaw } = require('../services/matches');
const { getItemAssets } = require('../services/assets');
const { wrap, toPosInt } = require('../middleware/helpers');

// GET /api/matches/:matchId        -> trimmed scoreboard (players, stats, final builds), cached forever
// GET /api/matches/:matchId?raw=1  -> the untouched upstream JSON, for checking field names while developing
router.get('/:matchId', wrap(async (req, res) => {
  const id = toPosInt(req.params.matchId);
  if (!id) return res.status(400).json({ error: 'Invalid match id' });
  if (req.query.raw === '1') return res.json(await getRaw(id));
  if (req.query.debug === 'items') {            // which of each player's item ids are real shop items, abilities/weapons, or not recognised at all
    const raw = await getRaw(id), info = raw?.match_info || raw || {};
    const a = await getItemAssets(), byId = new Map(a.items.map(i => [i.id, i]));
    return res.json((info.players || []).map(p => ({
      accountId: p.account_id,
      items: (p.items || []).map(i => ({
        itemId: i.item_id, name: byId.get(i.item_id)?.name || null,
        kind: byId.has(i.item_id) ? 'shop item' : a.skip?.has(i.item_id) ? 'ability/weapon (hidden)' : 'NOT RECOGNISED',
        boughtAtS: i.game_time_s, soldAtS: i.sold_time_s || null
      }))
    })));
  }
  res.json(await getMatch(id));
}));

module.exports = router;
