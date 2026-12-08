const prisma = require('../utils/prisma');
const axios = require('axios');
const { log } = require('../utils/logger');

const INGEST_API_URL = process.env.INGEST_API_URL || 'http://localhost:8011';
// Vector-store collection on the SAATHI AI server (AI_COLLECTION_NAME in .env).
// Leave it empty to use the AI server's own default collection.
const AI_COLLECTION_NAME = process.env.AI_COLLECTION_NAME || undefined;

// List all trained URLs
async function listUrls(req, res, next) {
  try {
    const urls = await prisma.trainChatbotWithUrl.findMany({
      orderBy: { trained_date: 'desc' },
    });

    res.json({
      success: true,
      data: urls,
      count: urls.length,
    });
  } catch (error) {
    next(error);
  }
}

// Ingest URLs
async function ingestUrls(req, res, next) {
  try {
    const { urls, pageNames } = req.body;
    const adminApiKey = process.env.SAATHI_ADMIN_API_KEY;

    if (!adminApiKey) {
      log('ERROR: SAATHI_ADMIN_API_KEY not configured');
      return res.status(500).json({ error: 'Server configuration error: API key not set' });
    }

    if (!urls || !Array.isArray(urls) || urls.length === 0) {
      return res.status(400).json({ error: 'URLs array is required' });
    }

    if (urls.length > 20) {
      return res.status(400).json({ error: 'Maximum 20 URLs allowed' });
    }

    // Validate URLs
    const validUrls = urls.filter((url) => {
      try {
        new URL(url);
        return true;
      } catch {
        return false;
      }
    });

    if (validUrls.length === 0) {
      return res.status(400).json({ error: 'No valid URLs provided' });
    }

    // Call ingest API
    let ingestResponse;
    try {
      const timeout = Number(process.env.PYTHON_AI_TIMEOUT_MS) || 300000; // 5 min default
      const timestamp = new Date().toISOString();

      log(`\n========== INGEST URL API REQUEST ==========`);
      log(`Timestamp: ${timestamp}`);
      log(`URL: ${INGEST_API_URL}/api/v1/ingest/url`);
      log(`URLs Count: ${validUrls.length}`);
      validUrls.forEach((url, index) => {
        log(`  [${index + 1}] ${url}`);
      });
      log(`Collection Name: ${AI_COLLECTION_NAME || '(AI server default)'}`);
      log(`Vector Store: pgvector`);
      log(`API Key: ${adminApiKey.substring(0, 10)}...`);
      log(`Timeout: ${timeout}ms`);
      log(`===========================================\n`);

      ingestResponse = await axios.post(
        `${INGEST_API_URL}/api/v1/ingest/url`,
        {
          urls: validUrls,
          ...(AI_COLLECTION_NAME ? { collection_name: AI_COLLECTION_NAME } : {}),
          vector_store_provider: 'pgvector',
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': adminApiKey,
          },
          timeout: timeout,
        }
      );

      log(`\n========== INGEST URL API RESPONSE SUCCESS ==========`);
      log(`Timestamp: ${new Date().toISOString()}`);
      log(`Status Code: 200`);
      log(`Response Data: ${JSON.stringify(ingestResponse.data, null, 2)}`);
      log(`===================================================\n`);
    } catch (ingestError) {
      log(`\n========== INGEST URL API FAILED ==========`);
      log(`Timestamp: ${new Date().toISOString()}`);
      log(`URL: ${INGEST_API_URL}/api/v1/ingest/url`);
      log(`Error: ${ingestError.message}`);
      log(`Status: ${ingestError.response?.status || 'N/A'}`);
      if (ingestError.code === 'ETIMEDOUT') {
        log(`Timeout: Request timed out after ${timeout}ms`);
      }
      log(`Details: ${JSON.stringify(ingestError.response?.data, null, 2) || 'N/A'}`);
      log(`==========================================\n`);
      return res.status(500).json({
        error: 'Failed to ingest URLs',
        details: ingestError.response?.data || ingestError.message,
        code: ingestError.code,
      });
    }

    const ingestDataArray = ingestResponse.data || [];

    // Store in database
    const createdUrls = (await Promise.all(validUrls.map(async (url, i) => {
      const ingestData = ingestDataArray[i];
      const pageName = pageNames?.[i] || new URL(url).hostname;

      if (ingestData?.success) {
        const urlEntry = await prisma.trainChatbotWithUrl.create({
          data: {
            page_name: pageName,
            url,
            ai_response_id: ingestData.document_id,
            is_active: true,
          },
        });
        log(`URL stored in DB: ${urlEntry.id} - ${validUrls[i]}`);
        return urlEntry;
      }
      return null;
    }))).filter(Boolean);

    log(`\n========== INGEST URL DB STORAGE SUCCESS ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Total URLs Stored: ${createdUrls.length}`);
    createdUrls.forEach((url, index) => {
      log(`  [${index + 1}] ${url.page_name} - ${url.url}`);
    });
    log(`===================================================\n`);

    res.status(201).json({
      success: true,
      urls: createdUrls,
      ingestData: ingestDataArray,
    });
  } catch (error) {
    next(error);
  }
}

