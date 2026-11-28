/**
 * api/health.js
 * GET /api/health → kiểm tra kết nối Neon PostgreSQL & xác minh 6 bảng chuẩn 3NF
 */
const { getPool, cors } = require('./lib/db');

const REQUIRED_TABLES = [
    'customers',
    'products',
    'quotes',
    'quote_items',
    'inventory_stock',
    'inventory_movements',
];

module.exports = async function handler(req, res) {
    cors(res, 'GET, OPTIONS');
    if (req.method === 'OPTIONS') return res.status(200).end();

    if (!process.env.DATABASE_URL) {
        return res.status(500).json({
            ok: false,
            status: 'error',
            error: 'DATABASE_URL is not set in environment variables',
        });
    }

    try {
        const pool = getPool();
        const { rows } = await pool.query('SELECT NOW() AS time, current_database() AS db');
        const tablesRes = await pool.query(
            `SELECT table_name FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = ANY($1::text[])
             ORDER BY table_name`,
            [REQUIRED_TABLES]
        );
        const tables = tablesRes.rows.map(r => r.table_name);
        const missingTables = REQUIRED_TABLES.filter(t => !tables.includes(t));

        return res.status(200).json({
            ok: missingTables.length === 0,
            status: missingTables.length === 0 ? 'ok' : 'incomplete',
            db: rows[0].db,
            time: rows[0].time,
            tables,
            missingTables,
        });
    } catch (err) {
        return res.status(500).json({
            ok: false,
            status: 'error',
            error: err.message,
        });
    }
};
