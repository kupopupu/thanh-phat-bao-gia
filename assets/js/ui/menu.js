/**
 * ui/menu.js
 * --------------------------------------------------
 * Sidebar navigation & workspace views (Dashboard, Khách hàng, Sản phẩm, Kho, Báo cáo).
 * Đã loại bỏ hoàn toàn hack ghi đè .main-content.innerHTML: mỗi trang có container riêng!
 * --------------------------------------------------
 */

function _setActiveNav(navId) {
    if (navId === 'sbNavRevenue' || navId === 'sbNavMonthly' || navId === 'sbNavAnnual') {
        navId = 'sbNavRevenueHub';
    }
    document.querySelectorAll('#menuInline .sb-item').forEach(btn => {
        btn.classList.toggle('active', btn.id === navId);
    });
    if (window.innerWidth <= 768) closeMobileMenu();
}

function _switchWorkspaceView(activeViewId) {
    const views = {
        dashboard: document.querySelector('.container .main-content'),
        customers: document.getElementById('customerPage'),
        products:  document.getElementById('productPage'),
        warehouse: document.getElementById('warehousePage'),
        reports:   document.getElementById('reportPage'),
    };
    Object.entries(views).forEach(([key, el]) => {
        if (!el) return;
        if (key === activeViewId) {
            el.style.display = (key === 'dashboard') ? '' : 'flex';
        } else {
            el.style.display = 'none';
        }
    });
}
window._switchWorkspaceView = _switchWorkspaceView;

