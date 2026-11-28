/**
 * scripts/backup_db.js
 * Tải toàn bộ dữ liệu từ Neon PostgreSQL (tất cả bảng trong schema public)
 * và lưu thành file JSON trong thư mục database/backups/
 */
require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

async function run() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
        console.error('❌ Thiếu biến DATABASE_URL trong .env');
        process.exit(1);
    }

    const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });
    try {
        console.log('🔗 Đang kết nối Neon PostgreSQL để sao lưu...');
        const tablesRes = await pool.query(`
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            ORDER BY table_name
        `);
        const tableNames = tablesRes.rows.map(r => r.table_name);
        console.log('📋 Các bảng tìm thấy:', tableNames.join(', ') || '(trống)');

        const backup = {
            exportedAt: new Date().toISOString(),
            tables: {},
            counts: {},
            schemas: {},
        };

        for (const t of tableNames) {
            const colsRes = await pool.query(`
                SELECT column_name, data_type, is_nullable, column_default
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = $1
                ORDER BY ordinal_position
            `, [t]);
            backup.schemas[t] = colsRes.rows;

            const dataRes = await pool.query(`SELECT * FROM "${t}"`);
            backup.tables[t] = dataRes.rows;
            backup.counts[t] = dataRes.rows.length;
            console.log(`   ✔ ${t}: ${dataRes.rows.length} dòng`);
        }

        const backupDir = path.join(__dirname, '..', 'database', 'backups');
        fs.mkdirSync(backupDir, { recursive: true });

        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const outFile = path.join(backupDir, `neon_backup_${stamp}.json`);

        fs.writeFileSync(outFile, JSON.stringify(backup, null, 2), 'utf-8');
        const stats = fs.statSync(outFile);
        console.log(`✅ Đã sao lưu thành công vào: ${outFile} (${stats.size} bytes)`);
    } catch (err) {
        console.error('❌ Lỗi sao lưu:', err);
        process.exit(1);
    } finally {
        await pool.end();
    }
}

run();
