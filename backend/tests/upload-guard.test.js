// SEC-018 (Phase 7.5) — MIME allowlist + decoded size cap on /upload/image.
//
// Before this, any string was forwarded to Cloudinary under a hard-coded
// `data:image/jpeg;base64,` prefix, bounded only by the 10 MB JSON body.
// The guard now (1) requires any declared data-URL type to be on the
// jpeg/png/webp allowlist, (2) caps the DECODED size at 5 MB before doing
// the expensive work, (3) requires structural base64, and (4) trusts the
// magic bytes over the declared type. Cloudinary is never reached for a
// rejected payload.

jest.mock('../src/cloudinary', () => ({
  uploadImage: jest.fn(async () => ({ url: 'https://res.cloudinary.com/x/test.png', public_id: 'test' })),
  deleteFile: jest.fn(async () => ({ ok: true })),
}));

const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { uploadImage } = require('../src/cloudinary');
const {
  validateImageBase64,
  sniffImageMime,
  MAX_IMAGE_BYTES,
} = require('../src/uploadGuard');

const app = buildTestApp();

beforeEach(async () => {
  await resetDb();
  uploadImage.mockClear();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// --- byte-level fixtures -----------------------------------------------------

const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from('JFIF\0'),
  Buffer.from([0x01, 0x02, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]),
  Buffer.alloc(64, 0x11),
]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from([0x00, 0x00, 0x00, 0x0d]),
  Buffer.from('IHDR'),
  Buffer.alloc(32, 0x22),
]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
  Buffer.alloc(24, 0x33),
]);
const JS_TEXT = 'console.log("definitely not an image");';

const b64 = (buf) => buf.toString('base64');

// Encoded length that decodes (just) past MAX_IMAGE_BYTES, without itself
// exceeding the 10 MB express.json body limit.
const OVERSIZE = 'A'.repeat(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8);

describe('uploadGuard.validateImageBase64 (unit)', () => {
  it('accepts the three allow-listed image types via magic bytes', () => {
    expect(validateImageBase64(b64(JPEG))).toEqual({ ok: true, base64: b64(JPEG), mime: 'image/jpeg' });
    expect(validateImageBase64(b64(PNG))).toEqual({ ok: true, base64: b64(PNG), mime: 'image/png' });
    expect(validateImageBase64(b64(WEBP))).toEqual({ ok: true, base64: b64(WEBP), mime: 'image/webp' });
  });

  it('accepts a data-URL prefix when the declared type is allow-listed', () => {
    const r = validateImageBase64(`data:image/png;base64,${b64(PNG)}`);
    expect(r.ok).toBe(true);
    expect(r.mime).toBe('image/png');
  });

  it('rejects a text/javascript payload — the SEC-018 verification target', () => {
    // declared as javascript in a data-URL
    const declared = validateImageBase64(`data:text/javascript;base64,${b64(Buffer.from(JS_TEXT))}`);
    expect(declared).toMatchObject({ ok: false, status: 400 });

    // and raw (no data-URL) — the sniff refuses it too
    const raw = validateImageBase64(b64(Buffer.from(JS_TEXT)));
    expect(raw).toMatchObject({ ok: false, status: 400 });
    expect(raw.reason).toBe('Only JPEG, PNG and WebP images are allowed.');
  });

  it('rejects an SVG data-URL — allow-listed image types only, never svg', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    const r = validateImageBase64(`data:image/svg+xml;base64,${b64(Buffer.from(svg))}`);
    expect(r).toMatchObject({ ok: false, status: 400 });
  });

  it('rejects an oversize payload on ENCODED length, before decoding', () => {
    const r = validateImageBase64(OVERSIZE);
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(r.reason).toBe('Image exceeds the 5 MB limit.');
    expect(OVERSIZE.length).toBeGreaterThan((MAX_IMAGE_BYTES * 4) / 3);
  });

  it('rejects structurally invalid base64', () => {
    expect(validateImageBase64('not*valid$base64!!')).toMatchObject({ ok: false, status: 400 });
    expect(validateImageBase64('')).toMatchObject({ ok: false, status: 400 });
    expect(validateImageBase64(null)).toMatchObject({ ok: false, status: 400 });
  });

  it('trusts the magic bytes when the declared type LIES (jpeg claimed, png sent)', () => {
    const r = validateImageBase64(`data:image/jpeg;base64,${b64(PNG)}`);
    expect(r).toMatchObject({ ok: true, mime: 'image/png' });
  });

  it('tolerates wrapped base64 (newlines from producers)', () => {
    const wrapped = b64(JPEG).replace(/(.{40})/g, '$1\n');
    expect(validateImageBase64(wrapped)).toMatchObject({ ok: true, mime: 'image/jpeg' });
  });
});

