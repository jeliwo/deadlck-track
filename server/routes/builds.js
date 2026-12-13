const router = require('express').Router();
const Build = require('../models/Build');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');
const { wrap, validObjectId } = require('../middleware/helpers');

router.use(requireAuth);
router.param('id', validObjectId);

const pick = body => {
  const out = {};
  for (const k of ['name', 'heroId', 'items', 'isPublic']) if (body && k in body) out[k] = body[k];
  return out;
};

// POST /api/builds  { name, heroId, items:[{itemId,slot}], isPublic? }
router.post('/', wrap(async (req, res) => {
  res.status(201).json(await Build.create({ ...pick(req.body), userId: req.userId }));
}));

// GET /api/builds              -> your builds
// GET /api/builds?public=1     -> everyone's public builds (optionally ?heroId=)
// GET /api/builds?favorites=1  -> builds you favorited (yours, or still public)
router.get('/', wrap(async (req, res) => {
  const me = await User.findById(req.userId).select('favoriteBuilds');
  const favs = me?.favoriteBuilds || [];
  const filter = req.query.public === '1' ? { isPublic: true }
    : req.query.favorites === '1' ? { _id: { $in: favs }, $or: [{ userId: req.userId }, { isPublic: true }] }
    : { userId: req.userId };
  if (req.query.heroId && /^\d+$/.test(req.query.heroId)) filter.heroId = Number(req.query.heroId);

  // also say who made each build, and whether you favorited it
  const rows = await Build.find(filter).sort({ createdAt: -1 }).limit(100).populate('userId', 'username');
  const favSet = new Set(favs.map(String));
  res.json(rows.map(b => ({
    ...b.toJSON(), author: b.userId?.username || 'unknown', userId: b.userId?._id,
    mine: String(b.userId?._id) === req.userId, favorited: favSet.has(String(b._id))
  })));
}));

// PUT /api/builds/:id/favorite   any build you can see
router.put('/:id/favorite', wrap(async (req, res) => {
  const visible = await Build.exists({ _id: req.params.id, $or: [{ userId: req.userId }, { isPublic: true }] });
  if (!visible) return res.status(404).json({ error: 'Build not found' });
  await User.updateOne({ _id: req.userId }, { $addToSet: { favoriteBuilds: req.params.id } });
  res.status(204).end();
}));

// DELETE /api/builds/:id/favorite
router.delete('/:id/favorite', wrap(async (req, res) => {
  await User.updateOne({ _id: req.userId }, { $pull: { favoriteBuilds: req.params.id } });
  res.status(204).end();
}));

// GET /api/builds/:id   your build, or any public build
router.get('/:id', wrap(async (req, res) => {
  const b = await Build.findOne({ _id: req.params.id, $or: [{ userId: req.userId }, { isPublic: true }] });
  if (!b) return res.status(404).json({ error: 'Build not found' });
  res.json(b);
}));

// PUT /api/builds/:id   owner only
router.put('/:id', wrap(async (req, res) => {
  const b = await Build.findOneAndUpdate({ _id: req.params.id, userId: req.userId }, pick(req.body), { returnDocument: 'after', runValidators: true });
  if (!b) return res.status(404).json({ error: 'Build not found' });
  res.json(b);
}));

// DELETE /api/builds/:id   owner only
router.delete('/:id', wrap(async (req, res) => {
  const b = await Build.findOneAndDelete({ _id: req.params.id, userId: req.userId });
  if (!b) return res.status(404).json({ error: 'Build not found' });
  res.status(204).end();
}));

module.exports = router;
