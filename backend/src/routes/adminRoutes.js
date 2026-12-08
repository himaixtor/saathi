const express = require('express');
const adminController = require('../controllers/adminController');
const authenticate = require('../middleware/authenticate');
const { requirePermission } = require('../middleware/requireRole');
const axios = require('axios');

const router = express.Router();

router.use(authenticate);

// Dashboard page
router.get('/stats', requirePermission('can_access_dashboard'), adminController.getStats);

// Chat History page
router.get('/chats', requirePermission('can_view_all_chats'), adminController.listChats);
router.get(
  '/chats/:sessionId/messages',
  requirePermission('can_view_all_chats'),
  adminController.getSessionMessages
);
router.get(
  '/chats/:sessionId/messages/:messageId/file',
  requirePermission('can_view_all_chats'),
  adminController.getMessageAttachment
);

router.get(
  '/export/session/:sessionId',
  requirePermission('can_download'),
  adminController.exportSession
);
router.get(
  '/export/all',
  requirePermission('can_download'),
  adminController.exportAll
);

// Chat deletion is an administrative action — tied to the user-management permission
router.delete(
  '/chats/:sessionId',
  requirePermission('can_manage_users'),
  adminController.deleteSession
);

// Token usage from the SAATHI AI server (Dashboard + Token Usage pages).
// The backend calls the AI server with SAATHI_ADMIN_API_KEY, so the key never reaches the browser.
router.get('/ai-usage', async (req, res) => {
  const base = process.env.INGEST_API_URL || 'http://localhost:8011';
  const period = ['daily', 'weekly', 'monthly'].includes(req.query.period) ? req.query.period : 'daily';
  try {
    const { data } = await axios.get(`${base}/api/v1/admin/usage/summary`, {
      params: { period },
      headers: { 'X-API-Key': process.env.SAATHI_ADMIN_API_KEY || '' },
      timeout: 15000,
    });
    res.json(data);
  } catch (err) {
    const status = err.response?.status;
    res.status(502).json({
      error: status === 401 || status === 403
        ? 'SAATHI AI server rejected the API key (check SAATHI_ADMIN_API_KEY in .env)'
        : `SAATHI AI server not reachable at ${base}`,
      details: err.response?.data || err.message,
    });
  }
});

module.exports = router;
