/**
 * Chat sessions owned by logged-in portal users — the admin "Chat" preview page.
 * All routes require authentication; ownership/permission checks happen in the controller.
 */
const express = require('express');
const authenticate = require('../middleware/authenticate');
const { chatLimiter } = require('../middleware/rateLimiter');
const adminChatController = require('../controllers/adminChatController');

const router = express.Router();

router.use(authenticate);

router.post('/sessions', adminChatController.createSession);
router.get('/sessions', adminChatController.listSessions);
router.patch('/sessions/:sessionId', adminChatController.updateSession);
router.get('/sessions/:sessionId/messages', adminChatController.getMessages);
router.post('/sessions/:sessionId/messages', chatLimiter, adminChatController.sendMessage);
router.get('/sessions/:sessionId/download', adminChatController.downloadSession);

module.exports = router;
