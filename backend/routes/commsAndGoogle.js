const crypto = require('crypto');
const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { protect } = require('../middleware/auth');
const { authorize, requireCollegeAccess, collegeFilter, canonicalRole, isAdminUser } = require('../middleware/rbac');
const User = require('../models/User');
const College = require('../models/College');
const ParentNotificationPreference = require('../models/ParentNotificationPreference');
const { Message, Notification } = require('../models/Communication');
const { getPreferences, updatePreferences } = require('../services/parentNotificationService');
const { emitToRoom, emitNotification } = require('../utils/realtime');
const {
  LocalShareSession,
  LiveSessionAndroid,
  LiveMessageAndroid,
  LiveQuestionAndroid,
  LivePollAndroid,
  LiveParticipantAndroid,
} = require('../models/CampusExtension');
const LiveClassSession = require('../models/LiveClassSession');
const {
  isGoogleSignInConfigured,
  isServiceAccountConfigured,
  createMeetLinkOrJitsiFallback,
  getSyncStatus,
  connectSpreadsheet,
  setSyncEnabled,
  flushSheetSyncQueue,
} = require('../services/googleSyncService');
const { oid, bothForms, nowIso, paginationParams, sendErr, sendList } = require('../utils/androidHelpers');

const ADMIN_ROLES = ['college_admin', 'super_admin'];
const STAFF_ROLES = ['faculty', 'college_admin', 'super_admin'];

function generateShareCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'LS-';
  for (let i = 0; i < 6; i++) code += chars[crypto.randomInt(chars.length)];
  return code;
}

// ── 1. Google Workspace Router (/api/google) ─────────────────────────────────
const googleRouter = express.Router();
googleRouter.use(protect, requireCollegeAccess);

googleRouter.get('/status', asyncHandler(async (req, res) => {
  const cid = oid(req.collegeId || req.user.collegeId);
  const sheets = cid ? await getSyncStatus(cid) : { configured: false, connected: false, pending: 0 };
  return res.json({
    sign_in: { configured: isGoogleSignInConfigured() },
    api: { serviceAccount: isServiceAccountConfigured(), serviceAccountEmail: null },
    meet: { configured: isServiceAccountConfigured(), fallback: 'jitsi' },
    sheets: { ...sheets, requiresOwnedSheet: true },
  });
}));

googleRouter.post('/sheets/connect', authorize(...ADMIN_ROLES), asyncHandler(async (req, res) => {
  const cid = oid(req.collegeId || req.user.collegeId);
  if (!cid) return sendErr(res, req, 'College context required.', 403);
  const supplied = req.body?.spreadsheetUrl || req.body?.spreadsheetId || null;
  const cfg = await connectSpreadsheet(cid, req.user.collegeName || 'College', supplied);
  return res.json({ connected: true, spreadsheetId: cfg.spreadsheetId, spreadsheetUrl: cfg.spreadsheetUrl, ownedBy: cfg.ownedBy });
}));

googleRouter.post('/sheets/disable', authorize(...ADMIN_ROLES), asyncHandler(async (req, res) => {
  const cid = oid(req.collegeId || req.user.collegeId);
  const cfg = await setSyncEnabled(cid, false);
  if (!cfg) return sendErr(res, req, 'Google Sheets is not connected yet.', 404);
  return res.json({ connected: false, spreadsheetUrl: cfg.spreadsheetUrl });
}));

googleRouter.post('/sheets/enable', authorize(...ADMIN_ROLES), asyncHandler(async (req, res) => {
  const cid = oid(req.collegeId || req.user.collegeId);
  const cfg = await setSyncEnabled(cid, true, req.body?.types);
  if (!cfg) return sendErr(res, req, 'Google Sheets is not connected yet.', 404);
  return res.json({ connected: true, spreadsheetUrl: cfg.spreadsheetUrl, types: cfg.types || null });
}));

googleRouter.post('/sheets/sync-now', authorize(...ADMIN_ROLES), asyncHandler(async (req, res) => {
  const cid = oid(req.collegeId || req.user.collegeId);
  if (!cid) return sendErr(res, req, 'College context required.', 403);
  const result = await flushSheetSyncQueue({ collegeId: cid });
  const status = await getSyncStatus(cid);
  return res.json({ flushed: result.processed, skipped: result.skipped || 0, reason: result.reason || null, status });
}));

googleRouter.post('/meet/link', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const { targetType, targetId } = req.body || {};
  if (!['live_class', 'mentorship_session'].includes(targetType) || !targetId) {
    return sendErr(res, req, 'targetType (live_class | mentorship_session) and targetId required.', 400);
  }
  const room = await createMeetLinkOrJitsiFallback({ title: `${targetType}-${targetId}` });
  if (targetType === 'live_class' && oid(targetId)) {
    await LiveSessionAndroid.updateOne({ _id: oid(targetId), ...collegeFilter(req) }, { $set: { meetingUrl: room.meetingUrl } });
  }
  return res.json({ ok: true, ...room });
}));

// ── 2. Unified Chat Router (/api/chat) backed by Website Message Model ───────
const chatRouter = express.Router();
chatRouter.use(protect, requireCollegeAccess);

