const twilio = require('twilio');

let client = null;

function initTwilio() {
  if (client) return client;
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) return null;
  client = twilio(accountSid, authToken);
  return client;
}

function normalizeWhatsAppPhone(rawPhone) {
  const withoutPrefix = String(rawPhone || '').trim().replace(/^whatsapp:/i, '');
  const stripped = withoutPrefix.replace(/[\s()-]/g, '');
  if (!stripped) return '';

  const normalizedPrefix = stripped.startsWith('00') ? `+${stripped.slice(2)}` : stripped;
  if (normalizedPrefix.startsWith('+')) {
    const digits = normalizedPrefix.slice(1).replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }

  const digits = normalizedPrefix.replace(/\D/g, '');
  if (!digits) return '';
  if (/^0\d{10}$/.test(digits)) return `+91${digits.slice(1)}`;
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  return `+${digits}`;
}

function formatWhatsAppSender(rawFrom) {
  const cleaned = String(rawFrom || '').trim();
  if (!cleaned) return '';
  return cleaned.startsWith('whatsapp:') ? cleaned : `whatsapp:${cleaned}`;
}

function isWhatsAppConfigured() {
  return Boolean(initTwilio());
}

async function sendWhatsApp(to, body, mediaUrl) {
  const twilioClient = initTwilio();
  const from = formatWhatsAppSender(process.env.TWILIO_WHATSAPP_FROM);
  if (!twilioClient || !from) {
    return { success: false, skipped: true, message: 'WhatsApp not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM.' };
  }

  const normalizedTo = normalizeWhatsAppPhone(to);
  if (!normalizedTo || !/^\+\d{8,15}$/.test(normalizedTo)) {
    return { success: false, error: 'Invalid recipient phone number.', message: 'Invalid recipient phone number.' };
  }
  const toNumber = `whatsapp:${normalizedTo}`;

  try {
    const msgOpts = { from, to: toNumber, body };
    if (mediaUrl) msgOpts.mediaUrl = [mediaUrl];
    const message = await twilioClient.messages.create(msgOpts);
    return { success: true, sid: message.sid };
  } catch (error) {
    return { success: false, error: error.message, message: 'WhatsApp delivery failed.' };
  }
}

async function sendBulkWhatsApp(recipients, body, mediaUrl) {
  const results = await Promise.allSettled(
    recipients.map((to) => sendWhatsApp(to, body, mediaUrl))
  );
  const statuses = {};
  let sent = 0;
  results.forEach((r, idx) => {
    const key = normalizeWhatsAppPhone(recipients[idx]) || String(recipients[idx]);
    if (r.status === 'fulfilled' && r.value.success) {
      sent += 1;
      statuses[key] = { status: 'sent', sid: r.value.sid || null };
    } else {
      const errMsg = r.status === 'fulfilled' ? (r.value.error || r.value.message || 'Delivery failed') : (r.reason?.message || 'Delivery failed');
      const isSkipped = r.status === 'fulfilled' && Boolean(r.value.skipped);
      statuses[key] = { status: isSkipped ? 'pending' : 'failed', error: errMsg };
    }
  });
  const failed = results.length - sent;
  return { success: recipients.length === 0 || sent > 0, sent, failed, total: results.length, statuses };
}

function serializeWhatsAppEntry(doc) {
  const obj = doc?.toObject ? doc.toObject() : doc;
  const created = obj?.createdAt ? new Date(obj.createdAt) : new Date();
  return {
    id: String(obj?._id || obj?.id || Date.now()),
    text: obj?.body || obj?.title || '',
    title: obj?.title || 'WhatsApp',
    time: created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    createdAt: created.toISOString(),
    type: obj?.metadata?.direction || (obj?.type === 'info' ? 'system' : 'received'),
    deliveryStatus: obj?.delivery?.whatsapp?.status || 'pending',
    phone: obj?.metadata?.to || '',
    sid: obj?.metadata?.sid || null,
  };
}

module.exports = {
  isWhatsAppConfigured,
  normalizeWhatsAppPhone,
  formatWhatsAppSender,
  serializeWhatsAppEntry,
  sendWhatsApp,
  sendBulkWhatsApp,
};
