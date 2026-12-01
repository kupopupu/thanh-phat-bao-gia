/**
 * api/reports.js
 * Trung Tâm Thống Kê & Báo Cáo SQL (Server-side Aggregation – Giảm >90% băng thông Neon)
 * GET /api/reports?tab=overview|products|customers|trends&from=YYYY-MM-DD&to=YYYY-MM-DD&year=2026&includePending=0|1
 * GET /api/reports?tab=month_detail&month=YYYY-MM
 */
const { getPool, cors, sendServerError } = require('./_lib/db');
const { requireAuth } = require('./_lib/auth');

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function addDaysIso(isoDate, days) {
    const d = new Date(isoDate + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

/**
 * Tạo điều kiện lọc ngày sargable (dùng trực tiếp B-Tree index trên created_at theo giờ Việt Nam +07:00)
 */
function buildDateFilter(from, to, alias = 'q') {
    const conds = [];
    const params = [];
    if (from && ISO_DATE_RE.test(from)) {
        params.push(`${from}T00:00:00+07:00`);
        conds.push(`${alias}.created_at >= $${params.length}::timestamptz`);
    }
    if (to && ISO_DATE_RE.test(to)) {
        params.push(`${addDaysIso(to, 1)}T00:00:00+07:00`);
        conds.push(`${alias}.created_at < $${params.length}::timestamptz`);
    }
    return { whereSql: conds.length ? `WHERE ${conds.join(' AND ')}` : '', params };
}

function getPreviousDateRange(from, to) {
    if (!from || !to) return null;
    const d1 = new Date(from + 'T00:00:00Z');
    const d2 = new Date(to + 'T00:00:00Z');
    if (isNaN(d1) || isNaN(d2)) return null;
    const days = Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
    const prevEnd = new Date(d1.getTime() - 86400000);
    const prevStart = new Date(prevEnd.getTime() - (days - 1) * 86400000);
    const fmt = d => d.toISOString().slice(0, 10);
    return { from: fmt(prevStart), to: fmt(prevEnd) };
}

async function queryKpis(pool, from, to) {
    const { whereSql, params } = buildDateFilter(from, to, 'q');
    const { rows } = await pool.query(`
        SELECT
            COUNT(*)::int AS total_count,
            COALESCE(SUM(q.total), 0)::bigint AS total_pipeline,
            COUNT(*) FILTER (WHERE q.order_status <> 'pending')::int AS confirmed_count,
            COALESCE(SUM(q.total) FILTER (WHERE q.order_status <> 'pending'), 0)::bigint AS total_confirmed,
            COALESCE(SUM(
                CASE
                    WHEN q.order_status = 'completed' THEN q.total
                    WHEN q.order_status = 'deposited' THEN q.received_amount
                    ELSE 0
                END
            ), 0)::bigint AS received,
            COALESCE(SUM(
                CASE
                    WHEN q.order_status = 'deposited'  THEN GREATEST(0, q.total - q.received_amount)
                    WHEN q.order_status = 'no_deposit' THEN q.total
                    ELSE 0
                END
            ), 0)::bigint AS total_debt
        FROM quotes q
        ${whereSql}
    `, params);
    const r = rows[0];
    const totalCount     = Number(r.total_count) || 0;
    const confirmedCount = Number(r.confirmed_count) || 0;
    const totalConfirmed = Number(r.total_confirmed) || 0;
    const totalDebt      = Number(r.total_debt) || 0;
    return {
        totalCount,
        totalPipeline: Number(r.total_pipeline) || 0,
        confirmedCount,
        totalConfirmed,
        received:      Number(r.received) || 0,
        totalDebt,
        winRate:       totalCount > 0 ? Math.round((confirmedCount / totalCount) * 100) : 0,
        aov:           confirmedCount > 0 ? Math.round(totalConfirmed / confirmedCount) : 0,
        debtRatio:     totalConfirmed > 0 ? Math.round((totalDebt / totalConfirmed) * 100) : 0,
    };
}

module.exports = async function handler(req, res) {
    cors(res, 'GET, OPTIONS', req);
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const user = await requireAuth(req, res);
    if (!user) return;

    const pool = getPool();
    const tab  = String(req.query.tab || 'overview').trim();
    const from = String(req.query.from || '').trim();
    const to   = String(req.query.to || '').trim();

    if ((from && !ISO_DATE_RE.test(from)) || (to && !ISO_DATE_RE.test(to))) {
        return res.status(400).json({ error: 'Định dạng ngày không hợp lệ (YYYY-MM-DD)' });
    }

    try {
        // ── TAB 1: TỔNG QUAN & KPIs (Chạy song song toàn bộ truy vấn) ─────────
        if (tab === 'overview') {
            const prevRange = getPreviousDateRange(from, to);
            const { whereSql, params } = buildDateFilter(from, to, 'q');

            let groupByMonth = false;
            if (!from || !to) {
                groupByMonth = true;
            } else {
                const diffDays = (new Date(to) - new Date(from)) / 86400000;
                if (diffDays > 62) groupByMonth = true;
            }

            const bucketExpr = groupByMonth
                ? `TO_CHAR(q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`
                : `TO_CHAR(q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`;

            const [
                kpis,
                prevKpis,
                stRes,
                seriesRes,
                topProdRes,
                topDebtorRes,
                whAlertRes,
                listRes,
            ] = await Promise.all([
                queryKpis(pool, from, to),
                prevRange ? queryKpis(pool, prevRange.from, prevRange.to) : Promise.resolve(null),
                pool.query(`
                    SELECT
                        q.order_status AS status,
                        COUNT(*)::int AS count,
                        COALESCE(SUM(q.total), 0)::bigint AS sum_total
                    FROM quotes q
                    ${whereSql}
                    GROUP BY q.order_status
                `, params),
                pool.query(`
                    SELECT
                        ${bucketExpr} AS bucket,
                        COALESCE(SUM(q.total) FILTER (WHERE q.order_status <> 'pending'), 0)::bigint AS confirmed,
                        COALESCE(SUM(
                            CASE
                                WHEN q.order_status = 'completed' THEN q.total
                                WHEN q.order_status = 'deposited' THEN q.received_amount
                                ELSE 0
                            END
                        ), 0)::bigint AS received,
                        COUNT(*)::int AS count
                    FROM quotes q
                    ${whereSql}
                    GROUP BY 1
                    ORDER BY 1 ASC
                `, params),
                pool.query(`
                    SELECT
                        TRIM(qi.item_name) AS name,
                        COALESCE(SUM(qi.line_total), 0)::bigint AS revenue
                    FROM quote_items qi
                    INNER JOIN quotes q ON q.id = qi.quote_id
                    ${whereSql ? whereSql + ` AND q.order_status <> 'pending'` : `WHERE q.order_status <> 'pending'`}
                    GROUP BY TRIM(qi.item_name)
                    ORDER BY revenue DESC
                    LIMIT 1
                `, params),
                pool.query(`
                    SELECT
                        c.name,
                        COALESCE(SUM(
                            CASE
                                WHEN q.order_status = 'deposited'  THEN GREATEST(0, q.total - q.received_amount)
                                WHEN q.order_status = 'no_deposit' THEN q.total
                                ELSE 0
                            END
                        ), 0)::bigint AS debt
                    FROM quotes q
                    INNER JOIN customers c ON c.id = q.customer_id
                    ${whereSql}
                    GROUP BY c.id, c.name
                    HAVING SUM(
                        CASE
                            WHEN q.order_status = 'deposited'  THEN GREATEST(0, q.total - q.received_amount)
                            WHEN q.order_status = 'no_deposit' THEN q.total
                            ELSE 0
                        END
                    ) > 0
                    ORDER BY debt DESC
                    LIMIT 1
                `, params),
                pool.query(`
                    SELECT COUNT(*)::int AS deficit_count
                    FROM (
                        SELECT qi.product_id, SUM(qi.qty) AS reserved
                        FROM quote_items qi
                        INNER JOIN quotes qt ON qt.id = qi.quote_id
                        WHERE qt.order_status IN ('deposited', 'no_deposit') AND qi.product_id IS NOT NULL
                        GROUP BY qi.product_id
                    ) r
                    LEFT JOIN inventory_stock s ON s.product_id = r.product_id
                    WHERE r.reserved > COALESCE(s.on_hand, 0)
                `),
                pool.query(`
                    SELECT
                        q.id, q.order_status, q.total, q.received_amount, q.deposit_amount,
                        TO_CHAR(q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS created_date,
                        c.name AS customer_name, c.phone AS customer_phone
                    FROM quotes q
                    LEFT JOIN customers c ON c.id = q.customer_id
                    ${whereSql}
                    ORDER BY q.created_at DESC
                    LIMIT 50
                `, params),
            ]);

            return res.status(200).json({
                kpis,
                prevKpis,
                groupByMonth,
                series: seriesRes.rows.map(r => ({
                    bucket:    r.bucket,
                    confirmed: Number(r.confirmed) || 0,
                    received:  Number(r.received) || 0,
                    count:     Number(r.count) || 0,
                })),
                statusBreakdown: stRes.rows.map(r => ({
                    status: r.status,
                    count:  Number(r.count) || 0,
                    total:  Number(r.sum_total) || 0,
                })),
                topProduct: topProdRes.rows[0] ? {
                    name:    topProdRes.rows[0].name,
                    revenue: Number(topProdRes.rows[0].revenue) || 0,
                } : null,
                topDebtor: topDebtorRes.rows[0] ? {
                    name: topDebtorRes.rows[0].name,
                    debt: Number(topDebtorRes.rows[0].debt) || 0,
                } : null,
                warehouseDeficitCount: Number(whAlertRes.rows[0].deficit_count) || 0,
                quotes: listRes.rows.map(r => {
                    const tot = Number(r.total) || 0;
                    const rec = r.order_status === 'completed' ? tot : (r.order_status === 'deposited' ? Number(r.received_amount) || 0 : 0);
                    const debt = r.order_status === 'pending' ? 0 : Math.max(0, tot - rec);
                    return {
                        id:            r.id,
                        customerName:  r.customer_name || 'Khách lẻ',
                        customerPhone: r.customer_phone || '',
                        orderStatus:   r.order_status,
                        createdDate:   r.created_date,
                        total:         tot,
                        received:      rec,
                        debt,
                    };
                }),
            });
        }

        // ── TAB 2: HIỆU QUẢ SẢN PHẨM (kèm tồn kho khả dụng) ─────────────────
        if (tab === 'products') {
            const includePending = req.query.includePending === '1';
            const { whereSql, params } = buildDateFilter(from, to, 'q');
            const statusCond = includePending ? '' : `q.order_status <> 'pending'`;
            const finalWhere = [whereSql.replace(/^WHERE\s+/i, ''), statusCond].filter(Boolean).join(' AND ');

            const { rows } = await pool.query(`
                WITH prod_sales AS (
                    SELECT
                        qi.product_id,
                        TRIM(qi.item_name) AS name,
                        COALESCE(NULLIF(MAX(qi.unit), ''), 'Cái') AS unit,
                        SUM(qi.qty) AS total_qty,
                        SUM(qi.line_total)::bigint AS total_revenue,
                        COUNT(DISTINCT qi.quote_id)::int AS order_count
                    FROM quote_items qi
                    INNER JOIN quotes q ON q.id = qi.quote_id
                    ${finalWhere ? 'WHERE ' + finalWhere : ''}
                    GROUP BY qi.product_id, TRIM(qi.item_name)
                ),
                reserved_now AS (
                    SELECT qi.product_id, SUM(qi.qty) AS reserved
                    FROM quote_items qi
                    INNER JOIN quotes qt ON qt.id = qi.quote_id
                    WHERE qt.order_status IN ('deposited', 'no_deposit') AND qi.product_id IS NOT NULL
                    GROUP BY qi.product_id
                )
                SELECT
                    ps.*,
                    COALESCE(s.on_hand, 0) AS on_hand,
                    COALESCE(rn.reserved, 0) AS reserved
                FROM prod_sales ps
                LEFT JOIN inventory_stock s ON s.product_id = ps.product_id
                LEFT JOIN reserved_now rn ON rn.product_id = ps.product_id
                ORDER BY ps.total_revenue DESC
            `, params);

            const list = rows.map(r => {
                const onHand   = Number(r.on_hand) || 0;
                const reserved = Number(r.reserved) || 0;
                return {
                    productId:    r.product_id != null ? Number(r.product_id) : null,
                    name:         r.name,
                    unit:         r.unit,
                    totalQty:     Number(r.total_qty) || 0,
                    totalRevenue: Number(r.total_revenue) || 0,
                    orderCount:   Number(r.order_count) || 0,
                    onHand,
                    reserved,
                    available:    onHand - reserved,
                };
            });

            const grandTotalRevenue = list.reduce((s, x) => s + x.totalRevenue, 0);
            const byRevenue  = list.slice(0, 15).map(x => ({
                ...x,
                sharePct: grandTotalRevenue > 0 ? Math.round((x.totalRevenue / grandTotalRevenue) * 1000) / 10 : 0,
            }));
            const byQuantity = [...list].sort((a, b) => b.totalQty - a.totalQty).slice(0, 10);

            return res.status(200).json({
                totalProducts: list.length,
                grandTotalRevenue,
                includePending,
                byRevenue,
                byQuantity,
            });
        }

        // ── TAB 3: KHÁCH HÀNG & CÔNG NỢ (Chạy song song 2 truy vấn) ─────────
        if (tab === 'customers') {
            const { whereSql, params } = buildDateFilter(from, to, 'q');

            const [{ rows }, debtQuotesRes] = await Promise.all([
                pool.query(`
                    SELECT
                        c.id,
                        c.code,
                        c.name,
                        c.phone,
                        COUNT(q.id) FILTER (WHERE q.order_status <> 'pending')::int AS confirmed_count,
                        COALESCE(SUM(q.total) FILTER (WHERE q.order_status <> 'pending'), 0)::bigint AS confirmed_spent,
                        COALESCE(SUM(
                            CASE
                                WHEN q.order_status = 'completed' THEN q.total
                                WHEN q.order_status = 'deposited' THEN q.received_amount
                                ELSE 0
                            END
                        ), 0)::bigint AS total_received,
                        COALESCE(SUM(
                            CASE
                                WHEN q.order_status = 'deposited'  THEN GREATEST(0, q.total - q.received_amount)
                                WHEN q.order_status = 'no_deposit' THEN q.total
                                ELSE 0
                            END
                        ), 0)::bigint AS total_debt,
                        MAX(TO_CHAR(q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')) AS last_date
                    FROM quotes q
                    INNER JOIN customers c ON c.id = q.customer_id
                    ${whereSql}
                    GROUP BY c.id, c.code, c.name, c.phone
                    ORDER BY confirmed_spent DESC
                `, params),
                pool.query(`
                    SELECT
                        q.id,
                        q.customer_id,
                        q.order_status,
                        q.total,
                        q.received_amount,
                        TO_CHAR(q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS created_date
                    FROM quotes q
                    ${whereSql ? whereSql + ` AND ` : `WHERE `}
                        ((q.order_status = 'deposited' AND q.total > q.received_amount) OR q.order_status = 'no_deposit')
                    ORDER BY q.created_at DESC
                `, params),
            ]);

            const debtByCust = new Map();
            debtQuotesRes.rows.forEach(r => {
                const cid = Number(r.customer_id);
                if (!debtByCust.has(cid)) debtByCust.set(cid, []);
                const tot = Number(r.total) || 0;
                const rec = r.order_status === 'deposited' ? Number(r.received_amount) || 0 : 0;
                debtByCust.get(cid).push({
                    id:          r.id,
                    date:        r.created_date,
                    orderStatus: r.order_status,
                    total:       tot,
                    received:    rec,
                    debt:        Math.max(0, tot - rec),
                });
            });

            const list = rows.map(r => {
                const id = Number(r.id);
                return {
                    id,
                    code:           r.code || '',
                    name:           r.name || 'Khách lẻ',
                    phone:          r.phone || '',
                    confirmedCount: Number(r.confirmed_count) || 0,
                    confirmedSpent: Number(r.confirmed_spent) || 0,
                    totalReceived:  Number(r.total_received) || 0,
                    totalDebt:      Number(r.total_debt) || 0,
                    lastDate:       r.last_date || '',
                    debtQuotes:     debtByCust.get(id) || [],
                };
            });

            const topVip = list.filter(c => c.confirmedSpent > 0).sort((a, b) => b.confirmedSpent - a.confirmedSpent);
            const debtRanking = list.filter(c => c.totalDebt > 0).sort((a, b) => b.totalDebt - a.totalDebt);
            const totalAllSpend = topVip.reduce((s, c) => s + c.confirmedSpent, 0);
            const top20Count = topVip.length > 0 ? Math.max(1, Math.ceil(topVip.length * 0.2)) : 0;
            const top20Spend = topVip.slice(0, top20Count).reduce((s, c) => s + c.confirmedSpent, 0);
            const paretoRatio = totalAllSpend > 0 ? Math.round((top20Spend / totalAllSpend) * 100) : 0;

            return res.status(200).json({
                topVip: topVip.slice(0, 20),
                debtRanking,
                paretoRatio,
                top20Count,
                totalVipCount: topVip.length,
            });
        }

        // ── TAB 4: XU HƯỚNG 12 THÁNG (Tách bạch Doanh thu chốt vs Thực thu) ─
        if (tab === 'trends') {
            const year = parseInt(req.query.year, 10) || new Date().getFullYear();
            const { rows } = await pool.query(`
                SELECT
                    EXTRACT(MONTH FROM (q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS m,
                    COUNT(*)::int AS total_count,
                    COUNT(*) FILTER (WHERE q.order_status <> 'pending')::int AS confirmed_count,
                    COALESCE(SUM(q.total) FILTER (WHERE q.order_status <> 'pending'), 0)::bigint AS confirmed_revenue,
                    COALESCE(SUM(q.total) FILTER (WHERE q.order_status = 'pending'), 0)::bigint AS pending_pipeline,
                    COALESCE(SUM(
                        CASE
                            WHEN q.order_status = 'completed' THEN q.total
                            WHEN q.order_status = 'deposited' THEN q.received_amount
                            ELSE 0
                        END
                    ), 0)::bigint AS received,
                    COALESCE(SUM(
                        CASE
                            WHEN q.order_status = 'deposited'  THEN GREATEST(0, q.total - q.received_amount)
                            WHEN q.order_status = 'no_deposit' THEN q.total
                            ELSE 0
                        END
                    ), 0)::bigint AS debt
                FROM quotes q
                WHERE EXTRACT(YEAR FROM (q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')) = $1
                GROUP BY 1
                ORDER BY 1 ASC
            `, [year]);

            const byM = new Map(rows.map(r => [Number(r.m), r]));
            const months = [];
            for (let m = 1; m <= 12; m++) {
                const r = byM.get(m);
                const mm = String(m).padStart(2, '0');
                months.push({
                    key:              `${year}-${mm}`,
                    month:            m,
                    label:            `T${m}`,
                    totalCount:       r ? Number(r.total_count) : 0,
                    confirmedCount:   r ? Number(r.confirmed_count) : 0,
                    confirmedRevenue: r ? Number(r.confirmed_revenue) : 0,
                    pendingPipeline:  r ? Number(r.pending_pipeline) : 0,
                    received:         r ? Number(r.received) : 0,
                    debt:             r ? Number(r.debt) : 0,
                });
            }

            return res.status(200).json({ year, months });
        }

        // ── CHI TIẾT 1 THÁNG (Click vào cột trên Tab 4) ─────────────────────
        if (tab === 'month_detail') {
            const monthKey = String(req.query.month || '').trim(); // YYYY-MM
            if (!/^\d{4}-\d{2}$/.test(monthKey)) {
                return res.status(400).json({ error: 'Tháng không hợp lệ (YYYY-MM)' });
            }
            const { rows } = await pool.query(`
                SELECT
                    q.id, q.order_status, q.total, q.received_amount,
                    TO_CHAR(q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS created_date,
                    c.name AS customer_name
                FROM quotes q
                LEFT JOIN customers c ON c.id = q.customer_id
                WHERE TO_CHAR(q.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM') = $1
                ORDER BY q.created_at DESC
            `, [monthKey]);

            return res.status(200).json({
                month: monthKey,
                quotes: rows.map(r => {
                    const tot  = Number(r.total) || 0;
                    const rec  = r.order_status === 'completed' ? tot : (r.order_status === 'deposited' ? Number(r.received_amount) || 0 : 0);
                    const debt = r.order_status === 'pending' ? 0 : Math.max(0, tot - rec);
                    return {
                        id:           r.id,
                        customerName: r.customer_name || 'Khách lẻ',
                        orderStatus:  r.order_status,
                        createdDate:  r.created_date,
                        total:        tot,
                        received:     rec,
                        debt,
                    };
                }),
            });
        }

        return res.status(400).json({ error: 'Tab báo cáo không hợp lệ' });
    } catch (err) {
        console.error('[api/reports]', err.message);
        return res.status(500).json({ error: err.message });
    }
};