// Delete a URL from database and LLM API
async function revertUrl(req, res, next) {
  try {
    const { urlId } = req.params;
    const adminApiKey = process.env.SAATHI_ADMIN_API_KEY;

    if (!adminApiKey) {
      log('ERROR: SAATHI_ADMIN_API_KEY not configured');
      return res.status(500).json({ error: 'Server configuration error: API key not set' });
    }

    const urlEntry = await prisma.trainChatbotWithUrl.findUnique({
      where: { id: urlId },
    });

    if (!urlEntry) {
      return res.status(404).json({ error: 'URL not found' });
    }

    log(`\n========== URL DELETE START ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`URL ID: ${urlId}`);
    log(`URL: ${urlEntry.url}`);
    log(`Page Name: ${urlEntry.page_name}`);
    log(`====================================\n`);

    let deleteResponse = null;

    // Delete from LLM API using source_url
    try {
      const deleteUrl = `${INGEST_API_URL}/api/v1/documents/url?source_url=${encodeURIComponent(urlEntry.url)}&${AI_COLLECTION_NAME ? `collection_name=${encodeURIComponent(AI_COLLECTION_NAME)}&` : ''}provider=pgvector`;

      log(`Deleting from LLM API: ${deleteUrl}\n`);

      const response = await axios.delete(deleteUrl, {
        headers: {
          'X-API-Key': adminApiKey,
        },
      });

      deleteResponse = response.data;

      log(`✓ Successfully deleted from LLM API`);
      log(`Response: ${JSON.stringify(deleteResponse, null, 2)}\n`);
    } catch (deleteError) {
      log(`✗ Failed to delete from LLM API: ${deleteError.message}\n`);
      // Continue anyway - still delete from database
    }

    // Delete from database
    log(`Deleting from database...\n`);
    await prisma.trainChatbotWithUrl.delete({
      where: { id: urlId },
    });

    log(`✓ Successfully deleted from database`);
    log(`\n========== URL DELETE COMPLETE ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`======================================\n`);

    res.json({
      success: true,
      message: 'URL deleted from database and LLM',
      url: {
        id: urlEntry.id,
        url: urlEntry.url,
        page_name: urlEntry.page_name,
      },
      deleted_source_url: deleteResponse?.deleted_source_url || urlEntry.url,
      collection: deleteResponse?.collection || AI_COLLECTION_NAME || 'default',
      chunks_removed: deleteResponse?.chunks_removed || null,
    });
  } catch (error) {
    next(error);
  }
}

