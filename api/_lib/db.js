/**
 * api/lib/db.js
 * Pool kết nối PostgreSQL (Neon) + các hàm helper dùng chung cho toàn bộ API 3NF.
 */
const { Pool } = require('pg');

let _pool;
function getPool() {
    if (!_pool) {
        _pool = new Pool({
            connectionString: process.env.DATABASE_URL,
            ssl: { rejectUnauthorized: false },
            max: process.env.VERCEL ? 4 : 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 5000,
        });
        _pool.on('error', err => {
            console.error('[pg pool] unexpected idle client error:', err.message);
        });
    }
    return _pool;
}

const VALID_ORDER_STATUSES = new Set(['pending', 'deposited', 'no_deposit', 'completed']);

function cors(res, methods = 'GET, POST, PUT, PATCH, DELETE, OPTIONS', req = null) {
    const origin = req && req.headers && req.headers.origin;
    const allowedRaw = process.env.ALLOWED_ORIGINS || '';
    if (origin) {
        const allowList = allowedRaw.split(',').map(s => s.trim()).filter(Boolean);
        const isAllowed = !allowList.length || allowList.includes(origin);
        if (isAllowed) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Access-Control-Allow-Credentials', 'true');
            res.setHeader('Vary', 'Origin');
        }
    }
    res.setHeader('Access-Control-Allow-Methods', methods);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    // Chống cache tuyệt đối cho mọi API (đảm bảo đồng bộ tức thì giữa Máy A và Máy B)
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
}

function sendServerError(res, tag, err) {
    console.error(`[${tag}]`, err && err.message ? err.message : err);
    return res.status(500).json({ error: 'Lỗi hệ thống. Vui lòng thử lại sau.' });
}

/**
 * Chuẩn hóa số tiền thực thu & công nợ từ một dòng quote.
 * Quy ước duy nhất (Single Source of Truth):
 *  - completed  : received = total, debt = 0
 *  - deposited  : received = received_amount (>0) || deposit_amount, debt = max(0, total - received)
 *  - no_deposit : received = 0, debt = total
 *  - pending    : received = 0, debt = 0
 */
function normalizePayment(orderStatus, total, depositAmount, receivedAmount) {
    const st  = orderStatus || 'pending';
    const tot = Math.max(0, Math.round(Number(total) || 0));
    let dep   = Math.max(0, Math.round(Number(depositAmount) || 0));
    let rec   = Math.max(0, Math.round(Number(receivedAmount) || 0));
    let debt  = 0;

    if (st === 'completed') {
        rec  = tot;
        debt = 0;
    } else if (st === 'deposited') {
        if (dep <= 0 && rec > 0) dep = rec;
        if (dep <= 0) dep = Math.round(tot * 0.4);
        rec  = dep;
        debt = Math.max(0, tot - rec);
    } else if (st === 'no_deposit') {
        dep  = 0;
        rec  = 0;
        debt = tot;
    } else {
        rec  = 0;
        debt = 0;
    }

    return { orderStatus: st, total: tot, depositAmount: dep, receivedAmount: rec, debt };
}

/** Ánh xạ dòng SQL JOIN quotes+customers → object JS gọn nhẹ cho frontend */
function rowToQuote(row, items) {
    const pay = normalizePayment(row.order_status, row.total, row.deposit_amount, row.received_amount);
    const out = {
        id:              row.id,
        quoteNumber:     row.id,
        customerId:      row.customer_id != null ? Number(row.customer_id) : null,
        customerCode:    row.customer_code    || '',
        customerName:    row.customer_name    || '',
        customerPhone:   row.customer_phone   || '',
        customerAddress: row.customer_address || '',
        customerPoints:  row.customer_points != null ? Math.max(0, Number(row.customer_points) || 0) : 0,
        quoteType:       row.quote_type       || 'cup',
        orderStatus:     pay.orderStatus,
        vatPercent:      Number(row.vat_percent) || 0,
        depositDisabled: !!row.deposit_disabled,
        depositPercent:  Number(row.deposit_percent) || 40,
        depositAmount:   pay.depositAmount,
        receivedAmount:  pay.receivedAmount,
        debtAmount:      pay.debt,
        paid:            pay.orderStatus === 'completed',
        depositConfirmed:pay.orderStatus === 'deposited' || (pay.orderStatus === 'completed' && pay.depositAmount > 0),
        pointsUsed:      Number(row.points_used) || 0,
        subtotal:        Number(row.subtotal) || 0,
        discountTotal:   Number(row.discount_total) || 0,
        total:           pay.total,
        balance:         pay.debt,
        stockDeducted:   !!row.stock_deducted,
        createdAt:       row.created_at ? new Date(row.created_at).toISOString() : '',
        savedAt:         row.updated_at ? new Date(row.updated_at).toISOString() : '',
        updatedAt:       row.updated_at ? new Date(row.updated_at).toISOString() : '',
    };
    if (Array.isArray(items)) {
        out.items = items.map(it => ({
            id:             it.id,
            productId:      it.product_id != null ? Number(it.product_id) : null,
            name:           it.item_name || '',
            unit:           it.unit || '',
            qty:            Number(it.qty) || 0,
            price:          Number(it.unit_price) || 0,
            priceThousands: Math.round((Number(it.unit_price) || 0) / 1000),
            discount:       Number(it.discount) || 0,
            lineTotal:      Number(it.line_total) || 0,
        }));
    }
    return out;
}

/**
 * Tìm hoặc tạo khách hàng trong bảng customers (chuẩn 3NF, ưu tiên khớp theo SĐT).
 */
