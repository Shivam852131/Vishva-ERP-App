// SEC-018 (Phase 7.5) — MIME allowlist + decoded-size cap for base64 uploads.
//
// `POST /upload/image` used to forward any string to Cloudinary with a
// hard-coded `data:image/jpeg;base64,` prefix; the only bound was the 10 MB
// JSON body (and base64 inflates size by ~33 %, so "10 MB" is a smaller
// image than it looks). This guard runs BEFORE Cloudinary:
//   1. an optional `data:<mime>;base64,` prefix must declare an allow-listed
//      image type (image/jpeg|png|webp — no SVG, no text/*, no video/*);
//   2. the encoded length is capped first so an oversized payload never gets
//      fully decoded (base64 4 chars ≈ 3 bytes → MAX_IMAGE_BYTES decoded);
//   3. the payload must be structurally valid base64;
//   4. the DECODED bytes are sniffed — the declared prefix is only a claim,
//      the magic bytes are the truth — and must be JPEG/PNG/WebP.
// Every failure carries a static, user-safe message and status 400.
'use strict';

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // decoded, not encoded

const TYPE_REASON = 'Only JPEG, PNG and WebP images are allowed.';
const SIZE_REASON = 'Image exceeds the 5 MB limit.';
const INVALID_REASON = 'image must be base64-encoded image data.';

const BASE64_CHARS = /^[A-Za-z0-9+/]+={0,2}$/;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Identify an image by its magic bytes; null when it is not an allowed image. */
function sniffImageMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.slice(0, 8).equals(PNG_MAGIC)) return 'image/png';
  if (
    buf.length >= 12
    && buf.slice(0, 4).toString('ascii') === 'RIFF'
    && buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) return 'image/webp';
  return null;
}

/**
 * Validate a client-supplied image payload.
 * @returns {{ok: true, base64: string, mime: string}
 *          | {ok: false, status: 400, reason: string}}
 */
function validateImageBase64(input) {
  if (typeof input !== 'string' || !input.trim()) {
    return { ok: false, status: 400, reason: 'image (base64) is required.' };
  }

  let data = input.trim();

  // 1. optional data-URL prefix — the declared type must be allow-listed.
  if (data.startsWith('data:')) {
    const match = /^data:([^;,]+);base64,/i.exec(data);
    if (!match) return { ok: false, status: 400, reason: TYPE_REASON };
    const declared = match[1].toLowerCase().trim();
    if (!ALLOWED_IMAGE_MIMES.includes(declared)) {
      return { ok: false, status: 400, reason: TYPE_REASON };
    }
    data = data.slice(match[0].length);
  }

  // Base64 may arrive wrapped (producers often insert newlines).
  data = data.replace(/\s+/g, '');
  if (!data) return { ok: false, status: 400, reason: INVALID_REASON };

  // 2. size gate BEFORE decoding: 4 base64 chars encode 3 bytes.
  const approxDecoded = Math.floor((data.length * 3) / 4);
  if (approxDecoded > MAX_IMAGE_BYTES) {
    return { ok: false, status: 400, reason: SIZE_REASON };
  }

  // 3. structural validity (Buffer.from would silently drop bad characters).
  if (!BASE64_CHARS.test(data)) {
    return { ok: false, status: 400, reason: INVALID_REASON };
  }
  const remainder = data.length % 4;
  if (remainder === 1) return { ok: false, status: 400, reason: INVALID_REASON };
  const padded = remainder ? `${data}${'='.repeat(4 - remainder)}` : data;

  // 4. decode, exact-size re-check, then trust the magic bytes — not the claim.
  const buf = Buffer.from(padded, 'base64');
  if (buf.length > MAX_IMAGE_BYTES) {
    return { ok: false, status: 400, reason: SIZE_REASON };
  }
  const mime = sniffImageMime(buf);
  if (!mime) return { ok: false, status: 400, reason: TYPE_REASON };

  return { ok: true, base64: padded, mime };
}

/**
 * Validate a SELFIE payload (face enrolment / check-in / verify).
 *
 * Phase 10.1 (security hardening): the selfie was pushed straight into the
 * face-api/tfjs worker with NO size cap, so a few concurrent multi-MB
 * payloads could saturate the worker pool and the libuv threadpool.
 *
 * Unlike validateImageBase64 this does NOT sniff the magic bytes: a face
 * capture is produced by the device camera, and refusing an unusual (but
 * valid) encoding would break enrolment on a device we cannot test here.
 * The payload is bounded and structurally validated instead.
 *
 * @param {string} input
 * @param {number} [maxBytes] decoded-size ceiling (default 2 MB — a selfie
 *   from a modern phone camera is well under 1 MB)
 * @returns {{ok: true, base64: string}
 *          | {ok: false, status: 400, reason: string}}
 */
function validateSelfieBase64(input, maxBytes = 2 * 1024 * 1024) {
  if (typeof input !== 'string' || !input.trim()) {
    return { ok: false, status: 400, reason: 'Selfie is required.' };
  }
  let data = input.trim();
  if (data.startsWith('data:')) {
    const match = /^data:([^;,]+);base64,/i.exec(data);
    if (!match) return { ok: false, status: 400, reason: 'Selfie must be base64-encoded image data.' };
    data = data.slice(match[0].length);
  }
  data = data.replace(/\s+/g, '');
  if (!data) return { ok: false, status: 400, reason: 'Selfie must be base64-encoded image data.' };
  if (Math.floor((data.length * 3) / 4) > maxBytes) {
    return { ok: false, status: 400, reason: 'Selfie image is too large.' };
  }
  if (!BASE64_CHARS.test(data)) {
    return { ok: false, status: 400, reason: 'Selfie must be base64-encoded image data.' };
  }
  const remainder = data.length % 4;
  if (remainder === 1) return { ok: false, status: 400, reason: 'Selfie must be base64-encoded image data.' };
  const padded = remainder ? `${data}${'='.repeat(4 - remainder)}` : data;
  if (Buffer.from(padded, 'base64').length > maxBytes) {
    return { ok: false, status: 400, reason: 'Selfie image is too large.' };
  }
  return { ok: true, base64: padded };
}

module.exports = {
  ALLOWED_IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  sniffImageMime,
  validateImageBase64,
  validateSelfieBase64,
};
