/**
 * storage/storage.js
 * --------------------------------------------------
 * Tầng giao tiếp dữ liệu 100% Neon PostgreSQL (3NF).
 * KHÔNG lưu trữ dữ liệu nghiệp vụ vào localStorage.
 * KHÔNG polling 30s, KHÔNG bulk-sync 200 đơn → tiết kiệm >90% băng thông Neon.
 * --------------------------------------------------
 */

function _getApiBase() {
    if (typeof window === 'undefined') return '';
    if (window.location.port !== '5000' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:')) {
        return 'http://localhost:5000';
    }
    return '';
}

function _apiUrl(path) {
    return _getApiBase() + path;
}

function _markSyncTime(ok) {
    const statusEl = document.getElementById('sbSyncStatusText');
    if (!statusEl) return;
    if (ok) {
        const now = new Date();
        const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        statusEl.textContent = `Neon DB • ${t}`;
    } else {
        statusEl.textContent = 'Lỗi kết nối DB';
    }
    window.savedProducts = savedProducts;
}

async function apiFetch(path, options) {
    const res = await fetch(_apiUrl(path), Object.assign({
        headers: { 'Content-Type': 'application/json' },
    }, options || {}));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        _markSyncTime(false);
        throw new Error(data.error || `HTTP ${res.status}`);
    }
    _markSyncTime(true);
    return data;
}
window.apiFetch = apiFetch;

/* ── 1. QUOTES API (Phân trang nhẹ, chi tiết theo yêu cầu) ───────────────── */

async function fetchQuotesPage({ page = 1, limit = 10, status = 'all', q = '' } = {}) {
    const qs = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        status: String(status || 'all'),
        q: String(q || ''),
    });
    const data = await apiFetch('/api/quotes?' + qs.toString());
    savedQuotes = Array.isArray(data.quotes) ? data.quotes : [];
    window.savedQuotes = savedQuotes;
    window.quotesPagination = data.pagination || { page: 1, limit, total: savedQuotes.length, totalPages: 1 };
    window.dashboardKpis = data.kpis || window.dashboardKpis;

    // Cập nhật badge Sidebar
    const qBadge = document.getElementById('sbBadgeQuotes');
    if (qBadge) qBadge.textContent = String(window.dashboardKpis.totalCount || 0);
    const cBadge = document.getElementById('sbBadgeCustomers');
    if (cBadge) cBadge.textContent = String(window.dashboardKpis.customerCount || 0);

    return data;
}
window.fetchQuotesPage = fetchQuotesPage;

async function fetchQuoteDetail(id) {
    return apiFetch('/api/quotes/' + encodeURIComponent(id));
}
window.fetchQuoteDetail = fetchQuoteDetail;

async function fetchNextQuoteId() {
    const data = await apiFetch('/api/quotes?nextId=1');
    if (data && data.nextId) {
        window._nextQuoteId = data.nextId;
        quoteNumber = data.nextId;
    }
    return window._nextQuoteId;
}
window.fetchNextQuoteId = fetchNextQuoteId;

async function saveQuoteToAPI(payload) {
    const res = await apiFetch('/api/quotes', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
    return res;
}
window.saveQuoteToAPI = saveQuoteToAPI;

async function patchQuoteStatusToAPI(id, fields) {
    return apiFetch('/api/quotes/' + encodeURIComponent(id), {
        method: 'PATCH',
        body: JSON.stringify(fields),
    });
}
window.patchQuoteStatusToAPI = patchQuoteStatusToAPI;

async function deleteQuoteFromAPI(id) {
    return apiFetch('/api/quotes/' + encodeURIComponent(id), {
        method: 'DELETE',
    });
}
window.deleteQuoteFromAPI = deleteQuoteFromAPI;

/* ── 2. PRODUCTS API ──────────────────────────────────────────────────────── */

async function fetchProductsFromAPI(q = '') {
    const url = q ? `/api/products?q=${encodeURIComponent(q)}` : '/api/products';
    const data = await apiFetch(url);
    const list = Array.isArray(data.products) ? data.products : [];
    if (!q) {
        savedProducts = list;
        window.savedProducts = savedProducts;
        const pBadge = document.getElementById('sbBadgeProducts');
        if (pBadge) pBadge.textContent = String(savedProducts.length);
    }
    return list;
}
window.fetchProductsFromAPI = fetchProductsFromAPI;

async function saveProductToAPI(productPayload) {
    const res = await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify(productPayload),
    });
    await fetchProductsFromAPI();
    return res;
}
window.saveProductToAPI = saveProductToAPI;

async function deleteProductFromAPI(idOrName) {
    const qs = typeof idOrName === 'number'
        ? `id=${encodeURIComponent(idOrName)}`
        : `name=${encodeURIComponent(idOrName)}`;
    const res = await apiFetch('/api/products?' + qs, { method: 'DELETE' });
    await fetchProductsFromAPI();
    return res;
}
window.deleteProductFromAPI = deleteProductFromAPI;

