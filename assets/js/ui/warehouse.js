/**
 * warehouse.js
 * --------------------------------------------------
 * Module Kiểm Soát & Quản Lý Kho Hàng – Thanh Phát ERP (100% Neon PostgreSQL 3NF)
 * - 4 Thẻ Metric cân đối: Tổng mặt hàng | Cần nhập gấp (+ dự kiến chi) | Giá trị tồn kho | Tổng tiền đã nhập.
 * - Bảng kho có cột Đơn giá bán / Giá nhập, Tồn thực tế, Đang giữ, Khả dụng, Cần nhập.
 * - Lịch sử Nhập/Xuất có Đơn giá nhập & Thành tiền.
 * - Modal 3 chế độ (+/−/=) kèm Đơn giá nhập & live Thành tiền nhập.
 * --------------------------------------------------
 */

(function () {
    'use strict';

    let _whView = 'stock'; // 'stock' | 'movements'
    let _whStatusFilter = 'all';   // 'all' | 'DEFICIT' | 'LOW' | 'SAFE'
    let _whSearch = '';
    let _whPage = 1;
    const _whPageSize = 15;

    let _whStockData = {
        kpi: { totalItems: 0, needRestockCount: 0, lowStockCount: 0, safeCount: 0, totalStockValue: 0, estRestockCost: 0, totalImportCost: 0, importCount: 0 },
        items: [],
    };
    let _whMovPage = 1;
    let _whMovSearch = '';
    let _whMovTimer = null;
    let _whStockMode = 'IN';
    let _whShellBuilt = false;
    let _modalCurrentOnHand = 0;

    const fmtNum = n => {
        const v = Number(n) || 0;
        return Number.isInteger(v) ? v.toLocaleString('vi-VN') : v.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
    };
    const fmtMoney = n => Math.round(Number(n) || 0).toLocaleString('vi-VN') + 'đ';
    const esc = s => (typeof window.escapeHtml === 'function')
        ? window.escapeHtml(s)
        : String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const escAttr = s => String(s || '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\r?\n/g, ' ');

    window.clearWarehouseCache = function () {
        _whStockData = {
            kpi: { totalItems: 0, needRestockCount: 0, lowStockCount: 0, safeCount: 0, totalStockValue: 0, estRestockCost: 0, totalImportCost: 0, importCount: 0 },
            items: [],
        };
    };

    /* ── 1. BADGE SIDEBAR ───────────────────────────────────────────────── */

    async function updateWarehouseBadge() {
        try {
            const badge = document.getElementById('sbBadgeWarehouse');
            if (!badge) return;
            const data = await apiFetch('/api/inventory?view=badge');
            const count = data.count || 0;
            badge.textContent = String(count);
            badge.style.background = count > 0 ? '#ef4444' : '';
            badge.style.color = count > 0 ? '#ffffff' : '';
            badge.style.borderColor = count > 0 ? '#ef4444' : '';
            badge.title = count > 0 ? `Có ${count} mặt hàng thiếu cho đơn đã chốt!` : 'Tồn kho ổn định';
        } catch (e) {
            console.warn('[Warehouse] updateWarehouseBadge:', e.message);
        }
    }
    window.updateWarehouseBadge = updateWarehouseBadge;

    /* ── 2. KHUNG TĨNH (KHÔNG MẤT FOCUS KHI GÕ TÌM KIẾM) ──────────────── */

    function _ensureWarehouseShell() {
        const whPage = document.getElementById('warehousePage');
        if (!whPage) return;
        if (_whShellBuilt && document.getElementById('whTableArea')) return;

        whPage.innerHTML = `
            <div class="wh-topbar">
                <div class="page-title-group">
                    <h2 class="pl-title">Kiểm Soát Kho Hàng</h2>
                    <span class="pl-count" id="whTotalBadge">0 mặt hàng</span>
                </div>
                <div class="wh-topbar-right">
                    <div class="wh-subtabs">
                        <button type="button" id="whSubTabStock" class="wh-subtab-btn active" onclick="window.switchWarehouseView('stock')">Tồn kho hiện tại</button>
                        <button type="button" id="whSubTabMov" class="wh-subtab-btn" onclick="window.switchWarehouseView('movements')">Lịch sử Nhập / Xuất</button>
                    </div>
                    <button type="button" class="btn btn-secondary" onclick="window.exportAllWarehouseCSV()">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        Xuất CSV
                    </button>
                    <button type="button" class="btn btn-primary" onclick="window.openStockInModal(null, '', 'Cái', 0, 0, 0, '')">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
                        Nhập kho
                    </button>
                </div>
            </div>

            <!-- 4 Thẻ Metric Kho + Tài chính Kho (đầy đặn, cân đối, bấm lọc nhanh) -->
            <div class="wh-stats-bar" id="whKpiStrip">
                <div class="wh-metric-card active-filter" id="whCardAll" onclick="window.setWarehouseStatusFilter('all')" title="Bấm để xem tất cả mặt hàng">
                    <div class="wh-mc-left">
                        <span class="wh-mc-icon">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
                        </span>
                        <div class="wh-mc-meta">
                            <span class="wh-mc-label">Tổng mặt hàng</span>
                            <span class="wh-mc-sub" id="whKpiSubAll">Đủ: 0 • Sắp hết: 0</span>
                        </div>
                    </div>
                    <strong class="wh-mc-val" id="whKpiTotal">0</strong>
                </div>

                <div class="wh-metric-card" id="whCardDeficit" onclick="window.setWarehouseStatusFilter('DEFICIT')" title="Bấm để lọc các mặt hàng đang thiếu">
                    <div class="wh-mc-left">
                        <span class="wh-mc-icon danger">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                        </span>
                        <div class="wh-mc-meta">
                            <span class="wh-mc-label">Cần nhập gấp</span>
                            <span class="wh-mc-sub" id="whKpiEstRestock">Dự kiến: 0đ</span>
                        </div>
                    </div>
                    <strong class="wh-mc-val danger" id="whKpiDeficit">0</strong>
                </div>

                <div class="wh-metric-card" id="whCardStockVal" onclick="window.setWarehouseStatusFilter('SAFE')" title="Bấm để xem các mặt hàng đang đủ tồn">
                    <div class="wh-mc-left">
                        <span class="wh-mc-icon success">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                        </span>
                        <div class="wh-mc-meta">
                            <span class="wh-mc-label">Giá trị tồn kho</span>
                            <span class="wh-mc-sub">Tính theo đơn giá nhập</span>
                        </div>
                    </div>
                    <strong class="wh-mc-val success" id="whKpiStockVal" style="font-size:16px;">0đ</strong>
                </div>

                <div class="wh-metric-card" id="whCardImportCost" onclick="window.switchWarehouseView('movements')" title="Bấm để xem lịch sử phiếu nhập kho">
                    <div class="wh-mc-left">
                        <span class="wh-mc-icon warning">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                        </span>
                        <div class="wh-mc-meta">
                            <span class="wh-mc-label">Tổng tiền nhập hàng</span>
                            <span class="wh-mc-sub" id="whKpiImportSub">0 phiếu nhập kho</span>
                        </div>
                    </div>
                    <strong class="wh-mc-val warning" id="whKpiImportVal" style="font-size:16px;">0đ</strong>
                </div>
            </div>

            <!-- Toolbar: Tìm kiếm + Bộ lọc nhỏ gọn + Phiếu cần nhập -->
            <div class="table-toolbar" id="whToolbar">
                <div class="main-search-bar" style="max-width:380px;">
                    <span class="search-icon-slot">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                    </span>
                    <input type="text" id="whSearchInput" placeholder="Tìm theo mã SP, tên mặt hàng, ĐVT, ghi chú..." oninput="window.handleWarehouseSearch(this.value)">
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <div class="filter-pills" id="whFilterPills">
                        <button type="button" class="filter-pill active" data-whf="all" onclick="window.setWarehouseStatusFilter('all')">Tất cả</button>
                        <button type="button" class="filter-pill" data-whf="DEFICIT" onclick="window.setWarehouseStatusFilter('DEFICIT')">Thiếu hàng</button>
                        <button type="button" class="filter-pill" data-whf="LOW" onclick="window.setWarehouseStatusFilter('LOW')">Sắp hết</button>
                        <button type="button" class="filter-pill" data-whf="SAFE" onclick="window.setWarehouseStatusFilter('SAFE')">Đủ hàng</button>
                    </div>
                    <div id="whAlertStripWrap"></div>
                </div>
            </div>

            <div class="wh-table-wrap" id="whTableArea"></div>
        `;
        _whShellBuilt = true;
    }

    async function showWarehousePage(statusFilter) {
        if (typeof _setActiveNav === 'function') _setActiveNav('sbNavWarehouse');
        if (typeof _switchWorkspaceView === 'function') _switchWorkspaceView('warehouse');
        if (statusFilter) _whStatusFilter = statusFilter;

        _ensureWarehouseShell();

        // SWR: Hiển thị ngay 0ms từ RAM nếu đã có dữ liệu kho
        const hasCache = _whStockData && Array.isArray(_whStockData.items) && _whStockData.items.length > 0;
        if (hasCache) {
            _syncWarehouseKpisAndAlert();
            if (_whView === 'stock') {
                _renderStockTableOnly();
            }
            // Tải ngầm không làm giật màn hình
            refreshWarehouseData(false);
        } else {
            await refreshWarehouseData(true);
        }
    }
    window.showWarehousePage = showWarehousePage;

    async function refreshWarehouseData(showLoading = false) {
        const area = document.getElementById('whTableArea');
        const hasCache = _whStockData && Array.isArray(_whStockData.items) && _whStockData.items.length > 0;
        if (showLoading && !hasCache && area) {
            area.innerHTML = `<div style="text-align:center;padding:48px;color:var(--text-muted);">Đang tải dữ liệu kho từ Neon PostgreSQL...</div>`;
        }

        try {
            if (_whView === 'stock') {
                const data = await apiFetch('/api/inventory?view=stock');
                _whStockData = data;
                _syncWarehouseKpisAndAlert();
                _renderStockTableOnly();
                const badge = document.getElementById('sbBadgeWarehouse');
                if (badge) {
                    const cnt = (data.kpi && data.kpi.needRestockCount) || 0;
                    badge.textContent = String(cnt);
                    badge.style.background = cnt > 0 ? '#ef4444' : '';
                    badge.style.color = cnt > 0 ? '#ffffff' : '';
                    badge.style.borderColor = cnt > 0 ? '#ef4444' : '';
                }
            } else {
                await _loadAndRenderMovements();
            }
        } catch (err) {
            if (!hasCache && area) {
                area.innerHTML = `<div style="text-align:center;padding:40px;color:var(--danger);">Lỗi tải dữ liệu kho: ${esc(err.message)}</div>`;
            }
        }
    }

    function _syncWarehouseKpisAndAlert() {
        const k = _whStockData.kpi || {};
        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setTxt('whTotalBadge', `${k.totalItems || 0} mặt hàng`);
        setTxt('whKpiTotal', fmtNum(k.totalItems || 0));
        setTxt('whKpiSubAll', `Đủ: ${fmtNum(k.safeCount || 0)} • Sắp hết: ${fmtNum(k.lowStockCount || 0)}`);
        setTxt('whKpiDeficit', fmtNum(k.needRestockCount || 0));
        setTxt('whKpiEstRestock', `Dự kiến nhập: ${fmtMoney(k.estRestockCost || 0)}`);
        setTxt('whKpiStockVal', fmtMoney(k.totalStockValue || 0));
        setTxt('whKpiImportVal', fmtMoney(k.totalImportCost || 0));
        setTxt('whKpiImportSub', `${fmtNum(k.importCount || 0)} phiếu nhập kho`);

        ['whCardAll', 'whCardDeficit', 'whCardStockVal', 'whCardImportCost'].forEach(id => {
            document.getElementById(id)?.classList.remove('active-filter');
        });
        if (_whView === 'stock') {
            if (_whStatusFilter === 'all') document.getElementById('whCardAll')?.classList.add('active-filter');
            if (_whStatusFilter === 'DEFICIT') document.getElementById('whCardDeficit')?.classList.add('active-filter');
            if (_whStatusFilter === 'SAFE') document.getElementById('whCardStockVal')?.classList.add('active-filter');
        }

        document.querySelectorAll('#whFilterPills .filter-pill').forEach(btn => {
            const f = btn.getAttribute('data-whf');
            btn.classList.toggle('active', f === _whStatusFilter);
        });

        const stripWrap = document.getElementById('whAlertStripWrap');
        if (!stripWrap) return;
        if (_whView === 'stock' && (k.needRestockCount || 0) > 0) {
            stripWrap.innerHTML = `
                <button type="button" class="wh-btn-danger-sm" onclick="window.exportRestockCSV()" title="Tải danh sách ${k.needRestockCount} mặt hàng cần nhập về CSV">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                    Phiếu cần nhập (${k.needRestockCount})
                </button>`;
        } else {
            stripWrap.innerHTML = '';
        }
    }

    function _renderStockTableOnly() {
        const area = document.getElementById('whTableArea');
        if (!area) return;

        let list = (_whStockData.items || []).slice();
        if (_whStatusFilter !== 'all') {
            list = list.filter(it => it.status === _whStatusFilter);
        }
        const q = _whSearch.toLowerCase().trim();
        if (q) {
            list = list.filter(it =>
                (it.name || '').toLowerCase().includes(q) ||
                (it.code || '').toLowerCase().includes(q) ||
                (it.unit || '').toLowerCase().includes(q) ||
                (it.note || '').toLowerCase().includes(q)
            );
        }

        const totalItems = list.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / _whPageSize));
        if (_whPage > totalPages) _whPage = totalPages;
        if (_whPage < 1) _whPage = 1;

        const startIdx = (_whPage - 1) * _whPageSize;
        const pageItems = list.slice(startIdx, startIdx + _whPageSize);

        let tbodyHtml = '';
        if (!pageItems.length) {
            tbodyHtml = `<tr><td colspan="11" style="text-align:center;padding:42px;color:var(--text-muted);">Không có mặt hàng nào phù hợp với điều kiện lọc.</td></tr>`;
        } else {
            tbodyHtml = pageItems.map((it, i) => {
                const rowCls = it.status === 'DEFICIT' ? 'row-deficit' : (it.status === 'LOW' ? 'row-low' : '');
                let badge = '<span class="wh-badge success">Đủ hàng</span>';
                if (it.status === 'DEFICIT') badge = `<span class="wh-badge danger">Cần nhập</span>`;
                else if (it.status === 'LOW') badge = `<span class="wh-badge warning">Sắp hết</span>`;

                const reservedCell = it.reserved > 0
                    ? `<button type="button" class="wh-reserved-link" title="Bấm xem ${it.reservedOrders} đơn đang giữ hàng" onclick="window.openReservedOrdersModal(${it.productId || 'null'}, '${escAttr(it.name)}')">${fmtNum(it.reserved)} <span style="font-size:10.5px;font-weight:500;">(${it.reservedOrders})</span></button>`
                    : `<span class="td-muted">0</span>`;

                const availHtml = it.available < 0
                    ? `<span style="color:var(--danger);font-weight:800;">${fmtNum(it.available)}</span>`
                    : `<span class="td-strong">${fmtNum(it.available)}</span>`;

                const restockCostHtml = it.restockEst > 0
                    ? `<span class="td-strong">${fmtMoney(it.restockEst)}</span>`
                    : `<span class="td-muted">—</span>`;

                const priceHtml = _renderCostCellHtml(it);

                return `<tr class="${rowCls}" data-wh-row="${escAttr(it.name)}">
                    <td style="text-align:center;" class="td-muted">${startIdx + i + 1}</td>
                    <td style="text-align:center;" class="td-code">${esc(it.code || '—')}</td>
                    <td class="pl-td-name">
                        <strong class="td-strong">${esc(it.name)}</strong>
                        ${it.minStock > 0 ? `<div style="font-size:10.5px;color:var(--text-muted);">Tối thiểu: ${fmtNum(it.minStock)}</div>` : ''}
                    </td>
                    <td style="text-align:center;" class="td-muted">${esc(it.unit)}</td>
                    <td style="text-align:center;white-space:nowrap;">${priceHtml}</td>
                    <td style="text-align:right;" class="td-strong">
                        ${fmtNum(it.onHand)}
                        ${it.stockValue > 0 ? `<div style="font-size:10px;color:var(--text-muted);font-weight:500;">${fmtMoney(it.stockValue)}</div>` : ''}
                    </td>
                    <td style="text-align:right;">${reservedCell}</td>
                    <td style="text-align:right;">${availHtml}</td>
                    <td style="text-align:right;" class="wh-restock-cost-cell">${restockCostHtml}</td>
                    <td style="text-align:center;">${badge}</td>
                    <td style="text-align:center;">
                        <button type="button" class="wh-btn-stock" onclick="window.openQuickStockIn(${it.productId || 'null'}, '${escAttr(it.name)}', '${escAttr(it.unit)}', ${it.onHand}, ${it.costPrice}, '${escAttr(it.code)}')">
                            Nhập kho
                        </button>
                    </td>
                </tr>`;
            }).join('');
        }

        const fillCls = pageItems.length >= 10 ? ' table-fill-rows' : '';

        let cardsHtml = '';
        if (!pageItems.length) {
            cardsHtml = `<div class="wh-empty-mobile" style="text-align:center;padding:48px 16px;color:var(--text-muted);background:var(--bg-surface);border:1px dashed var(--border);border-radius:var(--radius-md);">Không có mặt hàng nào phù hợp với điều kiện lọc.</div>`;
        } else {
            cardsHtml = pageItems.map((it, i) => {
                const statusCls = it.status === 'DEFICIT' ? 'status-deficit' : (it.status === 'LOW' ? 'status-low' : 'status-safe');
                let badge = '<span class="wh-badge success">Đủ hàng</span>';
                if (it.status === 'DEFICIT') badge = `<span class="wh-badge danger">Cần nhập</span>`;
                else if (it.status === 'LOW') badge = `<span class="wh-badge warning">Sắp hết</span>`;

                const reservedCell = it.reserved > 0
                    ? `<button type="button" class="wh-reserved-link" title="Bấm xem ${it.reservedOrders} đơn đang giữ hàng" onclick="window.openReservedOrdersModal(${it.productId || 'null'}, '${escAttr(it.name)}')">${fmtNum(it.reserved)} <span style="font-size:10px;font-weight:500;">(${it.reservedOrders} đơn)</span></button>`
                    : `<span class="td-muted">0</span>`;

                const availHtml = it.available < 0
                    ? `<span style="color:var(--danger);font-weight:800;">${fmtNum(it.available)}</span>`
                    : `<span class="td-strong">${fmtNum(it.available)}</span>`;

                const priceHtml = _renderCostCellHtml(it);

                return `<div class="wh-mobile-card ${statusCls}">
                    <div class="wh-mc-head">
                        <div class="wh-mc-head-left">
                            <span class="wh-mc-idx">#${startIdx + i + 1}</span>
                            <span class="wh-mc-code">${esc(it.code || '—')}</span>
                        </div>
                        <div class="wh-mc-head-right">
                            ${badge}
                        </div>
                    </div>

                    <div class="wh-mc-title-row">
                        <div class="wh-mc-name">${esc(it.name)}</div>
                        <span class="wh-mc-unit">${esc(it.unit)}</span>
                    </div>
                    ${it.minStock > 0 ? `<div class="wh-mc-subinfo">Tồn tối thiểu: <strong>${fmtNum(it.minStock)}</strong> ${esc(it.unit)}</div>` : ''}

                    <div class="wh-mc-grid">
                        <div class="wh-mc-field">
                            <span class="wh-mc-field-lbl">Đơn giá nhập</span>
                            <div class="wh-mc-field-val">${priceHtml}</div>
                        </div>
                        <div class="wh-mc-field">
                            <span class="wh-mc-field-lbl">Tồn thực tế</span>
                            <div class="wh-mc-field-val td-strong">
                                ${fmtNum(it.onHand)}
                                ${it.stockValue > 0 ? `<div class="wh-mc-subval">${fmtMoney(it.stockValue)}</div>` : ''}
                            </div>
                        </div>
                        <div class="wh-mc-field">
                            <span class="wh-mc-field-lbl">Đang giữ</span>
                            <div class="wh-mc-field-val">${reservedCell}</div>
                        </div>
                        <div class="wh-mc-field">
                            <span class="wh-mc-field-lbl">Khả dụng</span>
                            <div class="wh-mc-field-val">${availHtml}</div>
                        </div>
                    </div>

                    ${it.restockEst > 0 ? `
                    <div class="wh-mc-restock-strip">
                        <span class="wh-mc-restock-lbl">Tiền cần nhập (${fmtNum(it.reserved - it.onHand)} ${esc(it.unit)}):</span>
                        <strong class="wh-mc-restock-val">${fmtMoney(it.restockEst)}</strong>
                    </div>` : ''}

                    <div class="wh-mc-actions">
                        <button type="button" class="wh-mc-btn-stock" onclick="window.openQuickStockIn(${it.productId || 'null'}, '${escAttr(it.name)}', '${escAttr(it.unit)}', ${it.onHand}, ${it.costPrice}, '${escAttr(it.code)}')">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
                            <span>Nhập kho</span>
                        </button>
                    </div>
                </div>`;
            }).join('');
        }

        area.innerHTML = `
            <div class="table-scroll-wrap wh-desktop-table">
                <table class="pl-table wh-table${fillCls}" style="table-layout:fixed;width:100%;min-width:1100px;">
                    <thead><tr>
                        <th style="width:3%;text-align:center;">#</th>
                        <th style="width:7%;text-align:center;">Mã SP</th>
                        <th style="width:22%;">Tên Sản Phẩm / Quy Cách</th>
                        <th style="width:5.5%;text-align:center;">ĐVT</th>
                        <th style="width:10%;text-align:center;">Đơn giá nhập</th>
                        <th style="width:8%;text-align:right;">Tồn Thực Tế</th>
                        <th style="width:9%;text-align:right;" title="Tổng SL từ đơn đã chốt chưa giao xong">Đang Giữ</th>
                        <th style="width:8%;text-align:right;" title="Tồn Thực Tế − Đang Giữ">Khả Dụng</th>
                        <th style="width:10.5%;text-align:right;" title="SL cần nhập × Đơn giá nhập">Tiền nhập hàng</th>
                        <th style="width:8.5%;text-align:center;">Trạng Thái</th>
                        <th style="width:8.5%;text-align:center;">Thao Tác</th>
                    </tr></thead>
                    <tbody>${tbodyHtml}</tbody>
                </table>
            </div>

            <div class="wh-mobile-cards">
                ${cardsHtml}
            </div>

            <div class="ql-pager">
                <div class="ql-pager-left">
                    ${totalItems > 0 ? `Hiển thị <strong>${startIdx + 1}–${Math.min(startIdx + pageItems.length, totalItems)}</strong> trên tổng <strong>${totalItems}</strong> mặt hàng` : 'Không có dữ liệu'}
                </div>
                <div class="ql-pager-right">
                    <button type="button" class="ql-pg-btn" onclick="window.whGoPage(${_whPage - 1})" ${_whPage <= 1 ? 'disabled' : ''}>‹</button>
                    <span class="ql-pg-label">Trang ${_whPage} / ${totalPages}</span>
                    <button type="button" class="ql-pg-btn" onclick="window.whGoPage(${_whPage + 1})" ${_whPage >= totalPages ? 'disabled' : ''}>›</button>
                </div>
            </div>
        `;
    }

    /* ── 2B. Ô NHẬP NHANH ĐƠN GIÁ NHẬP (ENTER ĐỂ KHÓA, BẤM ĐỂ SỬA) ─────── */

    function _renderCostCellHtml(it) {
        const pid = it.productId != null ? it.productId : 'null';
        const name = escAttr(it.name);
        const unit = escAttr(it.unit);
        if (it.costPrice > 0) {
            return `<div class="wh-cost-cell">
                <button type="button" class="wh-cost-badge has-val" title="Bấm để sửa đơn giá nhập"
                    onclick="window.unlockWhCostCell(this, ${pid}, '${name}', '${unit}', ${it.costPrice})">${fmtMoney(it.costPrice)}</button>
            </div>`;
        }
        return `<div class="wh-cost-cell">
            <button type="button" class="wh-cost-badge is-empty" title="Bấm để nhập đơn giá nhập"
                onclick="window.unlockWhCostCell(this, ${pid}, '${name}', '${unit}', 0)">Nhập giá</button>
        </div>`;
    }

    window._fmtWhCostInput = function (inp) {
        const raw = (inp.value || '').replace(/[^0-9]/g, '');
        inp.dataset.raw = raw;
        inp.value = raw ? Number(raw).toLocaleString('vi-VN') : '';
    };

    window.unlockWhCostCell = function (btn, productId, productName, unit, currentCost) {
        const wrap = btn.closest('.wh-cost-cell');
        if (!wrap) return;
        const pid = productId != null ? productId : 'null';
        const formatted = currentCost > 0 ? Number(currentCost).toLocaleString('vi-VN') : '';
        wrap.innerHTML = `<input type="text" class="wh-cost-input" placeholder="Nhập giá..." value="${formatted}" data-raw="${currentCost}" data-orig="${currentCost}"
            oninput="window._fmtWhCostInput(this)"
            onkeydown="window.handleWhCostKey(event, this, ${pid}, '${escAttr(productName)}', '${escAttr(unit)}')"
            onblur="window.saveWhCostInline(this, ${pid}, '${escAttr(productName)}', '${escAttr(unit)}')">`;
        const inp = wrap.querySelector('input');
        if (inp) { inp.focus(); inp.select(); }
    };

    window.handleWhCostKey = function (e, inp, productId, productName, unit) {
        if (e.key === 'Enter') {
            e.preventDefault();
            inp.dataset.commit = '1';
            inp.blur();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            inp.dataset.cancel = '1';
            const orig = Number(inp.dataset.orig) || 0;
            const item = (_whStockData.items || []).find(x => (productId && x.productId === productId) || x.name === productName);
            const wrap = inp.closest('.wh-cost-cell');
            if (wrap && item) wrap.outerHTML = _renderCostCellHtml({ ...item, costPrice: orig });
        }
    };

    window.saveWhCostInline = async function (inp, productId, productName, unit) {
        if (inp.dataset.cancel === '1' || inp.dataset.saving === '1') return;
        const rawStr = inp.dataset.raw != null ? inp.dataset.raw : (inp.value || '').replace(/[^0-9]/g, '');
        const newCost = rawStr ? parseInt(rawStr, 10) || 0 : 0;
        const origCost = Number(inp.dataset.orig) || 0;

        // Nếu không đổi → đóng ô nhập về lại badge mà không gọi API
        if (newCost === origCost) {
            const item = (_whStockData.items || []).find(x => (productId && x.productId === productId) || x.name === productName);
            const wrap = inp.closest('.wh-cost-cell');
            if (wrap && item) wrap.outerHTML = _renderCostCellHtml(item);
            return;
        }

        inp.dataset.saving = '1';
        inp.disabled = true;
        try {
            const res = await apiFetch('/api/inventory', {
                method: 'PATCH',
                body: JSON.stringify({
                    productId,
                    productName,
                    unit,
                    costPrice: newCost,
                }),
            });
            // Cập nhật ngay trong RAM & tính lại KPI (không mất vị trí cuộn!)
            const item = (_whStockData.items || []).find(x => (productId && x.productId === productId) || x.name === productName);
            if (item) {
                if (!item.productId && res.productId) item.productId = res.productId;
                item.costPrice = newCost;
                item.stockValue = Math.max(0, Math.round(item.onHand * newCost));
                item.restockEst = Math.round(item.needRestock * newCost);
                _whStockData.kpi.totalStockValue = (_whStockData.items || []).reduce((s, x) => s + (x.stockValue || 0), 0);
                _whStockData.kpi.estRestockCost = (_whStockData.items || []).reduce((s, x) => s + (x.restockEst || 0), 0);
                _syncWarehouseKpisAndAlert();
                // Cập nhật cột Tiền nhập hàng ngay tại dòng đó + khóa ô giá lại
                const tr = inp.closest('tr');
                if (tr) {
                    const rcCell = tr.querySelector('.wh-restock-cost-cell');
                    if (rcCell) {
                        rcCell.innerHTML = item.restockEst > 0
                            ? `<span class="td-strong">${fmtMoney(item.restockEst)}</span>`
                            : `<span class="td-muted">—</span>`;
                    }
                }
                const wrap = inp.closest('.wh-cost-cell');
                if (wrap) wrap.outerHTML = _renderCostCellHtml(item);
            }
            if (typeof showNotification === 'function') {
                showNotification(`Đã lưu đơn giá nhập "${productName}": ${fmtMoney(newCost)}`, 'success');
            }
        } catch (e) {
            inp.disabled = false;
            inp.dataset.saving = '0';
            if (typeof showNotification === 'function') showNotification('Lỗi lưu đơn giá nhập: ' + e.message, 'error');
        }
    };

    /* ── 3. LỊCH SỬ NHẬP / XUẤT (CÓ ĐƠN GIÁ & THÀNH TIỀN) ──────────────── */

    async function _loadAndRenderMovements() {
        const area = document.getElementById('whTableArea');
        if (!area) return;
        const qs = new URLSearchParams({
            view: 'movements',
            page: String(_whMovPage),
            limit: '20',
            q: _whMovSearch.trim(),
        });
        const data = await apiFetch('/api/inventory?' + qs.toString());
        const list = data.movements || [];
        const pg = data.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 };

        const typeMeta = {
            IN: { label: 'Nhập kho', cls: 'success' },
            OUT: { label: 'Xuất thủ công', cls: 'warning' },
            ADJUST: { label: 'Kiểm kê', cls: 'info' },
            ORDER_OUT: { label: 'Xuất theo đơn', cls: 'danger' },
            ORDER_RETURN: { label: 'Hoàn kho đơn', cls: 'info' },
        };

        const rowsHtml = !list.length
            ? `<tr><td colspan="9" style="text-align:center;padding:42px;color:var(--text-muted);">Chưa có lịch sử giao dịch kho nào.</td></tr>`
            : list.map(m => {
                const tm = typeMeta[m.movementType] || { label: m.movementType, cls: 'neutral' };
                const dt = m.createdAt ? new Date(m.createdAt).toLocaleString('vi-VN', { hour12: false }) : '—';
                const sign = m.qtyChange > 0 ? '+' : '';
                const qtyColor = m.qtyChange > 0 ? '#10b981' : (m.qtyChange < 0 ? '#ef4444' : 'var(--text-muted)');
                return `<tr>
                    <td class="td-muted" style="white-space:nowrap;">${dt}</td>
                    <td class="td-code" style="text-align:center;">${esc(m.productCode || '—')}</td>
                    <td class="pl-td-name td-strong">${esc(m.productName)}</td>
                    <td style="text-align:center;"><span class="wh-badge ${tm.cls}">${tm.label}</span></td>
                    <td style="text-align:right;font-weight:800;color:${qtyColor};">${sign}${fmtNum(m.qtyChange)} <span style="font-size:11px;font-weight:500;color:var(--text-muted);">${esc(m.unit)}</span></td>
                    <td style="text-align:right;" class="td-muted">${m.unitCost > 0 ? fmtMoney(m.unitCost) : '—'}</td>
                    <td style="text-align:right;" class="td-strong">${m.totalCost > 0 ? fmtMoney(m.totalCost) : '—'}</td>
                    <td style="text-align:right;" class="td-strong">${fmtNum(m.balanceAfter)}</td>
                    <td class="td-muted" title="${escAttr(m.note)}">${m.quoteId ? `<strong class="td-code" style="margin-right:4px;">${esc(m.quoteId)}</strong>` : ''}${esc(m.note || '—')}</td>
                </tr>`;
            }).join('');

        let movCardsHtml = '';
        if (!list.length) {
            movCardsHtml = `<div class="wh-empty-mobile" style="text-align:center;padding:48px 16px;color:var(--text-muted);background:var(--bg-surface);border:1px dashed var(--border);border-radius:var(--radius-md);">Chưa có lịch sử giao dịch kho nào.</div>`;
        } else {
            movCardsHtml = list.map(m => {
                const tm = typeMeta[m.movementType] || { label: m.movementType, cls: 'neutral' };
                const dt = m.createdAt ? new Date(m.createdAt).toLocaleString('vi-VN', { hour12: false }) : '—';
                const sign = m.qtyChange > 0 ? '+' : '';
                const qtyColor = m.qtyChange > 0 ? '#10b981' : (m.qtyChange < 0 ? '#ef4444' : 'var(--text-muted)');
                return `<div class="wh-mobile-card wh-mov-card">
                    <div class="wh-mc-head">
                        <div class="wh-mc-head-left">
                            <span class="wh-mc-date">${dt}</span>
                            ${m.productCode ? `<span class="wh-mc-code">${esc(m.productCode)}</span>` : ''}
                        </div>
                        <div class="wh-mc-head-right">
                            <span class="wh-badge ${tm.cls}">${tm.label}</span>
                        </div>
                    </div>
                    <div class="wh-mc-title-row">
                        <div class="wh-mc-name">${esc(m.productName)}</div>
                    </div>
                    <div class="wh-mc-grid">
                        <div class="wh-mc-field">
                            <span class="wh-mc-field-lbl">Số lượng đổi</span>
                            <div class="wh-mc-field-val" style="font-weight:800;color:${qtyColor};">${sign}${fmtNum(m.qtyChange)} <span style="font-size:11px;font-weight:500;color:var(--text-muted);">${esc(m.unit)}</span></div>
                        </div>
                        <div class="wh-mc-field">
                            <span class="wh-mc-field-lbl">Tồn sau GD</span>
                            <div class="wh-mc-field-val td-strong">${fmtNum(m.balanceAfter)}</div>
                        </div>
                        <div class="wh-mc-field">
                            <span class="wh-mc-field-lbl">Đơn giá nhập</span>
                            <div class="wh-mc-field-val">${m.unitCost > 0 ? fmtMoney(m.unitCost) : '—'}</div>
                        </div>
                        <div class="wh-mc-field">
                            <span class="wh-mc-field-lbl">Thành tiền</span>
                            <div class="wh-mc-field-val td-strong">${m.totalCost > 0 ? fmtMoney(m.totalCost) : '—'}</div>
                        </div>
                    </div>
                    ${(m.note || m.quoteId) ? `
                    <div class="wh-mc-note">
                        ${m.quoteId ? `<strong class="td-code" style="margin-right:4px;">${esc(m.quoteId)}</strong>` : ''}
                        <span>${esc(m.note || '')}</span>
                    </div>` : ''}
                </div>`;
            }).join('');
        }

        area.innerHTML = `
            <div class="table-scroll-wrap wh-desktop-table">
                <table class="pl-table">
                    <thead><tr>
                        <th style="width:136px;">Thời gian</th>
                        <th style="width:82px;text-align:center;">Mã SP</th>
                        <th>Tên Sản Phẩm</th>
                        <th style="width:112px;text-align:center;">Loại GD</th>
                        <th style="width:105px;text-align:right;">Số lượng</th>
                        <th style="width:105px;text-align:right;">Đơn giá nhập</th>
                        <th style="width:115px;text-align:right;">Thành tiền</th>
                        <th style="width:82px;text-align:right;">Tồn sau</th>
                        <th>Ghi chú / Mã đơn</th>
                    </tr></thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>

            <div class="wh-mobile-cards">
                ${movCardsHtml}
            </div>

            <div class="ql-pager">
                <div class="ql-pager-left">Tổng <strong>${pg.total}</strong> bút toán kho trên Neon DB</div>
                <div class="ql-pager-right">
                    <button type="button" class="ql-pg-btn" onclick="window.whMovGoPage(${pg.page - 1})" ${pg.page <= 1 ? 'disabled' : ''}>‹</button>
                    <span class="ql-pg-label">Trang ${pg.page} / ${pg.totalPages}</span>
                    <button type="button" class="ql-pg-btn" onclick="window.whMovGoPage(${pg.page + 1})" ${pg.page >= pg.totalPages ? 'disabled' : ''}>›</button>
                </div>
            </div>
        `;
    }

    /* ── 4. TƯƠNG TÁC LỌC / CHUYỂN TAB / TÌM KIẾM ──────────────────────── */

    window.switchWarehouseView = function (view) {
        _whView = view;
        document.getElementById('whSubTabStock')?.classList.toggle('active', view === 'stock');
        document.getElementById('whSubTabMov')?.classList.toggle('active', view === 'movements');
        const pills = document.getElementById('whFilterPills');
        if (pills) pills.style.display = view === 'stock' ? '' : 'none';
        const kpiStrip = document.getElementById('whKpiStrip');
        if (kpiStrip) kpiStrip.style.display = view === 'stock' ? '' : 'none';
        const inp = document.getElementById('whSearchInput');
        if (inp) {
            inp.value = view === 'stock' ? _whSearch : _whMovSearch;
            inp.placeholder = view === 'stock'
                ? 'Tìm theo mã SP, tên mặt hàng, ĐVT, ghi chú...'
                : 'Tìm theo tên sản phẩm, mã đơn, ghi chú lịch sử...';
        }
        _syncWarehouseKpisAndAlert();
        refreshWarehouseData();
    };

    window.setWarehouseStatusFilter = function (st) {
        if (_whView !== 'stock') window.switchWarehouseView('stock');
        _whStatusFilter = st || 'all';
        _whPage = 1;
        _syncWarehouseKpisAndAlert();
        _renderStockTableOnly();
    };

    window.handleWarehouseSearch = function (val) {
        if (_whView === 'stock') {
            _whSearch = val || '';
            _whPage = 1;
            _renderStockTableOnly();
        } else {
            _whMovSearch = val || '';
            _whMovPage = 1;
            clearTimeout(_whMovTimer);
            _whMovTimer = setTimeout(() => _loadAndRenderMovements(), 250);
        }
    };

    window.whGoPage = p => { _whPage = Math.max(1, p); _renderStockTableOnly(); };
    window.whMovGoPage = p => { _whMovPage = Math.max(1, p); _loadAndRenderMovements(); };

    /* ── 5. MODAL XEM ĐƠN HÀNG ĐANG GIỮ HÀNG ───────────────────────────── */

    window.openReservedOrdersModal = async function (productId, itemName) {
        const modal = document.getElementById('whDetailModal');
        const title = document.getElementById('whDetailModalTitle');
        const body = document.getElementById('whDetailModalBody');
        if (!modal || !body) return;

        title.textContent = `Đơn hàng đang giữ: ${itemName}`;
        body.innerHTML = `<div style="text-align:center;padding:30px;color:var(--text-muted);">Đang tải danh sách đơn từ Neon DB...</div>`;
        modal.style.display = 'flex';

        try {
            const qs = productId
                ? `view=reserved&productId=${encodeURIComponent(productId)}`
                : `view=reserved&itemName=${encodeURIComponent(itemName)}`;
            const data = await apiFetch('/api/inventory?' + qs);
            const orders = data.orders || [];
            if (!orders.length) {
                body.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted);">Không còn đơn nào đang giữ mặt hàng này.</div>`;
                return;
            }
            const totalQty = orders.reduce((s, o) => s + o.qty, 0);
            body.innerHTML = `
                <div style="margin-bottom:10px;font-size:12.5px;color:var(--text-secondary);">
                    Tổng cộng <strong>${orders.length} đơn đã chốt</strong> chưa giao xong, giữ <strong>${fmtNum(totalQty)} ${esc(orders[0].unit || '')}</strong>.
                </div>
                <table class="pl-table" style="width:100%;">
                    <thead><tr>
                        <th>Mã đơn</th>
                        <th>Khách hàng</th>
                        <th style="text-align:center;">Ngày lập</th>
                        <th style="text-align:center;">Trạng thái</th>
                        <th style="text-align:right;">Số lượng</th>
                    </tr></thead>
                    <tbody>
                        ${orders.map(o => `<tr>
                            <td class="td-code" style="cursor:pointer;" onclick="document.getElementById('whDetailModal').style.display='none'; if(typeof viewSavedQuote==='function') viewSavedQuote('${escAttr(o.quoteId)}')">${esc(o.quoteId)}</td>
                            <td class="td-strong">${esc(o.customerName)}</td>
                            <td style="text-align:center;" class="td-muted">${o.createdAt ? new Date(o.createdAt).toLocaleDateString('vi-VN') : '—'}</td>
                            <td style="text-align:center;">${o.orderStatus === 'deposited' ? '<span class="badge badge-deposited">Đã cọc</span>' : '<span class="badge badge-no-deposit">Không cọc</span>'}</td>
                            <td style="text-align:right;" class="td-strong">${fmtNum(o.qty)}</td>
                        </tr>`).join('')}
                    </tbody>
                </table>
            `;
        } catch (e) {
            body.innerHTML = `<div style="text-align:center;padding:24px;color:var(--danger);">Lỗi tải chi tiết: ${esc(e.message)}</div>`;
        }
    };

    /* ── 5B. MODAL NHẬP KHO NHANH TRÊN DÒNG (CHỈ NHẬP SỐ LƯỢNG + OK/HỦY) ─ */

    let _quickInTarget = null;

    window.openQuickStockIn = function (productId, productName, unit, onHand, costPrice, productCode) {
        const modal = document.getElementById('whQuickInModal');
        const info = document.getElementById('whQuickProdInfo');
        const qtyEl = document.getElementById('whQuickQty');
        const lblEl = document.getElementById('whQuickQtyLabel');
        if (!modal || !qtyEl) return;

        _quickInTarget = { productId, productName, unit: unit || 'Cái', onHand: Number(onHand) || 0, costPrice: Number(costPrice) || 0 };
        if (info) {
            info.innerHTML = `
                <div>${productCode ? `<span class="td-code" style="margin-right:6px;">${esc(productCode)}</span>` : ''}<strong>${esc(productName)}</strong></div>
                <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">Tồn hiện tại: <strong>${fmtNum(_quickInTarget.onHand)} ${esc(_quickInTarget.unit)}</strong></div>
            `;
        }
        if (lblEl) lblEl.textContent = `Số lượng nhập (${_quickInTarget.unit})`;
        qtyEl.value = '';
        modal.style.display = 'flex';
        setTimeout(() => qtyEl.focus(), 50);
    };

    window.closeQuickStockIn = function () {
        const modal = document.getElementById('whQuickInModal');
        if (modal) modal.style.display = 'none';
        _quickInTarget = null;
    };

    window.saveQuickStockIn = async function () {
        if (!_quickInTarget) return;
        const qtyEl = document.getElementById('whQuickQty');
        const qty = parseFloat(qtyEl ? qtyEl.value : '');
        if (isNaN(qty) || qty <= 0) {
            if (typeof showNotification === 'function') showNotification('Vui lòng nhập số lượng lớn hơn 0!', 'error');
            qtyEl?.focus();
            return;
        }
        const okBtn = document.getElementById('whQuickOkBtn');
        if (okBtn) okBtn.disabled = true;
        try {
            const t = _quickInTarget;
            const res = await apiFetch('/api/inventory', {
                method: 'POST',
                body: JSON.stringify({
                    mode: 'IN',
                    productId: t.productId,
                    productName: t.productName,
                    qty,
                    unit: t.unit,
                    unitCost: t.costPrice > 0 ? t.costPrice : undefined,
                    note: 'Nhập hàng về kho',
                }),
            });
            window.closeQuickStockIn();
            if (typeof window.invalidateAppCaches === 'function') {
                window.invalidateAppCaches(['products', 'reports']);
            }
            if (typeof showNotification === 'function') {
                showNotification(`Đã nhập +${fmtNum(qty)} ${t.unit} "${t.productName}" (Tồn mới: ${fmtNum(res.newOnHand)})`, 'success');
            }
            await refreshWarehouseData();
        } catch (e) {
            if (typeof showNotification === 'function') showNotification('Lỗi nhập kho: ' + e.message, 'error');
        } finally {
            if (okBtn) okBtn.disabled = false;
        }
    };

    /* ── 6. MODAL NHẬP / XUẤT / KIỂM KÊ KHO (DROPDOWN CHUẨN + MÃ SP) ───── */

    let _whDropHideTimer = null;

    function _getWhSearchPool() {
        // Kết hợp dữ liệu kho hiện tại (có sẵn tồn, giá nhập, mã SP) + danh mục sản phẩm
        const map = new Map();
        (window.savedProducts || []).forEach(p => {
            if (!p || !p.name) return;
            map.set(p.name.toLowerCase(), {
                productId: p.id || null,
                code: p.code || '',
                name: p.name,
                unit: p.unit || 'Cái',
                onHand: Number(p.onHand) || 0,
                costPrice: 0,
                minStock: Number(p.minStock) || 0,
            });
        });
        (_whStockData.items || []).forEach(it => {
            if (!it || !it.name) return;
            map.set(it.name.toLowerCase(), {
                productId: it.productId || null,
                code: it.code || '',
                name: it.name,
                unit: it.unit || 'Cái',
                onHand: Number(it.onHand) || 0,
                costPrice: Number(it.costPrice) || 0,
                minStock: Number(it.minStock) || 0,
            });
        });
        return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }

    window.showWhProdDropdown = function (inputEl) {
        clearTimeout(_whDropHideTimer);
        const dd = document.getElementById('whProdDropdown');
        if (!dd || !inputEl) return;

        const term = (inputEl.value || '').trim().toLowerCase();
        const pool = _getWhSearchPool();
        const matches = term
            ? pool.filter(p => p.name.toLowerCase().includes(term) || (p.code || '').toLowerCase().includes(term)).slice(0, 25)
            : pool.slice(0, 25);

        if (!matches.length) {
            dd.style.display = 'none';
            return;
        }

        dd.innerHTML = matches.map((p, idx) => `
            <div class="wh-prod-drop-item" onmousedown="event.preventDefault(); window.pickWhProdSuggestion(${idx})">
                <div class="wh-prod-drop-top">
                    <span class="wh-prod-drop-name">${esc(p.name)}</span>
                    ${p.code ? `<span class="wh-prod-drop-code">${esc(p.code)}</span>` : ''}
                </div>
                <div class="wh-prod-drop-sub">
                    <span>ĐVT: <strong>${esc(p.unit)}</strong></span>
                    <span>Tồn: <strong>${fmtNum(p.onHand)}</strong></span>
                    ${p.costPrice > 0 ? `<span>Giá nhập: <strong style="color:#10b981;">${fmtMoney(p.costPrice)}</strong></span>` : ''}
                </div>
            </div>
        `).join('');
        dd._matches = matches;
        dd.style.display = 'block';
    };

    window.pickWhProdSuggestion = function (idx) {
        const dd = document.getElementById('whProdDropdown');
        if (!dd || !dd._matches || !dd._matches[idx]) return;
        const p = dd._matches[idx];
        document.getElementById('whModalProdId').value = p.productId ? String(p.productId) : '';
        document.getElementById('whModalProdCode').value = p.code || '';
        document.getElementById('whModalCustomName').value = p.name || '';
        document.getElementById('whModalUnit').value = p.unit || 'Cái';
        document.getElementById('whModalUnitCost').value = p.costPrice > 0 ? String(p.costPrice) : '';
        document.getElementById('whModalMinStock').value = p.minStock > 0 ? String(p.minStock) : '';
        _modalCurrentOnHand = Number(p.onHand) || 0;
        document.getElementById('whModalCurrentStock').textContent = fmtNum(_modalCurrentOnHand);
        updateStockPreview();
        dd.style.display = 'none';
        document.getElementById('whModalQty')?.focus();
    };

    window.hideWhProdDropdownDelayed = function () {
        _whDropHideTimer = setTimeout(() => {
            const dd = document.getElementById('whProdDropdown');
            if (dd) dd.style.display = 'none';
        }, 180);
    };

    window.hideWhProdDropdownNow = function () {
        const dd = document.getElementById('whProdDropdown');
        if (dd) dd.style.display = 'none';
    };

    window.openStockInModal = function (productId, productName, unit, onHand, minStock, costPrice, productCode) {
        const modal = document.getElementById('whStockInModal');
        if (!modal) return;

        _whStockMode = 'IN';
        _syncStockModeUI();
        window.hideWhProdDropdownNow();

        let code = productCode || '';
        if (!code && productName) {
            const found = _getWhSearchPool().find(x => x.name.toLowerCase() === productName.trim().toLowerCase());
            if (found && found.code) code = found.code;
        }

        document.getElementById('whModalProdId').value = productId ? String(productId) : '';
        document.getElementById('whModalProdCode').value = code;
        document.getElementById('whModalCustomName').value = productName || '';
        document.getElementById('whModalUnit').value = unit || 'Cái';
        document.getElementById('whModalQty').value = '';
        document.getElementById('whModalUnitCost').value = (costPrice != null && costPrice > 0) ? String(costPrice) : '';
        document.getElementById('whModalMinStock').value = (minStock != null && minStock > 0) ? String(minStock) : '';
        document.getElementById('whModalNote').value = '';

        _modalCurrentOnHand = Number(onHand) || 0;
        document.getElementById('whModalCurrentStock').textContent = fmtNum(_modalCurrentOnHand);
        updateStockPreview();

        modal.style.display = 'flex';
        setTimeout(() => {
            if (productName) document.getElementById('whModalQty')?.focus();
            else document.getElementById('whModalCustomName')?.focus();
        }, 60);
    };

    window.closeStockInModal = function () {
        window.hideWhProdDropdownNow();
        const modal = document.getElementById('whStockInModal');
        if (modal) modal.style.display = 'none';
    };

    function _syncStockModeUI() {
        document.getElementById('whStockModeIn')?.classList.toggle('active', _whStockMode === 'IN');
        document.getElementById('whStockModeOut')?.classList.toggle('active', _whStockMode === 'OUT');
        document.getElementById('whStockModeAdjust')?.classList.toggle('active', _whStockMode === 'ADJUST');
        const lbl = document.getElementById('whModalQtyLabel');
        if (lbl) {
            if (_whStockMode === 'IN') lbl.innerHTML = 'SL nhập <span style="color:var(--danger)">*</span>';
            if (_whStockMode === 'OUT') lbl.innerHTML = 'SL xuất <span style="color:var(--danger)">*</span>';
            if (_whStockMode === 'ADJUST') lbl.innerHTML = 'Tồn mới <span style="color:var(--danger)">*</span>';
        }
        updateStockPreview();
    }

    window.setStockInMode = function (mode) {
        _whStockMode = mode;
        _syncStockModeUI();
    };

    window.onStockInProductSelect = function (val) {
        const clean = (val || '').trim();
        if (!clean) {
            document.getElementById('whModalProdId').value = '';
            document.getElementById('whModalProdCode').value = '';
            _modalCurrentOnHand = 0;
            document.getElementById('whModalCurrentStock').textContent = '0';
            updateStockPreview();
            return;
        }
        const found = _getWhSearchPool().find(x =>
            x.name.toLowerCase() === clean.toLowerCase() ||
            (x.code && x.code.toLowerCase() === clean.toLowerCase())
        );
        if (found) {
            document.getElementById('whModalProdId').value = found.productId ? String(found.productId) : '';
            document.getElementById('whModalProdCode').value = found.code || '';
            document.getElementById('whModalUnit').value = found.unit || 'Cái';
            document.getElementById('whModalUnitCost').value = found.costPrice > 0 ? String(found.costPrice) : '';
            document.getElementById('whModalMinStock').value = found.minStock > 0 ? String(found.minStock) : '';
            _modalCurrentOnHand = Number(found.onHand) || 0;
        } else {
            document.getElementById('whModalProdId').value = '';
            document.getElementById('whModalProdCode').value = '';
            _modalCurrentOnHand = 0;
        }
        document.getElementById('whModalCurrentStock').textContent = fmtNum(_modalCurrentOnHand);
        updateStockPreview();
    };

    function updateStockPreview() {
        const qty = parseFloat(document.getElementById('whModalQty')?.value || '');
        const unitCost = parseFloat(document.getElementById('whModalUnitCost')?.value || '0') || 0;
        const afterEl = document.getElementById('whModalAfterStock');
        const costEl = document.getElementById('whModalTotalCost');
        if (!afterEl) return;

        if (isNaN(qty)) {
            afterEl.textContent = fmtNum(_modalCurrentOnHand);
            if (costEl) costEl.textContent = '0đ';
            return;
        }
        let next = _modalCurrentOnHand;
        if (_whStockMode === 'IN') next = _modalCurrentOnHand + qty;
        if (_whStockMode === 'OUT') next = _modalCurrentOnHand - qty;
        if (_whStockMode === 'ADJUST') next = qty;
        afterEl.textContent = fmtNum(next);
        afterEl.style.color = next < 0 ? 'var(--danger)' : 'var(--accent)';

        if (costEl) {
            const calcQty = _whStockMode === 'ADJUST' ? Math.abs(qty - _modalCurrentOnHand) : Math.max(0, qty);
            costEl.textContent = fmtMoney(calcQty * unitCost);
        }
    }
    window.updateStockPreview = updateStockPreview;

    window.saveStockIn = async function () {
        const productId = document.getElementById('whModalProdId')?.value ? Number(document.getElementById('whModalProdId').value) : null;
        const name = (document.getElementById('whModalCustomName')?.value || '').trim();
        const qtyVal = parseFloat(document.getElementById('whModalQty')?.value || '');
        const costRaw = (document.getElementById('whModalUnitCost')?.value || '').trim();
        const unitCost = costRaw !== '' ? Math.max(0, Math.round(parseFloat(costRaw) || 0)) : null;
        const unit = (document.getElementById('whModalUnit')?.value || 'Cái').trim() || 'Cái';
        const minRaw = (document.getElementById('whModalMinStock')?.value || '').trim();
        const minStock = minRaw !== '' ? Math.max(0, parseFloat(minRaw) || 0) : null;
        const note = (document.getElementById('whModalNote')?.value || '').trim();

        if (!name && !productId) {
            showNotification('Vui lòng chọn hoặc nhập tên sản phẩm!', 'error');
            return;
        }
        if (isNaN(qtyVal) || (_whStockMode !== 'ADJUST' && qtyVal <= 0) || (_whStockMode === 'ADJUST' && qtyVal < 0)) {
            showNotification('Vui lòng nhập số lượng hợp lệ!', 'error');
            return;
        }

        const btn = document.getElementById('whSaveStockBtn');
        if (btn) btn.disabled = true;
        try {
            const res = await apiFetch('/api/inventory', {
                method: 'POST',
                body: JSON.stringify({
                    mode: _whStockMode,
                    productId,
                    productName: name,
                    qty: qtyVal,
                    unitCost,
                    unit,
                    minStock,
                    note,
                }),
            });
            window.closeStockInModal();
            if (typeof window.invalidateAppCaches === 'function') {
                window.invalidateAppCaches(['products', 'reports']);
            }
            showNotification(`Đã lưu kho "${name}" → Tồn mới: ${fmtNum(res.newOnHand)} ${unit}`, 'success');
            await Promise.all([
                refreshWarehouseData(),
                typeof fetchProductsFromAPI === 'function' ? fetchProductsFromAPI('', true) : Promise.resolve(),
            ]);
        } catch (e) {
            showNotification('Lỗi cập nhật kho: ' + e.message, 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    /* ── 7. XUẤT CSV KHO HÀNG ───────────────────────────────────────────── */

    function _downloadCsv(content, fileName) {
        const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    window.exportRestockCSV = function () {
        const list = (_whStockData.items || []).filter(it => it.needRestock > 0);
        if (!list.length) { showNotification('Hiện tại kho đủ đáp ứng tất cả các đơn đã chốt!', 'info'); return; }
        const headers = ['STT', 'Mã SP', 'Tên Sản Phẩm', 'ĐVT', 'Đơn Giá Nhập', 'Tồn Thực Tế', 'Đang Giữ', 'Cần Nhập Thêm', 'Dự Kiến Tiền Nhập'];
        const rows = list.map((it, idx) => [
            idx + 1, `"${it.code}"`, `"${it.name.replace(/"/g, '""')}"`, `"${it.unit}"`,
            it.costPrice, it.onHand, it.reserved, it.needRestock, it.restockEst,
        ].join(','));
        _downloadCsv([headers.join(','), ...rows].join('\r\n'), `Phieu_Can_Nhap_Kho_${new Date().toISOString().slice(0, 10)}.csv`);
        showNotification(`Đã tải phiếu cần nhập (${list.length} mặt hàng)!`, 'success');
    };

    window.exportAllWarehouseCSV = function () {
        const list = _whStockData.items || [];
        if (!list.length) { showNotification('Chưa có dữ liệu kho để xuất.', 'info'); return; }
        const headers = ['STT', 'Mã SP', 'Tên Sản Phẩm', 'ĐVT', 'Đơn Giá Nhập', 'Tồn Thực Tế', 'Giá Trị Tồn', 'Đang Giữ', 'Khả Dụng', 'Cần Nhập', 'Trạng Thái'];
        const rows = list.map((it, idx) => [
            idx + 1, `"${it.code}"`, `"${it.name.replace(/"/g, '""')}"`, `"${it.unit}"`,
            it.costPrice, it.onHand, it.stockValue, it.reserved, it.available, it.needRestock,
            it.status === 'DEFICIT' ? 'Cần nhập gấp' : (it.status === 'LOW' ? 'Sắp hết' : 'Đủ hàng'),
        ].join(','));
        _downloadCsv([headers.join(','), ...rows].join('\r\n'), `Bao_Cao_Ton_Kho_${new Date().toISOString().slice(0, 10)}.csv`);
        showNotification('Đã xuất báo cáo tồn kho (CSV)!', 'success');
    };
})();
