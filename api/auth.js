/**
 * api/auth.js
 * --------------------------------------------------------------------------
 * GET   /api/auth  → Kiểm tra trạng thái phiên đăng nhập hiện tại
 * POST  /api/auth  → action: 'login' | 'logout'
 * PATCH /api/auth  → Cập nhật số điện thoại, tên hiển thị hoặc mật khẩu tài khoản
 * --------------------------------------------------------------------------
 */
const { getPool, cors } = require('./_lib/db');
const {
    normalizePhone,
    hashPassword,
    verifyPassword,
    signSessionToken,
    setSessionCookie,
    clearSessionCookie,
    getAdminUser,
    invalidateAdminCache,
    requireAuth,
} = require('./_lib/auth');

// Rate limit đơn giản theo IP cho login (chống brute-force trong cùng instance)
const _loginAttempts = new Map();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

function checkLoginRateLimit(req) {
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const now = Date.now();
    const rec = _loginAttempts.get(ip);
    if (!rec || now - rec.firstAt > WINDOW_MS) {
        _loginAttempts.set(ip, { count: 1, firstAt: now });
        return true;
    }
    rec.count += 1;
    return rec.count <= MAX_ATTEMPTS;
}

function resetLoginRateLimit(req) {
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    _loginAttempts.delete(ip);
}

module.exports = async function handler(req, res) {
    cors(res, 'GET, POST, PATCH, OPTIONS', req);
    if (req.method === 'OPTIONS') return res.status(200).end();

    const pool = getPool();

    try {
        // ── GET: Kiểm tra phiên hiện tại ─────────────────────────────────────
        if (req.method === 'GET') {
            const user = await requireAuth(req, res);
            if (!user) return;
            return res.status(200).json({ authenticated: true, user });
        }

        // ── POST: Đăng nhập / Đăng xuất ──────────────────────────────────────
        if (req.method === 'POST') {
            const body = req.body || {};
            const action = String(body.action || 'login').toLowerCase();

            if (action === 'logout') {
                clearSessionCookie(res, req);
                return res.status(200).json({ ok: true });
            }

            if (!checkLoginRateLimit(req)) {
                return res.status(429).json({ error: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút.' });
            }

            const phone = normalizePhone(body.phone);
            const password = String(body.password || '');

            if (!phone || !password) {
                return res.status(400).json({ error: 'Vui lòng nhập đầy đủ số điện thoại và mật khẩu.' });
            }

            const admin = await getAdminUser(pool, true);
            if (!admin) {
                return res.status(500).json({ error: 'Chưa khởi tạo tài khoản quản trị trong cơ sở dữ liệu.' });
            }

            const phoneMatches = normalizePhone(admin.phone) === phone;
            const passMatches = verifyPassword(password, admin.password_hash);

            if (!phoneMatches || !passMatches) {
                return res.status(401).json({ error: 'Số điện thoại hoặc mật khẩu không chính xác.' });
            }

            resetLoginRateLimit(req);
            const token = signSessionToken(admin);
            setSessionCookie(res, token, req);

            return res.status(200).json({
                ok: true,
                authenticated: true,
                user: { id: admin.id, phone: admin.phone, name: admin.name },
            });
        }

        // ── PATCH: Chỉnh sửa SĐT / Tên / Mật khẩu ────────────────────────────
        if (req.method === 'PATCH') {
            const authUser = await requireAuth(req, res);
            if (!authUser) return;

            const body = req.body || {};
            const currentPassword = String(body.currentPassword || '');
            if (!currentPassword) {
                return res.status(400).json({ error: 'Vui lòng nhập mật khẩu hiện tại để xác nhận thay đổi.' });
            }

            const admin = await getAdminUser(pool, true);
            if (!admin || !verifyPassword(currentPassword, admin.password_hash)) {
                return res.status(401).json({ error: 'Mật khẩu hiện tại không đúng.' });
            }

            const newPhone = body.phone !== undefined ? normalizePhone(body.phone) : admin.phone;
            const newName  = body.name  !== undefined ? String(body.name || '').trim() || 'Quản trị viên' : admin.name;
            const newPassword = body.newPassword !== undefined ? String(body.newPassword) : '';

            if (!newPhone || newPhone.length < 9 || newPhone.length > 15) {
                return res.status(400).json({ error: 'Số điện thoại không hợp lệ (9–15 chữ số).' });
            }
            if (newPassword && newPassword.length < 6) {
                return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
            }

            const nextHash = newPassword ? hashPassword(newPassword) : admin.password_hash;
            const nextVersion = Number(admin.token_version || 1) + 1;

            const { rows } = await pool.query(
                `UPDATE admin_users
                 SET phone = $1,
                     name = $2,
                     password_hash = $3,
                     token_version = $4,
                     updated_at = NOW()
                 WHERE id = $5
                 RETURNING id, phone, name, token_version`,
                [newPhone, newName, nextHash, nextVersion, admin.id]
            );

            invalidateAdminCache();
            const updated = rows[0];
            // Cấp lại cookie phiên mới ngay lập tức để người dùng không bị đăng xuất
            const newToken = signSessionToken(updated);
            setSessionCookie(res, newToken, req);

            return res.status(200).json({
                ok: true,
                user: { id: updated.id, phone: updated.phone, name: updated.name },
            });
        }

        return res.status(405).json({ error: 'Method Not Allowed' });
    } catch (err) {
        console.error('[api/auth]', err);
        return res.status(500).json({ error: 'Lỗi xử lý tài khoản. Vui lòng thử lại.' });
    }
};
