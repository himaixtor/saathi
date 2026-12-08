/**
 * FIR Knowledge Base: FIR files (PDF/JPG/PNG) go to the SAATHI AI server's FIR intake.
 *   POST   /api/fir/upload            -> AI POST /api/v1/ingest            (field "files", many)
 *   GET    /api/fir/uploads           -> AI GET  /api/v1/ingest/uploads    (limit, offset)
 *   GET    /api/fir/uploads/:id/status-> AI GET  /api/v1/ingest/{id}/status
 *   POST   /api/fir/uploads/:id/extract-> AI POST /api/v1/ingest/{id}/extract (retry)
 * The backend adds SAATHI_ADMIN_API_KEY, so the key never reaches the browser.
 */
const express = require('express');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const authenticate = require('../middleware/authenticate');
const { requirePermission } = require('../middleware/requireRole');
const { log } = require('../utils/logger');

const router = express.Router();

const MAX_FIR_FILE_SIZE = 50 * 1024 * 1024;
const MAX_FIR_FILES = 20;
const FIR_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

const uploadFir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FIR_FILE_SIZE, files: MAX_FIR_FILES },
  fileFilter: (req, file, cb) => {
    if (FIR_TYPES.has(file.mimetype)) return cb(null, true);
    cb(new Error('Only PDF, JPG or PNG files can be uploaded as FIRs'));
  },
});

const aiBase = () => process.env.INGEST_API_URL || 'http://localhost:8011';
const aiHeaders = () => ({ 'X-API-Key': process.env.SAATHI_ADMIN_API_KEY || '' });
const timeout = () => Number(process.env.PYTHON_AI_TIMEOUT_MS) || 300000;

function sendAiError(res, err, what) {
  const status = err.response?.status;
  log(`FIR ${what} failed: ${err.message} (status ${status || 'n/a'})`);
  let error = `SAATHI AI server not reachable at ${aiBase()}`;
  if (status === 401 || status === 403) error = 'SAATHI AI server rejected the API key (check SAATHI_ADMIN_API_KEY in .env)';
  else if (status === 409) error = 'This FIR is already processing or processed';
  else if (status) error = `SAATHI AI server returned an error (${status})`;
  res.status(status && status < 500 && status !== 401 && status !== 403 ? status : 502).json({
    error,
    details: err.response?.data || err.message,
  });
}

router.use(authenticate);
router.use(requirePermission('can_access_train_ai'));

router.get('/uploads', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  try {
    const { data } = await axios.get(`${aiBase()}/api/v1/ingest/uploads`, {
      params: { limit, offset },
      headers: aiHeaders(),
      timeout: 30000,
    });
    res.json(data);
  } catch (err) {
    sendAiError(res, err, 'list');
  }
});

router.post('/upload', (req, res, next) => {
  uploadFir.array('files', MAX_FIR_FILES)(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Each file must be 50MB or less' });
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({ error: `Upload at most ${MAX_FIR_FILES} files at a time` });
      }
      return res.status(400).json({ error: err.message || 'Invalid file upload' });
    }
    next();
  });
}, async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'Select at least one FIR file' });
  try {
    const form = new FormData();
    for (const f of files) {
      form.append('files', f.buffer, { filename: f.originalname, contentType: f.mimetype });
    }
    log(`FIR upload: ${files.length} file(s) by ${req.user?.email || 'unknown'}`);
    const { data } = await axios.post(`${aiBase()}/api/v1/ingest`, form, {
      headers: { ...form.getHeaders(), ...aiHeaders() },
      timeout: timeout(),
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });
    res.status(201).json(data);
  } catch (err) {
    sendAiError(res, err, 'upload');
  }
});

router.get('/uploads/:uploadId/status', async (req, res) => {
  try {
    const { data } = await axios.get(
      `${aiBase()}/api/v1/ingest/${encodeURIComponent(req.params.uploadId)}/status`,
      { headers: aiHeaders(), timeout: 30000 }
    );
    res.json(data);
  } catch (err) {
    sendAiError(res, err, 'status');
  }
});

router.post('/uploads/:uploadId/extract', async (req, res) => {
  try {
    const { data } = await axios.post(
      `${aiBase()}/api/v1/ingest/${encodeURIComponent(req.params.uploadId)}/extract`,
      null,
      { headers: aiHeaders(), timeout: 60000 }
    );
    res.status(202).json(data);
  } catch (err) {
    sendAiError(res, err, 'extract');
  }
});

module.exports = router;
