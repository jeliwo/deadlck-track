const router = require('express').Router();
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');
const { wrap, toAccountId, toPosInt } = require('../middleware/helpers');

// Register / login / passwords are handled by Auth0 now, so only the profile routes remain.

// GET /api/auth/me
router.get('/me', requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ error: 'User no longer exists' });
  res.json({ user });
}));

// PUT /api/auth/me  { accountId?, mainHeroId?, mainMatchId? }   -> only the fields you send are changed.
// accountId "claims" a profile (null to un-claim; Steam32 or Steam64). mainHeroId / mainMatchId drive "vs mine".
router.put('/me', requireAuth, wrap(async (req, res) => {
  const body = req.body || {};
  const update = {};
  if (body.accountId !== undefined) {
    if (body.accountId === null || body.accountId === '') update.$unset = { accountId: 1 };
    else {
      const acct = toAccountId(body.accountId);
      if (!acct) return res.status(400).json({ error: 'accountId must be a positive integer' });
      update.accountId = acct;
    }
    update.mainMatchId = null;          // a pinned game belongs to the old account
  }
  for (const k of ['mainHeroId', 'mainMatchId']) {
    if (body[k] === undefined) continue;
    const v = body[k] === null ? null : toPosInt(body[k]);
    if (body[k] !== null && !v) return res.status(400).json({ error: `${k} must be a positive integer` });
    update[k] = v;
  }
  if (!Object.keys(update).length) return res.status(400).json({ error: 'Nothing to update' });
  const user = await User.findByIdAndUpdate(req.userId, update, { returnDocument: 'after', runValidators: true });
  if (!user) return res.status(401).json({ error: 'User no longer exists' });
  res.json({ user });
}));

module.exports = router;
