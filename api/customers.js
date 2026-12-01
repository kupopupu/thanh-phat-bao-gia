/**
 * api/customers.js
 * GET  /api/customers         → danh sách khách hàng + thống kê SQL (số đơn, điểm, công nợ, doanh thu chốt)
 * GET  /api/customers?q=...   → lọc theo tên / SĐT / mã KH
 * POST /api/customers         → tạo hoặc cập nhật 1 khách hàng
 */
const { getPool, cors, sendServerError, upsertCustomerInTx } = require('./_lib/db');
const { requireAuth } = require('./_lib/auth');

module.exports = async function handler(req, res) {
    cors(res, 'GET, POST, OPTIONS', req);
    if (req.method === 'OPTIONS') return res.status(200).end();
    const user = await requireAuth(req, res);
    if (!user) return;
    const pool = getPool();

    try {
        if (req.method === 'GET') {
            const q = String(req.query.q || '').trim();
            const params = [];
            let whereSql = '';
            if (q) {
                params.push(`%${q}%`);
                whereSql = `WHERE c.name ILIKE $1 OR c.phone ILIKE $1 OR c.code ILIKE $1`;
            }

            // Tổng hợp trực tiếp bằng SQL chuẩn 3NF:
            // - orders & totalAmt: chỉ tính đơn ĐÃ XÁC NHẬN (order_status <> 'pending')
            // - totalPts: chỉ tính trên đơn HOÀN THÀNH (order_status = 'completed'), 1 điểm / 200.000đ
            // - totalDebt: tổng nợ từ đơn deposited & no_deposit
            const sql = `
                SELECT
                    c.id,
                    c.code,
                    c.name,
                    c.phone,
                    c.address,
                    c.updated_at,
                    COUNT(q.id) FILTER (WHERE q.order_status <> 'pending')::int AS orders,
                    COUNT(q.id)::int AS total_quotes,
                    COALESCE(SUM(FLOOR(q.total / 200000.0)) FILTER (WHERE q.order_status = 'completed'), 0)::bigint AS total_pts,
                    COALESCE(SUM(q.points_used), 0)::bigint AS used_pts,
                    COALESCE(SUM(
                        CASE
                            WHEN q.order_status = 'deposited'  THEN GREATEST(0, q.total - q.received_amount)
                            WHEN q.order_status = 'no_deposit' THEN q.total
                            ELSE 0
                        END
                    ), 0)::bigint AS total_debt,
                    COALESCE(SUM(q.total) FILTER (WHERE q.order_status <> 'pending'), 0)::bigint AS total_amt,
                    MAX(q.created_at) AS last_order_at
                FROM customers c
                LEFT JOIN quotes q ON q.customer_id = c.id
                ${whereSql}
                GROUP BY c.id
                ORDER BY total_amt DESC, c.updated_at DESC
            `;

            const { rows } = await pool.query(sql, params);
            const customers = rows.map(r => {
                const totalPts = Number(r.total_pts) || 0;
                const usedPts  = Number(r.used_pts) || 0;
                return {
                    id:           Number(r.id),
                    code:         r.code || '',
                    name:         r.name || '',
                    phone:        r.phone || '',
                    address:      r.address || '',
                    orders:       Number(r.orders) || 0,
                    totalQuotes:  Number(r.total_quotes) || 0,
                    totalPts,
                    usedPts,
                    availablePts: Math.max(0, totalPts - usedPts),
                    totalDebt:    Number(r.total_debt) || 0,
                    totalAmt:     Number(r.total_amt) || 0,
                    lastOrderAt:  r.last_order_at ? new Date(r.last_order_at).toISOString() : '',
                    updatedAt:    r.updated_at ? new Date(r.updated_at).toISOString() : '',
                };
            });

            return res.status(200).json({ customers, total: customers.length });
        }

        if (req.method === 'POST') {
            const body = req.body;
            if (!body || (!body.name && !body.phone && !body.code)) {
                return res.status(400).json({ error: 'Thiếu thông tin khách hàng' });
            }
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                const saved = await upsertCustomerInTx(client, {
                    code:    body.code,
                    name:    body.name,
                    phone:   body.phone,
                    address: body.address,
                });
                await client.query('COMMIT');
                return res.status(200).json({ ok: true, customer: saved });
            } catch (e) {
                await client.query('ROLLBACK');
                throw e;
            } finally {
                client.release();
            }
        }

        return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        console.error('[api/customers]', err.message);
        return res.status(500).json({ error: err.message });
    }
};