function toggleMobileMenu() {
    const menu = document.getElementById('menuInline');
    const backdrop = document.getElementById('mobileDrawerBackdrop');
    if (!menu) return;
    if (menu.classList.contains('mobile-open')) {
        closeMobileMenu();
    } else {
        menu.classList.add('mobile-open');
        if (backdrop) backdrop.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
}

function closeMobileMenu() {
    const menu = document.getElementById('menuInline');
    const backdrop = document.getElementById('mobileDrawerBackdrop');
    if (menu) menu.classList.remove('mobile-open');
    if (backdrop) backdrop.classList.remove('active');
    document.body.style.overflow = '';
}
window.toggleMobileMenu = toggleMobileMenu;
window.closeMobileMenu  = closeMobileMenu;

function updateSidebarBadges() {
    const qBadge = document.getElementById('sbBadgeQuotes');
    if (qBadge && window.dashboardKpis) qBadge.textContent = String(window.dashboardKpis.totalCount || 0);
    const cBadge = document.getElementById('sbBadgeCustomers');
    if (cBadge) cBadge.textContent = String((window.savedCustomersList || []).length || (window.dashboardKpis && window.dashboardKpis.customerCount) || 0);
    const pBadge = document.getElementById('sbBadgeProducts');
    if (pBadge) pBadge.textContent = String((window.savedProducts || []).length);
}
window.updateSidebarBadges = updateSidebarBadges;

function showDashboard() {
    _setActiveNav('sbNavQuotes');
    _switchWorkspaceView('dashboard');
    if (typeof renderQuoteList === 'function') renderQuoteList();
}
window.showDashboard = showDashboard;
window.showQuoteList = showDashboard;

/* ── Customer Page (100% SQL Aggregated từ GET /api/customers) ────────────── */

let _cpAllData = [];

function renderCustomerPage(searchTerm) {
    const term = (searchTerm || '').toLowerCase().trim();
    const rows = _cpAllData.filter(c =>
        !term ||
        (c.name  || '').toLowerCase().includes(term) ||
        (c.phone || '').toLowerCase().includes(term) ||
        (c.code  || '').toLowerCase().includes(term)
    );
    const fmt = v => new Intl.NumberFormat('vi-VN').format(Math.round(Number(v) || 0));
    const ct = document.getElementById('customerPageContent');
    if (!ct) return;

    if (!rows.length) {
        ct.innerHTML = `<div style="text-align:center;padding:56px 20px;color:var(--text-muted);background:var(--pastel-50);border:1px dashed var(--border);border-radius:var(--radius-md);">
            <div style="margin-bottom:10px;opacity:0.55;color:var(--accent);">${window.AppIcons ? window.AppIcons.users('', 38) : ''}</div>
            <p style="margin:0;font-size:13.5px;">${term ? 'Không tìm thấy khách hàng phù hợp.' : 'Chưa có dữ liệu khách hàng.'}</p>
        </div>`;
        return;
    }

    const tbody = rows.map((c, i) => `<tr>
        <td style="text-align:center;" class="td-muted">${i + 1}</td>
        <td class="td-code" style="text-align:center;">${escapeHtml(c.code || '—')}</td>
        <td class="td-strong">${escapeHtml(c.name || '—')}</td>
        <td class="td-muted">${escapeHtml(c.phone || '—')}</td>
        <td style="text-align:center;" class="td-code">${c.orders || 0}</td>
        <td style="text-align:right;" class="td-medium">${(c.totalPts || 0).toLocaleString('vi-VN')}</td>
        <td style="text-align:right;" class="td-muted">${(c.usedPts || 0).toLocaleString('vi-VN')}</td>
        <td style="text-align:right;" class="td-strong">${(c.availablePts || 0).toLocaleString('vi-VN')}</td>
        <td style="text-align:right;color:${c.totalDebt > 0 ? 'var(--danger)' : 'var(--text-muted)'};font-weight:${c.totalDebt > 0 ? '700' : '400'};">${fmt(c.totalDebt)}đ</td>
        <td style="text-align:right;" class="td-strong">${fmt(c.totalAmt)}đ</td>
    </tr>`).join('');

    ct.innerHTML = `<table class="cp-table">
        <thead><tr>
            <th style="width:42px;text-align:center;">#</th>
            <th style="width:92px;text-align:center;">Mã KH</th>
            <th style="width:190px;">Tên khách hàng</th>
            <th style="width:118px;">Điện thoại</th>
            <th style="width:76px;text-align:center;">Đơn chốt</th>
            <th style="width:88px;text-align:right;">Tổng điểm</th>
            <th style="width:82px;text-align:right;">Đã dùng</th>
            <th style="width:88px;text-align:right;">Khả dụng</th>
            <th style="width:120px;text-align:right;">Công nợ</th>
            <th style="width:135px;text-align:right;">Doanh thu chốt</th>
        </tr></thead>
        <tbody>${tbody}</tbody>
    </table>`;
}

async function showCustomerList() {
    _setActiveNav('sbNavCustomers');
    _switchWorkspaceView('customers');
    const ct = document.getElementById('customerPageContent');

    // SWR: Hiển thị ngay lập tức (0ms) từ bộ nhớ đệm nếu đã có dữ liệu
    const hasCache = (Array.isArray(_cpAllData) && _cpAllData.length > 0) ||
                     (Array.isArray(window.savedCustomersList) && window.savedCustomersList.length > 0);

    if (hasCache) {
        if (!_cpAllData.length && window.savedCustomersList) {
            _cpAllData = window.savedCustomersList;
        }
        const countEl = document.getElementById('cpCustomerCount');
        if (countEl) countEl.textContent = `${_cpAllData.length} khách hàng`;
        renderCustomerPage(document.getElementById('cpSearch')?.value || '');
    } else if (ct) {
        ct.innerHTML = `<div style="text-align:center;padding:48px;color:var(--text-muted);">Đang tải danh sách khách hàng từ Neon DB...</div>`;
    }

    try {
        _cpAllData = await fetchCustomersFromAPI();
        const countEl = document.getElementById('cpCustomerCount');
        if (countEl) countEl.textContent = `${_cpAllData.length} khách hàng`;
        renderCustomerPage(document.getElementById('cpSearch')?.value || '');
    } catch (e) {
        if (!hasCache && ct) {
            ct.innerHTML = `<div style="text-align:center;padding:48px;color:var(--danger);">Lỗi tải khách hàng: ${escapeHtml(e.message)}</div>`;
        }
    }
}

function downloadCustomerData() {
    const data = (_cpAllData || []).map(c => ({
        'Mã KH':          c.code || '',
        'Tên khách hàng': c.name || '',
        'Số điện thoại':  c.phone || '',
        'Đơn chốt':       c.orders || 0,
        'Điểm khả dụng':  c.availablePts || 0,
        'Công nợ':        c.totalDebt || 0,
        'Doanh thu chốt': c.totalAmt || 0,
    }));
    _downloadCsvOrAlert(data, 'danh_sach_khach_hang.csv', 'Danh sách khách hàng');
}

function _downloadCsvOrAlert(rows, filename, label) {
    if (!rows.length) {
        showNotification(`Chưa có dữ liệu ${label}.`, 'info');
        return;
    }
    const headers = Object.keys(rows[0]);
    const lines = [
        headers.join(','),
        ...rows.map(r => headers.map(h => `"${String(r[h]).replace(/"/g, '""')}"`).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    if (typeof showNotification === 'function') showNotification(`Đã tải file ${filename}!`, 'success');
}

/* ── Product List Page (100% từ GET /api/products) ────────────────────────── */

let _plAllData    = [];
let _plSearchTerm = '';
let _plPage       = 1;
const _plPageSize = 15;

function renderProductPage(searchTerm, page) {
    if (searchTerm !== undefined) {
        _plSearchTerm = (searchTerm || '').toLowerCase().trim();
        _plPage = 1;
    }
    if (typeof page === 'number' && page >= 1) _plPage = Math.floor(page);

    const fmt = v => new Intl.NumberFormat('vi-VN').format(Math.round(Number(v) || 0));
    const filtered = _plAllData.filter(p =>
        !_plSearchTerm ||
        (p.code || '').toLowerCase().includes(_plSearchTerm) ||
        (p.name || '').toLowerCase().includes(_plSearchTerm) ||
        (p.unit || '').toLowerCase().includes(_plSearchTerm)
    );

    const ct = document.getElementById('productPageContent');
    if (!ct) return;

    const countEl = document.getElementById('plProductCount');
    if (countEl) countEl.textContent = _plAllData.length + ' sản phẩm';

    if (!filtered.length) {
        ct.innerHTML = `<div style="text-align:center;padding:56px 20px;color:var(--text-muted);background:var(--pastel-50);border:1px dashed var(--border);border-radius:var(--radius-md);">
            <div style="margin-bottom:10px;opacity:0.55;color:var(--accent);">${window.AppIcons ? window.AppIcons.package('', 38) : ''}</div>
            <p style="margin:0;font-size:13.5px;">${_plSearchTerm ? 'Không tìm thấy sản phẩm phù hợp.' : 'Chưa có sản phẩm nào trong danh mục.'}</p>
        </div>`;
        updatePager(1, 1, 0, 0, 0);
        return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / _plPageSize));
    if (_plPage > totalPages) _plPage = totalPages;

    const startIndex = (_plPage - 1) * _plPageSize;
    const pageItems  = filtered.slice(startIndex, startIndex + _plPageSize);

    const rows = pageItems.map((p, idx) => {
        const i      = startIndex + idx;
        const safeN  = escapeHtml(p.name);
        const safeU  = escapeHtml(p.unit || '—');
        const safeC  = escapeHtml(p.code || '—');
        const nameJS = p.name
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'")
            .replace(/"/g, '&quot;')
            .replace(/\r?\n/g, ' ');
        return `<tr>
            <td style="text-align:center;" class="td-muted">${i + 1}</td>
            <td style="text-align:center;" class="td-code">${safeC}</td>
            <td class="pl-td-name td-strong" title="${safeN}">${safeN}</td>
            <td class="pl-td-unit td-muted" style="text-align:center;">${safeU}</td>
            <td style="text-align:right;" class="td-strong">${fmt(p.price)}đ</td>
            <td style="text-align:right;" class="td-medium">${fmt(p.onHand)}</td>
            <td style="text-align:right;" class="td-medium">${fmt(p.soldQty)}</td>
            <td style="text-align:right;" class="td-strong">${fmt(p.soldRevenue)}đ</td>
            <td style="text-align:center;white-space:nowrap;">
                <div class="qlt-actions" style="justify-content:center;">
                    <button class="qlt-btn" onclick="openEditProduct('${nameJS}')" title="Chỉnh sửa sản phẩm">${window.AppIcons ? window.AppIcons.edit('', 14) : 'Sửa'}</button>
                    <button class="qlt-btn qlt-btn-del" onclick="confirmDeleteProduct(${p.id}, '${nameJS}')" title="Xóa sản phẩm">${window.AppIcons ? window.AppIcons.trash('', 14) : 'Xóa'}</button>
                </div>
            </td>
        </tr>`;
    }).join('');

    const fillCls = pageItems.length >= 10 ? ' table-fill-rows' : '';
    ct.innerHTML = `<table class="pl-table${fillCls}">
        <thead><tr>
            <th style="width:42px;text-align:center;">#</th>
            <th style="width:98px;text-align:center;">Mã SP</th>
            <th>Tên sản phẩm / Quy cách</th>
            <th style="width:80px;text-align:center;">ĐVT</th>
            <th style="width:120px;text-align:right;">Đơn giá</th>
            <th style="width:90px;text-align:right;">Tồn kho</th>
            <th style="width:95px;text-align:right;">SL đã chốt</th>
            <th style="width:135px;text-align:right;">Doanh thu chốt</th>
            <th style="width:80px;text-align:center;">Thao tác</th>
        </tr></thead>
        <tbody>${rows}</tbody>
    </table>`;

    updatePager(_plPage, totalPages, startIndex + 1, startIndex + pageItems.length, filtered.length);
}

function updatePager(page, totalPages, startNum, endNum, totalItems) {
    const ind = document.getElementById('plPagerIndicator');
    if (ind) ind.textContent = `Trang ${page || 1} / ${totalPages || 1}`;
    const info = document.getElementById('plPagerInfo');
    if (info) {
        info.innerHTML = totalItems > 0
            ? `Hiển thị <strong>${startNum}–${endNum}</strong> trên tổng <strong>${totalItems}</strong> sản phẩm`
            : 'Không có sản phẩm';
    }
    const prev = document.getElementById('plPrevBtn');
    const next = document.getElementById('plNextBtn');
    if (prev) prev.disabled = (page <= 1);
    if (next) next.disabled = (page >= totalPages);
}

function plPrevPage() { if (_plPage > 1) { _plPage--; renderProductPage(undefined, _plPage); } }
function plNextPage() { _plPage++; renderProductPage(undefined, _plPage); }
window.plPrevPage = plPrevPage;
window.plNextPage = plNextPage;

async function showProductList() {
    _setActiveNav('sbNavProducts');
    _switchWorkspaceView('products');
    const ct = document.getElementById('productPageContent');

    // SWR: Hiển thị ngay lập tức (0ms) từ bộ nhớ đệm nếu đã có danh sách
    const hasCache = (Array.isArray(_plAllData) && _plAllData.length > 0) ||
                     (Array.isArray(savedProducts) && savedProducts.length > 0);

    if (hasCache) {
        if (!_plAllData.length && savedProducts) {
            _plAllData = savedProducts;
        }
        renderProductPage(document.getElementById('plSearch')?.value || _plSearchTerm || '', _plPage || 1);
    } else if (ct) {
        ct.innerHTML = `<div style="text-align:center;padding:48px;color:var(--text-muted);">Đang tải danh mục sản phẩm từ Neon DB...</div>`;
    }

    try {
        _plAllData = await fetchProductsFromAPI();
        renderProductPage(document.getElementById('plSearch')?.value || _plSearchTerm || '', _plPage || 1);
    } catch (e) {
        if (!hasCache && ct) {
            ct.innerHTML = `<div style="text-align:center;padding:48px;color:var(--danger);">Lỗi tải sản phẩm: ${escapeHtml(e.message)}</div>`;
        }
    }
}

function openEditProduct(productName) {
    const modal = document.getElementById('editProductModal');
    if (!modal) return;
    const p = productName ? (savedProducts || []).find(x => x.name === productName) : null;
    document.getElementById('epName').value        = p ? p.name : '';
    document.getElementById('epUnit').value        = p ? (p.unit || '') : '';
    document.getElementById('epPrice').value       = (p && p.price > 0) ? new Intl.NumberFormat('vi-VN').format(p.price) : '';
    document.getElementById('epPrice').dataset.raw = String(p ? (p.price || 0) : 0);
    document.getElementById('epOrigName').value    = p ? p.name : '';
    document.getElementById('epOrigName').dataset.id = p && p.id ? String(p.id) : '';
    const codeEl = document.getElementById('epCode');
    if (codeEl) codeEl.value = p ? (p.code || '') : '';
    modal.style.display = 'flex';
}

function closeEditProductModal() {
    const modal = document.getElementById('editProductModal');
    if (modal) modal.style.display = 'none';
}

async function saveEditProduct() {
    const origEl   = document.getElementById('epOrigName');
    const origName = (origEl?.value || '').trim();
    const origId   = origEl?.dataset?.id ? Number(origEl.dataset.id) : null;
    const newName  = (document.getElementById('epName')?.value  || '').trim();
    const newUnit  = (document.getElementById('epUnit')?.value  || '').trim();
    const rawPrice = parseInt((document.getElementById('epPrice')?.dataset?.raw || '0'), 10) || 0;

    if (!newName) { showNotification('Tên sản phẩm không được để trống!', 'error'); return; }

    try {
        await saveProductToAPI({
            id: origId || undefined,
            origName: origName || undefined,
            name: newName,
            unit: newUnit || 'Cái',
            price: rawPrice,
        });
        closeEditProductModal();
        showNotification('Đã lưu sản phẩm vào Neon DB: ' + newName, 'success');
        _plAllData = savedProducts.slice();
        renderProductPage();
    } catch (e) {
        showNotification('Lỗi lưu sản phẩm: ' + e.message, 'error');
    }
}

async function confirmDeleteProduct(productId, productName) {
    if (!confirm('Xóa sản phẩm "' + productName + '" khỏi danh mục?')) return;
    try {
        await deleteProductFromAPI(productId || productName);
        _plAllData = savedProducts.slice();
        showNotification('Đã xóa sản phẩm: ' + productName);
        renderProductPage();
    } catch (e) {
        showNotification('Lỗi xóa sản phẩm: ' + e.message, 'error');
    }
}

function showProductListDashboard() { showDashboard(); }
