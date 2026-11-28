/**
 * scripts/migrate.js
 * Chuyển đổi an toàn Neon PostgreSQL từ schema cũ (JSONB) sang chuẩn 3NF (6 bảng).
 * - Chạy toàn bộ trong 1 transaction (BEGIN ... COMMIT).
 * - Nếu bất kỳ bước nào lỗi, ROLLBACK nguyên trạng 100%.
 * - Kiểm tra đối chiếu số lượng bản ghi (products, quotes, quote_items) trước khi COMMIT.
 */
require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
    console.error('❌ Thiếu biến DATABASE_URL trong .env');
    process.exit(1);
}

const schemaSql = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf-8');

async function run() {
    const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });
    const client = await pool.connect();
    try {
        console.log('🔗 Đang kết nối Neon PostgreSQL...');

        // Kiểm tra xem DB đang ở schema cũ (có cột quotes.items JSONB) hay đã là 3NF
        const checkLegacy = await client.query(`
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'quotes' AND column_name = 'items'
        `);
        const isLegacyV1 = checkLegacy.rows.length > 0;

        if (!isLegacyV1) {
            console.log('ℹ️ DB đã ở chuẩn 3NF (hoặc DB mới). Đang áp dụng schema.sql...');
            await client.query(schemaSql);
            console.log('✅ Hoàn tất cập nhật schema 3NF!');
            return;
        }

        console.log('🔄 Phát hiện schema cũ (JSONB). Bắt đầu chuyển đổi sang 3NF trong transaction...');
        await client.query('BEGIN');

        // 1. Đọc toàn bộ dữ liệu cũ vào RAM trước khi đổi tên bảng
        const oldProductsRes  = await client.query('SELECT * FROM products ORDER BY name ASC');
        const oldCustomersRes = await client.query('SELECT * FROM customers');
        const oldQuotesRes    = await client.query('SELECT * FROM quotes ORDER BY created_at ASC');

        const oldProducts  = oldProductsRes.rows;
        const oldCustomers = oldCustomersRes.rows;
        const oldQuotes    = oldQuotesRes.rows;

        let expectedItemsCount = 0;
        oldQuotes.forEach(q => {
            if (Array.isArray(q.items)) {
                expectedItemsCount += q.items.filter(it => it && String(it.name || '').trim()).length;
            }
        });

        console.log(`📊 Dữ liệu nguồn: ${oldProducts.length} sản phẩm, ${oldCustomers.length} KH bảng cũ, ${oldQuotes.length} báo giá (${expectedItemsCount} dòng hàng).`);

        // 2. Xóa view cũ phụ thuộc bảng cũ và đổi tên bảng cũ sang *_legacy_v1
        await client.query('DROP VIEW IF EXISTS monthly_stats');
        await client.query('ALTER TABLE quotes    RENAME TO quotes_legacy_v1');
        await client.query('ALTER TABLE products  RENAME TO products_legacy_v1');
        await client.query('ALTER TABLE customers RENAME TO customers_legacy_v1');

        // Đổi tên các index/constraint cũ để tránh trùng tên khi tạo bảng mới
        const oldIndexesRes = await client.query(`
            SELECT indexname FROM pg_indexes
            WHERE schemaname = 'public'
              AND tablename IN ('quotes_legacy_v1', 'products_legacy_v1', 'customers_legacy_v1')
        `);
        for (const row of oldIndexesRes.rows) {
            if (!row.indexname.endsWith('_pkey')) {
                await client.query(`ALTER INDEX IF EXISTS "${row.indexname}" RENAME TO "${row.indexname}_oldv1"`).catch(() => {});
            }
        }
        // Đổi tên unique constraint code trên products_legacy_v1 nếu có
        await client.query(`ALTER TABLE products_legacy_v1 DROP CONSTRAINT IF EXISTS products_code_key`).catch(() => {});

        // 3. Tạo 6 bảng 3NF mới
        await client.query(schemaSql);

        // 4. Migrate Products + khởi tạo inventory_stock
        const productNameToId = new Map();
        let maxProdCodeNum = 0;
        for (const p of oldProducts) {
            const name = String(p.name || '').trim();
            if (!name) continue;
            const code = (p.code && String(p.code).trim()) || null;
            if (code) {
                const num = parseInt(code.replace(/[^0-9]/g, ''), 10) || 0;
                if (num > maxProdCodeNum) maxProdCodeNum = num;
            }
            const ins = code
                ? await client.query(
                    `INSERT INTO products (code, name, unit, unit_price, min_stock, created_at, updated_at)
                     VALUES ($1, $2, $3, $4, 0, $5, $6) RETURNING id`,
                    [code, name, p.unit || 'Cái', Math.round(Number(p.price) || 0), p.created_at || new Date(), p.updated_at || new Date()]
                )
                : await client.query(
                    `INSERT INTO products (name, unit, unit_price, min_stock, created_at, updated_at)
                     VALUES ($1, $2, $3, 0, $4, $5) RETURNING id`,
                    [name, p.unit || 'Cái', Math.round(Number(p.price) || 0), p.created_at || new Date(), p.updated_at || new Date()]
                );
            const pid = ins.rows[0].id;
            productNameToId.set(name, pid);

            await client.query(
                `INSERT INTO inventory_stock (product_id, on_hand, note, updated_at)
                 VALUES ($1, 0, '', NOW())`,
                [pid]
            );
        }
        if (maxProdCodeNum > 0) {
            await client.query(`SELECT setval('products_code_seq', $1)`, [maxProdCodeNum]);
        }

        // 5. Migrate Customers (từ bảng customers cũ + trích xuất chuẩn hóa từ quotes)
        const customerKeyToId = new Map(); // key = phone (if non-empty) else 'name:' + name.toLowerCase()
        let maxCustCodeNum = 0;

        async function getOrCreateCustomer(code, name, phone, address, createdAt) {
            const cleanPhone = String(phone || '').trim();
            const cleanName  = String(name  || '').trim() || 'Khách lẻ';
            const cleanAddr  = String(address || '').trim();
            const cleanCode  = String(code || '').trim();
            const key = cleanPhone ? ('p:' + cleanPhone) : ('n:' + cleanName.toLowerCase());

            if (customerKeyToId.has(key)) {
                const cid = customerKeyToId.get(key);
                // Cập nhật tên/địa chỉ mới nhất nếu có
                await client.query(
                    `UPDATE customers SET
                        name = CASE WHEN $1 <> '' THEN $1 ELSE name END,
                        address = CASE WHEN $2 <> '' THEN $2 ELSE address END,
                        updated_at = GREATEST(updated_at, $3::timestamptz)
                     WHERE id = $4`,
                    [cleanName, cleanAddr, createdAt || new Date(), cid]
                );
                return cid;
            }

            let cid;
            if (cleanCode) {
                const num = parseInt(cleanCode.replace(/[^0-9]/g, ''), 10) || 0;
                if (num > maxCustCodeNum) maxCustCodeNum = num;
                // Tránh trùng code nếu 2 khách vô tình cùng code
                const dup = await client.query('SELECT id FROM customers WHERE code = $1', [cleanCode]);
                if (dup.rows.length > 0) {
                    cid = dup.rows[0].id;
                } else {
                    const ins = await client.query(
                        `INSERT INTO customers (code, name, phone, address, created_at, updated_at)
                         VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`,
                        [cleanCode, cleanName, cleanPhone, cleanAddr, createdAt || new Date()]
                    );
                    cid = ins.rows[0].id;
                }
            } else {
                const ins = await client.query(
                    `INSERT INTO customers (name, phone, address, created_at, updated_at)
                     VALUES ($1, $2, $3, $4, $4) RETURNING id`,
                    [cleanName, cleanPhone, cleanAddr, createdAt || new Date()]
                );
                cid = ins.rows[0].id;
            }
            customerKeyToId.set(key, cid);
            return cid;
        }

        for (const c of oldCustomers) {
            await getOrCreateCustomer(c.code, c.name, c.phone, c.address, c.updated_at);
        }

        // 6. Migrate Quotes & Quote Items
        let insertedItems = 0;
        for (const q of oldQuotes) {
            const customerId = await getOrCreateCustomer(
                q.customer_code,
                q.customer_name,
                q.customer_phone,
                q.customer_address,
                q.created_at || q.saved_at
            );

            const itemsArr = Array.isArray(q.items) ? q.items : [];
            let subtotal = 0;
            let discountTotal = 0;
            itemsArr.forEach(it => {
                if (!it || !String(it.name || '').trim()) return;
                const qty   = Number(it.qty) || 0;
                const price = Math.round(Number(it.price) || 0);
                const disc  = Math.round(Number(it.discount) || 0);
                subtotal      += Math.round(qty * price);
                discountTotal += Math.round(qty * disc);
            });

            const total  = Math.round(Number(q.total) || 0);
            const status = q.order_status || 'pending';
            let depositAmt  = Math.round(Number(q.deposit_amount) || 0);
            let receivedAmt = Math.round(Number(q.received_amount) || 0);

            // Chuẩn hóa nhất quán received_amount theo trạng thái
            if (status === 'completed') {
                receivedAmt = total;
            } else if (status === 'deposited') {
                if (depositAmt <= 0) depositAmt = Math.round(total * 0.4);
                receivedAmt = depositAmt;
            } else if (status === 'no_deposit' || status === 'pending') {
                receivedAmt = 0;
            }

            const stockDeducted = (status === 'completed');

            await client.query(
                `INSERT INTO quotes (
                    id, customer_id, quote_type, order_status,
                    vat_percent, deposit_disabled, deposit_percent, deposit_amount,
                    received_amount, points_used, subtotal, discount_total, total,
                    stock_deducted, created_at, updated_at
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
                [
                    q.id,
                    customerId,
                    q.quote_type || 'cup',
                    status,
                    Number(q.vat_percent) || 0,
                    !!q.deposit_disabled,
                    total > 0 && depositAmt > 0 ? Math.min(100, Math.round((depositAmt / total) * 100)) : 40,
                    depositAmt,
                    receivedAmt,
                    Math.round(Number(q.points_used) || 0),
                    subtotal,
                    discountTotal,
                    total,
                    stockDeducted,
                    q.created_at || q.saved_at || new Date(),
                    q.updated_at || q.saved_at || q.created_at || new Date(),
                ]
            );

            let sortOrder = 0;
            for (const it of itemsArr) {
                const itemName = String((it && it.name) || '').trim();
                if (!itemName) continue;
                sortOrder += 1;
                const qty       = Number(it.qty) || 0;
                const unitPrice = Math.round(Number(it.price) || 0);
                const discount  = Math.round(Number(it.discount) || 0);
                const lineTotal = it.lineTotal != null
                    ? Math.round(Number(it.lineTotal) || 0)
                    : Math.max(0, Math.round(qty * (unitPrice - discount)));
                const productId = productNameToId.get(itemName) || null;

                await client.query(
                    `INSERT INTO quote_items (
                        quote_id, product_id, item_name, unit, qty, unit_price, discount, line_total, sort_order
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
                    [q.id, productId, itemName, String(it.unit || '').trim(), qty, unitPrice, discount, lineTotal, sortOrder]
                );
                insertedItems += 1;
            }
        }

        if (maxCustCodeNum > 0) {
            const curSeq = await client.query(`SELECT last_value FROM customers_code_seq`);
            if (Number(curSeq.rows[0].last_value) < maxCustCodeNum) {
                await client.query(`SELECT setval('customers_code_seq', $1)`, [maxCustCodeNum]);
            }
        }

        // 7. Đối chiếu toàn vẹn dữ liệu trước khi COMMIT
        const cProd  = Number((await client.query('SELECT COUNT(*) FROM products')).rows[0].count);
        const cQuote = Number((await client.query('SELECT COUNT(*) FROM quotes')).rows[0].count);
        const cItems = Number((await client.query('SELECT COUNT(*) FROM quote_items')).rows[0].count);
        const cCust  = Number((await client.query('SELECT COUNT(*) FROM customers')).rows[0].count);

        if (cProd !== oldProducts.length || cQuote !== oldQuotes.length || cItems !== expectedItemsCount) {
            throw new Error(
                `Sai lệch số lượng sau migrate! Products: ${cProd}/${oldProducts.length}, Quotes: ${cQuote}/${oldQuotes.length}, Items: ${cItems}/${expectedItemsCount}`
            );
        }

        // 8. Chuyển FK từ bảng loans (nếu có) sang bảng customers mới trước khi xóa bảng legacy
        const loansFk = await client.query(`
            SELECT constraint_name FROM information_schema.table_constraints
            WHERE table_schema = 'public' AND table_name = 'loans' AND constraint_name = 'loans_customer_code_fkey'
        `);
        if (loansFk.rows.length > 0) {
            await client.query('ALTER TABLE loans DROP CONSTRAINT loans_customer_code_fkey');
            await client.query('ALTER TABLE loans ADD CONSTRAINT loans_customer_code_fkey FOREIGN KEY (customer_code) REFERENCES customers(code)');
        }

        // Xóa 3 bảng legacy sau khi đã xác minh 100% (dữ liệu gốc đã lưu trong database/backups/)
        await client.query('DROP TABLE quotes_legacy_v1');
        await client.query('DROP TABLE products_legacy_v1');
        await client.query('DROP TABLE customers_legacy_v1');

        await client.query('COMMIT');
        console.log('✅ Chuyển đổi 3NF THÀNH CÔNG 100%!');
        console.log(`   ✔ customers:           ${cCust} dòng`);
        console.log(`   ✔ products:            ${cProd} dòng`);
        console.log(`   ✔ quotes:              ${cQuote} dòng`);
        console.log(`   ✔ quote_items:         ${cItems} dòng`);
        console.log(`   ✔ inventory_stock:     ${cProd} dòng (khởi tạo)`);
        console.log(`   ✔ inventory_movements: 0 dòng (sẵn sàng)`);
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('❌ Lỗi khi migrate (đã ROLLBACK nguyên trạng):', err);
        process.exit(1);
    } finally {
        client.release();
        await pool.end();
    }
}

run();
