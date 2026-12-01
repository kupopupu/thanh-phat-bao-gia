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
    const controller = new AbortController();
    const timeoutMs = (options && options.timeoutMs) || 15000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const fetchOpts = Object.assign({
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
        }, options || {});
        const res = await fetch(_apiUrl(path), fetchOpts);
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
            if (typeof window.showLoginOverlay === 'function') {
                window.showLoginOverlay(data.error || 'Vui lòng đăng nhập lại.');
            }
            throw new Error(data.error || 'Phiên đăng nhập hết hạn');
        }
        if (!res.ok) {
            _markSyncTime(false);
            throw new Error(data.error || `HTTP ${res.status}`);
        }
        _markSyncTime(true);
        return data;
    } catch (err) {
        if (err && err.name === 'AbortError') {
            _markSyncTime(false);
            throw new Error('Kết nối tới máy chủ quá chậm (timeout 15s). Vui lòng thử lại.');
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}
window.apiFetch = apiFetch;

// Lazy-load thư viện nặng (jsPDF, html2canvas, xlsx) chỉ khi người dùng bấm Xuất / Nhập
const _loadedScripts = new Map();
function ensureExternalScript(url, checkFn) {
    if (typeof checkFn === 'function' && checkFn()) return Promise.resolve();
    if (_loadedScripts.has(url)) return _loadedScripts.get(url);
    const p = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = url;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => {
            _loadedScripts.delete(url);
            reject(new Error('Không tải được thư viện: ' + url));
        };
        document.head.appendChild(s);
    });
    _loadedScripts.set(url, p);
    return p;
}
window.ensureExternalScript = ensureExternalScript;

/**
 * Xóa đồng bộ các bộ nhớ đệm SWR khi dữ liệu thay đổi (Chống lệch số giữa các tab)
 */
function invalidateAppCaches(scopes = ['all']) {
    const set = new Set(Array.isArray(scopes) ? scopes : [scopes]);
    const all = set.has('all');
    if (all || set.has('products'))  _prodCacheTime = 0;
    if (all || set.has('customers')) _custCacheTime = 0;
    if ((all || set.has('reports')) && typeof window.clearReportCache === 'function') {
        window.clearReportCache();
    }
    if ((all || set.has('warehouse')) && typeof window.clearWarehouseCache === 'function') {
        window.clearWarehouseCache();
    }
}
window.invalidateAppCaches = invalidateAppCaches;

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
    invalidateAppCaches(['customers', 'reports', 'warehouse']);
    return res;
}
window.saveQuoteToAPI = saveQuoteToAPI;

async function patchQuoteStatusToAPI(id, fields) {
    const res = await apiFetch('/api/quotes/' + encodeURIComponent(id), {
        method: 'PATCH',
        body: JSON.stringify(fields),
    });
    invalidateAppCaches(['customers', 'reports', 'warehouse']);
    return res;
}
window.patchQuoteStatusToAPI = patchQuoteStatusToAPI;

async function deleteQuoteFromAPI(id) {
    const res = await apiFetch('/api/quotes/' + encodeURIComponent(id), {
        method: 'DELETE',
    });
    invalidateAppCaches(['customers', 'reports', 'warehouse']);
    return res;
}
window.deleteQuoteFromAPI = deleteQuoteFromAPI;

/* ── 2. PRODUCTS API (Bộ nhớ đệm SWR – Siêu mượt 0ms) ───────────────────── */

let _prodCacheTime = 0;
let _custCacheTime = 0;
const CACHE_TTL_MS = 60000; // 60s cache ngầm

async function fetchProductsFromAPI(q = '', force = false) {
    if (!q && !force && Array.isArray(savedProducts) && savedProducts.length > 0 && (Date.now() - _prodCacheTime < CACHE_TTL_MS)) {
        return savedProducts;
    }
    const url = q ? `/api/products?q=${encodeURIComponent(q)}` : '/api/products';
    const data = await apiFetch(url);
    const list = Array.isArray(data.products) ? data.products : [];
    if (!q) {
        savedProducts = list;
        window.savedProducts = savedProducts;
        _prodCacheTime = Date.now();
        const pBadge = document.getElementById('sbBadgeProducts');
        if (pBadge) pBadge.textContent = String(savedProducts.length);
    }
    return list;
}
window.fetchProductsFromAPI = fetchProductsFromAPI;

async function saveProductToAPI(productPayload) {
    _prodCacheTime = 0;
    const res = await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify(productPayload),
    });
    if (res && res.product) {
        const p = res.product;
        const idx = savedProducts.findIndex(x => (p.id && x.id === p.id) || x.name === p.name);
        if (idx !== -1) {
            savedProducts[idx] = Object.assign(savedProducts[idx], p);
        } else {
            savedProducts.push(p);
        }
        window.savedProducts = savedProducts;
        const pBadge = document.getElementById('sbBadgeProducts');
        if (pBadge) pBadge.textContent = String(savedProducts.length);
    } else {
        await fetchProductsFromAPI('', true);
    }
    return res;
}
window.saveProductToAPI = saveProductToAPI;

