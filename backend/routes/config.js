const express = require('express');
const { resolveGoogleOAuthConfig } = require('../controllers/authController');
const { wrap } = require('../services/cacheService');

const router = express.Router();

/**
 * Public configuration.
 *
 * `demoAccounts` controls whether the login page may pre-fill seeded demo
 * credentials. Those credentials are published in this repository, so the
 * panel must stay hidden on a production deployment - otherwise the login
 * page hands every visitor the college-admin and super-admin passwords.
 *
 * Set PUBLIC_DEMO_ACCOUNTS=true to re-enable it for a public demo site.
 */
const demoAccountsEnabled = process.env.PUBLIC_DEMO_ACCOUNTS
  ? /^(1|true|yes|on)$/i.test(String(process.env.PUBLIC_DEMO_ACCOUNTS))
  : process.env.NODE_ENV !== 'production';

function computePublicConfig() {
  const oauth = resolveGoogleOAuthConfig();
  return {
    success: true,
    appName: 'Vishva ERP',
    pushEnabled: Boolean(process.env.FIREBASE_PROJECT_ID),
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
    demoAccounts: demoAccountsEnabled,
    googleClientId: oauth.clientId,
    googleOAuthRedirectEnabled: Boolean(oauth.clientId && oauth.clientSecret && oauth.redirectUri),
    platforms: {
      web: true,
      android: true,
      ios: true,
    },
  };
}

// Public config is effectively static (driven by env vars only) and is called
// by every page on load — cache it for a short TTL.
router.get('/public', async (req, res, next) => {
  try {
    const config = await wrap('public:config', 60, computePublicConfig);
    res.json(config);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