/* ── 3. CUSTOMERS API ─────────────────────────────────────────────────────── */

async function fetchCustomersFromAPI(q = '') {
    const url = q ? `/api/customers?q=${encodeURIComponent(q)}` : '/api/customers';
    const data = await apiFetch(url);
    const list = Array.isArray(data.customers) ? data.customers : [];
    if (!q) {
        window.savedCustomersList = list;
        const map = {};
        list.forEach(c => { if (c.code) map[c.code] = c; });
        savedCustomers = map;
        window.savedCustomers = savedCustomers;
        const cBadge = document.getElementById('sbBadgeCustomers');
        if (cBadge) cBadge.textContent = String(list.length);
    }
    return list;
}
window.fetchCustomersFromAPI = fetchCustomersFromAPI;

/* ── 4. COMPATIBILITY SHIMS (dùng cache RAM từ DB, không chạm localStorage) ─ */

function loadSavedQuotes()    { return savedQuotes; }
function loadSavedProducts()  { return savedProducts; }
function loadSavedCustomers() { return savedCustomers; }
function persistSavedQuotes() {}
function persistSavedProducts() {}
function persistSavedCustomers() {}

function upsertProduct(name, unit, price) {
    const n = (name || '').trim();
    if (!n) return;
    // Cập nhật tức thì trên RAM để UI mượt, rồi ghi thẳng lên Neon DB
    const idx = savedProducts.findIndex(p => p.name === n);
    if (idx !== -1) {
        savedProducts[idx].unit = (unit || '').trim();
        savedProducts[idx].price = Number(price) || 0;
    } else {
        savedProducts.push({ name: n, unit: (unit || '').trim(), price: Number(price) || 0 });
    }
    saveProductToAPI({ name: n, unit: (unit || '').trim(), price: Number(price) || 0 })
        .catch(e => {
            console.error('[DB] upsertProduct error:', e);
            if (typeof showNotification === 'function') showNotification('Lỗi lưu sản phẩm: ' + e.message, 'error');
        });
}

function deleteProduct(name) {
    if (!name) return;
    deleteProductFromAPI(name).catch(e => {
        console.error('[DB] deleteProduct error:', e);
    });
}

function upsertCustomer(code, name, phone, address) {
    // Khách hàng được tự động upsert trong POST /api/quotes; hàm này giữ cho trường hợp gọi lẻ
    if (!name && !phone && !code) return;
    apiFetch('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ code, name, phone, address }),
    }).catch(e => console.warn('[DB] upsertCustomer:', e.message));
}

/* ── 5. SAO LƯU & ĐỒNG BỘ THỦ CÔNG ────────────────────────────────────────── */

async function exportAllDataBackup() {
    try {
        if (typeof showNotification === 'function') showNotification('Đang tải dữ liệu sao lưu từ Neon DB...', 'info');
        const [quotesData, products, customers, invData] = await Promise.all([
            apiFetch('/api/quotes?page=1&limit=100'),
            fetchProductsFromAPI(),
            fetchCustomersFromAPI(),
            apiFetch('/api/inventory?view=stock'),
        ]);
        const backupData = {
            app: 'ThanhPhatERP',
            schema: '3NF-v2',
            exportedAt: new Date().toISOString(),
            kpis: quotesData.kpis,
            quotes: quotesData.quotes,
            products,
            customers,
            inventory: invData.items,
        };
        const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ThanhPhat_NeonBackup_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        if (typeof showNotification === 'function') showNotification('Đã xuất file sao lưu từ Neon PostgreSQL!', 'success');
    } catch (e) {
        if (typeof showNotification === 'function') showNotification('Lỗi sao lưu: ' + e.message, 'error');
    }
}

function handleBackupRestore(event) {
    if (event && event.target) event.target.value = '';
    if (typeof showNotification === 'function') {
        showNotification('Dữ liệu hiện được lưu tập trung 100% trên Neon PostgreSQL (3NF). Liên hệ quản trị để khôi phục DB trực tiếp.', 'info');
    }
}

async function syncCloudDatabase() {
    try {
        if (typeof showNotification === 'function') showNotification('Đang làm mới dữ liệu từ Neon PostgreSQL...', 'info');
        const info = await apiFetch('/api/health');
        if (info && info.ok) {
            await Promise.all([
                fetchProductsFromAPI(),
                fetchCustomersFromAPI(),
                fetchNextQuoteId(),
            ]);
            if (typeof renderQuoteList === 'function') await renderQuoteList();
            if (typeof updateWarehouseBadge === 'function') await updateWarehouseBadge();
            if (typeof showNotification === 'function') showNotification('Đã đồng bộ dữ liệu mới nhất từ Neon DB!', 'success');
        } else {
            if (typeof showNotification === 'function') showNotification('DB chưa sẵn sàng: ' + (info.error || ''), 'error');
        }
    } catch (err) {
        if (typeof showNotification === 'function') showNotification('Lỗi kết nối Neon DB: ' + err.message, 'error');
    }
}

