/**
 * Admin dashboard: stats, chat list, CSV exports.
 */
const prisma = require('../utils/prisma');
const { parseIntSafe } = require('../utils/validators');
const { rowsToCsv } = require('../utils/csv');
const { maskEmail, maskText } = require('../utils/masking');

function buildChatWhere(query) {
  const { search, language, lead_status, date_from, date_to, deleted } = query;
  // Exclude sessions owned by a logged-in portal user (admin Chat page) —
  // this list is for anonymous public-widget visitor sessions only.
  const where = { user_uid: null };

  if (deleted === "true") {
    where.deleted_by_owner = true;
  } else {
    where.deleted_by_owner = false;
  }

  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { session_id: { contains: search, mode: 'insensitive' } },
      { interested_in: { contains: search, mode: 'insensitive' } },
    ];
  }

  if (language && language !== 'All') {
    where.chat_language = language;
  }

  if (lead_status === 'generated') {
    where.lead_generated = true;
  } else if (lead_status === 'not_generated') {
    where.lead_generated = false;
  }

  if (date_from || date_to) {
    where.created_at = {};
    if (date_from) where.created_at.gte = new Date(date_from);
    if (date_to) {
      const end = new Date(date_to);
      end.setHours(23, 59, 59, 999);
      where.created_at.lte = end;
    }
  }

  return where;
}

async function listChats(req, res, next) {
  try {
    const page = Math.max(1, parseIntSafe(req.query.page, 1));
    const limit = Math.min(100, Math.max(1, parseIntSafe(req.query.limit, 20)));
    const sortBy = req.query.sortBy || 'created_at';
    const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';
    const where = buildChatWhere(req.query);

    const allowedSort = ['created_at', 'name', 'email', 'chat_language', 'lead_generated'];
    const orderField = allowedSort.includes(sortBy) ? sortBy : 'created_at';

    const [total, data] = await Promise.all([
      prisma.chatBot.count({ where }),
      prisma.chatBot.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { [orderField]: sortOrder },
        select: {
          session_id: true,
          name: true,
          email: true,
          chat_language: true,
          interested_in: true,
          lead_generated: true,
          review_rating: true,
          created_at: true,
        },
      }),
    ]);

    const isViewer = req.user?.role === 'viewer';
    const chats = isViewer
      ? data.map((chat) => ({
          ...chat,
          email: chat.email ? maskEmail(chat.email) : chat.email,
        }))
      : data;

    res.json({ data: chats, total, page, limit });
  } catch (error) {
    next(error);
  }
}