chatRouter.get('/users', asyncHandler(async (req, res) => {
  const currentId = oid(req.user._id);
  const cf = collegeFilter(req);
  const [users, lastByPeer] = await Promise.all([
    User.find({ _id: { $ne: currentId }, ...cf, isActive: { $ne: false } }).select('name role').lean(),
    Message.aggregate([
      { $match: { ...cf, $or: [{ senderId: currentId }, { receiverId: currentId }] } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: { $cond: [{ $eq: ['$senderId', currentId] }, '$receiverId', '$senderId'] },
          content: { $first: '$content' },
          createdAt: { $first: '$createdAt' },
        },
      },
    ]),
  ]);
  const byPeer = new Map(lastByPeer.map((m) => [String(m._id), { content: m.content, createdAt: m.createdAt }]));
  return res.json(users.map((u) => ({
    id: String(u._id),
    name: u.name,
    role: u.role,
    lastMessage: byPeer.get(String(u._id)) || null,
  })));
}));

chatRouter.get('/messages/:userId', asyncHandler(async (req, res) => {
  const peerId = oid(req.params.userId);
  if (!peerId) return sendErr(res, req, 'Invalid peer user id.', 400);
  const cf = collegeFilter(req);
  const messages = await Message.find({
    ...cf,
    $or: [
      { senderId: req.user._id, receiverId: peerId },
      { senderId: peerId, receiverId: req.user._id },
    ],
  }).sort({ createdAt: 1 }).limit(500).lean();
  await Message.updateMany({ senderId: peerId, receiverId: req.user._id, isRead: false }, { $set: { isRead: true, readAt: new Date() } });
  return res.json(messages.map((m) => ({ ...m, id: String(m._id), read: Boolean(m.isRead) })));
}));

chatRouter.post('/messages', asyncHandler(async (req, res) => {
  const receiverId = oid(req.body?.receiverId || req.body?.receiver_id);
  const content = String(req.body?.content || '').trim();
  if (!receiverId || !content) return sendErr(res, req, 'receiverId and content are required.', 400);
  const cf = collegeFilter(req);
  const receiver = await User.findOne({ _id: receiverId, ...cf }).select('_id collegeId').lean();
  if (!receiver) return sendErr(res, req, 'Recipient not found in your college.', 404);

  const msg = await Message.create({
    collegeId: oid(req.collegeId || req.user.collegeId || receiver.collegeId),
    senderId: req.user._id,
    receiverId,
    content,
  });
  if (req.io) {
    req.io.to(`user:${receiverId}`).emit('chat:message', { id: String(msg._id), senderId: String(req.user._id), content });
  }
  return res.status(201).json({ ...msg.toObject(), id: String(msg._id) });
}));

// ── 3. LocalShare Router (/api/localshare, CSPRNG Codes) ─────────────────────
const localShareRouter = express.Router();
localShareRouter.use(protect, requireCollegeAccess);

localShareRouter.post('/sessions', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const { title, description, files } = req.body || {};
  if (!title || !String(title).trim()) return sendErr(res, req, 'title is required.', 400);
  if (!Array.isArray(files) || !files.length || files.length > 10) return sendErr(res, req, '1..10 files required.', 400);

  const sessionId = `sess_${crypto.randomBytes(8).toString('hex')}`;
  const shareCode = generateShareCode();
  const doc = await LocalShareSession.create({
    sessionId,
    shareCode,
    collegeId: oid(req.collegeId || req.user.collegeId),
    teacherId: req.user._id,
    teacherName: req.user.name || '',
    title: String(title).trim(),
    description: String(description || '').trim(),
    files: files.map((f) => ({
      fileId: `file_${crypto.randomBytes(6).toString('hex')}`,
      name: f.name || 'file',
      size: Number(f.size || 1024),
      type: f.type || 'application/pdf',
      chunkCount: Math.max(1, Math.ceil(Number(f.size || 1024) / 65536)),
    })),
    status: 'active',
    expiresAt: new Date(Date.now() + 2 * 3600000).toISOString(),
  });
  return res.status(201).json({ ...doc.toObject(), id: String(doc._id), share_code: doc.shareCode, session_id: doc.sessionId });
}));

localShareRouter.get('/sessions', asyncHandler(async (req, res) => {
  const { skip, limit } = paginationParams(req.query, { defaultSize: 20, maxSize: 100 });
  const cf = collegeFilter(req);
  const [rows, total] = await Promise.all([
    LocalShareSession.find(cf).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    LocalShareSession.countDocuments(cf),
  ]);
  return sendList(res, req, rows.map((s) => ({ ...s, id: String(s._id), share_code: s.shareCode })), total, 'sessions');
}));

localShareRouter.get('/join/:code', authorize('student', 'faculty'), asyncHandler(async (req, res) => {
  const doc = await LocalShareSession.findOne({ shareCode: String(req.params.code).toUpperCase(), status: 'active', ...collegeFilter(req) }).lean();
  if (!doc) return sendErr(res, req, 'Active session not found for code.', 404);
  await LocalShareSession.updateOne({ _id: doc._id }, { $inc: { participantCount: 1 } });
  return res.json({ ...doc, id: String(doc._id), share_code: doc.shareCode });
}));

localShareRouter.post('/sessions/:id/end', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const id = oid(req.params.id);
  const filter = id ? { _id: id, ...collegeFilter(req) } : { sessionId: req.params.id, ...collegeFilter(req) };
  const upd = await LocalShareSession.findOneAndUpdate(filter, { $set: { status: 'ended', endedAt: nowIso() } }, { new: true });
  if (!upd) return sendErr(res, req, 'Session not found.', 404);
  return res.json({ ok: true, status: 'ended' });
}));

