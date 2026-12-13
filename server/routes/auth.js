const router = require('express').Router();
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');
const { wrap, toAccountId } = require('../middleware/helpers');

// Register / login / passwords are handled by Auth0 now, so only the profile routes remain.

// GET /api/auth/me
router.get('/me', requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ error: 'User no longer exists' });
  res.json({ user });
}));

// PUT /api/auth/me  { accountId }   -> "claim" a profile: saves it as YOUR profile (the one others get compared to).
// Send accountId: null to un-claim. Accepts a Steam32 or Steam64 id.
router.put('/me', requireAuth, wrap(async (req, res) => {
  const raw = req.body?.accountId;
  let update;
  if (raw === null || raw === '') update = { $unset: { accountId: 1 } };
  else {
    const acct = toAccountId(raw);
    if (!acct) return res.status(400).json({ error: 'accountId must be a positive integer' });
    update = { accountId: acct };
  }
  const user = await User.findByIdAndUpdate(req.userId, update, { new: true, runValidators: true });
  if (!user) return res.status(401).json({ error: 'User no longer exists' });
  res.json({ user });
}));

module.exports = router;
