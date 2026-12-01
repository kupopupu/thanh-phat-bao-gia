require('dotenv').config();
const express = require('express');
const path = require('path');
const app = express();

app.use(express.json({ limit: '5mb' }));

// Enable CORS (hỗ trợ cookie HttpOnly an toàn)
app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    next();
});

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// Map Vercel API routes BEFORE express.static
app.all(['/api/auth', '/api/auth/'], wrap((req, res) => require('./api/auth')(req, res)));
app.all(['/api/quotes/:id', '/api/quotes/:id/'], wrap((req, res) => {
    req.query = req.query || {};
    req.query.id = req.params.id;
    return require('./api/quotes/[id]')(req, res);
}));
app.all(['/api/quotes', '/api/quotes/'], wrap((req, res) => require('./api/quotes')(req, res)));
app.all(['/api/customers', '/api/customers/'], wrap((req, res) => require('./api/customers')(req, res)));
app.all(['/api/products', '/api/products/'], wrap((req, res) => require('./api/products')(req, res)));
app.all(['/api/inventory', '/api/inventory/'], wrap((req, res) => require('./api/inventory')(req, res)));
app.all(['/api/reports', '/api/reports/'], wrap((req, res) => require('./api/reports')(req, res)));
app.all(['/api/zalo/send', '/api/zalo/send/'], wrap((req, res) => require('./api/zalo/send')(req, res)));
app.all(['/api/zalo/token', '/api/zalo/token/'], wrap((req, res) => require('./api/zalo/token')(req, res)));
app.all(['/api/health', '/api/health/'], wrap((req, res) => require('./api/health')(req, res)));

// Web landing page routes
app.get(['/web', '/web/'], (req, res) => res.sendFile(path.join(__dirname, 'web', 'index.html')));
app.get(['/webthanhphat', '/web/webthanhphat'], (req, res) => res.sendFile(path.join(__dirname, 'web', 'webthanhphat.html')));
app.get(['/webthanhphat2', '/web/webthanhphat2'], (req, res) => res.sendFile(path.join(__dirname, 'web', 'webthanhphat2.html')));

// Webapp routes (Báo Giá)
app.get('/manifest.json', (req, res) => res.sendFile(path.join(__dirname, 'webapp', 'manifest.json')));
app.get(['/', '/webapp', '/webapp/'], (req, res) => res.sendFile(path.join(__dirname, 'webapp', 'index.html')));

// Chỉ phục vụ các thư mục tĩnh công khai (không mở root __dirname để tránh lộ code/backup)
const staticOpts = { etag: false, setHeaders: res => res.setHeader('Cache-Control', 'no-store') };
app.use('/assets', express.static(path.join(__dirname, 'assets'), staticOpts));
app.use('/webapp', express.static(path.join(__dirname, 'webapp'), staticOpts));
app.use('/web', express.static(path.join(__dirname, 'web'), staticOpts));

// Global error handler
app.use((err, req, res, next) => {
    console.error('[server]', err && err.message ? err.message : err);
    if (!res.headersSent) {
        res.status(500).json({ error: 'Lỗi máy chủ nội bộ.' });
    }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server is running locally at http://localhost:${PORT}`);
});