// ── 4. Twilio & Real-Time WhatsApp Router (/api/twilio/whatsapp) ──────────
const {
  isWhatsAppConfigured,
  normalizeWhatsAppPhone,
  formatWhatsAppSender,
  serializeWhatsAppEntry,
  sendWhatsApp,
  sendBulkWhatsApp,
} = require('../services/whatsappService');
const whatsappRouter = express.Router();
whatsappRouter.use(protect, requireCollegeAccess);

function isWhatsAppProviderReady() {
  return isWhatsAppConfigured() && Boolean(formatWhatsAppSender(process.env.TWILIO_WHATSAPP_FROM));
}

function buildCampusQuickReply(msgText, collegeName, supportPhone) {
  const lower = String(msgText || '').toLowerCase();
  if (lower.includes('attendance')) {
    return `Attendance alerts are tracked live under your Attendance tab. ${collegeName} minimum target is 75%.`;
  }
  if (lower.includes('fee')) {
    return 'Check pending invoices, receipts, and due dates anytime from Fees & Payments in Vishva ERP.';
  }
  if (lower.includes('exam')) {
    return 'Upcoming exam datesheets and hall schedules are available under Exams & Results in the portal.';
  }
  if (lower.includes('issue') || lower.includes('report')) {
    return 'You can log a trackable support ticket directly under Grievances for your department head or warden.';
  }
  if (lower.includes('admin') || lower.includes('contact')) {
    return supportPhone
      ? `${collegeName} Helpdesk can be reached at ${supportPhone}, or message staff anytime under Messages.`
      : `${collegeName} Helpdesk received your ping. You can also message staff directly under Messages.`;
  }
  return `Message logged with ${collegeName} WhatsApp Desk.`;
}

whatsappRouter.get('/status', asyncHandler(async (req, res) => {
  const cid = req.collegeId || req.user.collegeId || null;
  const [prefs, college] = await Promise.all([
    getPreferences(req.user._id),
    cid ? College.findById(cid).select('name phone email').lean() : Promise.resolve(null),
  ]);
  const phone = prefs?.whatsappPhone || req.user.phone || '';
  const configured = isWhatsAppProviderReady();
  return res.json({
    ok: true,
    linked: Boolean(prefs?.channels?.whatsapp && phone),
    channelEnabled: Boolean(prefs?.channels?.whatsapp),
    whatsappPhone: phone,
    providerConfigured: configured,
    supportPhone: college?.phone || '',
    supportEmail: college?.email || '',
    collegeName: college?.name || req.user.collegeName || 'Vishva ERP Campus',
    preferences: prefs?.preferences || {},
  });
}));

whatsappRouter.put('/link', asyncHandler(async (req, res) => {
  const { whatsappPhone, linked, preferences } = req.body || {};
  const current = await getPreferences(req.user._id);
  const rawPhone = whatsappPhone !== undefined ? String(whatsappPhone || '').trim() : undefined;
  let normalizedPhone;
  if (rawPhone !== undefined) {
    if (rawPhone) {
      normalizedPhone = normalizeWhatsAppPhone(rawPhone);
      if (!normalizedPhone || !/^\+\d{8,15}$/.test(normalizedPhone)) {
        return sendErr(res, req, 'Enter a valid WhatsApp mobile number (8–15 digits with country code, e.g. +919876543210).', 400);
      }
    } else {
      normalizedPhone = '';
    }
  }
  const effectivePhone = normalizedPhone !== undefined ? normalizedPhone : (current?.whatsappPhone || req.user.phone || '');

  if (linked === true && !effectivePhone) {
    return sendErr(res, req, 'Enter a valid WhatsApp phone number to link your account.', 400);
  }

  const nextChannels = {
    ...(current?.channels?.toObject ? current.channels.toObject() : (current?.channels || {})),
    ...(linked !== undefined ? { whatsapp: Boolean(linked) } : {}),
  };

  const updated = await updatePreferences(req.user._id, {
    ...(normalizedPhone !== undefined ? { whatsappPhone: normalizedPhone } : {}),
    channels: nextChannels,
    ...(preferences && typeof preferences === 'object' ? { preferences } : {}),
  });

  if (normalizedPhone && !req.user.phone) {
    await User.findByIdAndUpdate(req.user._id, { $set: { phone: normalizedPhone } });
  }

  const finalPhone = updated?.whatsappPhone || req.user.phone || '';
  const payload = {
    ok: true,
    linked: Boolean(updated?.channels?.whatsapp && finalPhone),
    channelEnabled: Boolean(updated?.channels?.whatsapp),
    whatsappPhone: finalPhone,
    preferences: updated?.preferences || {},
  };
  emitToRoom(req.io, `user:${req.user._id}`, 'whatsapp:updated', payload);
  emitToRoom(req.io, `user:${req.user._id}`, 'notifications:prefs-updated', updated);
  return res.json(payload);
}));

whatsappRouter.get('/messages', asyncHandler(async (req, res) => {
  const docs = await Notification.find({
    userId: req.user._id,
    $or: [
      { 'metadata.channel': 'whatsapp' },
      { 'delivery.whatsapp.status': 'sent' },
    ],
  }).sort({ createdAt: -1 }).limit(100).lean();
  return res.json({
    ok: true,
    messages: docs.reverse().map(serializeWhatsAppEntry),
  });
}));

