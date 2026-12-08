const prisma = require('../utils/prisma');
const { log } = require('../utils/logger');
const { extractTextFromFile } = require('../utils/textExtractor');
const axios = require('axios');
const FormData = require('form-data');

const INGEST_API_URL = process.env.INGEST_API_URL || 'http://localhost:8011';
// Vector-store collection on the SAATHI AI server (AI_COLLECTION_NAME in .env).
// Leave it empty to use the AI server's own default collection.
const AI_COLLECTION_NAME = process.env.AI_COLLECTION_NAME || undefined;

// List all trained documents
async function listDocuments(req, res, next) {
  try {
    const documents = await prisma.trainChatbot.findMany({
      orderBy: { trained_date: 'desc' },
      select: {
        id: true,
        filename: true,
        ai_response_id: true,
        trained_date: true,
        is_active: true,
        created_at: true,
        updated_at: true,
      },
    });

    res.json({
      success: true,
      data: documents,
      count: documents.length,
    });
  } catch (error) {
    next(error);
  }
}

// Upload and ingest a new document
async function uploadDocument(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file provided' });
    }

    const { file } = req;
    const maxSize = 50 * 1024 * 1024; // 50MB
    const timestamp = new Date().toISOString();

    if (file.size > maxSize) {
      return res.status(400).json({ error: 'File size exceeds 50MB limit' });
    }

    log(`\n========== DOCUMENT UPLOAD REQUEST ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`File Name: ${file.originalname}`);
    log(`File Size: ${file.size} bytes`);
    log(`File Type: ${file.mimetype}`);
    log(`===========================================\n`);

    // Extract text from file locally
    log(`Extracting text from ${file.originalname}...`);
    const extractedText = await extractTextFromFile(file.buffer, file.originalname);

    if (!extractedText || extractedText.trim().length === 0) {
      return res.status(400).json({ error: 'Failed to extract text from file or file is empty' });
    }

    // Call Python AI Ingest API
    const adminApiKey = process.env.SAATHI_ADMIN_API_KEY;
    if (!adminApiKey) {
      log('ERROR: SAATHI_ADMIN_API_KEY not configured');
      return res.status(500).json({ error: 'Server configuration error: API key not set' });
    }

    let ingestResponse;
    try {
      const timeout = Number(process.env.PYTHON_AI_TIMEOUT_MS) || 300000;

      log(`\n========== INGEST API CALL REQUEST ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`URL: ${INGEST_API_URL}/api/v1/rag/documents`);
      log(`File Name: ${file.originalname}`);
      log(`File Size: ${file.size} bytes`);
      log(`API Key: ${adminApiKey.substring(0, 10)}...`);
      log(`Timeout: ${timeout}ms`);
      log(`===========================================\n`);

      const form = new FormData();
      // SAATHI AI: documents for the knowledge base go to POST /api/v1/rag/documents
      // (one file per request). POST /api/v1/ingest is FIR intake and is not used here.
      form.append('file', file.buffer, {
        filename: file.originalname,
        contentType: file.mimetype,
      });
      form.append('config', JSON.stringify({
        parser: 'docling',
        vector_store: {
          provider: 'pgvector',
          ...(AI_COLLECTION_NAME ? { collection_name: AI_COLLECTION_NAME } : {}),
        },
        chunking: { chunk_size: 512, chunk_overlap: 50 },
      }));

      ingestResponse = await axios.post(
        `${INGEST_API_URL}/api/v1/rag/documents`,
        form,
        {
          headers: {
            ...form.getHeaders(),
            'X-API-Key': adminApiKey,
          },
          timeout: timeout,
        }
      );

      log(`\n========== INGEST API RESPONSE SUCCESS ==========`);
      log(`Timestamp: ${new Date().toISOString()}`);
      log(`Status Code: 200`);
      log(`Response Data: ${JSON.stringify(ingestResponse.data, null, 2)}`);
      log(`================================================\n`);
    } catch (ingestError) {
      log(`\n========== INGEST API CALL FAILED ==========`);
      log(`Timestamp: ${new Date().toISOString()}`);
      log(`URL: ${INGEST_API_URL}/api/v1/rag/documents`);
      log(`Error: ${ingestError.message}`);
      log(`Status: ${ingestError.response?.status || 'N/A'}`);
      log(`Details: ${JSON.stringify(ingestError.response?.data, null, 2) || 'N/A'}`);
      log(`==========================================\n`);
      return res.status(500).json({
        error: 'Failed to ingest document',
        details: ingestError.response?.data || ingestError.message,
      });
    }

    const ingestDataArray = ingestResponse.data || [];
    const ingestData = Array.isArray(ingestDataArray) ? ingestDataArray[0] : ingestDataArray;

    // Store in database
    const document = await prisma.trainChatbot.create({
      data: {
        filename: file.originalname,
        file_data: file.buffer,
        extracted_text: extractedText,
        is_active: true,
        ai_response_id: ingestData?.document_id || null,
      },
    });

    log(`Document stored in DB: ${document.id} - ${file.originalname}`);

    res.status(201).json({
      success: true,
      document: {
        id: document.id,
        filename: document.filename,
        trained_date: document.trained_date,
        is_active: document.is_active,
        text_length: extractedText.length,
        ai_response_id: ingestData?.document_id,
      },
      ingestData: ingestData,
    });
  } catch (error) {
    log(`\n========== DOCUMENT UPLOAD ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Error: ${error.message}`);
    log(`========================================\n`);
    next(error);
  }
}

