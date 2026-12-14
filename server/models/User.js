const mongoose = require('mongoose');

// Passwords now live in Auth0, so no passwordHash here. A user is created automatically the first time
// a valid Auth0 token reaches the server (see middleware/auth.js).
const schema = new mongoose.Schema({
  auth0Sub: { type: String, unique: true, sparse: true },   // Auth0 user id, e.g. "auth0|64f..." or "google-oauth2|1234"
  accountId: {                                                  // the player's own Deadlock/Steam32 id ("claimed" profile)
    type: Number,
    validate: { validator: v => v == null || (Number.isInteger(v) && v > 0), message: 'accountId must be a positive integer' }
  },
  mainHeroId: { type: Number, default: null },               // hero you compare others against
  mainMatchId: { type: Number, default: null },              // optional pinned game for that hero (null = latest)
  favoriteBuilds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Build' }],
  createdAt: { type: Date, default: Date.now }
});

schema.set('toJSON', { transform: (_doc, ret) => { delete ret.__v; return ret; } });

module.exports = mongoose.model('User', schema);
