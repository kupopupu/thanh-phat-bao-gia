/**
 * api/products.js
 * GET    /api/products             → danh mục sản phẩm + SL đã bán, doanh thu chốt & tồn kho từ SQL
 * POST   /api/products             → tạo hoặc cập nhật 1 sản phẩm (hỗ trợ đổi tên qua id / origName)
 * DELETE /api/products?id=X|name=X → xóa 1 sản phẩm
 */
const { getPool, cors, sendServerError } = require('./_lib/db');
const { requireAuth } = require('./_lib/auth');

module.exports = async function handler(req, res) {
    cors(res, 'GET, POST, DELETE, OPTIONS', req);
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
                whereSql = `WHERE p.name ILIKE $1 OR p.code ILIKE $1 OR p.unit ILIKE $1`;
            }

            const sql = `
                SELECT
                    p.id,
                    p.code,
                    p.name,
                    p.unit,
                    p.unit_price,
                    p.min_stock,
                    p.created_at,
                    p.updated_at,
                    COALESCE(s.on_hand, 0) AS on_hand,
                    COALESCE(sales.sold_qty, 0) AS sold_qty,
                    COALESCE(sales.sold_revenue, 0) AS sold_revenue
                FROM products p
                LEFT JOIN inventory_stock s ON s.product_id = p.id
                LEFT JOIN (
                    SELECT
                        qi.product_id,
                        SUM(qi.qty) AS sold_qty,
                        SUM(qi.line_total) AS sold_revenue
                    FROM quote_items qi
                    INNER JOIN quotes qt ON qt.id = qi.quote_id
                    WHERE qt.order_status <> 'pending' AND qi.product_id IS NOT NULL
                    GROUP BY qi.product_id
                ) sales ON sales.product_id = p.id
                ${whereSql}
                ORDER BY p.name ASC
            `;

            const { rows } = await pool.query(sql, params);
            const products = rows.map(r => ({
                id:          Number(r.id),
                code:        r.code || '',
                name:        r.name || '',
                unit:        r.unit || 'Cái',
                price:       Number(r.unit_price) || 0,
                minStock:    Number(r.min_stock) || 0,
                onHand:      Number(r.on_hand) || 0,
                soldQty:     Number(r.sold_qty) || 0,
                soldRevenue: Number(r.sold_revenue) || 0,
                createdAt:   r.created_at ? new Date(r.created_at).toISOString() : '',
                updatedAt:   r.updated_at ? new Date(r.updated_at).toISOString() : '',
            }));

            return res.status(200).json({ products, total: products.length });
        }

        if (req.method === 'POST') {
            const body = req.body;
            if (!body || !String(body.name || '').trim()) {
                return res.status(400).json({ error: 'Tên sản phẩm không được để trống' });
            }

            const name     = String(body.name).trim();
            const unit     = String(body.unit || 'Cái').trim() || 'Cái';
            const price    = Math.max(0, Math.round(Number(body.price) || 0));
            const minStock = body.minStock != null ? Math.max(0, Number(body.minStock) || 0) : null;
            const origId   = body.id ? Number(body.id) : null;
            const origName = body.origName ? String(body.origName).trim() : null;

            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                let savedRow;

                if (origId) {
                    const upd = await client.query(
                        `UPDATE products
                         SET name = $1,
                             unit = $2,
                             unit_price = $3,
                             min_stock = COALESCE($4, min_stock),
                             updated_at = NOW()
                         WHERE id = $5
                         RETURNING *`,
                        [name, unit, price, minStock, origId]
                    );
                    savedRow = upd.rows[0];
                } else if (origName && origName !== name) {
                    const upd = await client.query(
                        `UPDATE products
                         SET name = $1,
                             unit = $2,
                             unit_price = $3,
                             min_stock = COALESCE($4, min_stock),
                             updated_at = NOW()
                         WHERE name = $5
                         RETURNING *`,
                        [name, unit, price, minStock, origName]
                    );
                    savedRow = upd.rows[0];
                }

                if (!savedRow) {
                    const ins = await client.query(
                        `INSERT INTO products (name, unit, unit_price, min_stock, created_at, updated_at)
                         VALUES ($1, $2, $3, COALESCE($4, 0), NOW(), NOW())
                         ON CONFLICT (name) DO UPDATE SET
                             unit = EXCLUDED.unit,
                             unit_price = EXCLUDED.unit_price,
                             min_stock = CASE WHEN $4 IS NOT NULL THEN $4 ELSE products.min_stock END,
                             updated_at = NOW()
                         RETURNING *`,
                        [name, unit, price, minStock]
                    );
                    savedRow = ins.rows[0];
                }

                // Đảm bảo có dòng inventory_stock tương ứng
                await client.query(
                    `INSERT INTO inventory_stock (product_id, on_hand, note, updated_at)
                     VALUES ($1, 0, '', NOW())
                     ON CONFLICT (product_id) DO NOTHING`,
                    [savedRow.id]
                );

                // Tự động liên kết các quote_items cũ trùng tên nhưng chưa có product_id
                await client.query(
                    `UPDATE quote_items SET product_id = $1 WHERE product_id IS NULL AND LOWER(TRIM(item_name)) = LOWER($2)`,
                    [savedRow.id, name]
                );

                await client.query('COMMIT');
                return res.status(200).json({
                    ok: true,
                    product: {
                        id:       Number(savedRow.id),
                        code:     savedRow.code,
                        name:     savedRow.name,
                        unit:     savedRow.unit,
                        price:    Number(savedRow.unit_price) || 0,
                        minStock: Number(savedRow.min_stock) || 0,
                    },
                });
            } catch (e) {
                await client.query('ROLLBACK');
                throw e;
            } finally {
                client.release();
            }
        }

        if (req.method === 'DELETE') {
            const id   = req.query.id ? Number(req.query.id) : (req.body && req.body.id ? Number(req.body.id) : null);
            const name = req.query.name || (req.body && req.body.name);
            if (!id && !name) return res.status(400).json({ error: 'Thiếu id hoặc name sản phẩm' });

            if (id) {
                await pool.query('DELETE FROM products WHERE id = $1', [id]);
            } else {
                await pool.query('DELETE FROM products WHERE name = $1', [name]);
            }
            return res.status(200).json({ ok: true });
        }

        return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        console.error('[api/products]', err.message);
        return res.status(500).json({ error: err.message });
    }
};
