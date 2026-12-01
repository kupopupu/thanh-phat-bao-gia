require('dotenv').config();
const { getPool } = require('../api/_lib/db');

async function createOptimizedBtreeIndexes() {
    const pool = getPool();
    console.log('🚀 Creating comprehensive B-Tree indexes on Neon PostgreSQL...');

    const indexes = [
        // ── 1. Quotes Indexes ───────────────────────────────────────────
        {
            name: 'idx_quotes_order_status_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quotes_order_status_btree ON quotes USING btree (order_status);`
        },
        {
            name: 'idx_quotes_created_id_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quotes_created_id_btree ON quotes USING btree (created_at DESC, id DESC);`
        },
        {
            name: 'idx_quotes_status_cust_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quotes_status_cust_btree ON quotes USING btree (order_status, customer_id);`
        },
        {
            name: 'idx_quotes_cust_status_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quotes_cust_status_btree ON quotes USING btree (customer_id, order_status);`
        },
        {
            name: 'idx_quotes_status_created_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quotes_status_created_btree ON quotes USING btree (order_status, created_at DESC);`
        },
        {
            name: 'idx_quotes_completed_tot_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quotes_completed_tot_btree ON quotes USING btree (order_status, total) WHERE order_status = 'completed';`
        },

        // ── 2. Quote Items Indexes ───────────────────────────────────────
        {
            name: 'idx_quote_items_qid_pid_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quote_items_qid_pid_btree ON quote_items USING btree (quote_id, product_id);`
        },
        {
            name: 'idx_quote_items_pid_qty_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quote_items_pid_qty_btree ON quote_items USING btree (product_id, qty) WHERE product_id IS NOT NULL;`
        },
        {
            name: 'idx_quote_items_name_lower_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quote_items_name_lower_btree ON quote_items USING btree (LOWER(TRIM(item_name)));`
        },
        {
            name: 'idx_quote_items_pid_null_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quote_items_pid_null_btree ON quote_items USING btree (quote_id) WHERE product_id IS NULL;`
        },
        {
            name: 'idx_quote_items_sort_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_quote_items_sort_btree ON quote_items USING btree (quote_id, sort_order ASC, id ASC);`
        },

        // ── 3. Customers Indexes ─────────────────────────────────────────
        {
            name: 'idx_customers_name_lower_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_customers_name_lower_btree ON customers USING btree (LOWER(name));`
        },
        {
            name: 'idx_customers_phone_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_customers_phone_btree ON customers USING btree (phone);`
        },
        {
            name: 'idx_customers_code_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_customers_code_btree ON customers USING btree (code);`
        },

        // ── 4. Products Indexes ──────────────────────────────────────────
        {
            name: 'idx_products_name_lower_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_products_name_lower_btree ON products USING btree (LOWER(name));`
        },
        {
            name: 'idx_products_code_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_products_code_btree ON products USING btree (code);`
        },
        {
            name: 'idx_products_cost_price_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_products_cost_price_btree ON products USING btree (cost_price);`
        },

        // ── 5. Inventory Stock & Movements Indexes ───────────────────────
        {
            name: 'idx_inv_stock_on_hand_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_inv_stock_on_hand_btree ON inventory_stock USING btree (on_hand);`
        },
        {
            name: 'idx_inv_mov_type_cost_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_inv_mov_type_cost_btree ON inventory_movements USING btree (movement_type, total_cost);`
        },
        {
            name: 'idx_inv_mov_prod_created_btree',
            sql: `CREATE INDEX IF NOT EXISTS idx_inv_mov_prod_created_btree ON inventory_movements USING btree (product_id, created_at DESC);`
        },
    ];

    for (const idx of indexes) {
        console.time(`  [INDEX] ${idx.name}`);
        await pool.query(idx.sql);
        console.timeEnd(`  [INDEX] ${idx.name}`);
    }

    console.log('✅ All B-Tree indexes created successfully!');
    process.exit(0);
}

createOptimizedBtreeIndexes().catch(err => {
    console.error('❌ Error creating indexes:', err);
    process.exit(1);
});
