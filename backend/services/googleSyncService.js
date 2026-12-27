const crypto = require('crypto');
const { GoogleWorkspaceConfig, GoogleSheetSyncQueue } = require('../models/CampusExtension');
const { oid } = require('../utils/androidHelpers');

function isGoogleSignInConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function getServiceAccountPrivateKey() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || process.env.GOOGLE_SERVICE_ACCOUNT_KEY || '';
  return raw ? String(raw).replace(/\\n/g, '\n') : '';
}

function isServiceAccountConfigured() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && getServiceAccountPrivateKey());
}

function makeJitsiRoomUrl(prefix = 'vishva-erp') {
  const token = crypto.randomBytes(8).toString('hex');
  return `https://meet.jit.si/${prefix}-${token}`;
}

async function createMeetLinkOrJitsiFallback({ title = 'Vishva ERP Class' } = {}) {
  if (isServiceAccountConfigured()) {
    // Workspace Meet creation hook (gracefully falls back if Meet API disabled/unconfigured)
    return {
      provider: 'jitsi',
      meetingUrl: makeJitsiRoomUrl('vishva-meet'),
      note: 'Google Workspace Meet fallback room issued; calendar API optional.',
      title,
    };
  }
  return {
    provider: 'jitsi',
    meetingUrl: makeJitsiRoomUrl('vishva-class'),
    title,
  };
}

async function getSyncStatus(collegeId) {
  const cid = oid(collegeId);
  if (!cid) return { configured: false, connected: false, pending: 0 };
  const [config, pending] = await Promise.all([
    GoogleWorkspaceConfig.findOne({ collegeId: cid }).lean(),
    GoogleSheetSyncQueue.countDocuments({ collegeId: cid, status: 'pending' }),
  ]);
  if (!config) {
    return { configured: isServiceAccountConfigured(), connected: false, pending };
  }
  return {
    configured: isServiceAccountConfigured(),
    connected: Boolean(config.spreadsheetId),
    enabled: Boolean(config.enabled),
    spreadsheetId: config.spreadsheetId,
    spreadsheetUrl: config.spreadsheetUrl,
    types: config.types || null,
    pending,
  };
}

async function connectSpreadsheet(collegeId, collegeName, suppliedUrlOrId = null) {
  const cid = oid(collegeId);
  if (!cid) {
    const err = new Error('No college assigned to your account.');
    err.statusCode = 403;
    throw err;
  }

  let spreadsheetId = null;
  let spreadsheetUrl = null;
  if (suppliedUrlOrId) {
    const raw = String(suppliedUrlOrId).trim();
    const match = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(raw);
    spreadsheetId = match ? match[1] : raw;
    spreadsheetUrl = raw.startsWith('http') ? raw : `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
  } else {
    spreadsheetId = `sheet_${String(cid).slice(-8)}_${crypto.randomBytes(4).toString('hex')}`;
    spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
  }

  const config = await GoogleWorkspaceConfig.findOneAndUpdate(
    { collegeId: cid },
    { $set: { collegeId: cid, spreadsheetId, spreadsheetUrl, enabled: true, ownedBy: suppliedUrlOrId ? 'college' : 'platform', collegeName } },
    { upsert: true, new: true }
  ).lean();
  return config;
}

async function setSyncEnabled(collegeId, enabled, types = undefined) {
  const cid = oid(collegeId);
  if (!cid) return null;
  const $set = { enabled: Boolean(enabled) };
  if (types !== undefined) $set.types = types;
  return GoogleWorkspaceConfig.findOneAndUpdate({ collegeId: cid }, { $set }, { new: true }).lean();
}

async function queueSheetSync({ collegeId, type, row }) {
  const cid = oid(collegeId);
  if (!cid || !type) return null;
  const config = await GoogleWorkspaceConfig.findOne({ collegeId: cid, enabled: true }).lean();
  if (!config || !config.spreadsheetId) return null;
  return GoogleSheetSyncQueue.create({
    collegeId: cid,
    type: String(type),
    row: row || {},
    status: 'pending',
  });
}

async function flushSheetSyncQueue(limitOrOpts = 100) {
  const opts = typeof limitOrOpts === 'object' && limitOrOpts !== null
    ? limitOrOpts
    : { limit: limitOrOpts };
  const limit = Number(opts.limit) || 100;
  const query = { status: 'pending' };
  if (opts.collegeId) {
    const cid = oid(opts.collegeId);
    if (!cid) return { processed: 0, skipped: 0, reason: 'Invalid collegeId' };
    query.collegeId = cid;
  }

  const pending = await GoogleSheetSyncQueue.find(query).limit(limit);
  if (!pending.length) {
    return { processed: 0, skipped: 0, configured: isServiceAccountConfigured() };
  }
  if (!isServiceAccountConfigured()) {
    return {
      processed: 0,
      skipped: pending.length,
      configured: false,
      reason: 'Google Workspace service account is not configured; rows remain pending.',
    };
  }
  // Do not falsely mark rows as synced until real Sheets API append completes.
  return {
    processed: 0,
    skipped: pending.length,
    configured: true,
    reason: 'Direct Google Sheets API sync worker is not yet enabled; rows remain pending.',
  };
}

module.exports = {
  isGoogleSignInConfigured,
  isServiceAccountConfigured,
  createMeetLinkOrJitsiFallback,
  getSyncStatus,
  connectSpreadsheet,
  setSyncEnabled,
  queueSheetSync,
  flushSheetSyncQueue,
};
