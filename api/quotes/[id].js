/**
 * api/quotes/[id].js
 * GET    /api/quotes/:id  → lấy đầy đủ 1 báo giá kèm quote_items (chỉ gọi khi xem/sửa/in)
 * PATCH  /api/quotes/:id  → cập nhật trạng thái đơn (Duyệt cọc / Không cọc / Thu đủ / Hoàn tác)
 *                           + TỰ ĐỘNG trừ/hoàn trả tồn kho chuẩn 3NF trong transaction!
 * DELETE /api/quotes/:id  → xóa 1 báo giá
 */
const { getPool, cors, normalizePayment, rowToQuote, applyQuoteStockInTx } = require('../lib/db');

module.exports = async function handler(req, res) {
    cors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();
    const id = req.query.id || (req.params && req.params.id);
    if (!id) return res.status(400).json({ error: 'Missing id' });
    const pool = getPool();

    try {
        // ── GET: Chi tiết 1 báo giá kèm quote_items & điểm tích lũy ────────
        if (req.method === 'GET') {
            const qRes = await pool.query(
                `SELECT
                    qt.*,
                    c.code    AS customer_code,
                    c.name    AS customer_name,
                    c.phone   AS customer_phone,
                    c.address AS customer_address,
                    COALESCE(pts.avail_pts, 0) AS customer_points
                 FROM quotes qt
                 LEFT JOIN customers c ON c.id = qt.customer_id
                 LEFT JOIN (
                     SELECT
                         customer_id,
                         GREATEST(0,
                             COALESCE(SUM(FLOOR(total / 200000.0)) FILTER (WHERE order_status = 'completed'), 0)
                             - COALESCE(SUM(points_used), 0)
                         ) AS avail_pts
                     FROM quotes
                     WHERE customer_id = (SELECT customer_id FROM quotes WHERE id = $1)
                     GROUP BY customer_id
                 ) pts ON pts.customer_id = qt.customer_id
                 WHERE qt.id = $1`,
                [id]
            );
            if (!qRes.rows.length) return res.status(404).json({ error: 'Không tìm thấy báo giá' });

            const itemsRes = await pool.query(
                `SELECT * FROM quote_items WHERE quote_id = $1 ORDER BY sort_order ASC, id ASC`,
                [id]
            );
            return res.status(200).json(rowToQuote(qRes.rows[0], itemsRes.rows));
        }

        // ── PATCH: Cập nhật trạng thái thanh toán + Tự động xuất/hoàn kho ───
        if (req.method === 'PATCH' || req.method === 'PUT') {
            const body = req.body || {};
            const client = await pool.connect();
            try {
                await client.query('BEGIN');

                const curRes = await client.query('SELECT * FROM quotes WHERE id = $1 FOR UPDATE', [id]);
                if (!curRes.rows.length) {
                    await client.query('ROLLBACK');
                    return res.status(404).json({ error: 'Không tìm thấy báo giá' });
                }
                const cur = curRes.rows[0];
                const nextStatus = body.orderStatus || cur.order_status;
                const total      = body.total != null ? Number(body.total) : Number(cur.total);
                const depAmt     = body.depositAmount != null ? Number(body.depositAmount) : Number(cur.deposit_amount);
                const recAmt     = body.receivedAmount != null ? Number(body.receivedAmount) : Number(cur.received_amount);
                const depDis     = body.depositDisabled != null ? !!body.depositDisabled : !!cur.deposit_disabled;

                const pay = normalizePayment(nextStatus, total, depAmt, recAmt);

                await client.query(
                    `UPDATE quotes
                     SET order_status     = $1,
                         deposit_amount   = $2,
                         received_amount  = $3,
                         deposit_disabled = $4,
                         updated_at       = NOW()
                     WHERE id = $5`,
                    [pay.orderStatus, pay.depositAmount, pay.receivedAmount, depDis, id]
                );

                // Tự động trừ kho 1 lần khi chuyển sang 'completed'
                if (pay.orderStatus === 'completed' && !cur.stock_deducted) {
                    await applyQuoteStockInTx(client, id, 'deduct');
                }
                // Tự động hoàn trả tồn kho khi hoàn tác từ 'completed' về trạng thái trước
                else if (pay.orderStatus !== 'completed' && cur.stock_deducted) {
                    await applyQuoteStockInTx(client, id, 'return');
                }

                const updatedRes = await client.query(
                    `SELECT
                        qt.*,
                        c.code    AS customer_code,
                        c.name    AS customer_name,
                        c.phone   AS customer_phone,
                        c.address AS customer_address,
                        COALESCE(pts.avail_pts, 0) AS customer_points
                     FROM quotes qt
                     LEFT JOIN customers c ON c.id = qt.customer_id
                     LEFT JOIN (
                         SELECT
                             customer_id,
                             GREATEST(0,
                                 COALESCE(SUM(FLOOR(total / 200000.0)) FILTER (WHERE order_status = 'completed'), 0)
                                 - COALESCE(SUM(points_used), 0)
                             ) AS avail_pts
                         FROM quotes
                         WHERE customer_id = (SELECT customer_id FROM quotes WHERE id = $1)
                         GROUP BY customer_id
                     ) pts ON pts.customer_id = qt.customer_id
                     WHERE qt.id = $1`,
                    [id]
                );
                await client.query('COMMIT');
                return res.status(200).json({ ok: true, quote: rowToQuote(updatedRes.rows[0]) });
            } catch (e) {
                await client.query('ROLLBACK');
                throw e;
            } finally {
                client.release();
            }
        }

        // ── DELETE: Xóa 1 báo giá ───────────────────────────────────────────
        if (req.method === 'DELETE') {
            const chk = await pool.query('SELECT order_status FROM quotes WHERE id = $1', [id]);
            if (chk.rows.length && chk.rows[0].order_status === 'completed') {
                return res.status(400).json({ error: 'Không thể xóa đơn đã hoàn thành' });
            }
            await pool.query('DELETE FROM quotes WHERE id = $1', [id]);
            return res.status(200).json({ ok: true, deletedId: id });
        }

        return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        console.error('[api/quotes/[id]]', err.message);
        return res.status(500).json({ error: err.message });
    }
};
