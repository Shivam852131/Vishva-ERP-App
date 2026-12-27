const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

function isCloudinaryConfigured() {
  return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}

async function uploadBufferToCloudinary(buffer, folder) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const timestamp = Math.floor(Date.now() / 1000);
  const signBase = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signBase).digest('hex');

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: 'image/jpeg' }), 'upload.jpg');
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  if (!res.ok || !data.secure_url) {
    throw new Error(data?.error?.message || 'Cloudinary image upload failed');
  }
  return { url: data.secure_url, public_id: data.public_id };
}

async function deleteFromCloudinary(publicId) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const timestamp = Math.floor(Date.now() / 1000);
  const signBase = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signBase).digest('hex');

  const form = new FormData();
  form.append('public_id', publicId);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  return res.ok && (data.result === 'ok' || data.result === 'not found');
}
const asyncHandler = require('../middleware/asyncHandler');
const { createAvatar, processImage, saveFile, deleteFile, getDir } = require('../services/fileService');
const { verifyMagicBytes, pickSubdir } = require('../middleware/upload');
const { isSuperAdmin, isCollegeAdmin } = require('../middleware/rbac');
const Upload = require('../models/Upload');

function sniffBase64ImageBuffer(rawInput) {
  const trimmed = String(rawInput || '').trim();
  const dataUriMatch = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  const base64Body = dataUriMatch ? dataUriMatch[2].replace(/\s+/g, '') : trimmed.replace(/\s+/g, '');
  if (!base64Body || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Body)) {
    throw new Error('Invalid base64 image payload');
  }
  const buf = Buffer.from(base64Body, 'base64');
  if (!buf.length || buf.length > 5 * 1024 * 1024) {
    throw new Error('Image exceeds 5 MB limit');
  }
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isGif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
  const isWebp = buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  if (!isJpeg && !isPng && !isGif && !isWebp) {
    throw new Error('File content is not a valid JPEG, PNG, GIF, or WebP image');
  }
  return buf;
}

/** Record who uploaded a file so deletion can be authorised later. */
async function registerUpload(req, { url, filename, originalName, mimetype, size, subdir }) {
  try {
    await Upload.create({
      url,
      filename,
      originalName,
      mimetype,
      size: size || 0,
      subdir,
      uploadedBy: req.user._id,
      uploadedByEmail: req.user.email,
      collegeId: req.user.collegeId,
    });
  } catch {
    // Registry is best-effort: never fail the upload because of it.
  }
}

/** Remove the temporary upload after it has been re-encoded. */
async function cleanupTemp(file, keepDir, keepName) {
  if (!file || !file.path) return;
  if (file.path === path.join(getDir(keepDir), keepName)) return;
  fs.promises.unlink(file.path).catch(() => {});
}

/**
 * The directory a file was actually written to.
 *
 * `req.file.__subdir` is set by the upload middleware while the file is being
 * written. Using it (instead of re-resolving the request) guarantees that the
 * returned URL always points at the file that is on disk - the multipart body
 * may not have been parsed yet when the file part was handled, so resolving
 * the sub-directory a second time could produce a different answer.
 */
const storedSubdir = (req, file) => file?.__subdir || req.__uploadSubdir || pickSubdir(req);

/** Persist a re-encoded JPEG buffer to Cloudinary (if configured) or tenant-safe local disk. */
async function persistProcessedImage(req, { processed, subdir, localFilename, originalName }) {
  const collegePrefix = req.user.collegeId ? String(req.user.collegeId) : 'platform';
  if (isCloudinaryConfigured()) {
    const uploaded = await uploadBufferToCloudinary(processed, `vishva-erp/${collegePrefix}/${subdir}`);
    await registerUpload(req, {
      url: uploaded.url,
      filename: uploaded.public_id,
      originalName: originalName || uploaded.public_id,
      mimetype: 'image/jpeg',
      size: processed.length,
      subdir,
    });
    return { url: uploaded.url, public_id: uploaded.public_id };
  }
  const url = await saveFile(processed, subdir, localFilename);
  await registerUpload(req, {
    url,
    filename: localFilename,
    originalName: originalName || localFilename,
    mimetype: 'image/jpeg',
    size: processed.length,
    subdir,
  });
  return { url, public_id: url };
}

const uploadAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded' });
  }

  if (req.file.path && !(await verifyMagicBytes(req.file.path, req.file.mimetype))) {
    fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(400).json({ success: false, message: 'File content does not match the declared image type.' });
  }

  const rawBuf = req.file.buffer || await fs.promises.readFile(req.file.path);
  const processed = await createAvatar(rawBuf);
  const filename = `${path.parse(req.file.filename).name}.jpg`;
  const { url } = await persistProcessedImage(req, {
    processed,
    subdir: 'avatars',
    localFilename: filename,
    originalName: req.file.originalname,
  });
  await cleanupTemp(req.file, 'avatars', filename);

  res.json({ success: true, message: 'Avatar uploaded', url });
});

