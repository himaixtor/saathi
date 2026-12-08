/**
 * Chat sessions owned by logged-in portal users (the admin "Chat" preview page).
 * Reuses the same ChatBot/Chat tables as the public widget, distinguished by
 * ChatBot.user_uid being set (NULL means an anonymous visitor session).
 */
const prisma = require('../utils/prisma');
const { hasPermission } = require('../utils/permissions');
const { rowsToCsv } = require('../utils/csv');
const { callAIApi } = require('./aiController');
const { log } = require('../utils/logger');

const SESSION_HOURS = 24;
const WELCOME_MESSAGE = "Hi, I'm SAATHI! Welcome to SAATHI, the Gujarat Police assistant. How can I help you today?";
const TITLE_MAX_LENGTH = 60;

function truncateTitle(text) {
  if (!text) return 'New conversation';
  const trimmed = text.trim();
  return trimmed.length > TITLE_MAX_LENGTH ? `${trimmed.slice(0, TITLE_MAX_LENGTH)}…` : trimmed;
}

async function createSession(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { uid: req.user.uid },
      select: { name: true, email: true },
    });

    const expires_at = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);

    const chatbot = await prisma.chatBot.create({
      data: {
        user_uid: req.user.uid,
        name: user?.name || null,
        email: user?.email || req.user.email,
        expires_at,
      },
    });

    await prisma.chat.create({
      data: {
        session_id: chatbot.session_id,
        response_type: 'bot',
        message_text: WELCOME_MESSAGE,
        is_welcome: true,
      },
    });

    res.status(201).json({ session_id: chatbot.session_id, created_at: chatbot.created_at });
  } catch (error) {
    next(error);
  }
}

