/**
 * SAATHI Backend API (Gujarat Police) — Express entry point.
 */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const errorHandler = require('./middleware/errorHandler');
const { log } = require('./utils/logger');

// =========================================
// Environment Validation - Must run first!
// =========================================
const validateEnvironment = () => {
  const requiredVars = [
    'DATABASE_URL',
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'PORT'
  ];

  const missingVars = requiredVars.filter(v => !process.env[v]);
  
  if (missingVars.length > 0) {
    console.error('\n❌ FATAL: Missing required environment variables:');
    missingVars.forEach(v => console.error(`   - ${v}`));
    console.error('\nPlease check your .env file and ensure all required variables are set.\n');
    process.exit(1);
  }

  // Validate secret strength (minimum 32 chars)
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    console.warn('\n⚠️  WARNING: JWT_SECRET is less than 32 characters. Recommend using a stronger secret.\n');
  }

  log('✓ All required environment variables are present');
};

validateEnvironment();

const authRoutes = require('./routes/authRoutes');
const sessionRoutes = require('./routes/sessionRoutes');
const chatRoutes = require('./routes/chatRoutes');
const adminRoutes = require('./routes/adminRoutes');
const adminChatRoutes = require('./routes/adminChatRoutes');
const roleRoutes = require('./routes/roleRoutes');
const userRoutes = require('./routes/userRoutes');
const schedulerRoutes = require('./routes/schedulerRoutes');
const trainChatbotRoutes = require('./routes/trainChatbotRoutes');
const trainChatbotUrlRoutes = require('./routes/trainChatbotUrlRoutes');
const firRoutes = require('./routes/firRoutes');
const licenseRoutes = require('./routes/licenseRoutes');
const { startSchedulerRunner } = require('./services/schedulerRunner');
const LicenseService = require('./services/licenseService');
const { licenseValidator } = require('./middleware/licenseValidator');


const app = express();
const PORT = process.env.PORT || 5000;
const corsOrigins = (
  process.env.CORS_ORIGIN ||
  'http://localhost:3000,http://localhost:5173,http://localhost:8090,http://127.0.0.1:3000,http://127.0.0.1:5173,http://127.0.0.1:8090,http://0.0.0.0:3000,http://0.0.0.0:5173,http://0.0.0.0:8090'
)
  .split(',')
  .map((o) => o.trim());

function isPrivateLanHost(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.startsWith('10.') ||
    hostname.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname)
  );
}

function isAllowedDevOrigin(origin) {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }

  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && isPrivateLanHost(url.hostname);
  } catch {
    return false;
  }
}

app.use(
  helmet({
    contentSecurityPolicy: process.env.NODE_ENV === 'production',
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

const corsOptionsDelegate = (req, callback) => {
  const origin = req.header('Origin');
  let corsOptions = {
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'content-type', 'Authorization'],
    preflightContinue: false, // Handle CORS preflight in this middleware and end response
    optionsSuccessStatus: 204,
  };

  // 1. If no Origin (server-to-server, curl, Postman)
  if (!origin) {
    corsOptions.origin = true;
    corsOptions.credentials = true;
  }
  // 2. If 'null' Origin (local file:// testing in widget-test/index.html)
  // Browsers reject Access-Control-Allow-Origin: null (or *) if Access-Control-Allow-Credentials is true.
  // Hence, credentials MUST be set to false and origin set to '*' to pass browser policies.
  else if (origin === 'null') {
    corsOptions.origin = '*';
    corsOptions.credentials = false;
  }
  // 3. If dynamic localhost/LAN development origins (admin panel or widgets)
  else if (isAllowedDevOrigin(origin)) {
    corsOptions.origin = origin;
    corsOptions.credentials = true;
  }
  // 4. If explicit production domains configured in .env
  else {
    const allowed = corsOrigins.includes(origin);
    corsOptions.origin = allowed ? origin : false;
    corsOptions.credentials = allowed;
  }

  callback(null, corsOptions);
};

app.use(cors(corsOptionsDelegate));


app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Initialize license system
LicenseService.initializeLicenseDir();

// License validator middleware - runs on all requests
app.use(licenseValidator);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/license', licenseRoutes);
app.use('/api/session', sessionRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin/chat', adminChatRoutes);
app.use('/api/scheduler', schedulerRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/users', userRoutes);
app.use('/api/train-chatbot', trainChatbotRoutes);
app.use('/api/train-chatbot-url', trainChatbotUrlRoutes);
app.use('/api/fir', firRoutes);


app.use(errorHandler);

// =========================================
// Global Error Handlers
// =========================================

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('\n❌ UNHANDLED PROMISE REJECTION:');
  console.error('Promise:', promise);
  console.error('Reason:', reason);
  process.exit(1);
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('\n❌ UNCAUGHT EXCEPTION:');
  console.error(error);
  process.exit(1);
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
  log('⚠️ SIGTERM signal received: closing HTTP server');
  server.close(() => {
    log('✓ HTTP server closed');
    process.exit(0);
  });
  
  // Force shutdown after 10 seconds
  setTimeout(() => {
    console.error('❌ Could not close connections in time, shutting down');
    process.exit(1);
  }, 10000);
});

process.on('SIGINT', () => {
  log('⚠️ SIGINT signal received: closing HTTP server');
  server.close(() => {
    log('✓ HTTP server closed');
    process.exit(0);
  });
});

// =========================================
// Server Startup with Error Handling
// =========================================

const server = app.listen(PORT, async () => {
  log(`✓ Server started successfully`);
  log(`✓ Running on port ${PORT}`);
  log(`✓ Environment: ${process.env.NODE_ENV || 'development'}`);

  try {
    // Validate license on startup
    log('[License] Validating license on startup...');
    const licenseValidation = await LicenseService.validateLicenseStartup();
    if (licenseValidation.valid) {
      log(`[License] ✓ License is valid and active`);
    } else {
      log(`[License] ⚠ License status: ${licenseValidation.reason}`);
      if (licenseValidation.requiresActivation) {
        log('[License] → Entering License Activation Mode');
      }
    }

    // Start scheduler after server boot
    startSchedulerRunner();
  } catch (error) {
    console.error('❌ Error during startup initialization:', error);
    process.exit(1);
  }
}).on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ FATAL: Port ${PORT} is already in use`);
    console.error(`   Check if another service is running on port ${PORT}\n`);
  } else if (err.code === 'EACCES') {
    console.error(`\n❌ FATAL: Permission denied to use port ${PORT}`);
    console.error(`   Try using a port above 1024 or run with elevated privileges\n`);
  } else {
    console.error('\n❌ Server error:', err);
  }
  process.exit(1);
});

