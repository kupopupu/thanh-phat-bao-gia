/**
 * api/quotes.js
 * GET    /api/quotes?page=1&limit=10&status=all&q=... → danh sách báo giá phân trang (NHẸ, không tải items) + 5 KPI tổng quan
 * GET    /api/quotes?nextId=1                         → lấy mã báo giá kế tiếp (YY.XXXX) từ DB
 * POST   /api/quotes                                  → tạo mới hoặc cập nhật 1 báo giá + quote_items trong transaction
 * DELETE /api/quotes?id=X                             → xóa 1 báo giá
 */
const { getPool, cors, normalizePayment, rowToQuote, upsertCustomerInTx } = require('./lib/db');

async function getNextQuoteId(client) {
    const now   = new Date();
    const year2 = String(now.getFullYear()).slice(-2);
    const { rows } = await client.query(
        `SELECT id FROM quotes WHERE id LIKE $1`,
        [`${year2}.%`]
    );
    let maxSeq = 0;
    for (const r of rows) {
        const parts = String(r.id).split('.');
        if (parts.length === 2) {
            const n = parseInt(parts[1].replace(/^0+/, '') || '0', 10) || 0;
            if (n > maxSeq) maxSeq = n;
        }
    }
    const next = maxSeq + 1;
    const padLen = next >= 10000 ? String(next).length : 4;
    return `${year2}.${String(next).padStart(padLen, '0')}`;
}