async function deleteProductFromAPI(idOrName) {
    _prodCacheTime = 0;
    const qs = typeof idOrName === 'number'
        ? `id=${encodeURIComponent(idOrName)}`
        : `name=${encodeURIComponent(idOrName)}`;
    const res = await apiFetch('/api/products?' + qs, { method: 'DELETE' });
    await fetchProductsFromAPI('', true);
    return res;
}
window.deleteProductFromAPI = deleteProductFromAPI;

/* ── 3. CUSTOMERS API (Bộ nhớ đệm SWR – Siêu mượt 0ms) ──────────────────── */

async function fetchCustomersFromAPI(q = '', force = false) {
    if (!q && !force && Array.isArray(window.savedCustomersList) && window.savedCustomersList.length > 0 && (Date.now() - _custCacheTime < CACHE_TTL_MS)) {
        return window.savedCustomersList;
    }
    const url = q ? `/api/customers?q=${encodeURIComponent(q)}` : '/api/customers';
    const data = await apiFetch(url);
    const list = Array.isArray(data.customers) ? data.customers : [];
    if (!q) {
        window.savedCustomersList = list;
        _custCacheTime = Date.now();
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
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay('Đang tạo bản sao lưu', 'Đang tổng hợp dữ liệu từ Neon DB...');
    try {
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
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
    }
}

function handleBackupRestore(event) {
    if (event && event.target) event.target.value = '';
    if (typeof showNotification === 'function') {
        showNotification('Dữ liệu hiện được lưu tập trung 100% trên Neon PostgreSQL (3NF). Liên hệ quản trị để khôi phục DB trực tiếp.', 'info');
    }
}

async function syncCloudDatabase() {
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay('Đang đồng bộ dữ liệu', 'Đang tải dữ liệu mới nhất từ Neon PostgreSQL...');
    try {
        invalidateAppCaches(['all']);
        const info = await apiFetch('/api/health');
        if (info && info.ok) {
            await Promise.all([
                fetchProductsFromAPI('', true),
                fetchCustomersFromAPI('', true),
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
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
    }
}

async function initApiSync() {
    try {
        await Promise.all([
            fetchProductsFromAPI(),
            fetchCustomersFromAPI(),
        ]);
        // Tải badge kho ngầm sau khi UI chính đã tải xong
        setTimeout(() => {
            if (typeof updateWarehouseBadge === 'function') updateWarehouseBadge();
        }, 300);
    } catch (e) {
        console.error('[DB] initApiSync error:', e);
        if (typeof showNotification === 'function') {
            showNotification('Không thể kết nối Neon DB: ' + e.message, 'error');
        }
    }
}

/* ── 6. TỰ ĐỘNG ĐỒNG BỘ NHẸ KHI QUAY LẠI TAB (Chống lệch Máy A <-> Máy B, 0 bão query) ── */
(function _setupFocusAutoSync() {
    if (typeof document === 'undefined') return;
    let _lastAutoSyncAt = Date.now();
    const MIN_SYNC_GAP_MS = 15000; // Tối thiểu 15 giây mới làm mới 1 lần khi quay lại tab

    function _maybeRefreshActiveView() {
        if (document.visibilityState && document.visibilityState !== 'visible') return;
        const now = Date.now();
        if (now - _lastAutoSyncAt < MIN_SYNC_GAP_MS) return;

        // Không làm mới nếu chưa đăng nhập hoặc đang mở form sửa/lập báo giá
        const loginOv = document.getElementById('tpLoginOverlay');
        if (loginOv && loginOv.style.display !== 'none' && loginOv.classList.contains('show')) return;
        const quoteModal = document.getElementById('quoteFormModal');
        if (quoteModal && quoteModal.style.display === 'block') return;
        const confirmModal = document.getElementById('confirmOrderModal');
        if (confirmModal && confirmModal.classList.contains('show')) return;

        _lastAutoSyncAt = now;
        invalidateAppCaches(['all']);

        // Chỉ refresh đúng màn hình đang hiển thị (1 query duy nhất, không gây bão query)
        const mainEl = document.querySelector('.container .main-content');
        const whEl   = document.getElementById('warehousePage');
        if (whEl && whEl.style.display !== 'none' && typeof window.refreshWarehouseView === 'function') {
            window.refreshWarehouseView();
        } else if (mainEl && mainEl.style.display !== 'none' && typeof renderQuoteList === 'function') {
            renderQuoteList();
        }
    }

    document.addEventListener('visibilitychange', _maybeRefreshActiveView);
    window.addEventListener('focus', _maybeRefreshActiveView);
})();