// Delete all URLs from database and LLM API
async function deleteAllUrls(req, res, next) {
  try {
    const adminApiKey = process.env.SAATHI_ADMIN_API_KEY;
    if (!adminApiKey) {
      log('ERROR: SAATHI_ADMIN_API_KEY not configured');
      return res.status(500).json({ error: 'Server configuration error: API key not set' });
    }

    const INGEST_API_URL = process.env.INGEST_API_URL || 'http://localhost:8011';
    const timestamp = new Date().toISOString();
    log(`\n========== DELETE ALL URLS STARTED ==========`);
    log(`Timestamp: ${timestamp}`);
    log(`===========================================\n`);

    // Get all URLs from API
    let apiUrls = [];

    try {
      log(`Fetching URLs from API...`);
      const urlsResponse = await axios.get(
        `${INGEST_API_URL}/api/v1/documents/urls?${AI_COLLECTION_NAME ? `collection_name=${encodeURIComponent(AI_COLLECTION_NAME)}&` : ''}provider=pgvector`,
        {
          headers: {
            'X-API-Key': adminApiKey,
          },
        }
      );
      apiUrls = urlsResponse.data?.documents || [];
      log(`Found ${apiUrls.length} URLs in API\n`);
    } catch (apiError) {
      log(`WARNING: Failed to fetch URLs from API: ${apiError.message}`);
      log(`Will proceed with database cleanup only\n`);
    }

    // Get all URLs from database
    const dbUrls = await prisma.trainChatbotWithUrl.findMany();

    log(`Found ${dbUrls.length} URLs in database\n`);

    let deletedCount = 0;
    let failedCount = 0;
    const deletedItems = {
      urls: [],
    };

    // Process URLs
    log(`========== Processing URLs ==========\n`);
    for (const apiUrl of apiUrls) {
      try {
        const sourceUrl = apiUrl.source_url;
        const dbUrl = dbUrls.find((u) => u.url === sourceUrl);

        if (dbUrl) {
          log(`Deleting URL from DB: ${dbUrl.page_name} (${sourceUrl})`);
          await prisma.trainChatbotWithUrl.delete({
            where: { id: dbUrl.id },
          });
        }

        log(`Deleting URL from API: ${sourceUrl}`);
        const deleteUrl = `${INGEST_API_URL}/api/v1/documents/url?source_url=${encodeURIComponent(sourceUrl)}&${AI_COLLECTION_NAME ? `collection_name=${encodeURIComponent(AI_COLLECTION_NAME)}&` : ''}provider=pgvector`;
        await axios.delete(deleteUrl, {
          headers: {
            'X-API-Key': adminApiKey,
          },
        });

        deletedCount++;
        deletedItems.urls.push({
          url: sourceUrl,
          from_db: !!dbUrl,
          page_name: dbUrl?.page_name || 'Unknown',
        });
        log(`✓ Deleted successfully\n`);
      } catch (error) {
        failedCount++;
        log(`✗ Failed to delete: ${error.message}\n`);
      }
    }

    // Delete any remaining DB entries not in API
    log(`========== Deleting orphaned DB entries ==========\n`);
    if (dbUrls.length > apiUrls.length) {
      const orphanedUrls = dbUrls.filter(
        (url) => !apiUrls.find((apiUrl) => apiUrl.source_url === url.url)
      );
      if (orphanedUrls.length > 0) {
        for (const url of orphanedUrls) {
          log(`Deleting orphaned URL from DB: ${url.page_name} (${url.url})`);
          await prisma.trainChatbotWithUrl.delete({
            where: { id: url.id },
          });
        }
        log(`Deleted ${orphanedUrls.length} orphaned URLs\n`);
      }
    }

    log(`\n========== DELETE ALL URLS COMPLETED ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Total Deleted: ${deletedCount}`);
    log(`Total Failed: ${failedCount}`);
    log(`=============================================\n`);

    res.json({
      success: true,
      message: 'All URLs deleted',
      summary: {
        urls_deleted: deletedItems.urls.length,
        total_deleted: deletedCount,
        total_failed: failedCount,
      },
      deleted_items: deletedItems,
    });
  } catch (error) {
    log(`\n========== DELETE ALL URLS ERROR ==========`);
    log(`Timestamp: ${new Date().toISOString()}`);
    log(`Error: ${error.message}`);
    log(`=========================================\n`);
    next(error);
  }
}

module.exports = {
  listUrls,
  ingestUrls,
  revertUrl,
  deleteAllUrls,
};