whatsappRouter.post('/send', asyncHandler(async (req, res) => {
  const { to, message } = req.body || {};
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) return sendErr(res, req, 'Message text is required.', 400);
  if (cleanMsg.length > 1600) return sendErr(res, req, 'Message cannot exceed 1600 characters.', 400);

  const cid = req.collegeId || req.user.collegeId || null;
  const [prefs, college] = await Promise.all([
    getPreferences(req.user._id),
    cid ? College.findById(cid).select('name phone').lean() : Promise.resolve(null),
  ]);
  const ownPhones = [prefs?.whatsappPhone, req.user.phone]
    .map((p) => normalizeWhatsAppPhone(p))
    .filter(Boolean);
  const requestedTo = normalizeWhatsAppPhone(to || '');
  if (!isAdminUser(req.user) && requestedTo) {
    const requestedTail = requestedTo.slice(-10);
    const matchesOwn = ownPhones.some((p) => p.slice(-10) === requestedTail);
    if (!matchesOwn) {
      return sendErr(res, req, 'You can only send WhatsApp messages to your own linked number.', 403);
    }
  }

  const targetPhone = requestedTo || ownPhones[0] || '';
  const configured = isWhatsAppProviderReady();
  const delivery = configured && targetPhone
    ? await sendWhatsApp(targetPhone, cleanMsg)
    : { success: false, skipped: true };
  const waStatus = delivery.success ? 'sent' : (delivery.skipped ? 'pending' : 'failed');

  const sentDoc = await Notification.create({
    userId: req.user._id,
    collegeId: cid,
    title: 'WhatsApp Message',
    body: cleanMsg,
    type: 'info',
    isRead: true,
    delivery: {
      whatsapp: {
        status: waStatus,
        sentAt: new Date(),
        ...(delivery.error ? { error: delivery.error } : {}),
      },
    },
    metadata: {
      channel: 'whatsapp',
      direction: 'sent',
      to: targetPhone || 'Campus Support',
      sid: delivery.sid || null,
    },
  });

  const sentSerialized = serializeWhatsAppEntry(sentDoc);
  emitToRoom(req.io, `user:${req.user._id}`, 'whatsapp:message', sentSerialized);

  // Instant contextual Campus Desk acknowledgment persisted & pushed in real time
  const replyText = buildCampusQuickReply(
    cleanMsg,
    college?.name || req.user.collegeName || 'Vishva ERP Campus',
    college?.phone || '',
  );
  const replyDoc = await Notification.create({
    userId: req.user._id,
    collegeId: cid,
    title: 'Vishva Campus Desk',
    body: replyText,
    type: 'info',
    isRead: false,
    metadata: {
      channel: 'whatsapp',
      direction: 'received',
      to: targetPhone || 'Campus Support',
    },
  });
  const replySerialized = serializeWhatsAppEntry(replyDoc);
  emitToRoom(req.io, `user:${req.user._id}`, 'whatsapp:message', replySerialized);

  return res.json({
    ok: true,
    queued: !delivery.success,
    sent: Boolean(delivery.success),
    sid: delivery.sid || null,
    deliveryError: delivery.error || null,
    providerConfigured: configured,
    to: targetPhone ? targetPhone.slice(-4).padStart(10, '*') : 'Campus Support',
    messageRecord: sentSerialized,
    replyRecord: replySerialized,
  });
}));

whatsappRouter.post('/test', asyncHandler(async (req, res) => {
  const cid = req.collegeId || req.user.collegeId || null;
  const prefs = await getPreferences(req.user._id);
  const targetPhone = normalizeWhatsAppPhone(prefs?.whatsappPhone || req.user.phone || '');
  const configured = isWhatsAppProviderReady();
  const body = `VishvaERP real-time test alert verified for ${req.user.name || 'user'} (${new Date().toLocaleTimeString()}).`;
  const delivery = configured && targetPhone
    ? await sendWhatsApp(targetPhone, body)
    : { success: false, skipped: true };
  const waStatus = delivery.success ? 'sent' : (delivery.skipped ? 'pending' : 'failed');

  const doc = await Notification.create({
    userId: req.user._id,
    collegeId: cid,
    title: 'WhatsApp Test Alert',
    body,
    type: 'info',
    isRead: false,
    delivery: {
      whatsapp: {
        status: waStatus,
        sentAt: new Date(),
        ...(delivery.error ? { error: delivery.error } : {}),
      },
    },
    metadata: {
      channel: 'whatsapp',
      direction: 'system',
      to: targetPhone || 'In-App Test',
      sid: delivery.sid || null,
    },
  });

  const serialized = serializeWhatsAppEntry(doc);
  emitToRoom(req.io, `user:${req.user._id}`, 'whatsapp:message', serialized);
  emitNotification(req.user._id, doc);

  return res.json({
    ok: true,
    sent: Boolean(delivery.success),
    deliveryError: delivery.error || null,
    providerConfigured: configured,
    messageRecord: serialized,
  });
}));

