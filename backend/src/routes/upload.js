const express = require('express');
const { requireRole, collegeIdOrThrow } = require('../auth');
const { sendError } = require('../utils');
const { uploadImage, deleteFile } = require('../cloudinary');
const { validateImageBase64 } = require('../uploadGuard');

const router = express.Router();

router.post('/upload/image', requireRole('student', 'faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const { image, folder } = req.body;
    if (!image) return sendError(res, 'image (base64) is required.', 400);

    // SEC-018 (Phase 7.5): allow-list the media type, cap the decoded size
    // and sniff the magic bytes BEFORE anything reaches Cloudinary.
    const guard = validateImageBase64(image);
    if (!guard.ok) return sendError(res, guard.reason, guard.status);

    const cid = collegeIdOrThrow(req);
    const folderName = folder || (cid ? `vishva-erp/${cid}` : 'vishva-erp');

    // The SNIFFED type (not a hard-coded jpeg) names the resource for
    // Cloudinary — a PNG uploaded raw is stored as image/png.
    const result = await uploadImage(guard.base64, folderName, guard.mime);

    res.json({ ok: true, url: result.url, public_id: result.public_id });
  } catch (e) {
    sendError(res, e.message || 'Upload failed.', 500);
  }
});

router.post('/upload/delete', requireRole('student', 'faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const { public_id } = req.body;
    if (!public_id) return sendError(res, 'public_id is required.', 400);

    const cid = collegeIdOrThrow(req);

    // Super admins may delete anything. Everyone else may only delete assets that
    // live inside their own college's folder — Cloudinary sets public_id to
    // `<folder>/<random>`, and upload always uses `vishva-erp/<collegeId>`.
    if (!req.isSuperAdmin) {
      const allowedPrefix = cid ? `vishva-erp/${cid}/` : 'vishva-erp/';
      if (!String(public_id).startsWith(allowedPrefix)) {
        return sendError(res, 'You can only delete files uploaded by your college.', 403);
      }
    }

    await deleteFile(public_id);
    res.json({ ok: true });
  } catch (e) {
    sendError(res, e.message || 'Delete failed.', 500);
  }
});

module.exports = router;
