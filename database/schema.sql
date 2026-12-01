-- ============================================================================
-- Thanh Phát ERP – Neon PostgreSQL 3NF Schema (v2.0 – Zero JSONB)
-- 6 bảng chuẩn hóa 3NF, tối ưu băng thông và tính nhất quán dữ liệu.
-- Chạy qua: node scripts/migrate.js
-- ============================================================================

-- Sequences cho mã tự động
CREATE SEQUENCE IF NOT EXISTS customers_code_seq START 1;
CREATE SEQUENCE IF NOT EXISTS products_code_seq  START 1;

-- ── 1. Bảng Khách hàng (customers) ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customers (
    id         SERIAL      PRIMARY KEY,
    code       TEXT        UNIQUE NOT NULL DEFAULT ('KH' || lpad(nextval('customers_code_seq')::text, 5, '0')),
    name       TEXT        NOT NULL,
    phone      TEXT        NOT NULL DEFAULT '',
    address    TEXT        NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_phone_btree ON customers USING btree (phone);
CREATE INDEX IF NOT EXISTS idx_customers_name  ON customers USING btree (name);
CREATE INDEX IF NOT EXISTS idx_customers_name_lower_btree ON customers USING btree (LOWER(name));
CREATE INDEX IF NOT EXISTS idx_customers_updated_at_btree ON customers USING btree (updated_at DESC);

-- ── 2. Bảng Danh mục Sản phẩm (products) ────────────────────────────────────
CREATE TABLE IF NOT EXISTS products (
    id         SERIAL         PRIMARY KEY,
    code       TEXT           UNIQUE NOT NULL DEFAULT ('SP' || lpad(nextval('products_code_seq')::text, 5, '0')),
    name       TEXT           UNIQUE NOT NULL,
    unit       TEXT           NOT NULL DEFAULT 'Cái',
    unit_price BIGINT         NOT NULL DEFAULT 0,
    cost_price BIGINT         NOT NULL DEFAULT 0,
    min_stock  NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_name_lower_btree ON products USING btree (LOWER(name));
CREATE INDEX IF NOT EXISTS idx_products_name_lower_trim_btree ON products USING btree (LOWER(TRIM(name)));
CREATE INDEX IF NOT EXISTS idx_products_cost_price_btree ON products USING btree (cost_price);
CREATE INDEX IF NOT EXISTS idx_products_updated_at_btree ON products USING btree (updated_at DESC);

-- ── 3. Bảng Báo giá / Đơn hàng (quotes) – Không JSONB, không lặp info KH ───
CREATE TABLE IF NOT EXISTS quotes (
    id               TEXT           PRIMARY KEY,
    customer_id      INTEGER        REFERENCES customers(id) ON DELETE RESTRICT,
    quote_type       TEXT           NOT NULL DEFAULT 'cup',       -- 'cup' | 'other'
    order_status     TEXT           NOT NULL DEFAULT 'pending',   -- 'pending' | 'deposited' | 'no_deposit' | 'completed'
    vat_percent      NUMERIC(5, 2)  NOT NULL DEFAULT 0,
    deposit_disabled BOOLEAN        NOT NULL DEFAULT FALSE,
    deposit_percent  NUMERIC(5, 2)  NOT NULL DEFAULT 40,
    deposit_amount   BIGINT         NOT NULL DEFAULT 0,
    received_amount  BIGINT         NOT NULL DEFAULT 0,
    points_used      BIGINT         NOT NULL DEFAULT 0,
    subtotal         BIGINT         NOT NULL DEFAULT 0,
    discount_total   BIGINT         NOT NULL DEFAULT 0,
    total            BIGINT         NOT NULL DEFAULT 0,
    stock_deducted   BOOLEAN        NOT NULL DEFAULT FALSE,
    created_at       TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quotes_created_id_btree ON quotes USING btree (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_status_cust_btree ON quotes USING btree (order_status, customer_id);
CREATE INDEX IF NOT EXISTS idx_quotes_cust_status_btree ON quotes USING btree (customer_id, order_status);
CREATE INDEX IF NOT EXISTS idx_quotes_status_created_btree ON quotes USING btree (order_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_status_created_id_btree ON quotes USING btree (order_status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_stock_deducted_status_btree ON quotes USING btree (stock_deducted, order_status);
CREATE INDEX IF NOT EXISTS idx_quotes_updated_at_btree ON quotes USING btree (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_completed_tot_btree ON quotes USING btree (order_status, total) WHERE order_status = 'completed';

-- ── 4. Bảng Chi tiết Hàng hóa Báo giá (quote_items) – Chuẩn 1NF/3NF ────────
CREATE TABLE IF NOT EXISTS quote_items (
    id         SERIAL         PRIMARY KEY,
    quote_id   TEXT           NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
    product_id INTEGER        REFERENCES products(id) ON DELETE SET NULL,
    item_name  TEXT           NOT NULL,
    unit       TEXT           NOT NULL DEFAULT '',
    qty        NUMERIC(12, 2) NOT NULL DEFAULT 0,
    unit_price BIGINT         NOT NULL DEFAULT 0,
    discount   BIGINT         NOT NULL DEFAULT 0,
    line_total BIGINT         NOT NULL DEFAULT 0,
    sort_order SMALLINT       NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_quote_items_product_id ON quote_items USING btree (product_id);
CREATE INDEX IF NOT EXISTS idx_quote_items_item_name  ON quote_items USING btree (item_name);
CREATE INDEX IF NOT EXISTS idx_quote_items_qid_pid_btree ON quote_items USING btree (quote_id, product_id);
CREATE INDEX IF NOT EXISTS idx_quote_items_pid_qty_btree ON quote_items USING btree (product_id, qty) WHERE product_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_quote_items_name_lower_btree ON quote_items USING btree (LOWER(TRIM(item_name)));
CREATE INDEX IF NOT EXISTS idx_quote_items_pid_null_btree ON quote_items USING btree (quote_id) WHERE product_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_quote_items_sort_btree ON quote_items USING btree (quote_id, sort_order ASC, id ASC);

-- ── 5. Bảng Số dư Tồn kho Hiện tại (inventory_stock) ───────────────────────
CREATE TABLE IF NOT EXISTS inventory_stock (
    product_id INTEGER        PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
    on_hand    NUMERIC(12, 2) NOT NULL DEFAULT 0,
    note       TEXT           NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inv_stock_on_hand_btree ON inventory_stock USING btree (on_hand);

-- ── 6. Bảng Nhật ký Nhập / Xuất / Kiểm kê (inventory_movements) ────────────
CREATE TABLE IF NOT EXISTS inventory_movements (
    id            SERIAL         PRIMARY KEY,
    product_id    INTEGER        NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quote_id      TEXT           REFERENCES quotes(id) ON DELETE SET NULL,
    movement_type TEXT           NOT NULL,  -- 'IN' | 'OUT' | 'ADJUST' | 'ORDER_OUT' | 'ORDER_RETURN'
    qty_change    NUMERIC(12, 2) NOT NULL,
    balance_after NUMERIC(12, 2) NOT NULL,
    unit_cost     BIGINT         NOT NULL DEFAULT 0,
    total_cost    BIGINT         NOT NULL DEFAULT 0,
    note          TEXT           NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inv_mov_quote_id   ON inventory_movements USING btree (quote_id);
CREATE INDEX IF NOT EXISTS idx_inv_mov_created_at ON inventory_movements USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_mov_type_cost_btree ON inventory_movements USING btree (movement_type, total_cost);
CREATE INDEX IF NOT EXISTS idx_inv_mov_prod_created_btree ON inventory_movements USING btree (product_id, created_at DESC);

-- ── 7. Bảng Tài khoản Quản trị duy nhất (admin_users) ───────────────────────
CREATE TABLE IF NOT EXISTS admin_users (
    id            SERIAL      PRIMARY KEY,
    phone         TEXT        UNIQUE NOT NULL,
    name          TEXT        NOT NULL DEFAULT 'Quản trị viên',
    password_hash TEXT        NOT NULL,
    token_version INTEGER     NOT NULL DEFAULT 1,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 8. Bảng Bộ đếm mã báo giá theo năm (chống race condition) ───────────────
CREATE TABLE IF NOT EXISTS quote_counters (
    year2    TEXT    PRIMARY KEY,
    last_seq INTEGER NOT NULL DEFAULT 0
);

-- ── 9. Bảng Cấu hình hệ thống (lưu Zalo OAuth Token trên DB thay vì disk) ────
CREATE TABLE IF NOT EXISTS app_settings (
    key        TEXT        PRIMARY KEY,
    value      TEXT        NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