whatsappRouter.post('/broadcast', authorize(...ADMIN_ROLES), asyncHandler(async (req, res) => {
  const { message, role = 'student' } = req.body || {};
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) return sendErr(res, req, 'message is required.', 400);
  if (cleanMsg.length > 1600) return sendErr(res, req, 'Message cannot exceed 1600 characters.', 400);

  const roleMap = {
    student: ['student'],
    parent: ['parent'],
    faculty: ['faculty'],
    staff: ['accountant', 'librarian', 'warden', 'transport'],
    college_admin: ['collegeAdmin', 'college_admin'],
    collegeAdmin: ['collegeAdmin', 'college_admin'],
    all: null,
  };
  const resolvedRoles = Object.prototype.hasOwnProperty.call(roleMap, role) ? roleMap[role] : [role];
  const userFilter = {
    ...collegeFilter(req),
    isActive: { $ne: false },
    ...(resolvedRoles ? { role: { $in: resolvedRoles } } : {}),
  };
  const users = await User.find(userFilter).select('_id collegeId phone').limit(2000).lean();
  const userIds = users.map((u) => u._id);
  const prefsDocs = userIds.length
    ? await ParentNotificationPreference.find({ userId: { $in: userIds } }).select('userId whatsappPhone').lean()
    : [];
  const prefPhoneByUser = new Map(prefsDocs.map((p) => [String(p.userId), p.whatsappPhone]));

  const targetPhones = [];
  for (const u of users) {
    const normalized = normalizeWhatsAppPhone(prefPhoneByUser.get(String(u._id)) || u.phone || '');
    if (normalized) targetPhones.push(normalized);
  }
  const uniquePhones = [...new Set(targetPhones)];
  const configured = isWhatsAppProviderReady();
  const dispatch = configured && uniquePhones.length ? await sendBulkWhatsApp(uniquePhones, cleanMsg) : null;

  let docs = [];
  if (users.length > 0) {
    docs = await Notification.insertMany(
      users.map((u) => {
        const targetPhone = normalizeWhatsAppPhone(prefPhoneByUser.get(String(u._id)) || u.phone || '');
        const outcome = targetPhone && dispatch?.statuses ? dispatch.statuses[targetPhone] : null;
        const waStatus = outcome ? outcome.status : 'pending';
        return {
          userId: u._id,
          collegeId: u.collegeId || req.collegeId || req.user.collegeId || null,
          title: 'Campus WhatsApp Broadcast',
          body: cleanMsg,
          type: 'info',
          isRead: false,
          delivery: {
            whatsapp: {
              status: waStatus,
              sentAt: new Date(),
              ...(outcome?.error ? { error: outcome.error } : {}),
            },
          },
          metadata: {
            channel: 'whatsapp',
            direction: 'received',
            to: targetPhone || 'In-App Broadcast',
            sid: outcome?.sid || null,
            broadcastBy: String(req.user._id),
            targetRole: role,
          },
        };
      })
    );
    for (const doc of docs) {
      emitToRoom(req.io, `user:${doc.userId}`, 'whatsapp:message', serializeWhatsAppEntry(doc));
      emitNotification(doc.userId, doc);
    }
  }

  return res.json({
    ok: true,
    targetCount: users.length,
    queued: true,
    sent: dispatch?.sent || 0,
    failed: dispatch?.failed || 0,
    inAppDelivered: docs.length,
    providerConfigured: configured,
  });
}));

// ── 5. Android & Unified Live Sessions Facade (/api/live-classes) ──────────────
const liveClassesExtRouter = express.Router();
liveClassesExtRouter.use(protect, requireCollegeAccess);

function serializeLiveSession(s) {
  return {
    id: String(s._id),
    _id: s._id,
    collegeId: String(s.collegeId),
    course_id: s.courseId ? String(s.courseId) : (s.subjectId ? String(s.subjectId) : null),
    course_name: s.courseName || null,
    host_id: String(s.hostId || s.facultyId || ''),
    host_name: s.hostName || '',
    title: s.title,
    description: s.description || '',
    scheduled_at: s.scheduledAt || s.createdAt,
    started_at: s.startedAt || null,
    ended_at: s.endedAt || null,
    duration_minutes: s.durationMinutes || 60,
    status: s.status || 'scheduled',
    meeting_url: s.meetingUrl || null,
    room_name: s.roomName || `vishva-live-${String(s._id)}`,
    recording_url: s.recordingUrl || null,
    allow_chat: s.allowChat !== false,
    allow_questions: s.allowQuestions !== false,
  };
}

async function loadUnifiedLiveSession(rawId, req) {
  const id = oid(rawId);
  if (!id) return null;
  const cf = collegeFilter(req);
  const mob = await LiveSessionAndroid.findOne({ _id: id, ...cf }).lean();
  if (mob) return { doc: mob, source: 'android' };
  const web = await LiveClassSession.findOne({ _id: id, ...cf }).lean();
  if (web) return { doc: web, source: 'web' };
  return null;
}

function isLiveHost(sessionDoc, user) {
  const hostId = sessionDoc.hostId || sessionDoc.facultyId;
  return String(hostId) === String(user._id) || ADMIN_ROLES.includes(canonicalRole(user.role));
}

function emitLiveRoom(req, sessionId, event, payload) {
  if (req.io) {
    req.io.to(`live:${sessionId}`).emit(event, payload);
  }
}

liveClassesExtRouter.get('/', asyncHandler(async (req, res, next) => {
  if (req.clientDialect !== 'android' && !req.baseUrl.endsWith('/mobile')) return next();
  const cf = collegeFilter(req);
  const [mobRows, webRows] = await Promise.all([
    LiveSessionAndroid.find(cf).sort({ scheduledAt: -1 }).limit(100).lean(),
    LiveClassSession.find(cf).sort({ createdAt: -1 }).limit(100).lean(),
  ]);
  const combined = [...mobRows, ...webRows].map(serializeLiveSession);
  res.setHeader('X-Total-Count', String(combined.length));
  return res.json(combined);
}));

