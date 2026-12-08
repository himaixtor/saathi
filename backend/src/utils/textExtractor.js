const mammoth = require('mammoth');
const pdfParse = require('pdf-parse');
const { log } = require('./logger');

async function extractTextFromFile(fileBuffer, filename) {
  try {
    const ext = filename.split('.').pop().toLowerCase();

    if (ext === 'docx') {
      return await extractFromDocx(fileBuffer);
    } else if (ext === 'pdf') {
      return await extractFromPdf(fileBuffer);
    } else if (ext === 'txt') {
      return fileBuffer.toString('utf-8');
    } else {
      log(`Unsupported file type: ${ext}`);
      return '';
    }
  } catch (error) {
    log(`Error extracting text from ${filename}: ${error.message}`);
    return '';
  }
}

async function extractFromDocx(fileBuffer) {
  const result = await mammoth.extractRawText({ buffer: fileBuffer });
  return result.value;
}

async function extractFromPdf(fileBuffer) {
  const data = await pdfParse(fileBuffer);
  return data.text;
}

module.exports = {
  extractTextFromFile,
};
