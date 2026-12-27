const os = require('os');
const mongoose = require('mongoose');
const { startFeeScheduler, stopFeeScheduler } = require('./feeScheduler');
const { startQuizScheduler, stopQuizScheduler } = require('./quizScheduler');
const { startScheduledJobs, stopScheduledJobs } = require('../services/scheduledNotificationService');
const { logger } = require('../config/logger');

let leaseRenewTimer = null;
const LOCK_ID = 'scheduler_leader';
const LEASE_MS = 90 * 1000;

async function acquireJobLeaderLock() {
  if (mongoose.connection?.readyState !== 1 || !mongoose.connection?.db) {
    return false;
  }
  const now = new Date();
  const holder = `${os.hostname()}:${process.pid}`;
  try {
    const doc = await mongoose.connection.db.collection('job_locks').findOneAndUpdate(
      {
        _id: LOCK_ID,
        $or: [{ expiresAt: { $lte: now } }, { holder }],
      },
      {
        $set: {
          holder,
          expiresAt: new Date(now.getTime() + LEASE_MS),
          updatedAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return Boolean(doc && doc.holder === holder);
  } catch (err) {
    if (err && err.code === 11000) return false;
    logger.warn(`[Jobs] Leader lock check warning: ${err.message}`);
    return false;
  }
}

async function startAllJobs() {
  if (process.env.RUN_JOBS === 'false' || process.env.NODE_ENV === 'test') {
    logger.info('Background jobs skipped (RUN_JOBS=false or test environment)');
    return { started: false };
  }

  const acquired = await acquireJobLeaderLock();
  if (!acquired) {
    logger.info('Background jobs skipped (another instance holds scheduler leader lock)');
    return { started: false };
  }

  if (leaseRenewTimer) clearInterval(leaseRenewTimer);
  leaseRenewTimer = setInterval(async () => {
    const stillLeader = await acquireJobLeaderLock().catch(() => false);
    if (!stillLeader) {
      logger.warn('[Jobs] Lost scheduler leader lock; stopping background schedulers on this instance.');
      stopAllJobs();
    }
  }, 45 * 1000);
  if (typeof leaseRenewTimer.unref === 'function') leaseRenewTimer.unref();

  logger.info('Starting background jobs...');
  startFeeScheduler();
  startQuizScheduler();
  startScheduledJobs();
  logger.info('Background jobs started');
  return { started: true };
}

function stopAllJobs() {
  logger.info('Stopping background jobs...');
  if (leaseRenewTimer) {
    clearInterval(leaseRenewTimer);
    leaseRenewTimer = null;
  }
  stopFeeScheduler();
  stopQuizScheduler();
  stopScheduledJobs();
  logger.info('Background jobs stopped');
}

module.exports = { startAllJobs, stopAllJobs, acquireJobLeaderLock };