module.exports = async function handler(req, res) {
    cors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();
    const pool = getPool();

    try {
        // ── GET: Danh sách phân trang nhẹ + KPI Dashboard ────────────────────
        if (req.method === 'GET') {
            if (req.query.nextId === '1') {
                const nextId = await getNextQuoteId(pool);
                return res.status(200).json({ nextId });
            }

            const page   = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit  = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
            const status = String(req.query.status || 'all').trim();
            const q      = String(req.query.q || '').trim();
            const offset = (page - 1) * limit;

            const conditions = [];
            const params = [];

            if (q) {
                params.push(`%${q}%`);
                const idx = params.length;
                conditions.push(`(qt.id ILIKE $${idx} OR c.name ILIKE $${idx} OR c.phone ILIKE $${idx})`);
            }

            if (status === 'pending') {
                conditions.push(`qt.order_status = 'pending'`);
            } else if (status === 'received') {
                conditions.push(`qt.order_status IN ('deposited', 'completed')`);
            } else if (status === 'debt') {
                conditions.push(`((qt.order_status = 'deposited' AND qt.total > qt.received_amount) OR qt.order_status = 'no_deposit')`);
            } else if (status === 'completed') {
                conditions.push(`qt.order_status = 'completed'`);
            } else if (status === 'confirmed') {
                conditions.push(`qt.order_status <> 'pending'`);
            }

            const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
            const listParams = [...params, limit, offset];

            // 1. Chạy song song Đếm tổng + Lấy trang + 5 KPI Dashboard
            const countSql = `SELECT COUNT(*)::int AS total
                              FROM quotes qt
                              LEFT JOIN customers c ON c.id = qt.customer_id
                              ${whereSql}`;

            const listSql = `
                WITH paged_quotes AS (
                    SELECT
                        qt.*,
                        c.code    AS customer_code,
                        c.name    AS customer_name,
                        c.phone   AS customer_phone,
                        c.address AS customer_address
                    FROM quotes qt
                    LEFT JOIN customers c ON c.id = qt.customer_id
                    ${whereSql}
                    ORDER BY qt.created_at DESC, qt.id DESC
                    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
                )
                SELECT
                    pq.*,
                    COALESCE(pts.avail_pts, 0) AS customer_points
                FROM paged_quotes pq
                LEFT JOIN (
                    SELECT
                        customer_id,
                        GREATEST(0,
                            COALESCE(SUM(FLOOR(total / 200000.0)) FILTER (WHERE order_status = 'completed'), 0)
                            - COALESCE(SUM(points_used), 0)
                        ) AS avail_pts
                    FROM quotes
                    WHERE customer_id IN (SELECT customer_id FROM paged_quotes WHERE customer_id IS NOT NULL)
                    GROUP BY customer_id
                ) pts ON pts.customer_id = pq.customer_id
                ORDER BY pq.created_at DESC, pq.id DESC
            `;

            const kpiSql = `
                SELECT
                    COUNT(*)::int AS total_count,
                    COUNT(*) FILTER (WHERE order_status <> 'pending')::int AS confirmed_count,
                    (SELECT COUNT(*)::int FROM customers) AS customer_count,
                    COALESCE(SUM(
                        CASE
                            WHEN order_status = 'completed' THEN total
                            WHEN order_status = 'deposited' THEN received_amount
                            ELSE 0
                        END
                    ), 0)::bigint AS received_amount,
                    COALESCE(SUM(
                        CASE
                            WHEN order_status = 'deposited'  THEN GREATEST(0, total - received_amount)
                            WHEN order_status = 'no_deposit' THEN total
                            ELSE 0
                        END
                    ), 0)::bigint AS total_debt,
                    COALESCE(SUM(total) FILTER (WHERE order_status <> 'pending'), 0)::bigint AS total_revenue
                FROM quotes
            `;

            const [countRes, listRes, kpiRes] = await Promise.all([
                pool.query(countSql, params),
                pool.query(listSql, listParams),
                pool.query(kpiSql),
            ]);

            const totalItems = countRes.rows[0].total;
            const totalPages = Math.max(1, Math.ceil(totalItems / limit));
            const k = kpiRes.rows[0];

            return res.status(200).json({
                quotes: listRes.rows.map(r => rowToQuote(r)),
                pagination: {
                    page,
                    limit,
                    total: totalItems,
                    totalPages,
                },
                kpis: {
                    totalCount:     Number(k.total_count) || 0,
                    confirmedCount: Number(k.confirmed_count) || 0,
                    customerCount:  Number(k.customer_count) || 0,
                    receivedAmount: Number(k.received_amount) || 0,
                    totalDebt:      Number(k.total_debt) || 0,
                    totalRevenue:   Number(k.total_revenue) || 0,
                },
            });
        }

        // ── POST: Tạo mới hoặc cập nhật 1 báo giá ───────────────────────────
        if (req.method === 'POST') {
            const body = req.body;
            if (!body) return res.status(400).json({ error: 'Thiếu dữ liệu báo giá' });

            const client = await pool.connect();
            try {
                await client.query('BEGIN');

                const quoteId = (body.id && String(body.id).trim()) || await getNextQuoteId(client);
                const customer = await upsertCustomerInTx(client, {
                    code:    body.customerCode,
                    name:    body.customerName,
                    phone:   body.customerPhone,
                    address: body.customerAddress,
                });

                const items = Array.isArray(body.items) ? body.items.filter(it => it && String(it.name || '').trim()) : [];
                let subtotal = 0;
                let discountTotal = 0;
                for (const it of items) {
                    const qty   = Number(it.qty) || 0;
                    const price = Math.round(Number(it.price) || 0);
                    const disc  = Math.round(Number(it.discount) || 0);
                    subtotal      += Math.round(qty * price);
                    discountTotal += Math.round(qty * disc);
                }

                // Giữ nguyên order_status/payment nếu đang chỉnh sửa đơn đã tồn tại
                const existRes = await client.query('SELECT * FROM quotes WHERE id = $1', [quoteId]);
                const exist = existRes.rows[0] || null;

                const status = exist ? exist.order_status : (body.orderStatus || 'pending');
                const total  = Math.max(0, Math.round(Number(body.total) || 0));
                const depAmt = exist && exist.order_status === 'deposited' && Number(exist.deposit_amount) > 0
                    ? Number(exist.deposit_amount)
                    : Math.max(0, Math.round(Number(body.depositAmount) || 0));
                const pay = normalizePayment(status, total, depAmt, exist ? exist.received_amount : body.receivedAmount);

                await client.query(
                    `INSERT INTO quotes (
                        id, customer_id, quote_type, order_status,
                        vat_percent, deposit_disabled, deposit_percent, deposit_amount,
                        received_amount, points_used, subtotal, discount_total, total,
                        stock_deducted, created_at, updated_at
                    ) VALUES (
                        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
                        COALESCE($15::timestamptz, NOW()), NOW()
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        customer_id      = EXCLUDED.customer_id,
                        quote_type       = EXCLUDED.quote_type,
                        order_status     = EXCLUDED.order_status,
                        vat_percent      = EXCLUDED.vat_percent,
                        deposit_disabled = EXCLUDED.deposit_disabled,
                        deposit_percent  = EXCLUDED.deposit_percent,
                        deposit_amount   = EXCLUDED.deposit_amount,
                        received_amount  = EXCLUDED.received_amount,
                        points_used      = EXCLUDED.points_used,
                        subtotal         = EXCLUDED.subtotal,
                        discount_total   = EXCLUDED.discount_total,
                        total            = EXCLUDED.total,
                        updated_at       = NOW()`,
                    [
                        quoteId,
                        customer.id,
                        body.quoteType || 'cup',
                        pay.orderStatus,
                        Number(body.vatPercent) || 0,
                        !!body.depositDisabled,
                        Number(body.depositPercent) || 40,
                        pay.depositAmount,
                        pay.receivedAmount,
                        Math.max(0, Math.round(Number(body.pointsUsed) || 0)),
                        subtotal,
                        discountTotal,
                        pay.total,
                        exist ? !!exist.stock_deducted : false,
                        exist ? exist.created_at : (body.createdAt || null),
                    ]
                );

                // Thay thế quote_items của đơn này
                await client.query('DELETE FROM quote_items WHERE quote_id = $1', [quoteId]);

                // Map nhanh tên sản phẩm -> product_id
                const prodRes = await client.query('SELECT id, LOWER(TRIM(name)) AS lname FROM products');
                const prodMap = new Map(prodRes.rows.map(r => [r.lname, r.id]));

                for (let i = 0; i < items.length; i++) {
                    const it = items[i];
                    const itemName = String(it.name).trim();
                    const qty      = Number(it.qty) || 0;
                    const price    = Math.round(Number(it.price) || 0);
                    const disc     = Math.round(Number(it.discount) || 0);
                    const lineTot  = it.lineTotal != null
                        ? Math.round(Number(it.lineTotal) || 0)
                        : Math.max(0, Math.round(qty * (price - disc)));
                    const pid = prodMap.get(itemName.toLowerCase()) || null;

                    await client.query(
                        `INSERT INTO quote_items (
                            quote_id, product_id, item_name, unit, qty, unit_price, discount, line_total, sort_order
                        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
                        [quoteId, pid, itemName, String(it.unit || '').trim(), qty, price, disc, lineTot, i + 1]
                    );

                    // Cập nhật đơn giá mới nhất vào danh mục nếu SP đã tồn tại và có giá > 0
                    if (pid && price > 0) {
                        await client.query(
                            `UPDATE products SET unit = CASE WHEN $1 <> '' THEN $1 ELSE unit END, unit_price = $2, updated_at = NOW() WHERE id = $3`,
                            [String(it.unit || '').trim(), price, pid]
                        );
                    }
                }

                await client.query('COMMIT');
                return res.status(200).json({ ok: true, id: quoteId, customerCode: customer.code });
            } catch (e) {
                await client.query('ROLLBACK');
                throw e;
            } finally {
                client.release();
            }
        }

        // ── DELETE: Xóa 1 báo giá ───────────────────────────────────────────
        if (req.method === 'DELETE') {
            const id = req.query.id || (req.body && req.body.id);
            if (!id) return res.status(400).json({ error: 'Thiếu mã báo giá' });
            const chk = await pool.query('SELECT order_status FROM quotes WHERE id = $1', [id]);
            if (chk.rows.length && chk.rows[0].order_status === 'completed') {
                return res.status(400).json({ error: 'Không thể xóa đơn đã hoàn thành' });
            }
            await pool.query('DELETE FROM quotes WHERE id = $1', [id]);
            return res.status(200).json({ ok: true, deletedId: id });
        }

        return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        console.error('[api/quotes]', err.message);
        return res.status(500).json({ error: err.message });
    }
};
