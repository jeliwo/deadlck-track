const { auth } = require('express-oauth2-jwt-bearer');
const User = require('../models/User');

// Checks the Auth0 access token ("Authorization: Bearer <token>") against your Auth0 tenant.
// On success req.auth.payload.sub is the Auth0 user id.
let checkJwt;
const jwtCheck = () => checkJwt || (checkJwt = auth({
  audience: process.env.AUTH0_AUDIENCE,
  issuerBaseURL: `https://${process.env.AUTH0_DOMAIN}`
}));

// Verifies the token, finds (or creates) the matching Mongo user, and sets req.userId.
// Routes that used the old JWT login (favorites, builds, /me) keep working unchanged.
function requireAuth(req, res, next) {
  jwtCheck()(req, res, async err => {
    if (err) return res.status(401).json({ error: 'Login required' });
    try {
      const sub = req.auth.payload.sub;
      const user = await User.findOneAndUpdate({ auth0Sub: sub }, { $setOnInsert: { auth0Sub: sub } }, { upsert: true, returnDocument: 'after' });
      req.userId = String(user._id);
      next();
    } catch (e) { next(e); }
  });
}

module.exports = { requireAuth };