const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file && req.body?.image) {
    const rawFolder = String(req.body.folder || 'general').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    req.query = { ...(req.query || {}), subdir: rawFolder || 'general' };
    const subdir = pickSubdir(req);
    const rawBuf = sniffBase64ImageBuffer(req.body.image);
    const processed = await processImage(rawBuf);
    const stored = await persistProcessedImage(req, {
      processed,
      subdir,
      localFilename: `${uuidv4()}.jpg`,
    });

    if (req.clientDialect === 'android') {
      return res.json({ ok: true, url: stored.url, public_id: stored.public_id });
    }
    return res.json({ success: true, ok: true, message: 'Image uploaded', url: stored.url, public_id: stored.public_id });
  }

  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded' });
  }

  const subdir = storedSubdir(req, req.file);
  if (req.file.path && !(await verifyMagicBytes(req.file.path, req.file.mimetype))) {
    fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(400).json({ success: false, message: 'File content does not match the declared image type.' });
  }
  const rawBuf = req.file.buffer || await fs.promises.readFile(req.file.path);
  const processed = await processImage(rawBuf);
  const filename = `${path.parse(req.file.filename).name}.jpg`;
  const stored = await persistProcessedImage(req, {
    processed,
    subdir,
    localFilename: filename,
    originalName: req.file.originalname,
  });
  await cleanupTemp(req.file, subdir, filename);

  if (req.clientDialect === 'android') {
    return res.json({ ok: true, url: stored.url, public_id: stored.public_id });
  }
  res.json({ success: true, message: 'Image uploaded', url: stored.url });
});

const uploadFile = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded' });
  }

  const subdir = storedSubdir(req, req.file);

  // Content must match the announced binary type (blocks HTML/JS smuggled as
  // an "image" or a "PDF").
  const valid = await verifyMagicBytes(req.file.path, req.file.mimetype);
  if (!valid) {
    fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(400).json({ success: false, message: 'File content does not match the declared file type.' });
  }

  const url = `/${path.posix.join('uploads', subdir, req.file.filename)}`;

  await registerUpload(req, {
    url,
    filename: req.file.filename,
    originalName: req.file.originalname,
    mimetype: req.file.mimetype,
    size: req.file.size,
    subdir,
  });

  res.json({ success: true, message: 'File uploaded', url, filename: req.file.filename });
});

const uploadMultiple = asyncHandler(async (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ success: false, message: 'No files uploaded' });
  }

  const accepted = [];
  const rejected = [];

  for (const file of req.files) {
    // Use the directory this particular file was written to.
    const fileSubdir = storedSubdir(req, file);

    // eslint-disable-next-line no-await-in-loop
    const valid = await verifyMagicBytes(file.path, file.mimetype);
    if (!valid) {
      fs.promises.unlink(file.path).catch(() => {});
      rejected.push({ filename: file.originalname, reason: 'content does not match declared type' });
      continue;
    }

    const url = `/${path.posix.join('uploads', fileSubdir, file.filename)}`;
    accepted.push({
      url,
      filename: file.filename,
      originalName: file.originalname,
      size: file.size,
      mimetype: file.mimetype,
    });

    // eslint-disable-next-line no-await-in-loop
    await registerUpload(req, {
      url,
      filename: file.filename,
      originalName: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      subdir: fileSubdir,
    });
  }

  res.json({
    success: true,
    message: rejected.length ? `${accepted.length} file(s) uploaded, ${rejected.length} rejected` : 'Files uploaded',
    files: accepted,
    rejected,
  });
});

const deleteUpload = asyncHandler(async (req, res) => {
  const targetUrl = req.body?.url || req.body?.public_id;
  if (!targetUrl || typeof targetUrl !== 'string') {
    return res.status(400).json({ success: false, message: 'File URL is required' });
  }

  if (targetUrl.includes('..') || targetUrl.includes('\0')) {
    return res.status(400).json({ success: false, message: 'Invalid file URL: path traversal prohibited' });
  }

  try {
    const normalizedUrl = targetUrl.replace(/^\/+/, '/');
    const record = await Upload.findOne({ $or: [{ url: normalizedUrl }, { url: targetUrl }, { filename: targetUrl }] }).catch(() => null);

    const superAdmin = isSuperAdmin(req.user);
    const collegeAdmin = isCollegeAdmin(req.user);

    // SEC-09 fix: non-superadmin users (including collegeAdmin) can only delete
    // registered files inside their own college; ordinary users only their own uploads.
    if (!superAdmin) {
      if (!record) {
        return res.status(403).json({ success: false, message: 'Access denied: unknown upload' });
      }
      const callerCollege = String(req.collegeId || req.user.collegeId || '');
      const recordCollege = record.collegeId ? String(record.collegeId) : '';
      if (!callerCollege || recordCollege !== callerCollege) {
        return res.status(403).json({ success: false, message: 'Access denied: upload belongs to a different college' });
      }
      if (!collegeAdmin && String(record.uploadedBy) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied: you can only delete your own uploads' });
      }
    }

    const isCloudUrl = /^https:\/\/res\.cloudinary\.com\//i.test(targetUrl) || (record && /^https:\/\/res\.cloudinary\.com\//i.test(record.url || ''));
    const deleted = (isCloudUrl || (isCloudinaryConfigured() && !targetUrl.startsWith('/uploads/')))
      ? await deleteFromCloudinary(record?.filename || targetUrl)
      : await deleteFile(targetUrl);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'File not found or already removed' });
    }

    if (record) {
      await Upload.deleteOne({ _id: record._id }).catch(() => {});
    }

    if (req.clientDialect === 'android') {
      return res.json({ ok: true });
    }
    res.json({ success: true, message: 'File deleted' });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

module.exports = { uploadAvatar, uploadImage, uploadFile, uploadMultiple, deleteUpload };
