/**
 * api/lib/auth.js
 * --------------------------------------------------------------------------
 * Hệ thống xác thực tài khoản quản trị duy nhất (Single Admin Auth) cho Thanh Phát ERP.
 * - Băm mật khẩu bằng Node crypto.scryptSync + muối ngẫu nhiên 16 bytes + timingSafeEqual.
 * - Phiên đăng nhập bằng Signed Token (HMAC-SHA256) lưu trong HttpOnly Cookie `tp_session`
 *   (hoặc header `Authorization: Bearer <token>`).
 * - Hỗ trợ chỉnh sửa SĐT, tên hiển thị và mật khẩu trực tiếp từ ứng dụng (lưu trên Neon DB).
 * --------------------------------------------------------------------------
 */
const crypto = require('crypto');
const { getPool } = require('./db');

const COOKIE_NAME = 'tp_session';
const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 ngày

function getSigningSecret() {
    if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
        return process.env.AUTH_SECRET;
    }
    const seed = process.env.DATABASE_URL || 'thanh-phat-local-dev-secret-key';
    return crypto.createHash('sha256').update('tp_erp_auth_v1::' + seed).digest('hex');
}

function normalizePhone(phone) {
    return String(phone || '').replace(/\s+/g, '').replace(/[^0-9+]/g, '').trim();
}

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(':')) return false;
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return false;
    try {
        const keyBuf = Buffer.from(keyHex, 'hex');
        const derived = crypto.scryptSync(String(password), salt, 64);
        if (keyBuf.length !== derived.length) return false;
        return crypto.timingSafeEqual(keyBuf, derived);
    } catch {
        return false;
    }
}

function base64UrlEncode(str) {
    return Buffer.from(str, 'utf8').toString('base64url');
}

function base64UrlDecode(str) {
    return Buffer.from(str, 'base64url').toString('utf8');
}

function signSessionToken(user) {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        uid: user.id,
        phone: user.phone,
        ver: Number(user.token_version) || 1,
        iat: now,
        exp: now + SESSION_TTL_SEC,
    };
    const encoded = base64UrlEncode(JSON.stringify(payload));
    const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
}

function verifySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
    try {
        const sigBuf = Buffer.from(sig);
        const expBuf = Buffer.from(expectedSig);
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
            return null;
        }
        const payload = JSON.parse(base64UrlDecode(encoded));
        if (!payload || !payload.uid || !payload.exp) return null;
        if (Math.floor(Date.now() / 1000) > payload.exp) return null;
        return payload;
    } catch {
        return null;
    }
}

function parseCookies(cookieHeader) {
    const out = {};
    if (!cookieHeader) return out;
    String(cookieHeader).split(';').forEach(pair => {
        const idx = pair.indexOf('=');
        if (idx === -1) return;
        const key = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        if (key) out[key] = decodeURIComponent(val);
    });
    return out;
}

function extractToken(req) {
    const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
    if (authHeader && String(authHeader).startsWith('Bearer ')) {
        return String(authHeader).slice(7).trim();
    }
    const cookies = parseCookies(req.headers && req.headers.cookie);
    return cookies[COOKIE_NAME] || null;
}

function isSecureRequest(req) {
    if (process.env.VERCEL) return true;
    const proto = req && req.headers && req.headers['x-forwarded-proto'];
    return proto === 'https';
}

function setSessionCookie(res, token, req) {
    const parts = [
        `${COOKIE_NAME}=${encodeURIComponent(token)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${SESSION_TTL_SEC}`,
    ];
    if (isSecureRequest(req)) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, req) {
    const parts = [
        `${COOKIE_NAME}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0',
    ];
    if (isSecureRequest(req)) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
}

// Cache ngắn hạn (15s) cho thông tin admin để tránh 1 query phụ trên mỗi API call
let _adminCache = null;
let _adminCacheAt = 0;
const ADMIN_CACHE_TTL_MS = 15000;

function invalidateAdminCache() {
    _adminCache = null;
    _adminCacheAt = 0;
}

async function getAdminUser(pool, bypassCache = false) {
    if (!bypassCache && _adminCache && (Date.now() - _adminCacheAt < ADMIN_CACHE_TTL_MS)) {
        return _adminCache;
    }
    const p = pool || getPool();
    const { rows } = await p.query(
        `SELECT id, phone, name, password_hash, token_version, updated_at
         FROM admin_users
         ORDER BY id ASC
         LIMIT 1`
    );
    _adminCache = rows[0] || null;
    _adminCacheAt = Date.now();
    return _adminCache;
}

/**
 * Middleware kiểm tra đăng nhập cho tất cả API endpoints.
 * Trả về user object nếu hợp lệ; tự gửi HTTP 401 và trả về null nếu chưa đăng nhập.
 */
async function requireAuth(req, res) {
    const token = extractToken(req);
    const payload = verifySessionToken(token);
    if (!payload) {
        res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.', code: 'UNAUTHORIZED' });
        return null;
    }

    try {
        const admin = await getAdminUser();
        if (!admin || Number(admin.id) !== Number(payload.uid) || Number(admin.token_version) !== Number(payload.ver)) {
            clearSessionCookie(res, req);
            res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', code: 'SESSION_EXPIRED' });
            return null;
        }
        return { id: admin.id, phone: admin.phone, name: admin.name };
    } catch (err) {
        console.error('[auth] requireAuth error:', err.message);
        res.status(500).json({ error: 'Lỗi xác thực hệ thống.' });
        return null;
    }
}

module.exports = {
    COOKIE_NAME,
    normalizePhone,
    hashPassword,
    verifyPassword,
    signSessionToken,
    verifySessionToken,
    extractToken,
    setSessionCookie,
    clearSessionCookie,
    getAdminUser,
    invalidateAdminCache,
    requireAuth,
};
