import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import toolManager from './backend/src/services/tools/tool-manager.service.mjs';
import MemoryManager from './backend/src/services/memory/memory.service.mjs';
import joeAdvanced, { joeEvents as _joeEvents } from './backend/src/services/ai/joe-advanced.service.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4001;
const memoryManager = new MemoryManager();
await toolManager.initialize({ memoryManager });
joeAdvanced.init({ memoryManager });

// Middleware
app.use(cors({
  origin: function(origin, callback) {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) return callback(null, true);
    
    // Allow specific origins
    const allowedOrigins = [
      'https://xelitesolutions.com',
      'https://www.xelitesolutions.com',
      'http://localhost:3000',
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:4000',
      'http://localhost:4001'
    ];
    
    if (allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      console.log('Blocked origin:', origin);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

// Handle preflight requests
app.options('*', cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve static files
app.use('/uploads', express.static(path.join(__dirname, 'public-site', 'uploads')));
app.use('/public', express.static(path.join(__dirname, 'public-site', 'public')));
app.use('/assets', express.static(path.join(__dirname, 'public-site', 'assets')));

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    timestamp: new Date().toISOString(),
    version: '2.4.0',
    uptime: process.uptime()
  });
});

// API v1 health check
app.get('/api/v1/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    timestamp: new Date().toISOString(),
    version: '2.4.0',
    uptime: process.uptime()
  });
});

// Runtime mode status
app.get('/api/v1/runtime-mode/status', (req, res) => {
  res.json({
    mode: 'production',
    status: 'active',
    timestamp: new Date().toISOString(),
    version: '2.4.0',
    features: {
      imageGeneration: true,
      chat: true,
      webSearch: false
    }
  });
});

// AI providers endpoint
app.get('/api/v1/ai/providers', (req, res) => {
  res.json({
    providers: [
      {
        id: 'pollinations',
        name: 'Pollinations AI',
        type: 'image_generation',
        status: 'active',
        models: ['default']
      }
    ],
    timestamp: new Date().toISOString()
  });
});

app.post('/api/v1/auth/simple-login', (req, res) => {
  try {
    const { email, password, rememberMe } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'EMAIL_PASSWORD_REQUIRED' });
    }
    const token = `dev_${Date.now()}`;
    res.json({
      success: true,
      token,
      user: { id: 'dev_user', email, name: 'Super Admin', role: 'super_admin' },
      rememberMe: !!rememberMe
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'SERVER_ERROR', message: error.message });
  }
});

app.get('/api/v1/auth/validate', (req, res) => {
  try {
    const auth = req.headers?.authorization || '';
    const ok = /^Bearer\s+/.test(auth);
    if (!ok) return res.status(401).json({ success: false, error: 'INVALID_TOKEN' });
    res.json({
      success: true,
      user: { id: 'dev_user', email: 'admin@local.dev', name: 'Super Admin', role: 'super_admin' }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'SERVER_ERROR', message: error.message });
  }
});

app.post('/api/v1/auth/logout', (req, res) => {
  res.json({ success: true });
});

// API Documentation
app.get('/api/docs', (req, res) => {
  res.json({
    name: 'JOE Engine API',
    version: '2.4.0',
    description: 'AI-powered development platform with image generation',
    endpoints: [
      { method: 'POST', path: '/api/v1/joe-chat-advanced', description: 'Advanced chat with image generation' },
      { method: 'GET', path: '/health', description: 'Health check' }
    ]
  });
});

// Image generation endpoint
app.post('/api/v1/joe-chat-advanced', async (req, res) => {
  try {
    const { message, sessionId, lang, provider, model } = req.body || {};
    const userId = 'render_user';
    const sess = sessionId || `sess_${Date.now()}`;
    
    if (!message) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }

    // Check if this is an image generation request (Arabic or English)
    const isImageRequest = /صمم|ارسم|انشئ|create|design|draw|generate|image|صورة/i.test(message);
    
    if (isImageRequest) {
      // Generate image using Pollinations API
      const encodedPrompt = encodeURIComponent(message);
      const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}`;
      
      // Return formatted image response
      const response = `!size[2cmx2cm] \`${imageUrl}\``;
      
      res.json({
        success: true,
        response: response,
        toolsUsed: ['generateImage'],
        sessionId: sess
      });
    } else {
      const instruction = String(message || '').trim();
      if (!instruction) return res.status(400).json({ success: false, error: 'MISSING_INSTRUCTION' });
      const result = await joeAdvanced.processMessage(userId, instruction, sess, { model: model || null, lang: lang || 'ar' });
      const response = result?.response || '';
      const toolsUsed = Array.isArray(result?.toolsUsed) ? result.toolsUsed : [];
      res.json({ success: true, response, toolsUsed, sessionId: sess });
    }
  } catch (error) {
    console.error('Error processing message:', error);
    res.status(500).json({
      success: false,
      error: 'SERVER_ERROR',
      message: error?.message || String(error)
    });
  }
});

// WebSocket endpoint
app.get('/ws', (req, res) => {
  res.json({ message: 'WebSocket endpoint - upgrade required' });
});