// Delete a document from database and LLM API
async function revertDocument(req, res, next) {
  try {
    const { documentId } = req.params;

    const document = await prisma.trainChatbot.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    let deleteResponse = null;
    const adminApiKey = process.env.SAATHI_ADMIN_API_KEY;

    log(`\n========== DOCUMENT DELETE START ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Document ID: ${documentId}`);
    log(`Filename: ${document.filename}`);
    log(`==========================================\n`);

    // Delete from LLM API if document has an ai_response_id
    if (document.ai_response_id) {
      try {
        if (!adminApiKey) {
          log('WARNING: SAATHI_ADMIN_API_KEY not configured for vector store deletion');
        } else {
          const deleteUrl = `${INGEST_API_URL}/api/v1/documents/${document.ai_response_id}?${AI_COLLECTION_NAME ? `collection_name=${encodeURIComponent(AI_COLLECTION_NAME)}&` : ''}provider=pgvector`;

          log(`Deleting from LLM API: ${deleteUrl}\n`);

          const response = await axios.delete(deleteUrl, {
            headers: {
              'X-API-Key': adminApiKey,
            },
          });

          deleteResponse = response.data;

          log(`✓ Successfully deleted from LLM API`);
          log(`Response: ${JSON.stringify(deleteResponse, null, 2)}\n`);
        }
      } catch (deleteError) {
        log(`✗ Failed to delete from LLM API: ${deleteError.message}\n`);
        // Continue anyway - still delete from database
      }
    }

    // Delete from database
    log(`Deleting from database...\n`);
    await prisma.trainChatbot.delete({
      where: { id: documentId },
    });

    log(`✓ Successfully deleted from database`);
    log(`\n========== DOCUMENT DELETE COMPLETE ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`=============================================\n`);

    res.json({
      success: true,
      message: 'Document deleted from database and LLM',
      document: {
        id: document.id,
        filename: document.filename,
      },
      deleted_document_id: deleteResponse?.deleted_document_id || document.ai_response_id,
      collection: deleteResponse?.collection || AI_COLLECTION_NAME || 'default',
      chunks_removed: deleteResponse?.chunks_removed || null,
    });
  } catch (error) {
    next(error);
  }
}

// Get document file for viewing
async function getDocument(req, res, next) {
  try {
    const { documentId } = req.params;

    const document = await prisma.trainChatbot.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Determine mime type from filename
    const ext = document.filename.split('.').pop().toLowerCase();
    const mimeTypes = {
      pdf: 'application/pdf',
      txt: 'text/plain',
      md: 'text/markdown',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      csv: 'text/csv',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      json: 'application/json',
      html: 'text/html',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };

    const mimeType = mimeTypes[ext] || 'application/octet-stream';

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${document.filename}"`);
    res.send(document.file_data);
  } catch (error) {
    next(error);
  }
}

