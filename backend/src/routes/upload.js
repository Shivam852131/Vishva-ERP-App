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
    // Phase 10.1 (security hardening): the Cloudinary folder was taken from
    // the request body verbatim, so a caller could file assets under
    // "vishva-erp/<another-college-id>" (or any other prefix, or with a
    // traversal) — which also desynchronised the delete guard, whose prefix
    // check is derived from the caller's own college. The caller's SUBDIRECTORY
    // is still honoured (the UI stores avatars under "avatars"), but it is
    // sanitised to a single safe path segment and always nested under the
    // caller's own college.
    const requestedLeaf = String(folder || '').trim();
    const leaf = /^[A-Za-z0-9_-]{1,32}$/.test(requestedLeaf) ? requestedLeaf : '';
    const folderName = cid ? `vishva-erp/${cid}${leaf ? `/${leaf}` : ''}` : 'vishva-erp';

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