liveClassesExtRouter.post('/', authorize(...STAFF_ROLES), asyncHandler(async (req, res, next) => {
  if (req.clientDialect !== 'android' && !req.baseUrl.endsWith('/mobile')) return next();
  const { title, description, courseId, course_id, scheduledAt, scheduled_at, durationMinutes, duration_minutes } = req.body || {};
  if (!title) return sendErr(res, req, 'title is required.', 400);
  const room = await createMeetLinkOrJitsiFallback({ title });
  const doc = await LiveSessionAndroid.create({
    collegeId: oid(req.collegeId || req.user.collegeId),
    courseId: oid(courseId || course_id) || null,
    hostId: req.user._id,
    hostName: req.user.name || '',
    title: String(title).trim(),
    description: description || '',
    scheduledAt: scheduledAt || scheduled_at || nowIso(),
    durationMinutes: Number(durationMinutes || duration_minutes || 60),
    status: 'scheduled',
    roomName: room.roomName || `vishva-live-${crypto.randomBytes(4).toString('hex')}`,
    meetingUrl: room.meetingUrl,
  });
  const payload = serializeLiveSession(doc.toObject());
  if (req.io) {
    req.io.to(`college:${payload.collegeId}`).emit('live:created', payload);
  }
  return res.status(201).json(payload);
}));

liveClassesExtRouter.get('/:id/meeting', asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  const s = found.doc;
  const host = isLiveHost(s, req.user);
  const roomSlug = s.roomName || `vishva-live-${String(s._id)}`;
  const roomUrl = s.meetingUrl && /jit\.si/i.test(s.meetingUrl)
    ? s.meetingUrl
    : `https://meet.jit.si/${encodeURIComponent(roomSlug)}`;
  return res.json({
    session_id: String(s._id),
    title: s.title,
    status: s.status || 'scheduled',
    room_url: roomUrl,
    meeting_url: s.meetingUrl || roomUrl,
    meeting_provider: s.meetingUrl && /meet\.google\.com/i.test(s.meetingUrl) ? 'google_meet' : 'jitsi',
    display_name: req.user.name || 'User',
    email: req.user.email || null,
    role: canonicalRole(req.user.role),
    is_host: host,
    allow_chat: s.allowChat !== false,
    allow_questions: s.allowQuestions !== false,
    token: null,
  });
}));

liveClassesExtRouter.post('/:id/start', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  if (!isLiveHost(found.doc, req.user)) return sendErr(res, req, 'Only the host can start this class.', 403);
  if (found.doc.status === 'live') return sendErr(res, req, 'This class is already live.', 409);

  const startedAt = nowIso();
  if (found.source === 'android') {
    const upd = await LiveSessionAndroid.findOneAndUpdate(
      { _id: found.doc._id },
      { $set: { status: 'live', startedAt } },
      { new: true }
    ).lean();
    const payload = serializeLiveSession(upd);
    if (req.io) req.io.to(`college:${payload.collegeId}`).emit('live:started', payload);
    emitLiveRoom(req, String(found.doc._id), 'live:status', { sessionId: String(found.doc._id), status: 'live' });
    return res.json(payload);
  }
  const upd = await LiveClassSession.findOneAndUpdate({ _id: found.doc._id }, { $set: { status: 'active' } }, { new: true }).lean();
  return res.json(serializeLiveSession(upd));
}));

liveClassesExtRouter.patch('/:id', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found || found.source !== 'android') return sendErr(res, req, 'Live class not found.', 404);
  if (!isLiveHost(found.doc, req.user)) return sendErr(res, req, 'Only the host can edit this class.', 403);
  const patch = {};
  for (const key of ['title', 'description', 'scheduledAt', 'durationMinutes', 'meetingUrl', 'recordingUrl', 'allowChat', 'allowQuestions']) {
    if (req.body?.[key] !== undefined) patch[key] = req.body[key];
  }
  const upd = await LiveSessionAndroid.findOneAndUpdate({ _id: found.doc._id }, { $set: patch }, { new: true }).lean();
  const payload = serializeLiveSession(upd);
  emitLiveRoom(req, String(found.doc._id), 'live:updated', payload);
  return res.json(payload);
}));

liveClassesExtRouter.delete('/:id', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  if (!isLiveHost(found.doc, req.user)) return sendErr(res, req, 'Only the host or admin can delete this class.', 403);
  if (found.source === 'android') {
    await Promise.all([
      LiveSessionAndroid.deleteOne({ _id: found.doc._id, ...collegeFilter(req) }),
      LiveParticipantAndroid.deleteMany({ sessionId: found.doc._id }),
      LiveMessageAndroid.deleteMany({ sessionId: found.doc._id }),
      LiveQuestionAndroid.deleteMany({ sessionId: found.doc._id }),
      LivePollAndroid.deleteMany({ sessionId: found.doc._id }),
    ]);
  } else {
    await LiveClassSession.deleteOne({ _id: found.doc._id, ...collegeFilter(req) });
  }
  emitLiveRoom(req, String(found.doc._id), 'live:deleted', { sessionId: String(found.doc._id) });
  return res.json({ success: true, ok: true, id: String(found.doc._id) });
}));

liveClassesExtRouter.post('/:id/end', authorize(...STAFF_ROLES), asyncHandler(async (req, res, next) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found || found.source !== 'android') return next();
  if (!isLiveHost(found.doc, req.user)) return sendErr(res, req, 'Only the host can end this class.', 403);
  const endedAt = nowIso();
  await LiveSessionAndroid.updateOne({ _id: found.doc._id }, { $set: { status: 'ended', endedAt, recordingUrl: req.body?.recordingUrl || found.doc.recordingUrl || null } });
  await LiveParticipantAndroid.updateMany({ sessionId: found.doc._id, leftAt: null }, { $set: { leftAt: endedAt } });
  await LivePollAndroid.updateMany({ sessionId: found.doc._id, status: 'open' }, { $set: { status: 'closed' } });
  emitLiveRoom(req, String(found.doc._id), 'live:status', { sessionId: String(found.doc._id), status: 'ended' });
  return res.json({ success: true, status: 'ended', ended_at: endedAt });
}));

