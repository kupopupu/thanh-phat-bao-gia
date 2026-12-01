/**
 * api/inventory.js
 * GET  /api/inventory?view=stock       → tồn kho + đơn giá bán/nhập + tổng tiền nhập hàng & giá trị tồn kho
 * GET  /api/inventory?view=movements   → lịch sử nhập/xuất/kiểm kê kèm đơn giá & thành tiền
 * GET  /api/inventory?view=reserved    → các đơn chốt đang giữ hàng cho SP
 * POST /api/inventory                  → Nhập kho (IN) / Xuất kho (OUT) / Kiểm kê (ADJUST) + giá nhập & tồn tối thiểu
 */
const { getPool, cors, sendServerError } = require('./_lib/db');
const { requireAuth } = require('./_lib/auth');

module.exports = async function handler(req, res) {
    cors(res, 'GET, POST, PATCH, OPTIONS', req);
    if (req.method === 'OPTIONS') return res.status(200).end();
    const user = await requireAuth(req, res);
    if (!user) return;
    const pool = getPool();

    try {
        if (req.method === 'GET') {
            const view = String(req.query.view || 'stock').trim();

            // ── View 1: Lịch sử Nhập / Xuất / Kiểm kê ───────────────────────
            if (view === 'movements') {
                const page      = Math.max(1, parseInt(req.query.page, 10) || 1);
                const limit     = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
                const productId = req.query.productId ? Number(req.query.productId) : null;
                const q         = String(req.query.q || '').trim();
                const offset    = (page - 1) * limit;

                const conds = [];
                const params = [];
                if (productId) {
                    params.push(productId);
                    conds.push(`m.product_id = $${params.length}`);
                }
                if (q) {
                    params.push(`%${q}%`);
                    const i = params.length;
                    conds.push(`(p.name ILIKE $${i} OR p.code ILIKE $${i} OR m.note ILIKE $${i} OR COALESCE(m.quote_id,'') ILIKE $${i})`);
                }
                const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

                const cntRes = await pool.query(
                    `SELECT COUNT(*)::int AS total
                     FROM inventory_movements m
                     INNER JOIN products p ON p.id = m.product_id
                     ${whereSql}`,
                    params
                );
                const total = cntRes.rows[0].total;

                const listRes = await pool.query(
                    `SELECT
                        m.id, m.product_id, m.quote_id, m.movement_type,
                        m.qty_change, m.balance_after, m.unit_cost, m.total_cost, m.note, m.created_at,
                        p.code AS product_code, p.name AS product_name, p.unit AS product_unit
                     FROM inventory_movements m
                     INNER JOIN products p ON p.id = m.product_id
                     ${whereSql}
                     ORDER BY m.created_at DESC, m.id DESC
                     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
                    [...params, limit, offset]
                );

                return res.status(200).json({
                    movements: listRes.rows.map(r => ({
                        id:           Number(r.id),
                        productId:    Number(r.product_id),
                        productCode:  r.product_code || '',
                        productName:  r.product_name || '',
                        unit:         r.product_unit || 'Cái',
                        quoteId:      r.quote_id || '',
                        movementType: r.movement_type,
                        qtyChange:    Number(r.qty_change) || 0,
                        balanceAfter: Number(r.balance_after) || 0,
                        unitCost:     Number(r.unit_cost) || 0,
                        totalCost:    Number(r.total_cost) || 0,
                        note:         r.note || '',
                        createdAt:    r.created_at ? new Date(r.created_at).toISOString() : '',
                    })),
                    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
                });
            }

            // ── View 2: Chi tiết các đơn đang giữ hàng ──────────────────────
            if (view === 'reserved') {
                const productId = req.query.productId ? Number(req.query.productId) : null;
                const itemName  = String(req.query.itemName || '').trim();
                if (!productId && !itemName) {
                    return res.status(400).json({ error: 'Thiếu productId hoặc itemName' });
                }

                const whereItem = productId
                    ? `qi.product_id = $1`
                    : `qi.product_id IS NULL AND LOWER(TRIM(qi.item_name)) = LOWER($1)`;
                const param = productId || itemName;

                const { rows } = await pool.query(
                    `SELECT
                        qt.id AS quote_id, qt.order_status, qt.created_at,
                        c.name AS customer_name, c.phone AS customer_phone,
                        SUM(qi.qty) AS qty, MAX(qi.unit) AS unit
                     FROM quote_items qi
                     INNER JOIN quotes qt ON qt.id = qi.quote_id
                     LEFT JOIN customers c ON c.id = qt.customer_id
                     WHERE qt.order_status IN ('deposited', 'no_deposit') AND ${whereItem}
                     GROUP BY qt.id, qt.order_status, qt.created_at, c.name, c.phone
                     ORDER BY qt.created_at DESC`,
                    [param]
                );

                return res.status(200).json({
                    orders: rows.map(r => ({
                        quoteId:       r.quote_id,
                        orderStatus:   r.order_status,
                        customerName:  r.customer_name || 'Khách lẻ',
                        customerPhone: r.customer_phone || '',
                        qty:           Number(r.qty) || 0,
                        unit:          r.unit || '',
                        createdAt:     r.created_at ? new Date(r.created_at).toISOString() : '',
                    })),
                });
            }

            // ── View 3: Đếm số mặt hàng cần nhập cho Sidebar Badge (Siêu nhẹ, ~30ms) ──
            if (view === 'badge') {
                const bRes = await pool.query(`
                    SELECT COUNT(*)::int AS count
                    FROM (
                        SELECT qi.product_id
                        FROM quote_items qi
                        INNER JOIN quotes qt ON qt.id = qi.quote_id
                        LEFT JOIN inventory_stock s ON s.product_id = qi.product_id
                        WHERE qt.order_status IN ('deposited', 'no_deposit') AND qi.product_id IS NOT NULL
                        GROUP BY qi.product_id, s.on_hand
                        HAVING (SUM(qi.qty) - COALESCE(s.on_hand, 0)) > 0
                        UNION ALL
                        SELECT NULL::int AS product_id
                        FROM quote_items qi
                        INNER JOIN quotes qt ON qt.id = qi.quote_id
                        WHERE qt.order_status IN ('deposited', 'no_deposit') AND qi.product_id IS NULL AND TRIM(qi.item_name) <> ''
                        GROUP BY TRIM(qi.item_name)
                    ) sub;
                `);
                return res.status(200).json({ count: bRes.rows[0].count || 0 });
            }

            // ── View 4 (Mặc định): Tồn kho + Đơn giá bán/nhập + Tài chính kho ─
            const [stockRes, importSumRes] = await Promise.all([
                pool.query(`
                    WITH catalog_stock AS (
                        SELECT
                            p.id AS product_id,
                            p.code,
                            p.name,
                            p.unit,
                            p.unit_price,
                            p.cost_price,
                            p.min_stock,
                            COALESCE(s.on_hand, 0) AS on_hand,
                            COALESCE(s.note, '') AS note,
                            s.updated_at,
                            COALESCE(res.reserved_qty, 0) AS reserved_qty,
                            COALESCE(res.reserved_orders, 0)::int AS reserved_orders,
                            COALESCE(pend.pending_qty, 0) AS pending_qty
                        FROM products p
                        LEFT JOIN inventory_stock s ON s.product_id = p.id
                        LEFT JOIN (
                            SELECT qi.product_id, SUM(qi.qty) AS reserved_qty, COUNT(DISTINCT qi.quote_id) AS reserved_orders
                            FROM quote_items qi
                            INNER JOIN quotes qt ON qt.id = qi.quote_id
                            WHERE qt.order_status IN ('deposited', 'no_deposit') AND qi.product_id IS NOT NULL
                            GROUP BY qi.product_id
                        ) res ON res.product_id = p.id
                        LEFT JOIN (
                            SELECT qi.product_id, SUM(qi.qty) AS pending_qty
                            FROM quote_items qi
                            INNER JOIN quotes qt ON qt.id = qi.quote_id
                            WHERE qt.order_status = 'pending' AND qi.product_id IS NOT NULL
                            GROUP BY qi.product_id
                        ) pend ON pend.product_id = p.id
                    ),
                    adhoc_reserved AS (
                        SELECT
                            NULL::int AS product_id,
                            '' AS code,
                            TRIM(qi.item_name) AS name,
                            COALESCE(NULLIF(MAX(qi.unit), ''), 'Cái') AS unit,
                            MAX(qi.unit_price)::bigint AS unit_price,
                            0::bigint AS cost_price,
                            0::numeric AS min_stock,
                            0::numeric AS on_hand,
                            'Mặt hàng ngoài danh mục' AS note,
                            NULL::timestamptz AS updated_at,
                            SUM(qi.qty) AS reserved_qty,
                            COUNT(DISTINCT qi.quote_id)::int AS reserved_orders,
                            0::numeric AS pending_qty
                        FROM quote_items qi
                        INNER JOIN quotes qt ON qt.id = qi.quote_id
                        WHERE qt.order_status IN ('deposited', 'no_deposit')
                          AND qi.product_id IS NULL
                          AND TRIM(qi.item_name) <> ''
                        GROUP BY TRIM(qi.item_name)
                    )
                    SELECT * FROM catalog_stock
                    UNION ALL
                    SELECT * FROM adhoc_reserved
                `),
                pool.query(`
                    SELECT
                        COALESCE(SUM(total_cost), 0)::bigint AS total_import_cost,
                        COUNT(*)::int AS import_count
                    FROM inventory_movements
                    WHERE movement_type = 'IN'
                `),
            ]);

            const allItems = stockRes.rows.map(r => {
                const onHand      = Number(r.on_hand) || 0;
                const reserved    = Number(r.reserved_qty) || 0;
                const pendingQty  = Number(r.pending_qty) || 0;
                const minStock    = Number(r.min_stock) || 0;
                const unitPrice   = Number(r.unit_price) || 0;
                const costPrice   = Number(r.cost_price) || 0;
                const available   = onHand - reserved;
                const needRestock = Math.max(0, reserved - onHand);
                const stockValue  = Math.max(0, Math.round(onHand * costPrice));
                const restockEst  = Math.round(needRestock * costPrice);

                let status = 'SAFE';
                if (needRestock > 0) status = 'DEFICIT';
                else if (minStock > 0 && available <= minStock) status = 'LOW';

                return {
                    productId:      r.product_id != null ? Number(r.product_id) : null,
                    code:           r.code || '',
                    name:           r.name || '',
                    unit:           r.unit || 'Cái',
                    unitPrice,
                    costPrice,
                    stockValue,
                    restockEst,
                    onHand,
                    minStock,
                    reserved,
                    reservedOrders: Number(r.reserved_orders) || 0,
                    pendingQty,
                    available,
                    needRestock,
                    status,
                    note:           r.note || '',
                    updatedAt:      r.updated_at ? new Date(r.updated_at).toISOString() : '',
                };
            });

            const statusRank = { DEFICIT: 0, LOW: 1, SAFE: 2 };
            allItems.sort((a, b) => {
                if (statusRank[a.status] !== statusRank[b.status]) return statusRank[a.status] - statusRank[b.status];
                if (b.needRestock !== a.needRestock) return b.needRestock - a.needRestock;
                if (b.reserved !== a.reserved) return b.reserved - a.reserved;
                return a.name.localeCompare(b.name, 'vi');
            });

            const kpi = {
                totalItems:       allItems.length,
                needRestockCount: allItems.filter(x => x.status === 'DEFICIT').length,
                lowStockCount:    allItems.filter(x => x.status === 'LOW').length,
                safeCount:        allItems.filter(x => x.status === 'SAFE').length,
                totalStockValue:  allItems.reduce((s, x) => s + x.stockValue, 0),
                estRestockCost:   allItems.reduce((s, x) => s + x.restockEst, 0),
                totalImportCost:  Number(importSumRes.rows[0].total_import_cost) || 0,
                importCount:      Number(importSumRes.rows[0].import_count) || 0,
            };

            return res.status(200).json({ kpi, items: allItems });
        }

        // ── POST: Nhập kho (IN) / Xuất kho (OUT) / Kiểm kê (ADJUST) ─────────
        if (req.method === 'POST') {
            const body = req.body || {};
            const mode     = String(body.mode || 'IN').toUpperCase();
            const qty      = Number(body.qty);
            const name     = String(body.productName || '').trim();
            const unit     = String(body.unit || 'Cái').trim() || 'Cái';
            const note     = String(body.note || '').trim();
            const unitCost = body.unitCost != null && body.unitCost !== '' ? Math.max(0, Math.round(Number(body.unitCost) || 0)) : null;
            const minStock = body.minStock != null && body.minStock !== '' ? Math.max(0, Number(body.minStock) || 0) : null;
            let productId  = body.productId ? Number(body.productId) : null;

            if (!['IN', 'OUT', 'ADJUST'].includes(mode)) {
                return res.status(400).json({ error: 'Chế độ kho không hợp lệ (IN / OUT / ADJUST)' });
            }
            if (isNaN(qty) || (mode !== 'ADJUST' && qty <= 0) || (mode === 'ADJUST' && qty < 0)) {
                return res.status(400).json({ error: 'Số lượng không hợp lệ' });
            }
            if (!productId && !name) {
                return res.status(400).json({ error: 'Vui lòng chọn hoặc nhập tên sản phẩm' });
            }

            const client = await pool.connect();
            try {
                await client.query('BEGIN');

                if (!productId) {
                    const f = await client.query('SELECT id FROM products WHERE LOWER(TRIM(name)) = LOWER($1) LIMIT 1', [name]);
                    if (f.rows.length) {
                        productId = f.rows[0].id;
                    } else {
                        const ins = await client.query(
                            `INSERT INTO products (name, unit, unit_price, cost_price, min_stock, created_at, updated_at)
                             VALUES ($1, $2, 0, COALESCE($3, 0), COALESCE($4, 0), NOW(), NOW())
                             RETURNING id`,
                            [name, unit, unitCost, minStock]
                        );
                        productId = ins.rows[0].id;
                        await client.query(
                            `UPDATE quote_items SET product_id = $1 WHERE product_id IS NULL AND LOWER(TRIM(item_name)) = LOWER($2)`,
                            [productId, name]
                        );
                    }
                }

                // Cập nhật cost_price / min_stock / unit nếu có truyền
                await client.query(
                    `UPDATE products
                     SET cost_price = CASE WHEN $1::bigint IS NOT NULL AND $1::bigint > 0 THEN $1::bigint ELSE cost_price END,
                         min_stock  = COALESCE($2::numeric, min_stock),
                         unit       = CASE WHEN $3 <> '' THEN $3 ELSE unit END,
                         updated_at = NOW()
                     WHERE id = $4`,
                    [unitCost, minStock, unit, productId]
                );

                // Lấy giá nhập hiệu lực để tính total_cost
                const pInfo = await client.query('SELECT cost_price FROM products WHERE id = $1', [productId]);
                const effectiveCost = (unitCost != null && unitCost > 0) ? unitCost : (Number(pInfo.rows[0]?.cost_price) || 0);

                await client.query(
                    `INSERT INTO inventory_stock (product_id, on_hand, note, updated_at)
                     VALUES ($1, 0, '', NOW())
                     ON CONFLICT (product_id) DO NOTHING`,
                    [productId]
                );
                const curRes = await client.query(
                    `SELECT on_hand FROM inventory_stock WHERE product_id = $1 FOR UPDATE`,
                    [productId]
                );
                const prevOnHand = Number(curRes.rows[0].on_hand) || 0;

                let newOnHand = prevOnHand;
                let qtyChange = 0;
                if (mode === 'IN') {
                    qtyChange = qty;
                    newOnHand = prevOnHand + qty;
                } else if (mode === 'OUT') {
                    qtyChange = -qty;
                    newOnHand = prevOnHand - qty;
                } else {
                    qtyChange = qty - prevOnHand;
                    newOnHand = qty;
                }

                const totalCost = mode === 'IN' ? Math.round(qty * effectiveCost) : Math.round(Math.abs(qtyChange) * effectiveCost);

                await client.query(
                    `UPDATE inventory_stock
                     SET on_hand = $1,
                         note = CASE WHEN $2 <> '' THEN $2 ELSE note END,
                         updated_at = NOW()
                     WHERE product_id = $3`,
                    [newOnHand, note, productId]
                );

                await client.query(
                    `INSERT INTO inventory_movements (product_id, movement_type, qty_change, balance_after, unit_cost, total_cost, note, created_at)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
                    [productId, mode, qtyChange, newOnHand, effectiveCost, totalCost, note || (mode === 'IN' ? 'Nhập kho' : mode === 'OUT' ? 'Xuất kho thủ công' : 'Kiểm kê chốt tồn')]
                );

                await client.query('COMMIT');
                return res.status(200).json({ ok: true, productId, prevOnHand, newOnHand, qtyChange, unitCost: effectiveCost, totalCost });
            } catch (e) {
                await client.query('ROLLBACK');
                throw e;
            } finally {
                client.release();
            }
        }

        // ── PATCH: Cập nhật nhanh Đơn giá nhập trực tiếp trên bảng kho ──────
        if (req.method === 'PATCH') {
            const body = req.body || {};
            let productId = body.productId ? Number(body.productId) : null;
            const name    = String(body.productName || '').trim();
            const unit    = String(body.unit || 'Cái').trim() || 'Cái';
            const cost    = Math.max(0, Math.round(Number(body.costPrice) || 0));

            if (!productId && !name) {
                return res.status(400).json({ error: 'Thiếu thông tin sản phẩm' });
            }

            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                if (!productId) {
                    const f = await client.query('SELECT id FROM products WHERE LOWER(TRIM(name)) = LOWER($1) LIMIT 1', [name]);
                    if (f.rows.length) {
                        productId = f.rows[0].id;
                    } else {
                        const ins = await client.query(
                            `INSERT INTO products (name, unit, unit_price, cost_price, min_stock, created_at, updated_at)
                             VALUES ($1, $2, 0, $3, 0, NOW(), NOW()) RETURNING id`,
                            [name, unit, cost]
                        );
                        productId = ins.rows[0].id;
                        await client.query(
                            `INSERT INTO inventory_stock (product_id, on_hand, note, updated_at) VALUES ($1, 0, '', NOW()) ON CONFLICT DO NOTHING`,
                            [productId]
                        );
                        await client.query(
                            `UPDATE quote_items SET product_id = $1 WHERE product_id IS NULL AND LOWER(TRIM(item_name)) = LOWER($2)`,
                            [productId, name]
                        );
                    }
                }

                await client.query(
                    `UPDATE products SET cost_price = $1, updated_at = NOW() WHERE id = $2`,
                    [cost, productId]
                );
                await client.query('COMMIT');
                return res.status(200).json({ ok: true, productId, costPrice: cost });
            } catch (e) {
                await client.query('ROLLBACK');
                throw e;
            } finally {
                client.release();
            }
        }

        return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        console.error('[api/inventory]', err.message);
        return res.status(500).json({ error: err.message });
    }
};
