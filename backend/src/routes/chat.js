const express = require('express');
const { getDB, oid } = require('../db');
const { serializeUser, sendError, makeCode, nowIso, roomForUser,
  cacheGet, cacheSet, cacheKey, cacheInvalidate } = require('../utils');
const { collegeFilter, requireCollegeAccess } = require('../auth');

function createChatRouter(io) {
  const router = express.Router();

  router.get('/users', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const currentUserId = oid(req.user._id);

      // PERF-004 (Phase 5.4): per-user TTL cache for this aggregation-heavy
      // list. The key embeds the user id (the response is scoped to their
      // college + excludes self, so it must never be shared across users)
      // and the original URL (query strings included). POST /messages
      // invalidates the whole `chat-users:` prefix — any new message changes
      // the "last message" preview of both sides.
      const cacheId = cacheKey('chat-users', currentUserId, req.originalUrl);
      const cachedUsers = cacheGet(cacheId);
      if (cachedUsers) {
        res.json(cachedUsers);
        return;
      }

      // PERF-001: this used to be one `findOne` per user (an N+1: 1 + N
      // queries). Both reads now run in parallel and the per-conversation
      // "last message" is a single aggregation: sort desc, then keep the
      // first message per conversation partner. The two $or branches (I sent
      // it / they sent it) are index seeks on the forward + reverse compound
      // indexes in db.js, so explain() shows IXSCAN for both.
      const [users, lastByPeer] = await Promise.all([
        db.collection('users')
          .find({
            _id: { $ne: currentUserId },
            ...collegeFilter(req),
          })
          .project({ name: 1, role: 1 })
          .toArray(),
        db.collection('chat_messages').aggregate([
          { $match: { $or: [
            { senderId: currentUserId },
            { receiverId: currentUserId },
          ] } },
          { $sort: { createdAt: -1 } },
          { $group: {
            _id: { $cond: [{ $eq: ['$senderId', currentUserId] }, '$receiverId', '$senderId'] },
            content: { $first: '$content' },
            createdAt: { $first: '$createdAt' },
          } },
        ]).toArray(),
      ]);

      const lastMessageByUser = new Map(
        lastByPeer.map((m) => [m._id.toString(), { content: m.content, createdAt: m.createdAt }])
      );

      const body = users.map((user) => ({
        id: user._id.toString(),
        name: user.name,
        role: user.role,
        lastMessage: lastMessageByUser.get(user._id.toString()) || null,
      }));
      cacheSet(cacheId, body);
      res.json(body);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get('/messages/:userId', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const currentUserId = req.user._id;
      const otherUserId = req.params.userId;

      // PERF-004: deliberately NOT cached — this GET has a write side effect
      // (marking the incoming messages read below); a cache hit would skip it.
      const messages = await db.collection('chat_messages')
        .find({
          ...collegeFilter(req),
          $or: [
            { senderId: oid(currentUserId), receiverId: oid(otherUserId) },
            { senderId: oid(otherUserId), receiverId: oid(currentUserId) },
          ],
        })
        .sort({ createdAt: 1 })
        .toArray();

      await db.collection('chat_messages').updateMany(
        { senderId: oid(otherUserId), receiverId: oid(currentUserId), read: false },
        { $set: { read: true } }
      );

      res.json(messages);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/messages', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const currentUserId = req.user._id;
      const { receiverId, content } = req.body;

      // Phase 10.1 (security hardening): the receiver was taken on trust, so
      // ANY authenticated user could push a message into ANY other user's
      // socket room (`user:<id>`) — across colleges. The receiver must be a
      // member of the caller's college.
      const receiver = await db.collection('users').findOne({ _id: oid(receiverId), ...collegeFilter(req) });
      if (!receiver) return sendError(res, 'Recipient not found in your college.', 404);

      const message = {
        collegeId: oid(req.userCollegeId),
        senderId: oid(currentUserId),
        receiverId: oid(receiverId),
        content,
        read: false,
        createdAt: nowIso(),
      };

      const { insertedId } = await db.collection('chat_messages').insertOne(message);

      // PERF-004: the new message changes the "last message" preview of the
      // sender's and the receiver's chat-users list — drop every cached copy
      // (all users) so the next GET /users is fresh.
      cacheInvalidate('chat-users:');

      const savedMessage = { ...message, _id: insertedId };

      io.to(roomForUser(receiverId)).emit('chat:message', savedMessage);

      const sender = await db.collection('users').findOne(
        { _id: oid(currentUserId) },
        { projection: { name: 1 } }
      );

      if (receiver) {
        await db.collection('notifications').insertOne({
          collegeId: oid(req.userCollegeId),
          audience: 'individual',
          title: 'New Message',
          body: `${sender?.name || 'Someone'} sent you a message`,
          recipientIds: [oid(receiverId)],
          readBy: [],
          createdAt: nowIso(),
        });
      }

      res.status(201).json(savedMessage);
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}

module.exports = { createChatRouter };