async function initApiSync() {
    try {
        await Promise.all([
            fetchProductsFromAPI(),
            fetchCustomersFromAPI(),
            fetchNextQuoteId(),
        ]);
        if (typeof updateQuoteDisplay === 'function') updateQuoteDisplay();
        if (typeof updateWarehouseBadge === 'function') updateWarehouseBadge();
    } catch (e) {
        console.error('[DB] initApiSync error:', e);
        if (typeof showNotification === 'function') {
            showNotification('Không thể kết nối Neon DB: ' + e.message, 'error');
        }
    }
}

/* ── Quản lý Dữ liệu: Sao lưu / Khôi phục / Đồng bộ ────────────────────────── */

/** Tải toàn bộ dữ liệu (báo giá, khách hàng, sản phẩm) về máy file JSON */
function exportAllDataBackup() {
    loadSavedQuotes();
    loadSavedProducts();
    loadSavedCustomers();

    const backupData = {
        app: 'ThanhPhatERP',
        version: '2.0',
        exportedAt: new Date().toISOString(),
        quotes: savedQuotes || [],
        products: savedProducts || [],
        customers: savedCustomers || {}
    };

    const str = JSON.stringify(backupData, null, 2);
    const blob = new Blob([str], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `ThanhPhat_Backup_${dateStr}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);

    if (typeof showNotification === 'function') {
        showNotification(`Đã tải file sao lưu dữ liệu (${savedQuotes.length} báo giá, ${savedProducts.length} sản phẩm)!`);
    }
}

/** Đọc file JSON và khôi phục vào hệ thống */
function handleBackupRestore(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const data = JSON.parse(e.target.result);
            if (!data || (!data.quotes && !data.products)) {
                alert('Tập tin không đúng cấu trúc sao lưu của Thanh Phát!');
                return;
            }

            if (!confirm(`Xác nhận khôi phục dữ liệu từ bản sao lưu ngày ${(data.exportedAt || '').slice(0,10)}?\nLưu ý: Dữ liệu hiện tại sẽ được cập nhật đồng bộ.`)) {
                return;
            }

            if (Array.isArray(data.quotes)) {
                savedQuotes = data.quotes;
                persistSavedQuotesLocalOnly();
            }
            if (Array.isArray(data.products)) {
                savedProducts = data.products;
                persistSavedProductsLocalOnly();
            }
            if (data.customers && typeof data.customers === 'object') {
                savedCustomers = data.customers;
                persistSavedCustomersLocalOnly();
            }

            if (typeof renderQuoteList === 'function') renderQuoteList();
            if (typeof renderDashboardStats === 'function') renderDashboardStats();
            if (typeof showNotification === 'function') {
                showNotification('Khôi phục dữ liệu thành công!', 'success');
            }
        } catch (err) {
            alert('Lỗi đọc file: ' + err.message);
        } finally {
            event.target.value = '';
        }
    };
    reader.readAsText(file);
}

/** Kích hoạt đồng bộ kiểm tra kết nối Neon PostgreSQL */
function syncCloudDatabase() {
    if (!_hasApiBackend()) {
        if (typeof showNotification === 'function') showNotification('Hệ thống đang chạy offline.', 'info');
        return;
    }

    if (typeof showNotification === 'function') {
        showNotification('Đang kiểm tra kết nối cơ sở dữ liệu Neon...', 'info');
    }

    fetch(_apiUrl('/api/health'))
        .then(r => r.json())
        .then(info => {
            if (info && info.status === 'ok') {
                const now = new Date();
                const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                const statusEl = document.getElementById('sbSyncStatusText');
                if (statusEl) statusEl.textContent = 'Đã đồng bộ ' + timeStr;

                // Tải lại báo giá mới nhất từ DB
                if (typeof initQuotesFromAPI === 'function') {
                    initQuotesFromAPI().then(() => {
                        if (typeof renderQuoteList === 'function') renderQuoteList();
                        if (typeof renderDashboardStats === 'function') renderDashboardStats();
                        if (typeof updateSidebarBadges === 'function') updateSidebarBadges();
                        if (typeof showNotification === 'function') {
                            showNotification('Đã kết nối và đồng bộ thành công với Neon DB!', 'success');
                        }
                    });
                } else {
                    if (typeof updateSidebarBadges === 'function') updateSidebarBadges();
                    if (typeof showNotification === 'function') {
                        showNotification('Cơ sở dữ liệu trực tuyến hoạt động tốt!', 'success');
                    }
                }
            } else {
                const statusEl = document.getElementById('sbSyncStatusText');
                if (statusEl) statusEl.textContent = 'Lỗi DB';
                if (typeof showNotification === 'function') {
                    showNotification('Không phản hồi từ cơ sở dữ liệu.', 'error');
                }
            }
        })
        .catch(err => {
            const statusEl = document.getElementById('sbSyncStatusText');
            if (statusEl) statusEl.textContent = 'Ngoại tuyến';
            if (typeof showNotification === 'function') {
                showNotification('Lỗi kết nối: ' + err.message, 'error');
            }
        });
}
