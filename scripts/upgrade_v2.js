/**
 * scripts/upgrade_v2.js
 * --------------------------------------------------------------------------
 * Nâng cấp toàn vẹn DB Neon PostgreSQL:
 *  1. Tạo bảng admin_users, quote_counters, app_settings.
 *  2. Khởi tạo tài khoản quản trị duy nhất (0966767731) nếu bảng đang trống.
 *  3. Đồng bộ quote_counters từ dữ liệu bảng quotes hiện có.
 *  4. Dọn 8 B-Tree index trùng lặp để tăng tốc độ ghi (INSERT/UPDATE).
 * --------------------------------------------------------------------------
 */
require('dotenv').config();
const { getPool } = require('../api/_lib/db');
const { hashPassword } = require('../api/_lib/auth');

const DEFAULT_ADMIN_PHONE = process.env.INIT_ADMIN_PHONE || '0966767731';
const DEFAULT_ADMIN_PASS  = process.env.INIT_ADMIN_PASSWORD || 'Pain123456';
const DEFAULT_ADMIN_NAME  = 'Chủ xưởng Thanh Phát';

const REDUNDANT_INDEXES = [
    'idx_customers_code_btree',
    'idx_products_code_btree',
    'idx_products_name',
    'idx_quotes_created_at',
    'idx_quotes_status',
    'idx_quotes_customer_id',
    'idx_quote_items_quote_id',
    'idx_inv_mov_product_id',
];

async function run() {
    const pool = getPool();
    try {
        console.log('1. Tạo bảng admin_users, quote_counters, app_settings...');
        await pool.query(`
            CREATE TABLE IF NOT EXISTS admin_users (
                id            SERIAL      PRIMARY KEY,
                phone         TEXT        UNIQUE NOT NULL,
                name          TEXT        NOT NULL DEFAULT 'Quản trị viên',
                password_hash TEXT        NOT NULL,
                token_version INTEGER     NOT NULL DEFAULT 1,
                created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS quote_counters (
                year2    TEXT    PRIMARY KEY,
                last_seq INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS app_settings (
                key        TEXT        PRIMARY KEY,
                value      TEXT        NOT NULL DEFAULT '{}',
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
        `);

        console.log('2. Kiểm tra & khởi tạo tài khoản quản trị...');
        const { rows: existingAdmins } = await pool.query('SELECT id, phone FROM admin_users LIMIT 1');
        if (!existingAdmins.length) {
            const hash = hashPassword(DEFAULT_ADMIN_PASS);
            await pool.query(
                `INSERT INTO admin_users (phone, name, password_hash) VALUES ($1, $2, $3)`,
                [DEFAULT_ADMIN_PHONE, DEFAULT_ADMIN_NAME, hash]
            );
            console.log(`   -> Đã khởi tạo tài khoản admin: ${DEFAULT_ADMIN_PHONE}`);
        } else {
            console.log(`   -> Tài khoản admin đã tồn tại: ${existingAdmins[0].phone}`);
        }

        console.log('3. Đồng bộ bộ đếm mã báo giá quote_counters...');
        const { rows: quoteIds } = await pool.query(`SELECT id FROM quotes`);
        const maxByYear = new Map();
        for (const r of quoteIds) {
            const parts = String(r.id || '').split('.');
            if (parts.length === 2 && /^\d{2}$/.test(parts[0])) {
                const y2 = parts[0];
                const seq = parseInt(parts[1].replace(/^0+/, '') || '0', 10) || 0;
                if (seq > (maxByYear.get(y2) || 0)) maxByYear.set(y2, seq);
            }
        }
        for (const [y2, seq] of maxByYear.entries()) {
            await pool.query(
                `INSERT INTO quote_counters (year2, last_seq) VALUES ($1, $2)
                 ON CONFLICT (year2) DO UPDATE SET last_seq = GREATEST(quote_counters.last_seq, EXCLUDED.last_seq)`,
                [y2, seq]
            );
        }
        console.log(`   -> Đã đồng bộ ${maxByYear.size} năm báo giá.`);

        console.log('4. Dọn 8 B-Tree index trùng lặp...');
        for (const idx of REDUNDANT_INDEXES) {
            await pool.query(`DROP INDEX IF EXISTS ${idx}`);
        }
        console.log(`   -> Đã dọn sạch ${REDUNDANT_INDEXES.length} index thừa.`);

        console.log('HOÀN TẤT NÂNG CẤP DB v2!');
    } finally {
        await pool.end();
    }
}

run().catch(err => {
    console.error('Lỗi upgrade_v2:', err);
    process.exit(1);
});
