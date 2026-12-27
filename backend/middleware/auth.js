const { verifyToken, verifyDownloadTicket } = require('../config/jwt');
const User = require('../models/User');
const { canonicalRole, isSuperAdmin, isCollegeAdmin } = require('./rbac');

/**
 * Resolve and validate an authenticated user from a Bearer JWT.
 * Shared by HTTP `protect` middleware and Socket.IO handshake auth.
 */
const userFromToken = async (token) => {
  if (!token) return null;
  const decoded = verifyToken(token);
  const userId = decoded.sub || decoded.id;
  if (!userId) return null;

  const user = await User.findById(userId).select('-password -passwordHash');
  if (!user) return null;

  if (user.isActive === false || (user.status && user.status !== 'active')) {
    const err = new Error('Account has been deactivated or suspended');
    err.statusCode = 403;
    throw err;
  }

  const jwtVersion = Number(decoded.tokenVersion) || 0;
  const dbVersion = Number(user.tokenVersion) || 0;
  if (jwtVersion !== dbVersion) {
    const err = new Error('Session expired or invalidated. Please log in again.');
    err.statusCode = 401;
    throw err;
  }

  return user;
};

const protect = async (req, res, next) => {
  try {
    let token;
    let ticketClaims = null;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.method === 'GET' && req.query && req.query.ticket) {
      // SEC-05: purpose-bound, short-lived download ticket replaces session JWT in query strings
      ticketClaims = verifyDownloadTicket(req.query.ticket, req.originalUrl || req.path);
    } else if (
      process.env.ALLOW_LEGACY_QUERY_TOKEN === 'true'
      && req.method === 'GET'
      && req.query
      && req.query.token
    ) {
      // Optional explicit transition grace window only (disabled by default)
      token = req.query.token;
    }

    let user = null;
    if (token) {
      user = await userFromToken(token);
    } else if (ticketClaims) {
      user = await User.findById(ticketClaims.sub).select('-password -passwordHash');
      if (user && (user.isActive === false || (user.status && user.status !== 'active'))) {
        return res.status(403).json({ success: false, message: 'Account has been deactivated or suspended' });
      }
      if (
        user
        && ticketClaims.collegeId
        && user.collegeId
        && String(user.collegeId) !== String(ticketClaims.collegeId)
      ) {
        return res.status(403).json({ success: false, message: 'Download ticket tenant mismatch' });
      }
    } else {
      return res.status(401).json({ success: false, message: 'Not authorized, no token' });
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'User not found' });
    }

    req.user = user;
    req.token = token || null;
    req.canonicalRole = canonicalRole(user.role);
    req.isSuperAdmin = isSuperAdmin(user);
    req.isCollegeAdmin = isCollegeAdmin(user);
    req.userCollegeId = user.collegeId || null;
    next();
  } catch (error) {
    const status = error?.statusCode === 403 ? 403 : 401;
    const message = error?.statusCode === 403 ? error.message : 'Not authorized, token failed';
    return res.status(status).json({ success: false, message });
  }
};

module.exports = { protect, userFromToken };