describe('uploadGuard.sniffImageMime (unit)', () => {
  it('identifies the three formats and refuses everything else', () => {
    expect(sniffImageMime(JPEG)).toBe('image/jpeg');
    expect(sniffImageMime(PNG)).toBe('image/png');
    expect(sniffImageMime(WEBP)).toBe('image/webp');
    expect(sniffImageMime(Buffer.from(JS_TEXT))).toBeNull();
    expect(sniffImageMime(Buffer.alloc(2))).toBeNull(); // too short to identify
  });
});

describe('POST /api/upload/image — SEC-018 gate', () => {
  it('rejects a text/javascript payload with 400 and NEVER calls Cloudinary', async () => {
    const user = await createUser({ role: 'student' });
    const res = await request(app)
      .post('/api/upload/image')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ image: b64(Buffer.from(JS_TEXT)) });

    expect(res.status).toBe(400);
    expect(res.body.detail).toBe('Only JPEG, PNG and WebP images are allowed.');
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('rejects an oversize payload with 400 and NEVER calls Cloudinary', async () => {
    const user = await createUser({ role: 'student' });
    const res = await request(app)
      .post('/api/upload/image')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ image: OVERSIZE });

    expect(res.status).toBe(400);
    expect(res.body.detail).toBe('Image exceeds the 5 MB limit.');
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('rejects an svg data-URL with 400 and NEVER calls Cloudinary', async () => {
    const user = await createUser({ role: 'student' });
    const res = await request(app)
      .post('/api/upload/image')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ image: `data:image/svg+xml;base64,${b64(Buffer.from('<svg/>'))}` });

    expect(res.status).toBe(400);
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('accepts a real PNG and forwards the SNIFFED mime to Cloudinary', async () => {
    const user = await createUser({ role: 'student' });
    const res = await request(app)
      .post('/api/upload/image')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ image: b64(PNG), folder: 'avatars' });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(uploadImage).toHaveBeenCalledTimes(1);
    const [payload, folder, mime] = uploadImage.mock.calls[0];
    expect(payload).toBe(b64(PNG));
    // Phase 10.1: the requested sub-folder is still honoured, but it is
    // always nested under the CALLER'S OWN college (a caller can no longer
    // file assets under another college's prefix, and the delete guard's
    // prefix check stays in sync).
    expect(folder).toBe(`vishva-erp/${user.collegeId}/avatars`);
    expect(mime).toBe('image/png'); // sniffed, not a hard-coded jpeg
  });

  it('refuses a folder that tries to escape the caller\'s college prefix', async () => {
    const user = await createUser({ role: 'student' });
    const res = await request(app)
      .post('/api/upload/image')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ image: b64(PNG), folder: '../other-college/avatars' });

    expect(res.status).toBe(200);
    const [, folder] = uploadImage.mock.calls[0];
    expect(folder).toBe(`vishva-erp/${user.collegeId}`);
    expect(folder).not.toContain('..');
  });

  it('still requires authentication', async () => {
    const res = await request(app)
      .post('/api/upload/image')
      .send({ image: b64(PNG) });
    expect(res.status).toBe(401);
    expect(uploadImage).not.toHaveBeenCalled();
  });
});