// Delete all documents (only documents, not URLs) from database and LLM
async function deleteAllDocuments(req, res, next) {
  try {
    const adminApiKey = process.env.SAATHI_ADMIN_API_KEY;
    if (!adminApiKey) {
      log('ERROR: SAATHI_ADMIN_API_KEY not configured');
      return res.status(500).json({ error: 'Server configuration error: API key not set' });
    }

    const timestamp = new Date().toISOString();
    log(`\n========== DELETE ALL DOCUMENTS STARTED ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`=================================================\n`);

    // Get all documents from API
    let apiDocuments = [];

    try {
      log(`Fetching documents from API...`);
      const docsResponse = await axios.get(
        `${INGEST_API_URL}/api/v1/documents?${AI_COLLECTION_NAME ? `collection_name=${encodeURIComponent(AI_COLLECTION_NAME)}&` : ''}provider=pgvector`,
        {
          headers: {
            'X-API-Key': adminApiKey,
          },
        }
      );
      apiDocuments = docsResponse.data?.documents || [];
      log(`Found ${apiDocuments.length} documents in API\n`);
    } catch (apiError) {
      log(`WARNING: Failed to fetch documents from API: ${apiError.message}`);
      log(`Will proceed with database cleanup only\n`);
    }

    // Get all documents from database
    const dbDocuments = await prisma.trainChatbot.findMany();

    log(`Found ${dbDocuments.length} documents in database\n`);

    let deletedCount = 0;
    let failedCount = 0;
    const deletedItems = {
      documents: [],
    };

    // Process documents only
    log(`========== Processing Documents ==========\n`);
    for (const apiDoc of apiDocuments) {
      try {
        const documentId = apiDoc.document_id;
        const dbDoc = dbDocuments.find((d) => d.ai_response_id === documentId);

        if (dbDoc) {
          log(`Deleting document from DB: ${dbDoc.filename} (ID: ${dbDoc.id})`);
          await prisma.trainChatbot.delete({
            where: { id: dbDoc.id },
          });
        }

        log(`Deleting document from API: ${documentId}`);
        const deleteUrl = `${INGEST_API_URL}/api/v1/documents/${documentId}?${AI_COLLECTION_NAME ? `collection_name=${encodeURIComponent(AI_COLLECTION_NAME)}&` : ''}provider=pgvector`;
        await axios.delete(deleteUrl, {
          headers: {
            'X-API-Key': adminApiKey,
          },
        });

        deletedCount++;
        deletedItems.documents.push({
          id: documentId,
          from_db: !!dbDoc,
          filename: dbDoc?.filename || 'Unknown',
        });
        log(`✓ Deleted successfully\n`);
      } catch (error) {
        failedCount++;
        log(`✗ Failed to delete: ${error.message}\n`);
      }
    }

    // Delete any remaining DB entries not in API
    log(`========== Deleting orphaned DB entries ==========\n`);
    if (dbDocuments.length > apiDocuments.length) {
      const orphanedDocs = dbDocuments.filter(
        (doc) => !apiDocuments.find((apiDoc) => apiDoc.document_id === doc.ai_response_id)
      );
      if (orphanedDocs.length > 0) {
        for (const doc of orphanedDocs) {
          log(`Deleting orphaned document from DB: ${doc.filename} (ID: ${doc.id})`);
          await prisma.trainChatbot.delete({
            where: { id: doc.id },
          });
        }
        log(`Deleted ${orphanedDocs.length} orphaned documents\n`);
      }
    }

    log(`\n========== DELETE ALL DOCUMENTS COMPLETED ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Total Deleted: ${deletedCount}`);
    log(`Total Failed: ${failedCount}`);
    log(`====================================================\n`);

    res.json({
      success: true,
      message: 'All documents deleted',
      summary: {
        documents_deleted: deletedItems.documents.length,
        total_deleted: deletedCount,
        total_failed: failedCount,
      },
      deleted_items: deletedItems,
    });
  } catch (error) {
    log(`\n========== DELETE ALL DOCUMENTS ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Error: ${error.message}`);
    log(`==============================================\n`);
    next(error);
  }
}

module.exports = {
  listDocuments,
  uploadDocument,
  revertDocument,
  getDocument,
  deleteAllDocuments,
};