async function getStats(req, res, next) {
  try {
    const userId = req.user?.uid;

    // First, get all unique languages
    const uniqueLanguages = await prisma.chatBot.findMany({
      where: { chat_language: { not: null }, user_uid: null },
      select: { chat_language: true },
      distinct: ['chat_language'],
    });

    const languages = uniqueLanguages.map(row => row.chat_language).filter(Boolean);

    // Build dynamic SQL for languages
    const languageSelects = languages.length > 0
      ? languages.map(lang => `COUNT(CASE WHEN chat_language = '${lang}' THEN 1 END)::int as "${lang}"`).join(',\n            ')
      : 'NULL::int as "Unknown"';

    // Build the dynamic query
    const dailyRawQuery = prisma.$queryRawUnsafe(`
      SELECT
        DATE(created_at) as date,
        COUNT(*)::int as total,
        ${languageSelects}
      FROM "ChatBot"
      WHERE created_at >= NOW() - INTERVAL '30 days' AND user_uid IS NULL
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `);

    const [totalChats, languageGroups, dailyRaw, usersByLang, totalDocuments, totalUrls, avgChatTimeRaw, userChatsCount] =
      await Promise.all([
        prisma.chatBot.count({ where: { user_uid: { not: null }, deleted_by_owner: false } }),
        prisma.chatBot.groupBy({
          by: ['chat_language'],
          where: { chat_language: { not: null }, user_uid: null },
          _count: { chat_language: true },
        }),
        dailyRawQuery,
        prisma.chatBot.groupBy({
          by: ['chat_language'],
          where: { chat_language: { not: null }, email: { not: null }, user_uid: null },
          _count: { email: true },
        }),
        prisma.trainChatbot.count({ where: { is_active: true } }),
        prisma.trainChatbotWithUrl.count({ where: { is_active: true } }),
        // Average chat time distribution for last 30 days
        prisma.$queryRaw`
          SELECT
            EXTRACT(HOUR FROM created_at AT TIME ZONE 'UTC')::int as hour,
            COUNT(*)::int as count,
            ROUND(COUNT(*) * 100.0 / (SELECT COUNT(*) FROM "ChatBot" WHERE created_at >= NOW() - INTERVAL '30 days' AND user_uid IS NULL), 2)::float as percentage
          FROM "ChatBot"
          WHERE created_at >= NOW() - INTERVAL '30 days' AND user_uid IS NULL
          GROUP BY EXTRACT(HOUR FROM created_at AT TIME ZONE 'UTC')
          ORDER BY hour ASC
        `,
        // User's active chat count
        userId ? prisma.chatBot.count({ where: { user_uid: userId, deleted_by_owner: false } }) : Promise.resolve(0),
      ]);

    const language_breakdown = {};
    for (const row of languageGroups) {
      language_breakdown[row.chat_language || 'Unknown'] = row._count.chat_language;
    }

    const users_by_language = {};
    for (const row of usersByLang) {
      users_by_language[row.chat_language || 'Unknown'] = row._count.email;
    }

    const daily_stats = dailyRaw.map((row) => {
      const statsObj = {
        date: row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date),
        total: Number(row.total),
        languages: {},
      };

      // Dynamically add languages from the row
      for (const lang of languages) {
        statsObj.languages[lang] = Number(row[lang] || 0);
      }

      return statsObj;
    });

    // Process average chat time distribution
    const avgChatTime = avgChatTimeRaw.map((row) => ({
      hour: Number(row.hour),
      count: Number(row.count),
      percentage: Number(row.percentage),
    }));

    // Find peak hour
    const peakHour = avgChatTime.length > 0
      ? avgChatTime.reduce((max, curr) => (curr.count > max.count ? curr : max)).hour
      : null;


    res.json({
      total_chats: totalChats,
      total_documents: totalDocuments,
      total_urls: totalUrls,
      user_chats_count: userChatsCount,
      language_breakdown,
      users_by_language,
      daily_stats,
      dashboard_cards: {
        avg_chat_time: {
          distribution: avgChatTime,
          peak_hour: peakHour,
          label: 'Average Chat Time',
          period: 'Last 30 days',
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

async function exportSession(req, res, next) {
  try {
    const { sessionId } = req.params;
    const session = await prisma.chatBot.findUnique({
      where: { session_id: sessionId },
      include: {
        chats: { where: { is_visible: true }, orderBy: { timestamp: 'asc' } },
      },
    });

    if (!session || session.user_uid) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const headers = ['session_id', 'response_type', 'message_text', 'timestamp'];
    const rows = session.chats.map((c) => ({
      session_id: session.session_id,
      response_type: c.response_type,
      message_text: c.message_text,
      timestamp: c.timestamp.toISOString(),
    }));

    const csv = rowsToCsv(headers, rows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="chat-${sessionId.slice(0, 8)}.csv"`
    );
    res.send(csv);
  } catch (error) {
    next(error);
  }
}

async function exportAll(req, res, next) {
  try {
    const where = buildChatWhere(req.query);
    const sessions = await prisma.chatBot.findMany({
      where,
      orderBy: { created_at: 'desc' },
    });

    const headers = [
      'session_id',
      'name',
      'email',
      'chat_language',
      'interested_in',
      'lead_generated',
      'created_at',
    ];
    const rows = sessions.map((s) => ({
      session_id: s.session_id,
      name: s.name || '',
      email: s.email || '',
      chat_language: s.chat_language || '',
      interested_in: s.interested_in || '',
      lead_generated: s.lead_generated,
      created_at: s.created_at.toISOString(),
    }));

    const dateStr = new Date().toISOString().slice(0, 10);
    const csv = rowsToCsv(headers, rows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="chatbot-all-sessions-${dateStr}.csv"`
    );
    res.send(csv);
  } catch (error) {
    next(error);
  }
}

async function getSessionMessages(req, res, next) {
  try {
    const { sessionId } = req.params;
    const session = await prisma.chatBot.findUnique({
      where: { session_id: sessionId },
      select: { user_uid: true },
    });
    if (!session || session.user_uid) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const chats = await prisma.chat.findMany({
      where: { session_id: sessionId, is_visible: true },
      orderBy: { timestamp: 'asc' },
      select: {
        id: true,
        response_type: true,
        message_text: true,
        timestamp: true,
        file_name: true,
        file_mime_type: true,
        file_data: true,
      },
    });
    const isViewer = req.user?.role === 'viewer';
    const messages = chats.map(({ file_data, ...chat }) => ({
      ...chat,
      message_text: isViewer ? maskText(chat.message_text) : chat.message_text,
      has_attachment: Boolean(file_data),
    }));

    res.json({ messages });
  } catch (error) {
    next(error);
  }
}

async function getMessageAttachment(req, res, next) {
  try {
    const { sessionId, messageId } = req.params;
    const id = parseIntSafe(messageId, NaN);
    if (!Number.isFinite(id)) {
      return res.status(400).json({ error: 'Invalid message id' });
    }

    const chat = await prisma.chat.findFirst({
      where: {
        id,
        session_id: sessionId,
        is_visible: true,
        file_data: { not: null },
      },
      select: {
        file_name: true,
        file_mime_type: true,
        file_data: true,
      },
    });

    if (!chat) {
      return res.status(404).json({ error: 'Attachment not found' });
    }

    const safeName = (chat.file_name || 'attachment').replace(/[^\w.\-() ]+/g, '_');
    res.setHeader('Content-Type', chat.file_mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.send(Buffer.from(chat.file_data));
  } catch (error) {
    next(error);
  }
}

async function deleteSession(req, res, next) {
  try {
    const { sessionId } = req.params;
    await prisma.chatBot.delete({ where: { session_id: sessionId } });
    res.json({ message: 'Session deleted' });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Session not found' });
    }
    next(error);
  }
}

module.exports = {
  listChats,
  getStats,
  exportSession,
  exportAll,
  getSessionMessages,
  getMessageAttachment,
  deleteSession,
};