liveClassesExtRouter.post('/:id/join', asyncHandler(async (req, res, next) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  if (found.source !== 'android' && req.clientDialect !== 'android') return next();
  const now = nowIso();
  await LiveParticipantAndroid.findOneAndUpdate(
    { sessionId: found.doc._id, studentId: req.user._id, leftAt: null },
    {
      $setOnInsert: {
        collegeId: found.doc.collegeId,
        sessionId: found.doc._id,
        studentId: req.user._id,
        studentName: req.user.name || '',
        role: canonicalRole(req.user.role),
        joinedAt: now,
      },
    },
    { upsert: true, new: true }
  );
  emitLiveRoom(req, String(found.doc._id), 'live:participant-joined', { student_id: String(req.user._id), name: req.user.name });
  return res.json({ success: true, joined_at: now });
}));

liveClassesExtRouter.post('/:id/leave', asyncHandler(async (req, res, next) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  if (found.source !== 'android' && req.clientDialect !== 'android') return next();
  const leftAt = nowIso();
  await LiveParticipantAndroid.updateMany({ sessionId: found.doc._id, studentId: req.user._id, leftAt: null }, { $set: { leftAt } });
  emitLiveRoom(req, String(found.doc._id), 'live:participant-left', { student_id: String(req.user._id), left_at: leftAt });
  return res.json({ success: true });
}));

liveClassesExtRouter.post('/:id/hand', asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  const raised = Boolean(req.body?.raised);
  await LiveParticipantAndroid.findOneAndUpdate(
    { sessionId: found.doc._id, studentId: req.user._id, leftAt: null },
    {
      $set: { handRaised: raised, handRaisedAt: raised ? nowIso() : null },
      $setOnInsert: { collegeId: found.doc.collegeId, studentName: req.user.name || '', role: canonicalRole(req.user.role) },
    },
    { upsert: true, new: true }
  );
  emitLiveRoom(req, String(found.doc._id), 'live:hand', { student_id: String(req.user._id), student_name: req.user.name, raised });
  return res.json({ raised });
}));

liveClassesExtRouter.get('/:id/messages', asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  const msgs = await LiveMessageAndroid.find({ sessionId: { $in: bothForms([found.doc._id]) }, ...collegeFilter(req) })
    .sort({ createdAt: 1 }).limit(200).lean();
  return res.json(msgs.map((m) => ({
    id: String(m._id),
    text: m.text,
    author_id: String(m.authorId),
    author_name: m.authorName,
    author_role: m.authorRole,
    created_at: m.createdAt,
  })));
}));

liveClassesExtRouter.post('/:id/messages', asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  if (found.doc.allowChat === false && !isLiveHost(found.doc, req.user)) {
    return sendErr(res, req, 'Chat is disabled for this class.', 403);
  }
  const text = String(req.body?.text || '').trim();
  if (!text) return sendErr(res, req, 'Message text is required.', 400);
  const doc = await LiveMessageAndroid.create({
    collegeId: oid(req.collegeId || req.user.collegeId),
    sessionId: found.doc._id,
    text: text.slice(0, 1000),
    authorId: req.user._id,
    authorName: req.user.name || '',
    authorRole: canonicalRole(req.user.role),
  });
  const payload = { id: String(doc._id), text: doc.text, author_id: String(doc.authorId), author_name: doc.authorName, author_role: doc.authorRole, created_at: doc.createdAt };
  emitLiveRoom(req, String(found.doc._id), 'live:message', payload);
  return res.status(201).json(payload);
}));

liveClassesExtRouter.get('/:id/questions', asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  const rows = await LiveQuestionAndroid.find({ sessionId: { $in: bothForms([found.doc._id]) }, ...collegeFilter(req) }).sort({ createdAt: 1 }).lean();
  return res.json(rows.map((q) => ({
    id: String(q._id),
    text: q.text,
    author_id: String(q.authorId),
    author_name: q.anonymous ? 'Anonymous' : q.authorName,
    anonymous: Boolean(q.anonymous),
    upvotes: (q.upvoters || []).length,
    upvoted: (q.upvoters || []).some((u) => String(u) === String(req.user._id)),
    answered: Boolean(q.answer),
    answer: q.answer,
    created_at: q.createdAt,
  })));
}));

liveClassesExtRouter.post('/:id/questions', asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  const text = String(req.body?.text || '').trim();
  if (!text) return sendErr(res, req, 'Question text is required.', 400);
  const doc = await LiveQuestionAndroid.create({
    collegeId: oid(req.collegeId || req.user.collegeId),
    sessionId: found.doc._id,
    text,
    authorId: req.user._id,
    authorName: req.user.name || '',
    anonymous: Boolean(req.body?.anonymous),
  });
  const payload = { id: String(doc._id), text, author_id: String(req.user._id), author_name: doc.anonymous ? 'Anonymous' : doc.authorName, anonymous: doc.anonymous, upvotes: 0, upvoted: false, answered: false, answer: null, created_at: doc.createdAt };
  emitLiveRoom(req, String(found.doc._id), 'live:question', payload);
  return res.status(201).json(payload);
}));

