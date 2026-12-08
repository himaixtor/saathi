/**
 * Python AI API integration.
 */
const axios = require('axios');
const FormData = require('form-data');
const { log } = require('../utils/logger');
const prisma = require('../utils/prisma');

function getChatApiUrl() {
  const AIURL = process.env.PYTHON_AI_API_URL || 'http://0.0.0.0:8011/api/v1/chat';
  // const AIURL = process.env.PYTHON_AI_API_URL || 'http://localhost:8011/api/v1/chat';
  return AIURL;
}

function getUploadBillApiUrl() {
  if (process.env.PYTHON_AI_UPLOAD_URL) {
    return process.env.PYTHON_AI_UPLOAD_URL;
  }

  const chatUrl = getChatApiUrl().replace(/\/$/, '');
  if (chatUrl.endsWith('/chat')) {
    return `${chatUrl}/upload-bill`;
  }

  return `${chatUrl}/upload-bill`;
}

function getAiTimeoutMs() {
  const configured = Number(process.env.PYTHON_AI_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : 120000;
}

/**
 * Search trained documents for relevant context using keyword matching.
 * @param {string} query - User's message/question
 * @returns {Promise<string>} - Relevant document context
 */
async function getDocumentContext(query) {
  try {
    const documents = await prisma.trainChatbot.findMany({
      where: { is_active: true },
      select: { filename: true, extracted_text: true },
    });

    if (documents.length === 0) {
      return '';
    }

    // Simple keyword matching - find documents containing words from the query
    const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    const relevantDocs = [];

    documents.forEach(doc => {
      if (!doc.extracted_text) return;

      const text = doc.extracted_text.toLowerCase();
      const matchCount = queryWords.filter(word => text.includes(word)).length;

      if (matchCount > 0) {
        relevantDocs.push({
          filename: doc.filename,
          text: doc.extracted_text,
          matchCount,
        });
      }
    });

    if (relevantDocs.length === 0) {
      return '';
    }

    // Sort by relevance and take top 3
    const topDocs = relevantDocs.sort((a, b) => b.matchCount - a.matchCount).slice(0, 3);

    // Combine context
    const context = topDocs
      .map(doc => `[From: ${doc.filename}]\n${doc.text.substring(0, 2000)}`)
      .join('\n\n---\n\n');

    return context;
  } catch (error) {
    log(`Error getting document context: ${error.message}`);
    return '';
  }
}

/**
 * Call the Python AI chat API with text only.
 * @param {string} sessionId
 * @param {string} message - latest user input
 */
async function callAIApi(sessionId, message) {
  // Always return a valid payload so widget flow never breaks.
  const fallback = () => {
    log('Using fallback AI response for session', sessionId);
    return {
      response:
        'I appreciate your question! This is a demo response from SAATHI. For production, connect SAATHI to the in-house AI service. Thank you for using SAATHI!',
    };
  };

  const baseUrl = getChatApiUrl();
  const useMock = process.env.USE_MOCK_AI === 'true';
  const apiKey = process.env.SAATHI_API_KEY;

  try {
    if (useMock) {
      return fallback();
    }

    if (!apiKey) {
      log('ERROR: SAATHI_API_KEY not configured');
      return fallback();
    }

    const timestamp = new Date().toISOString();
    const requestPayload = {
      message: message,
      session_id: sessionId,
    };

    log(`\n========== API CALL REQUEST ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`URL: ${baseUrl}`);
    log(`Session ID: ${sessionId}`);
    log(`Message: ${message.substring(0, 100)}${message.length > 100 ? '...' : ''}`);
    log(`Headers: Content-Type: application/json, X-API-Key: ${apiKey.substring(0, 10)}...`);
    log(`Payload: ${JSON.stringify(requestPayload, null, 2)}`);
    log(`======================================\n`);

    const response = await axios.post(
      baseUrl,
      requestPayload,
      {
        headers: {
          'X-API-Key': apiKey,
          'Content-Type': 'application/json',
        },
        timeout: getAiTimeoutMs(),
      }
    );

    if (response.data && response.data.response) {
      log(`\n========== API RESPONSE SUCCESS ==========`);
      log(`Timestamp: ${new Date().toISOString()}`);
      log(`Session ID: ${sessionId}`);
      log(`Status Code: ${response.status}`);
      log(`Response: ${response.data.response.substring(0, 150)}${response.data.response.length > 150 ? '...' : ''}`);
      log(`Sources: ${response.data.sources ? JSON.stringify(response.data.sources, null, 2) : 'N/A'}`);
      log(`Extracted Leads: ${response.data.extracted_leads ? JSON.stringify(response.data.extracted_leads, null, 2) : 'N/A'}`);
      log(`=========================================\n`);
      return response.data;
    }

    log(`\n========== API RESPONSE ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${sessionId}`);
    log(`Status: Empty response received`);
    log(`=========================================\n`);
    return fallback();
  } catch (error) {
    log(`\n========== API CALL FAILED ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${sessionId}`);
    log(`URL: ${baseUrl}`);
    log(`Error Message: ${error.message}`);
    log(`HTTP Status: ${error.response?.status || 'N/A'}`);
    log(`Error Details: ${error.response?.data ? JSON.stringify(error.response.data, null, 2) : 'N/A'}`);
    log(`API Key Status: ${apiKey ? `Configured (${apiKey.substring(0, 10)}...)` : 'NOT SET'}`);
    log(`=====================================\n`);
    console.error('AI API call failed:', error.message);
    return fallback();
  }
}


/**
 * Call the Python AI upload-bill API with multipart file upload.
 * This is the only AI API path that sends binary file data.
 * POST /api/v1/chat/upload-bill
 *   - session_id (form field)
 *   - file (multipart file)
 * @param {string} sessionId
 * @param {{ buffer: Buffer, originalname: string, mimetype: string }} file
 */
async function callAIApiWithFile(sessionId, file) {
  const fallback = () => {
    log('Using fallback AI response for file upload, session', sessionId);
    return {
      response: 'File received. AI is temporarily unavailable.',
      ask_upload: false,
    };
  };

  const uploadUrl = getUploadBillApiUrl();
  const useMock = process.env.USE_MOCK_AI === 'true';

  try {
    if (useMock) {
      return fallback();
    }

    const timestamp = new Date().toISOString();

    log(`\n========== FILE UPLOAD REQUEST ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`URL: ${uploadUrl}`);
    log(`Session ID: ${sessionId}`);
    log(`File Name: ${file.originalname}`);
    log(`File Size: ${file.buffer.length} bytes`);
    log(`File Type: ${file.mimetype}`);
    log(`==========================================\n`);

    const form = new FormData();
    form.append('session_id', sessionId);
    form.append('file', file.buffer, {
      filename: file.originalname,
      contentType: file.mimetype,
    });

    const response = await axios.post(uploadUrl, form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      timeout: getAiTimeoutMs(),
    });

    if (response.data && response.data.response) {
      log(`\n========== FILE UPLOAD RESPONSE SUCCESS ==========`);
      log(`Timestamp: ${new Date().toISOString()}`);
      log(`Session ID: ${sessionId}`);
      log(`Status Code: ${response.status}`);
      log(`Response: ${response.data.response.substring(0, 150)}${response.data.response.length > 150 ? '...' : ''}`);
      log(`Sources: ${response.data.sources ? JSON.stringify(response.data.sources, null, 2) : 'N/A'}`);
      log(`====================================================\n`);
      return response.data;
    }

    log(`\n========== FILE UPLOAD RESPONSE ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${sessionId}`);
    log(`Status: Empty response received`);
    log(`==================================================\n`);
    return fallback();
  } catch (error) {
    log(`\n========== FILE UPLOAD FAILED ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Session ID: ${sessionId}`);
    log(`URL: ${uploadUrl}`);
    log(`File Name: ${file.originalname}`);
    log(`Error Message: ${error.message}`);
    log(`HTTP Status: ${error.response?.status || 'N/A'}`);
    log(`Error Details: ${error.response?.data ? JSON.stringify(error.response.data, null, 2) : 'N/A'}`);
    log(`=========================================\n`);
    console.error('AI file upload API call failed:', error.message);
    return fallback();
  }
}

module.exports = { callAIApi, callAIApiWithFile, getDocumentContext };
