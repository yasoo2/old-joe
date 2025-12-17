import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4001;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public-site')));

// Serve uploads
app.use('/uploads', express.static(path.join(__dirname, 'public-site', 'uploads')));

// Import ImageMaster
import { processMessage, init as initImageMaster } from './backend/src/services/ai/joe-imagemaster.service.mjs';

// Initialize ImageMaster
await initImageMaster({ 
  memoryManager: { 
    getRecentInteractions: () => [],
    saveInteraction: () => {},
    getContext: () => ''
  },
  toolManager: {
    getTool: (name) => {
      if (name === 'mediaGeneration') {
        return {
          execute: async (params) => {
            // Simple image generation using Pollinations API
            const { prompt, style } = params;
            const fullPrompt = style ? `${prompt} ${style}` : prompt;
            const encodedPrompt = encodeURIComponent(fullPrompt);
            const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}`;
            
            // For now, return the URL directly
            return {
              success: true,
              publicUrl: imageUrl,
              absoluteUrl: imageUrl
            };
          }
        };
      }
      return null;
    }
  }
});

// Routes
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

app.post('/api/v1/joe-chat-advanced', async (req, res) => {
  try {
    const { message, sessionId, lang, provider, model } = req.body || {};
    const userId = 'test_user';
    const sess = sessionId || `sess_${Date.now()}`;
    
    if (!message) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }

    // Check if this is an image generation request
    const isImageRequest = /صمم|ارسم|انشئ|create|design|draw/i.test(message);
    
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
      const backendBase = process.env.BACKEND_API_BASE || 'http://localhost:4000';
      try {
        const r = await fetch(`${backendBase}/api/v1/joe/execute`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': req.headers.authorization || ''
          },
          body: JSON.stringify({ instruction: message, provider, model, lang })
        });
        if (r.ok) {
          const d = await r.json();
          return res.json(d);
        }
      } catch {}
      const text = String(message || '').trim();
      let responseText = 'اكتب طلبًا واضحًا وسأباشر التنفيذ خطوة بخطوة، مع عرض النتائج والأدوات المستخدمة.';
      if (/^(مرحبا|مرحبًا|اهلا|أهلا|هاي|سلام)/i.test(text)) {
        responseText = 'أهلاً بك! أنا Joe، مساعد تطوير ينجز مهامك فعليًا: تخطيط، توليد كود، كتابة الملفات، ربط GitHub، ونشر. اكتب طلبك وسأبدأ التنفيذ.';
      } else if (/من\\s*انت|من\\s*أنت|من\\s*انت\\?|من\\s*أنت\\?|ما\\s*هذا|ما\\s*هو\\s*هذا\\s*النظام|ما\\s*وظيفة\\s*هذا\\s*النظام/i.test(text)) {
        responseText = 'أنا Joe نظام تطوير مؤتمت. أنفذ أوامر مثل بناء موقع، إنشاء صفحات، تكاملات، اختبارات ونشر، مع تتبّع مراحل التنفيذ وتحديثات فورية.';
      }
      res.json({ success: true, response: responseText, toolsUsed: [], sessionId: sess });
    }
  } catch (error) {
    console.error('Error processing message:', error);
    res.status(500).json({
      success: false,
      error: 'IMAGEMASTER_ROUTER_ERROR',
      message: error?.message || String(error)
    });
  }
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Simple JOE Server running on http://localhost:${PORT}`);
  console.log(`📡 ImageMaster endpoint: POST /api/v1/joe-chat-advanced`);
});
