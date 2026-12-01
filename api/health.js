/**
 * api/health.js
 * GET /api/health → kiểm tra nhanh trạng thái kết nối Neon PostgreSQL (không lộ schema/DB name công khai)
 */
const { getPool, cors } = require('./_lib/db');

module.exports = async function handler(req, res) {
    cors(res, 'GET, OPTIONS', req);
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });

    if (!process.env.DATABASE_URL) {
        return res.status(500).json({ ok: false, status: 'error' });
    }

    try {
        const pool = getPool();
        const { rows } = await pool.query('SELECT NOW() AS time');
        return res.status(200).json({
            ok: true,
            status: 'ok',
            time: rows[0].time,
        });
    } catch (err) {
        console.error('[api/health]', err.message);
        return res.status(500).json({ ok: false, status: 'error' });
    }
};