async function upsertCustomerInTx(client, { code, name, phone, address }) {
    const cleanPhone = String(phone || '').trim();
    const cleanName  = String(name  || '').trim() || 'Khách lẻ';
    const cleanAddr  = String(address || '').trim();
    const cleanCode  = String(code || '').trim();

    let existing = null;
    if (cleanPhone) {
        const r = await client.query('SELECT id, code FROM customers WHERE phone = $1 LIMIT 1', [cleanPhone]);
        if (r.rows.length) existing = r.rows[0];
    }
    if (!existing && cleanCode) {
        const r = await client.query('SELECT id, code FROM customers WHERE code = $1 LIMIT 1', [cleanCode]);
        if (r.rows.length) existing = r.rows[0];
    }
    if (!existing && !cleanPhone) {
        const r = await client.query('SELECT id, code FROM customers WHERE LOWER(name) = LOWER($1) AND phone = \'\' LIMIT 1', [cleanName]);
        if (r.rows.length) existing = r.rows[0];
    }

    if (existing) {
        await client.query(
            `UPDATE customers
             SET name = CASE WHEN $1 <> '' THEN $1 ELSE name END,
                 phone = CASE WHEN $2 <> '' THEN $2 ELSE phone END,
                 address = CASE WHEN $3 <> '' THEN $3 ELSE address END,
                 updated_at = NOW()
             WHERE id = $4`,
            [cleanName, cleanPhone, cleanAddr, existing.id]
        );
        return existing;
    }

    if (cleanCode) {
        const ins = await client.query(
            `INSERT INTO customers (code, name, phone, address, created_at, updated_at)
             VALUES ($1, $2, $3, $4, NOW(), NOW())
             ON CONFLICT (code) DO UPDATE SET
                 name = EXCLUDED.name,
                 phone = EXCLUDED.phone,
                 address = EXCLUDED.address,
                 updated_at = NOW()
             RETURNING id, code`,
            [cleanCode, cleanName, cleanPhone, cleanAddr]
        );
        return ins.rows[0];
    }

    const ins = await client.query(
        `INSERT INTO customers (name, phone, address, created_at, updated_at)
         VALUES ($1, $2, $3, NOW(), NOW())
         RETURNING id, code`,
        [cleanName, cleanPhone, cleanAddr]
    );
    return ins.rows[0];
}

/**
 * Tự động trừ hoặc hoàn trả tồn kho cho 1 báo giá trong transaction.
 * @param {object} client PG client đang ở trong transaction
 * @param {string} quoteId
 * @param {'deduct'|'return'} action
 */
async function applyQuoteStockInTx(client, quoteId, action) {
    const itemsRes = await client.query(
        `SELECT qi.id AS qi_id, qi.product_id, qi.item_name, qi.qty,
                p.id AS matched_product_id, COALESCE(p.cost_price, 0) AS cost_price
         FROM quote_items qi
         LEFT JOIN products p ON p.id = qi.product_id OR (qi.product_id IS NULL AND LOWER(TRIM(p.name)) = LOWER(TRIM(qi.item_name)))
         WHERE qi.quote_id = $1`,
        [quoteId]
    );

    const sign = action === 'deduct' ? -1 : 1;
    const movType = action === 'deduct' ? 'ORDER_OUT' : 'ORDER_RETURN';
    const noteText = action === 'deduct'
        ? `Xuất kho tự động khi hoàn thành đơn ${quoteId}`
        : `Hoàn trả tồn kho do hoàn tác/điều chỉnh đơn ${quoteId}`;

    // Gom theo product_id và lưu lại cost_price; backfill product_id nếu dòng chưa gắn
    const grouped = new Map();
    for (const row of itemsRes.rows) {
        const pid = Number(row.product_id || row.matched_product_id) || 0;
        const qty = Number(row.qty) || 0;
        if (!pid || qty <= 0) continue;
        if (!row.product_id && row.matched_product_id) {
            await client.query(`UPDATE quote_items SET product_id = $1 WHERE id = $2`, [pid, row.qi_id]);
        }
        const prev = grouped.get(pid) || { qty: 0, costPrice: Number(row.cost_price) || 0 };
        prev.qty += qty;
        grouped.set(pid, prev);
    }

    // Sắp xếp tăng dần theo product_id để chống deadlock khi nhiều đơn chốt cùng lúc
    const sortedEntries = Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);

    for (const [productId, info] of sortedEntries) {
        const delta = sign * info.qty;
        const unitCost = Math.max(0, Math.round(info.costPrice || 0));
        const totalCost = Math.round(info.qty * unitCost);
        await client.query(
            `INSERT INTO inventory_stock (product_id, on_hand, note, updated_at)
             VALUES ($1, 0, '', NOW())
             ON CONFLICT (product_id) DO NOTHING`,
            [productId]
        );
        const upd = await client.query(
            `UPDATE inventory_stock
             SET on_hand = on_hand + $1, updated_at = NOW()
             WHERE product_id = $2
             RETURNING on_hand`,
            [delta, productId]
        );
        const newBal = Number(upd.rows[0].on_hand) || 0;
        await client.query(
            `INSERT INTO inventory_movements (product_id, quote_id, movement_type, qty_change, balance_after, unit_cost, total_cost, note, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
            [productId, quoteId, movType, delta, newBal, unitCost, totalCost, noteText]
        );
    }

    await client.query(
        `UPDATE quotes SET stock_deducted = $1 WHERE id = $2`,
        [action === 'deduct', quoteId]
    );
}

module.exports = {
    getPool,
    cors,
    VALID_ORDER_STATUSES,
    sendServerError,
    normalizePayment,
    rowToQuote,
    upsertCustomerInTx,
    applyQuoteStockInTx,
};
