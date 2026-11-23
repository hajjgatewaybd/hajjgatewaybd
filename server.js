import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

// In-memory store for pre-registration inquiries
const enquiries = [];

// Middleware
app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: true, limit: '64kb' }));

// CORS & Security Headers
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// API Routes
app.post(['/api/enquiry', '/enquiry'], (req, res) => {
  const {
    name,
    phone,
    email,
    hajjYear,
    packageInterest,
    numPilgrims,
    heardAbout,
    referrerName,
    message,
    turnstileToken
  } = req.body || {};

  // Server-side validation
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({
      success: false,
      error: 'Please provide a valid name (at least 2 characters)'
    });
  }

  if (!phone || typeof phone !== 'string') {
    return res.status(400).json({
      success: false,
      error: 'A valid phone number is required'
    });
  }

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({
      success: false,
      error: 'A valid email address is required'
    });
  }

  const enquiryId =
    'HG-' +
    new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14) +
    '-' +
    Math.random().toString(36).substring(2, 8).toUpperCase();

  const newEnquiry = {
    enquiryId,
    name: name.trim().slice(0, 100),
    phone: phone.trim().slice(0, 25),
    email: email.trim().slice(0, 100),
    hajjYear: hajjYear || '2027',
    packageInterest: packageInterest || 'Undecided / Custom Request',
    numPilgrims: parseInt(numPilgrims, 10) || 1,
    heardAbout: (heardAbout || '').trim().slice(0, 50),
    referrerName: (referrerName || '').trim().slice(0, 100),
    message: (message || '').trim().slice(0, 2000),
    turnstileToken: turnstileToken || '',
    submittedAt: new Date().toISOString()
  };

  enquiries.push(newEnquiry);
  console.log(`[Hajj Gateway] Received inquiry ${enquiryId} for ${newEnquiry.name} (Year: ${newEnquiry.hajjYear})`);

  return res.status(200).json({
    success: true,
    enquiryId,
    message: 'Enquiry submitted successfully'
  });
});

app.get('/api/enquiries', (req, res) => {
  return res.json({
    success: true,
    total: enquiries.length,
    enquiries
  });
});

app.get('/api/health', (req, res) => {
  return res.json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// Explicit Clean URL routing for HTML pages
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/about', (req, res) => {
  res.sendFile(path.join(__dirname, 'about.html'));
});

app.get('/faq', (req, res) => {
  res.sendFile(path.join(__dirname, 'faq.html'));
});

app.get('/resources', (req, res) => {
  res.sendFile(path.join(__dirname, 'resources.html'));
});

app.get(['/bn', '/bn/'], (req, res) => {
  if (req.path === '/bn') {
    return res.redirect(301, '/bn/');
  }
  res.sendFile(path.join(__dirname, 'bn', 'index.html'));
});

app.get('/bn/about', (req, res) => {
  res.sendFile(path.join(__dirname, 'bn', 'about.html'));
});

app.get('/bn/faq', (req, res) => {
  res.sendFile(path.join(__dirname, 'bn', 'faq.html'));
});

app.get('/bn/resources', (req, res) => {
  res.sendFile(path.join(__dirname, 'bn', 'resources.html'));
});

// Static assets and files with automatic .html extension fallback
app.use(express.static(__dirname, { extensions: ['html'] }));

// 404 Fallback
app.use((req, res) => {
  if (req.accepts('html')) {
    if (req.path.startsWith('/bn')) {
      return res.status(404).sendFile(path.join(__dirname, 'bn', 'index.html'));
    }
    return res.status(404).sendFile(path.join(__dirname, 'index.html'));
  }
  res.status(404).json({ error: 'Not found' });
});

// Start HTTP server on 0.0.0.0:3000
app.listen(PORT, HOST, () => {
  console.log(`Hajj Gateway server running at http://${HOST}:${PORT}`);
});