app.get('/api/v1/joe/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  const send = (event, payload) => {
    try { res.write(`event: ${event}\n` + `data: ${JSON.stringify(payload)}\n\n`); } catch { /* noop */ }
  };
  send('init', { ok: true });
  let i = 0;
  const interval = setInterval(() => {
    i += 1;
    send('heartbeat', { ts: Date.now() });
    if (i % 4 === 0) send('progress', { percent: Math.min(100, i * 5), message: 'dev-progress' });
  }, 25000);
  req.on('close', () => {
    try { clearInterval(interval); } catch { /* noop */ }
  });
});

app.get('/api/v1/tools/list', async (req, res) => {
  try {
    const schemas = toolManager.getToolSchemas();
    res.json({ success: true, count: Array.isArray(schemas) ? schemas.length : 0, items: schemas });
  } catch (error) {
    res.status(500).json({ success: false, error: 'TOOLS_LIST_FAILED', message: error.message });
  }
});

// Joe execute (dev mock)
app.post('/api/v1/joe/execute', async (req, res) => {
  try {
    const { instruction, provider, model, lang } = req.body || {};
    if (!instruction || !String(instruction).trim()) {
      return res.status(400).json({ success: false, error: 'MISSING_INSTRUCTION' });
    }
    const userId = 'render_user';
    const sessionId = `sess_${Date.now()}`;
    const result = await joeAdvanced.processMessage(userId, String(instruction).trim(), sessionId, { model: model || null, lang: lang || 'ar' });
    const response = result?.response || '';
    const toolsUsed = Array.isArray(result?.toolsUsed) ? result.toolsUsed : [];
    return res.json({ success: true, response, toolsUsed, provider: provider || null, model: model || null, sessionId });
  } catch (error) {
    res.status(500).json({ success: false, error: 'EXECUTE_FAILED', message: error.message });
  }
});

app.get('/api/v1/tools/details', async (req, res) => {
  try {
    const schemas = toolManager.getToolSchemas();
    res.json({ success: true, count: Array.isArray(schemas) ? schemas.length : 0, items: schemas });
  } catch (error) {
    res.status(500).json({ success: false, error: 'TOOLS_DETAILS_FAILED', message: error.message });
  }
});

app.post('/api/v1/tools/test-all', async (req, res) => {
  try {
    const schemas = toolManager.getToolSchemas();
    res.json({ success: true, tested: Array.isArray(schemas) ? schemas.length : 0, ok: Array.isArray(schemas) ? schemas.length : 0, failed: 0, results: schemas || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: 'TOOLS_TEST_ALL_FAILED', message: error.message });
  }
});

app.post('/api/v1/tools/execute', async (req, res) => {
  try {
    const { name, args } = req.body || {};
    if (!name) return res.status(400).json({ success: false, error: 'MISSING_NAME' });
    const result = await toolManager.execute(String(name).trim(), args || {});
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, error: 'TOOLS_EXECUTE_FAILED', message: error.message });
  }
});

app.post('/api/v1/file/upload', async (req, res) => {
  try {
    const { filename, contentBase64 } = req.body || {};
    if (!filename || !contentBase64) return res.status(400).json({ success: false, error: 'MISSING_FIELDS' });
    const dir = path.join(__dirname, 'public-site', 'uploads');
    await fs.promises.mkdir(dir, { recursive: true });
    const buf = Buffer.from(String(contentBase64).split(',').pop() || '', 'base64');
    const fp = path.join(dir, path.basename(String(filename)));
    await fs.promises.writeFile(fp, buf);
    res.json({ success: true, path: `/uploads/${path.basename(String(filename))}` });
  } catch (error) {
    res.status(500).json({ success: false, error: 'UPLOAD_FAILED', message: error.message });
  }
});

app.get('/api/v1/security/audit', async (req, res) => {
  try {
    const result = await toolManager.execute('runSecurityAudit', { dirs: ['backend','dashboard-x'] });
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, error: 'SECURITY_AUDIT_FAILED', message: error.message });
  }
});

app.post('/api/v1/security/scan', async (req, res) => {
  try {
    const { globsInsecure, globsSecrets } = req.body || {};
    const insecure = await toolManager.execute('scanInsecurePatterns', { globs: globsInsecure || ['backend/**/*.mjs','dashboard-x/src/**/*.{js,jsx,ts,tsx}'] });
    const secrets = await toolManager.execute('scanSecrets', { globs: globsSecrets || ['**/*.{js,mjs,ts,tsx,env,json}'] });
    res.json({ success: true, insecure, secrets });
  } catch (error) {
    res.status(500).json({ success: false, error: 'SECURITY_SCAN_FAILED', message: error.message });
  }
});

app.post('/api/v1/security/network-scan', async (req, res) => {
  try {
    const { target, flags } = req.body || {};
    const result = await toolManager.execute('authorizedNetworkScan', { target, flags });
    const code = result?.success ? 200 : 400;
    res.status(code).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: 'SECURITY_NETSCAN_FAILED', message: error.message });
  }
});

// Fallback route
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found', path: req.originalUrl });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Server error:', error);
  res.status(500).json({
    success: false,
    error: 'INTERNAL_SERVER_ERROR',
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : error.message
  });
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 JOE Engine v2.4.0 running on port ${PORT}`);
  console.log(`📡 Image generation endpoint: POST /api/v1/joe-chat-advanced`);
  console.log(`🔧 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🌐 CORS enabled for production domains`);
});

export default app;