liveClassesExtRouter.post('/:id/questions/:questionId/upvote', asyncHandler(async (req, res) => {
  const qid = oid(req.params.questionId);
  const q = qid ? await LiveQuestionAndroid.findOne({ _id: qid, ...collegeFilter(req) }) : null;
  if (!q) return sendErr(res, req, 'Question not found.', 404);
  const already = (q.upvoters || []).some((u) => String(u) === String(req.user._id));
  if (already) q.upvoters = q.upvoters.filter((u) => String(u) !== String(req.user._id));
  else q.upvoters.push(req.user._id);
  await q.save();
  emitLiveRoom(req, req.params.id, 'live:question-upvote', { question_id: String(q._id), upvotes: q.upvoters.length });
  return res.json({ upvotes: q.upvoters.length, upvoted: !already });
}));

liveClassesExtRouter.post('/:id/questions/:questionId/answer', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  if (!isLiveHost(found.doc, req.user)) return sendErr(res, req, 'Only the host can answer questions.', 403);
  const answer = String(req.body?.answer || '').trim();
  if (!answer) return sendErr(res, req, 'Answer text is required.', 400);
  const answeredAt = nowIso();
  const upd = await LiveQuestionAndroid.findOneAndUpdate(
    { _id: oid(req.params.questionId), sessionId: found.doc._id, ...collegeFilter(req) },
    { $set: { answer, answeredAt } },
    { new: true }
  );
  if (!upd) return sendErr(res, req, 'Question not found.', 404);
  emitLiveRoom(req, String(found.doc._id), 'live:question-answered', { question_id: req.params.questionId, answer, answered_at: answeredAt });
  return res.json({ success: true, answer, answered_at: answeredAt });
}));

liveClassesExtRouter.get('/:id/polls', asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  const rows = await LivePollAndroid.find({ sessionId: { $in: bothForms([found.doc._id]) }, ...collegeFilter(req) }).sort({ createdAt: -1 }).lean();
  return res.json(rows.map((p) => {
    const counts = (p.options || []).map((_, i) => (p.votes || []).filter((v) => v.optionIndex === i).length);
    const mine = (p.votes || []).find((v) => String(v.userId) === String(req.user._id));
    return { id: String(p._id), question: p.question, options: p.options, votes: counts, total_votes: (p.votes || []).length, my_vote: mine ? mine.optionIndex : null, status: p.status, created_at: p.createdAt };
  }));
}));

liveClassesExtRouter.post('/:id/polls', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  if (!isLiveHost(found.doc, req.user)) return sendErr(res, req, 'Only the host can create polls.', 403);
  const { question, options } = req.body || {};
  if (!question || !Array.isArray(options) || options.length < 2) {
    return sendErr(res, req, 'Poll question and at least two options required.', 400);
  }
  const cleanOpts = options.slice(0, 6).map(String);
  const doc = await LivePollAndroid.create({
    collegeId: oid(req.collegeId || req.user.collegeId),
    sessionId: found.doc._id,
    question: String(question),
    options: cleanOpts,
    createdBy: req.user._id,
  });
  const payload = { id: String(doc._id), question: doc.question, options: cleanOpts, votes: cleanOpts.map(() => 0), total_votes: 0, my_vote: null, status: 'open', created_at: doc.createdAt };
  emitLiveRoom(req, String(found.doc._id), 'live:poll', payload);
  return res.status(201).json(payload);
}));

liveClassesExtRouter.post('/:id/polls/:pollId/vote', asyncHandler(async (req, res) => {
  const pid = oid(req.params.pollId);
  const poll = pid ? await LivePollAndroid.findOne({ _id: pid, ...collegeFilter(req) }) : null;
  if (!poll) return sendErr(res, req, 'Poll not found.', 404);
  if (poll.status !== 'open') return sendErr(res, req, 'This poll is closed.', 409);
  const optionIndex = Number(req.body?.optionIndex);
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= poll.options.length) {
    return sendErr(res, req, 'Invalid option.', 400);
  }
  poll.votes = poll.votes.filter((v) => String(v.userId) !== String(req.user._id));
  poll.votes.push({ userId: req.user._id, optionIndex, at: nowIso() });
  await poll.save();
  const counts = poll.options.map((_, i) => poll.votes.filter((v) => v.optionIndex === i).length);
  emitLiveRoom(req, req.params.id, 'live:poll-update', { poll_id: String(poll._id), votes: counts, total_votes: poll.votes.length });
  return res.json({ votes: counts, total_votes: poll.votes.length, my_vote: optionIndex });
}));

liveClassesExtRouter.post('/:id/polls/:pollId/close', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const pid = oid(req.params.pollId);
  const upd = pid ? await LivePollAndroid.findOneAndUpdate({ _id: pid, ...collegeFilter(req) }, { $set: { status: 'closed' } }, { new: true }) : null;
  if (!upd) return sendErr(res, req, 'Poll not found.', 404);
  emitLiveRoom(req, req.params.id, 'live:poll-closed', { poll_id: req.params.pollId });
  return res.json({ success: true });
}));

liveClassesExtRouter.get('/:id/attendance', authorize(...STAFF_ROLES), asyncHandler(async (req, res) => {
  const found = await loadUnifiedLiveSession(req.params.id, req);
  if (!found) return sendErr(res, req, 'Live class not found.', 404);
  const parts = await LiveParticipantAndroid.find({ sessionId: { $in: bothForms([found.doc._id]) }, ...collegeFilter(req) }).lean();
  return res.json(parts.map((p) => ({
    student_id: String(p.studentId),
    student_name: p.studentName,
    joined_at: p.joinedAt,
    left_at: p.leftAt,
    hand_raised: Boolean(p.handRaised),
  })));
}));

module.exports = {
  googleRouter,
  chatRouter,
  localShareRouter,
  whatsappRouter,
  liveClassesExtRouter,
};