async function listSessions(req, res, next) {
  try {
    const { search, scope, includeDeleted, page, limit } = req.query;
    const timestamp = new Date().toISOString();
    const wantsAll = scope == "all";
    const wantsDeleted = includeDeleted == "true";
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    log(`\n========== LIST SESSIONS REQUEST ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`User ID: ${req.user.uid}`);
    log(`User Role: ${req.user.role}`);
    log(`Scope: ${scope || 'own'}`);
    log(`Include Deleted: ${includeDeleted}`);
    log(`Search: ${search || 'none'}`);
    log(`Page: ${pageNum}, Limit: ${limitNum}`);
    log(`==========================================\n`);

    let where;
    if (wantsAll) {
      const canViewAll = await hasPermission(prisma, req.user.role, "can_view_all_admin_chats");
      if (!canViewAll) {
        return res.status(403).json({ error: "You do not have access to other users conversations" });
      }

      where = { user_uid: { not: null }, NOT: { user_uid: req.user.uid } };

      if (wantsDeleted) {
        where.deleted_by_owner = true;
      } else {
        where.deleted_by_owner = false;
      }

      if (req.user.role != "super_admin") {
        const adminUsers = await prisma.user.findMany({
          where: { role: { in: ["admin", "super_admin"] } },
          select: { uid: true },
        });
        const adminUserIds = adminUsers.map(u => u.uid);
        where.AND = [{ user_uid: { notIn: adminUserIds } }];
      }

      if (search) {
        where.OR = [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { conversation_title: { contains: search, mode: "insensitive" } },
          { chats: { some: { message_text: { contains: search, mode: "insensitive" } } } },
        ];
      }
    } else {
      where = { user_uid: req.user.uid };
      if (wantsDeleted) {
        where.deleted_by_owner = true;
      } else {
        where.deleted_by_owner = false;
      }
    }

    const [sessions, total] = await Promise.all([
      prisma.chatBot.findMany({
        where,
        select: {
          session_id: true,
          name: true,
          email: true,
          created_at: true,
          user_uid: true,
          conversation_title: true,
          is_pinned: true,
          deleted_by_owner: true,
        },
        orderBy: { created_at: 'desc' },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      }),
      prisma.chatBot.count({ where }),
    ]);

    if (!sessions.length) {
      return res.json({ sessions: [] });
    }

    const sessionIds = sessions.map((s) => s.session_id);

    const [grouped, firstMessages] = await Promise.all([
      prisma.chat.groupBy({
        by: ['session_id'],
        where: { session_id: { in: sessionIds } },
        _max: { timestamp: true },
        _count: { id: true },
      }),
      prisma.chat.findMany({
        where: { session_id: { in: sessionIds }, is_welcome: false },
        orderBy: [{ timestamp: 'asc' }],
        distinct: ['session_id'],
        select: { session_id: true, message_text: true },
      }),
    ]);

    const statsBySession = new Map(
      grouped.map((g) => [g.session_id, { last_message_at: g._max.timestamp, message_count: g._count.id }])
    );
    const titleBySession = new Map(firstMessages.map((m) => [m.session_id, m.message_text]));

    const result = sessions.map((s) => {
      const stats = statsBySession.get(s.session_id) || { last_message_at: s.created_at, message_count: 0 };
      return {
        session_id: s.session_id,
        title: s.conversation_title || truncateTitle(titleBySession.get(s.session_id)),
        owner_name: s.name,
        owner_email: s.email,
        is_own: s.user_uid === req.user.uid,
        is_pinned: s.is_pinned,
        deleted: s.deleted_by_owner,
        created_at: s.created_at,
        last_message_at: stats.last_message_at || s.created_at,
        message_count: stats.message_count,
      };
    });

    if (!wantsAll) {
      result.sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        return new Date(b.last_message_at) - new Date(a.last_message_at);
      });
    }

    log(`\n========== LIST SESSIONS SUCCESS ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Total Sessions Found: ${total}`);
    log(`Sessions Returned: ${result.length}`);
    log(`Page: ${pageNum}/${Math.ceil(total / limitNum)}`);
    log(`Status: 200`);
    result.slice(0, 5).forEach((session, index) => {
      log(`  [${index + 1}] ${session.title} - ${session.owner_email}`);
    });
    if (result.length > 5) {
      log(`  ... and ${result.length - 5} more`);
    }
    log(`=========================================\n`);

    res.json({ sessions: result, total, page: pageNum, limit: limitNum });
  } catch (error) {
    next(error);
  }
}

async function getMessages(req, res, next) {
  try {
    const { sessionId } = req.params;
    const timestamp = new Date().toISOString();

    log(`\n========== GET MESSAGES REQUEST ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`Session ID: ${sessionId}`);
    log(`User ID: ${req.user.uid}`);
    log(`User Role: ${req.user.role}`);
    log(`========================================\n`);

    const chatbot = await prisma.chatBot.findUnique({
      where: { session_id: sessionId },
      select: { user_uid: true, name: true, email: true, deleted_by_owner: true },
    });

    if (!chatbot || !chatbot.user_uid) {
      log(`\n========== GET MESSAGES ERROR ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`Session ID: ${sessionId}`);
      log(`Error: Conversation not found`);
      log(`Status: 404`);
      log(`========================================\n`);
      return res.status(404).json({ error: 'Conversation not found' });
    }

    const isOwn = chatbot.user_uid === req.user.uid;
    if (!isOwn) {
      const canViewAll = await hasPermission(prisma, req.user.role, 'can_view_all_admin_chats');
      if (!canViewAll) {
        log(`\n========== GET MESSAGES ERROR ==========`);
        log(`Timestamp: ${timestamp}`);
        log(`Session ID: ${sessionId}`);
        log(`Error: Access denied - insufficient permissions`);
        log(`Status: 403`);
        log(`========================================\n`);
        return res.status(403).json({ error: 'You do not have access to this conversation' });
      }
    }

    const chats = await prisma.chat.findMany({
      where: { session_id: sessionId, is_visible: true },
      orderBy: { timestamp: 'asc' },
      select: { id: true, response_type: true, message_text: true, timestamp: true },
    });

    log(`\n========== GET MESSAGES SUCCESS ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${sessionId}`);
    log(`User Email: ${chatbot.email}`);
    log(`User Name: ${chatbot.name}`);
    log(`Is Own Conversation: ${isOwn}`);
    log(`Total Messages: ${chats.length}`);
    log(`Is Deleted: ${chatbot.deleted_by_owner}`);
    log(`Status: 200`);
    log(`Messages Summary:`);
    chats.forEach((chat, index) => {
      log(`  [${index + 1}] ${chat.response_type}: ${chat.message_text.substring(0, 80)}${chat.message_text.length > 80 ? '...' : ''}`);
    });
    log(`==========================================\n`);

    res.json({
      messages: chats,
      is_own: isOwn,
      owner_name: chatbot.name,
      owner_email: chatbot.email,
      deleted: chatbot.deleted_by_owner,
    });
  } catch (error) {
    log(`\n========== GET MESSAGES ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${req.params.sessionId}`);
    log(`Error: ${error.message}`);
    log(`========================================\n`);
    next(error);
  }
}

async function sendMessage(req, res, next) {
  try {
    const { sessionId } = req.params;
    const { message } = req.body;
    const timestamp = new Date().toISOString();

    if (!message?.trim()) {
      log(`\n========== ADMIN SEND MESSAGE ERROR ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`Session ID: ${sessionId}`);
      log(`Error: Message is required`);
      log(`Status: 400`);
      log(`=============================================\n`);
      return res.status(400).json({ error: 'message is required' });
    }

    log(`\n========== ADMIN SEND MESSAGE REQUEST ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`Session ID: ${sessionId}`);
    log(`User ID: ${req.user.uid}`);
    log(`User Email: ${req.user.email}`);
    log(`Message: ${message.trim().substring(0, 100)}${message.trim().length > 100 ? '...' : ''}`);
    log(`===============================================\n`);

    const chatbot = await prisma.chatBot.findUnique({
      where: { session_id: sessionId },
      select: { user_uid: true },
    });

    if (!chatbot || !chatbot.user_uid) {
      log(`\n========== ADMIN SEND MESSAGE ERROR ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`Session ID: ${sessionId}`);
      log(`Error: Conversation not found`);
      log(`Status: 404`);
      log(`=============================================\n`);
      return res.status(404).json({ error: 'Conversation not found' });
    }

    if (chatbot.user_uid !== req.user.uid) {
      log(`\n========== ADMIN SEND MESSAGE ERROR ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`Session ID: ${sessionId}`);
      log(`Error: Access denied - not owner of conversation`);
      log(`Conversation Owner: ${chatbot.user_uid}`);
      log(`Current User: ${req.user.uid}`);
      log(`Status: 403`);
      log(`=============================================\n`);
      return res.status(403).json({ error: 'You can only send messages in your own conversations' });
    }

    await prisma.chat.create({
      data: {
        session_id: sessionId,
        response_type: 'user',
        message_text: message.trim(),
      },
    });

    const aiResult = await callAIApi(sessionId, message.trim());

    await prisma.chat.create({
      data: {
        session_id: sessionId,
        response_type: 'AI',
        message_text: aiResult.response,
      },
    });

    log(`\n========== ADMIN SEND MESSAGE SUCCESS ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${sessionId}`);
    log(`AI Response: ${aiResult.response.substring(0, 100)}${aiResult.response.length > 100 ? '...' : ''}`);
    log(`Status: 200`);
    log(`================================================\n`);

    res.json({ response: aiResult.response });
  } catch (error) {
    log(`\n========== ADMIN SEND MESSAGE ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${req.params.sessionId}`);
    log(`Error: ${error.message}`);
    log(`=============================================\n`);
    next(error);
  }
}

async function updateSession(req, res, next) {
  try {
    const { sessionId } = req.params;
    const { title, is_pinned, deleted_by_owner } = req.body;
    const timestamp = new Date().toISOString();

    log(`\n========== UPDATE SESSION REQUEST ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`Session ID: ${sessionId}`);
    log(`User ID: ${req.user.uid}`);
    log(`Title: ${title || 'no change'}`);
    log(`Is Pinned: ${is_pinned !== undefined ? is_pinned : 'no change'}`);
    log(`Deleted: ${deleted_by_owner !== undefined ? deleted_by_owner : 'no change'}`);
    log(`===========================================\n`);

    const chatbot = await prisma.chatBot.findUnique({
      where: { session_id: sessionId },
      select: { user_uid: true },
    });

    if (!chatbot || !chatbot.user_uid) {
      log(`\n========== UPDATE SESSION ERROR ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`Session ID: ${sessionId}`);
      log(`Error: Conversation not found`);
      log(`Status: 404`);
      log(`==========================================\n`);
      return res.status(404).json({ error: 'Conversation not found' });
    }

    if (chatbot.user_uid !== req.user.uid) {
      log(`\n========== UPDATE SESSION ERROR ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`Session ID: ${sessionId}`);
      log(`Error: Access denied - not owner`);
      log(`Status: 403`);
      log(`==========================================\n`);
      return res.status(403).json({ error: 'You can only manage your own conversations' });
    }

    const data = {};
    if (title !== undefined) {
      const trimmed = String(title).trim();
      data.conversation_title = trimmed ? trimmed.slice(0, TITLE_MAX_LENGTH) : null;
    }
    if (is_pinned !== undefined) data.is_pinned = Boolean(is_pinned);
    if (deleted_by_owner !== undefined) data.deleted_by_owner = Boolean(deleted_by_owner);

    if (Object.keys(data).length === 0) {
      log(`\n========== UPDATE SESSION ERROR ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`Session ID: ${sessionId}`);
      log(`Error: No valid fields to update`);
      log(`Status: 400`);
      log(`==========================================\n`);
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    await prisma.chatBot.update({ where: { session_id: sessionId }, data });

    log(`\n========== UPDATE SESSION SUCCESS ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${sessionId}`);
    log(`Updated Fields: ${Object.keys(data).join(', ')}`);
    log(`Status: 200`);
    log(`==========================================\n`);

    res.json({ success: true });
  } catch (error) {
    log(`\n========== UPDATE SESSION ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${req.params.sessionId}`);
    log(`Error: ${error.message}`);
    log(`==========================================\n`);
    next(error);
  }
}

async function downloadSession(req, res, next) {
  try {
    const { sessionId } = req.params;
    const timestamp = new Date().toISOString();

    log(`\n========== DOWNLOAD SESSION REQUEST ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`Session ID: ${sessionId}`);
    log(`User ID: ${req.user.uid}`);
    log(`User Role: ${req.user.role}`);
    log(`===========================================\n`);

    const chatbot = await prisma.chatBot.findUnique({
      where: { session_id: sessionId },
      select: { user_uid: true, name: true, email: true },
    });

    if (!chatbot || !chatbot.user_uid) {
      log(`\n========== DOWNLOAD SESSION ERROR ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`Session ID: ${sessionId}`);
      log(`Error: Conversation not found`);
      log(`Status: 404`);
      log(`===========================================\n`);
      return res.status(404).json({ error: 'Conversation not found' });
    }

    const isOwn = chatbot.user_uid === req.user.uid;
    if (!isOwn) {
      const canViewAll = await hasPermission(prisma, req.user.role, 'can_view_all_admin_chats');
      if (!canViewAll) {
        log(`\n========== DOWNLOAD SESSION ERROR ==========`);
        log(`Timestamp: ${timestamp}`);
        log(`Session ID: ${sessionId}`);
        log(`Error: Access denied - insufficient permissions`);
        log(`Status: 403`);
        log(`===========================================\n`);
        return res.status(403).json({ error: 'You do not have access to this conversation' });
      }
    }

    const chats = await prisma.chat.findMany({
      where: { session_id: sessionId, is_visible: true },
      orderBy: { timestamp: 'asc' },
      select: { response_type: true, message_text: true, timestamp: true },
    });

    const headers = ['response_type', 'message_text', 'timestamp'];
    const rows = chats.map((c) => ({
      response_type: c.response_type,
      message_text: c.message_text,
      timestamp: c.timestamp.toISOString(),
    }));

    const csv = rowsToCsv(headers, rows);

    log(`\n========== DOWNLOAD SESSION SUCCESS ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${sessionId}`);
    log(`Owner Email: ${chatbot.email}`);
    log(`Owner Name: ${chatbot.name}`);
    log(`Total Messages: ${chats.length}`);
    log(`CSV File: conversation-${sessionId.slice(0, 8)}.csv`);
    log(`CSV Size: ${csv.length} bytes`);
    log(`Status: 200`);
    log(`============================================\n`);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="conversation-${sessionId.slice(0, 8)}.csv"`);
    res.send(csv);
  } catch (error) {
    log(`\n========== DOWNLOAD SESSION ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${req.params.sessionId}`);
    log(`Error: ${error.message}`);
    log(`============================================\n`);
    next(error);
  }
}

module.exports = {
  createSession,
  listSessions,
  getMessages,
  sendMessage,
  updateSession,
  downloadSession,
};
