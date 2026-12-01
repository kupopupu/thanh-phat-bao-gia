/**
 * ui/modal.js
 * --------------------------------------------------
 * Dashboard inline quote list (Server-side Pagination & SQL KPIs từ Neon DB)
 * + Order status transitions (tự động xuất/hoàn kho trong DB transaction).
 * --------------------------------------------------
 */

let _qlPage        = 1;
let _qlPerPage     = 10;
let _qlSearch      = '';
let _qlFilter      = 'all'; // 'all' | 'pending' | 'received' | 'debt' | 'completed' | 'confirmed'
let _qlSearchTimer = null;

function _syncFilterUI() {
    document.querySelectorAll('#quoteFilterPills .filter-pill').forEach(btn => {
        const mode = btn.getAttribute('data-filter');
        btn.classList.toggle('active', mode === _qlFilter);
    });

    const cardMap = {
        all:       'statCardTotal',
        received:  'statCardReceived',
        debt:      'statCardDebt',
        confirmed: 'statCardRevenue',
    };
    ['statCardTotal', 'statCardReceived', 'statCardDebt', 'statCardRevenue'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('active-filter');
    });
    const activeCardId = cardMap[_qlFilter];
    if (activeCardId) {
        const activeEl = document.getElementById(activeCardId);
        if (activeEl) activeEl.classList.add('active-filter');
    }
}

function filterQuoteList(mode) {
    _qlFilter = mode || 'all';
    _qlPage   = 1;
    _syncFilterUI();
    renderQuoteList();
}

function qlPrevPage() {
    if (_qlPage > 1) { _qlPage--; renderQuoteList(); }
}
function qlNextPage(total) {
    const tp = Math.max(1, Math.ceil(total / _qlPerPage));
    if (_qlPage < tp) { _qlPage++; renderQuoteList(); }
}
function qlGoPage(val, total) {
    const tp = Math.max(1, Math.ceil(total / _qlPerPage));
    const p  = parseInt(val, 10);
    if (!isNaN(p)) { _qlPage = Math.min(Math.max(1, p), tp); renderQuoteList(); }
}
function qlSetPerPage(val) {
    const n = parseInt(val, 10);
    if (!isNaN(n) && n > 0) { _qlPerPage = n; _qlPage = 1; renderQuoteList(); }
}

// Giữ lại showQuoteList từ menu.js (chuyển về Dashboard + render), không ghi đè
function closeQuoteList() {}

let _qlReqSeq = 0;

/**
 * Tải đúng 1 trang báo giá từ Neon DB (không tải quote_items) và render.
 */
function renderQuoteList(searchTerm) {
    if (searchTerm !== undefined && searchTerm !== _qlSearch) {
        _qlSearch = searchTerm;
        _qlPage   = 1;
        clearTimeout(_qlSearchTimer);
        _qlSearchTimer = setTimeout(() => _fetchAndRenderQuotes(), 280);
        return;
    }
    return _fetchAndRenderQuotes();
}

async function _fetchAndRenderQuotes() {
    const seq = ++_qlReqSeq;
    const container = document.getElementById('quoteListContainer');
    if (!container) return;
    _syncFilterUI();

    try {
        const data = await fetchQuotesPage({
            page:   _qlPage,
            limit:  _qlPerPage,
            status: _qlFilter,
            q:      _qlSearch.trim(),
        });
        if (seq !== _qlReqSeq) return; // Bỏ qua kết quả cũ nếu đã có truy vấn mới hơn
        renderDashboardStats();

        const pageItems  = data.quotes || [];
        const pg         = data.pagination || { page: 1, limit: _qlPerPage, total: 0, totalPages: 1 };
        const totalItems = pg.total;
        const totalPages = pg.totalPages;
        _qlPage          = pg.page;

        const I = window.AppIcons || {};

        if (!pageItems.length) {
            const emptyIcon = I.fileText ? I.fileText('', 38) : '';
            container.innerHTML = `<div id="quoteListEmptyState" style="text-align:center;padding:56px 16px;color:var(--text-muted);background:var(--pastel-50);border:1px dashed var(--border);border-radius:var(--radius-md);">
                <div style="margin-bottom:10px;opacity:0.55;color:var(--accent);">${emptyIcon}</div>
                <p style="margin:0;font-size:13.5px;font-weight:500;">${_qlSearch.trim() ? 'Không tìm thấy báo giá phù hợp với từ khóa.' : 'Không có báo giá nào trong danh mục lọc hiện tại.'}</p>
            </div>`;
            return;
        }

        const globalOffset = (_qlPage - 1) * _qlPerPage;
        const startItemNum = globalOffset + 1;
        const endItemNum   = Math.min(globalOffset + pageItems.length, totalItems);

        const rows  = [];
        const cards = [];

        pageItems.forEach((q, i) => {
            const dateStr   = q.createdAt || q.savedAt;
            const date      = dateStr ? new Date(dateStr).toLocaleDateString('vi-VN') : '—';
            const total     = Number(q.total) || 0;
            const id        = escapeHtml(q.id);
            const globalIdx = globalOffset + i;

            const status = q.orderStatus || 'pending';
            const statusBadges = {
                pending:    '<span class="badge badge-pending"><span class="badge-dot"></span>Chưa xác nhận</span>',
                deposited:  '<span class="badge badge-deposited"><span class="badge-dot"></span>Đã đặt cọc</span>',
                no_deposit: '<span class="badge badge-no-deposit"><span class="badge-dot"></span>Không cọc</span>',
                completed:  '<span class="badge badge-completed"><span class="badge-dot"></span>Hoàn thành</span>',
            };
            const badgeHtml = statusBadges[status] || statusBadges.pending;

            const depositAmt = Number(q.depositAmount) || 0;
            const debtAmt    = Number(q.debtAmount) || 0;
            const paidAmt    = Number(q.receivedAmount) || 0;

            const depositStr = status !== 'pending'
                ? (status === 'completed'
                    ? `<span class="td-muted" style="text-decoration:line-through;font-size:12px;">${formatCurrency(depositAmt)}</span>`
                    : `<span class="td-medium">${formatCurrency(depositAmt)}</span>`)
                : '<span class="td-muted">—</span>';

            const debtStr = status !== 'pending'
                ? (debtAmt > 0
                    ? `<span class="td-strong" style="color:var(--danger);">${formatCurrency(debtAmt)}</span>`
                    : `<span class="td-muted">0đ</span>`)
                : '<span class="td-muted">—</span>';

            const pointsStr = `<span class="td-medium">${(Number(q.customerPoints) || 0).toLocaleString('vi-VN')}</span>`;

            let primaryBtn = '';
            if (status === 'pending') {
                primaryBtn = `<button class="qlt-btn qlt-btn-confirm" title="Xác nhận đơn hàng" onclick="openConfirmOrderModal('${id}')">${I.check ? I.check('', 12) : ''}<span>Duyệt</span></button>`;
            } else if (status === 'deposited' || status === 'no_deposit') {
                primaryBtn = `<button class="qlt-btn qlt-btn-fullpaid" title="Xác nhận đã thu đủ tiền & xuất kho" onclick="markFullPayment('${id}')">${I.check ? I.check('', 12) : ''}<span>Thu đủ</span></button>`;
            } else {
                primaryBtn = `<button class="qlt-btn qlt-btn-fullpaid" title="Đơn đã thu đủ" disabled>${I.check ? I.check('', 12) : ''}<span>Đã thu</span></button>`;
            }

            const previewBtn = `<button class="qlt-btn" title="Xem trước bản in PDF" onclick="previewSavedQuote('${id}')">${I.eye ? I.eye('', 13.5) : 'Xem'}</button>`;
            const jpgBtn     = `<button class="qlt-btn" title="Tải ảnh JPG báo giá" onclick="exportJPGSavedQuote('${id}')">${I.download ? I.download('', 13.5) : 'JPG'}</button>`;
            const openBtn    = (status === 'completed')
                ? `<button class="qlt-btn" title="Mở chỉnh sửa" disabled>${I.edit ? I.edit('', 13.5) : 'Sửa'}</button>`
                : `<button class="qlt-btn" title="Mở chỉnh sửa" onclick="viewSavedQuote('${id}')">${I.edit ? I.edit('', 13.5) : 'Sửa'}</button>`;
            const recallBtn  = (status !== 'pending')
                ? `<button class="qlt-btn qlt-btn-recall" title="Hoàn tác trạng thái trước" onclick="recallOrderStatus('${id}')">${I.undo ? I.undo('', 13.5) : '↺'}</button>`
                : `<button class="qlt-btn qlt-btn-recall" title="Hoàn tác trạng thái" disabled>${I.undo ? I.undo('', 13.5) : '↺'}</button>`;
            const delBtn     = (status === 'completed')
                ? `<button class="qlt-btn qlt-btn-del" title="Xóa báo giá" disabled>${I.trash ? I.trash('', 13.5) : 'Xóa'}</button>`
                : `<button class="qlt-btn qlt-btn-del" title="Xóa báo giá" onclick="deleteSavedQuote('${id}')">${I.trash ? I.trash('', 13.5) : 'Xóa'}</button>`;

            rows.push(`<tr data-quote-id="${id}">
                <td style="text-align:center;width:34px;" class="td-muted">${globalIdx + 1}</td>
                <td style="width:78px;" class="td-code">${escapeHtml(q.quoteNumber || q.id)}</td>
                <td style="width:210px;" class="td-strong" title="${escapeHtml(q.customerName || '')}">${escapeHtml(q.customerName || '—')}</td>
                <td style="width:108px;" class="td-muted">${escapeHtml(q.customerPhone || '—')}</td>
                <td style="width:90px;text-align:center;" class="td-muted">${date}</td>
                <td style="width:112px;text-align:center;">${badgeHtml}</td>
                <td style="width:110px;text-align:right;">${depositStr}</td>
                <td style="width:110px;text-align:right;">${debtStr}</td>
                <td style="width:48px;text-align:center;">${pointsStr}</td>
                <td style="width:122px;text-align:right;" class="td-strong">${formatCurrency(total)}</td>
                <td style="width:196px;text-align:right;">
                    <div class="qlt-actions">
                        ${primaryBtn}${previewBtn}${jpgBtn}${openBtn}${recallBtn}${delBtn}
                    </div>
                </td>
            </tr>`);

            // Mobile card
            let primaryBtnM = '';
            if (status === 'pending') {
                primaryBtnM = `<button class="mq-btn mq-btn-confirm" onclick="openConfirmOrderModal('${id}')">${I.check ? I.check('', 13) : '✓'}<span>Duyệt</span></button>`;
            } else if (status === 'deposited' || status === 'no_deposit') {
                primaryBtnM = `<button class="mq-btn mq-btn-fullpaid" onclick="markFullPayment('${id}')">${I.check ? I.check('', 13) : '✓'}<span>Thu đủ</span></button>`;
            } else {
                primaryBtnM = `<button class="mq-btn mq-btn-fullpaid is-done" disabled>${I.check ? I.check('', 13) : '✓'}<span>Đã thu</span></button>`;
            }
            const previewBtnM = `<button class="mq-btn mq-btn-preview" onclick="previewSavedQuote('${id}')">${I.eye ? I.eye('', 13) : '👁'}<span>Xem</span></button>`;
            const jpgBtnM     = `<button class="mq-btn mq-btn-jpg" onclick="exportJPGSavedQuote('${id}')">${I.download ? I.download('', 13) : '📥'}<span>JPG</span></button>`;
            const openBtnM    = (status === 'completed')
                ? `<button class="mq-btn" disabled>${I.edit ? I.edit('', 13) : '✏'}<span>Sửa</span></button>`
                : `<button class="mq-btn" onclick="viewSavedQuote('${id}')">${I.edit ? I.edit('', 13) : '✏'}<span>Sửa</span></button>`;
            const recallBtnM  = (status !== 'pending')
                ? `<button class="mq-btn mq-btn-recall" onclick="recallOrderStatus('${id}')">${I.undo ? I.undo('', 13) : '↺'}</button>`
                : `<button class="mq-btn mq-btn-recall" disabled>${I.undo ? I.undo('', 13) : '↺'}</button>`;
            const delBtnM     = (status === 'completed')
                ? `<button class="mq-btn mq-btn-del" disabled>${I.trash ? I.trash('', 13) : '🗑'}</button>`
                : `<button class="mq-btn mq-btn-del" onclick="deleteSavedQuote('${id}')">${I.trash ? I.trash('', 13) : '🗑'}</button>`;

            const customerName = escapeHtml(q.customerName || 'Khách vãng lai');
            const phone = escapeHtml(q.customerPhone || '');
            const phoneHtml = phone
                ? `<a href="tel:${phone}" class="mq-cust-phone">${phone}</a>`
                : `<span class="mq-cust-phone-none">—</span>`;

            cards.push(`<div class="mq-card status-${status}" data-quote-id="${id}">
                <div class="mq-card-head">
                    <div class="mq-head-left">
                        <span class="mq-card-idx">#${globalIdx + 1}</span>
                        <span class="mq-card-code" onclick="previewSavedQuote('${id}')">${escapeHtml(q.quoteNumber || q.id)}</span>
                        <span class="mq-card-date">${date}</span>
                    </div>
                    <div class="mq-head-right">${badgeHtml}</div>
                </div>
                <div class="mq-card-cust-row">
                    <div class="mq-card-cust-name">${customerName}</div>
                    ${phoneHtml}
                </div>
                <div class="mq-finance-strip">
                    <div class="mq-fin-total-box">
                        <span class="mq-fin-lbl">Tổng cộng</span>
                        <strong class="mq-fin-val-total">${formatCurrency(total)}</strong>
                    </div>
                    <div class="mq-fin-sub-group">
                        <div class="mq-fin-sub-item">
                            <span class="mq-fin-sub-lbl">${status === 'completed' ? 'Đã thu:' : 'Đã cọc:'}</span>
                            <strong class="mq-fin-sub-val val-paid">${formatCurrency(paidAmt)}</strong>
                        </div>
                        <div class="mq-fin-sub-item">
                            <span class="mq-fin-sub-lbl">Còn nợ:</span>
                            <strong class="mq-fin-sub-val val-debt ${debtAmt > 0 ? 'has-debt' : ''}">${formatCurrency(debtAmt)}</strong>
                        </div>
                    </div>
                </div>
                <div class="mq-card-actions">${primaryBtnM}${previewBtnM}${jpgBtnM}${openBtnM}${recallBtnM}${delBtnM}</div>
            </div>`);
        });

        const prevIcon = I.chevronLeft ? I.chevronLeft('', 14) : '‹';
        const nextIcon = I.chevronRight ? I.chevronRight('', 14) : '›';

        const fillCls = pageItems.length >= Math.min(8, _qlPerPage) ? ' table-fill-rows' : '';
        container.innerHTML = `
        <div class="desktop-quote-table table-scroll-wrap">
            <table class="quote-list-table${fillCls}" style="min-width:1120px;table-layout:fixed;width:100%;">
                <thead><tr>
                    <th style="width:34px;text-align:center;">#</th>
                    <th style="width:78px;">Mã BG</th>
                    <th style="width:210px;">Tên khách hàng</th>
                    <th style="width:108px;">Điện thoại</th>
                    <th style="width:90px;text-align:center;">Ngày lập</th>
                    <th style="width:112px;text-align:center;">Trạng thái</th>
                    <th style="width:110px;text-align:right;">Tiền cọc</th>
                    <th style="width:110px;text-align:right;">Công nợ</th>
                    <th style="width:48px;text-align:center;">Điểm</th>
                    <th style="width:122px;text-align:right;">Tổng tiền</th>
                    <th style="width:196px;text-align:right;">Thao tác</th>
                </tr></thead>
                <tbody>${rows.join('')}</tbody>
            </table>
        </div>
        <div class="mobile-quote-cards">${cards.join('')}</div>
        <div class="ql-pager">
            <div class="ql-pager-left">
                Hiển thị <strong>${startItemNum}–${endItemNum}</strong> trên tổng <strong>${totalItems}</strong> báo giá
            </div>
            <div class="ql-pager-right">
                <select class="ql-pg-select" onchange="qlSetPerPage(this.value)">
                    <option value="10" ${_qlPerPage === 10 ? 'selected' : ''}>10 / trang</option>
                    <option value="20" ${_qlPerPage === 20 ? 'selected' : ''}>20 / trang</option>
                    <option value="50" ${_qlPerPage === 50 ? 'selected' : ''}>50 / trang</option>
                </select>
                <button class="ql-pg-btn" onclick="qlPrevPage()" ${_qlPage <= 1 ? 'disabled' : ''} title="Trang trước">${prevIcon}</button>
                <span class="ql-pg-label">
                    <input class="ql-pg-input" type="number" min="1" max="${totalPages}" value="${_qlPage}"
                        onchange="qlGoPage(this.value, ${totalItems})"
                        onkeydown="if(event.key==='Enter')qlGoPage(this.value,${totalItems})">
                    <span>/ ${totalPages}</span>
                </span>
                <button class="ql-pg-btn" onclick="qlNextPage(${totalItems})" ${_qlPage >= totalPages ? 'disabled' : ''} title="Trang sau">${nextIcon}</button>
            </div>
        </div>`;
    } catch (err) {
        console.error('[Dashboard] renderQuoteList error:', err);
        container.innerHTML = `<div style="text-align:center;padding:40px;color:var(--danger);">Lỗi tải danh sách báo giá từ Neon DB: ${escapeHtml(err.message)}</div>`;
    }
}

function renderDashboardStats() {
    const k = window.dashboardKpis || {};
    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl('statTotalCount',     k.totalCount || 0);
    setEl('statTotalBadge',     `${k.totalCount || 0} báo giá`);
    setEl('statCustomerCount',  k.customerCount || 0);
    setEl('statReceivedAmount', formatCurrency(k.receivedAmount || 0));
    setEl('statTotalDebt',      formatCurrency(k.totalDebt || 0));
    setEl('statTotalRevenue',   formatCurrency(k.totalRevenue || 0));
    _syncFilterUI();
}

const _busyQuotes = new Set();

function _setQuoteRowBusy(quoteId, isBusy) {
    if (!quoteId) return;
    if (isBusy) _busyQuotes.add(quoteId);
    else _busyQuotes.delete(quoteId);

    document.querySelectorAll(`[data-quote-id="${CSS.escape(String(quoteId))}"]`).forEach(el => {
        el.style.opacity = isBusy ? '0.6' : '';
        el.style.pointerEvents = isBusy ? 'none' : '';
    });
}

async function deleteSavedQuote(id) {
    if (!id || _busyQuotes.has(id)) return;
    if (!confirm('Xóa báo giá ' + id + ' khỏi cơ sở dữ liệu?')) return;
    _setQuoteRowBusy(id, true);
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay(`Đang xóa báo giá ${id}`, 'Đang cập nhật cơ sở dữ liệu...');
    try {
        await deleteQuoteFromAPI(id);
        showNotification('Đã xóa báo giá: ' + id, 'success');
        await Promise.all([
            renderQuoteList(),
            typeof updateWarehouseBadge === 'function' ? updateWarehouseBadge() : Promise.resolve(),
        ]);
    } catch (e) {
        showNotification('Lỗi xóa báo giá: ' + e.message, 'error');
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
        _setQuoteRowBusy(id, false);
    }
}

async function viewSavedQuote(id) {
    if (!id || _busyQuotes.has(id)) return;
    _setQuoteRowBusy(id, true);
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay(`Đang mở báo giá ${id}`, 'Đang tải chi tiết sản phẩm từ hệ thống...');
    try {
        const q = await loadQuoteIntoForm(id, true);
        if (!q) return;
        const title = document.getElementById('quoteFormModalTitle');
        if (title) title.textContent = `Chỉnh sửa báo giá: ${id}`;
        openQuoteFormModal();
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
        _setQuoteRowBusy(id, false);
    }
}

/* ── ORDER MANAGEMENT (PATCH lên Neon DB + Tự động xuất/hoàn kho) ───────── */

function openConfirmOrderModal(quoteId) {
    if (!quoteId || _busyQuotes.has(quoteId)) return;
    const q = (savedQuotes || []).find(x => x.id === quoteId);
    if (!q) return;
    window._confirmOrderId = quoteId;
    const noEl  = document.getElementById('comQuoteNo');
    const totEl = document.getElementById('comTotal');
    if (noEl)  noEl.textContent  = `Mã BG: ${q.quoteNumber || q.id}  •  ${q.customerName || 'Khách hàng'}`;
    if (totEl) totEl.textContent = `Tổng đơn: ${formatCurrency(Number(q.total) || 0)}`;
    const modal = document.getElementById('confirmOrderModal');
    if (modal) {
        modal.querySelectorAll('button').forEach(b => { b.disabled = false; b.style.opacity = ''; });
        modal.classList.add('show');
    }
}

async function confirmOrderWithDeposit(quoteId, hasDeposit) {
    if (!quoteId || _busyQuotes.has(quoteId)) return;
    const q = (savedQuotes || []).find(x => x.id === quoteId);
    if (!q) return;
    const total = Number(q.total) || 0;

    const patchPayload = hasDeposit ? {
        orderStatus:     'deposited',
        depositAmount:   (q.depositAmount && Number(q.depositAmount) > 0) ? Number(q.depositAmount) : Math.round(total * 0.4),
        receivedAmount:  (q.depositAmount && Number(q.depositAmount) > 0) ? Number(q.depositAmount) : Math.round(total * 0.4),
        depositDisabled: false,
    } : {
        orderStatus:     'no_deposit',
        depositAmount:   0,
        receivedAmount:  0,
        depositDisabled: true,
    };

    const modal = document.getElementById('confirmOrderModal');
    const btns = modal ? Array.from(modal.querySelectorAll('.com-btns button')) : [];
    const origTexts = btns.map(b => b.textContent);
    btns.forEach(b => { b.disabled = true; b.style.opacity = '0.65'; });
    const activeBtn = hasDeposit ? btns[0] : btns[1];
    if (activeBtn) activeBtn.textContent = 'Đang xác nhận...';

    _setQuoteRowBusy(quoteId, true);
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay(`Đang xác nhận đơn ${quoteId}`, 'Đang lưu trạng thái lên hệ thống...');
    try {
        await patchQuoteStatusToAPI(quoteId, patchPayload);
        if (modal) modal.classList.remove('show');
        showNotification(`Đã xác nhận đơn ${quoteId}!`, 'success');
        await Promise.all([
            renderQuoteList(),
            typeof updateWarehouseBadge === 'function' ? updateWarehouseBadge() : Promise.resolve(),
        ]);
    } catch (e) {
        showNotification('Lỗi xác nhận đơn: ' + e.message, 'error');
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
        btns.forEach((b, i) => { b.disabled = false; b.style.opacity = ''; b.textContent = origTexts[i]; });
        _setQuoteRowBusy(quoteId, false);
    }
}

async function markFullPayment(quoteId, skipConfirm) {
    if (!quoteId || _busyQuotes.has(quoteId)) return false;
    const q = (savedQuotes || []).find(x => x.id === quoteId);
    const total = q ? (Number(q.total) || 0) : 0;
    const confirmMsg = total > 0
        ? `Xác nhận đã thu đủ ${formatCurrency(total)} cho đơn ${quoteId}?\n(Hệ thống sẽ tự động trừ tồn kho cho các sản phẩm trong đơn này)`
        : `Xác nhận đã thu đủ tiền cho đơn ${quoteId}?`;
    if (!skipConfirm && !confirm(confirmMsg)) return false;

    _setQuoteRowBusy(quoteId, true);
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay(`Đang chốt thu đủ đơn ${quoteId}`, 'Đang cập nhật thanh toán & tự động trừ tồn kho...');
    try {
        await patchQuoteStatusToAPI(quoteId, {
            orderStatus: 'completed',
        });
        showNotification(`Đơn ${quoteId} đã hoàn thành & cập nhật tồn kho!`, 'success');
        const tasks = [];
        if (document.querySelector('.container .main-content')?.style.display !== 'none') {
            tasks.push(renderQuoteList());
        }
        if (typeof updateWarehouseBadge === 'function') tasks.push(updateWarehouseBadge());
        await Promise.all(tasks);
        return true;
    } catch (e) {
        showNotification('Lỗi cập nhật thanh toán: ' + e.message, 'error');
        return false;
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
        _setQuoteRowBusy(quoteId, false);
    }
}

async function recallOrderStatus(quoteId) {
    if (!quoteId || _busyQuotes.has(quoteId)) return;
    const q = (savedQuotes || []).find(x => x.id === quoteId);
    if (!q) return;
    const status = q.orderStatus || 'pending';
    let prevStatus;
    if (status === 'completed') {
        prevStatus = (q.depositAmount && q.depositAmount > 0) ? 'deposited' : 'no_deposit';
    } else if (status === 'deposited' || status === 'no_deposit') {
        prevStatus = 'pending';
    } else {
        return;
    }
    const label = { pending: 'Chưa xác nhận', deposited: 'Đã đặt cọc', no_deposit: 'Không cọc', completed: 'Hoàn thành' };
    const extra = status === 'completed' ? '\n(Số lượng tồn kho đã trừ cho đơn này sẽ được tự động hoàn trả)' : '';
    if (!confirm(`Hoàn tác trạng thái từ "${label[status]}" về "${label[prevStatus]}"?${extra}`)) return;

    const patchFields = { orderStatus: prevStatus };
    if (prevStatus === 'pending') {
        patchFields.depositAmount   = 0;
        patchFields.receivedAmount  = 0;
        patchFields.depositDisabled = false;
    } else if (prevStatus === 'deposited') {
        patchFields.receivedAmount = q.depositAmount || Math.round((Number(q.total) || 0) * 0.4);
    } else if (prevStatus === 'no_deposit') {
        patchFields.receivedAmount = 0;
    }

    _setQuoteRowBusy(quoteId, true);
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay(`Đang hoàn tác đơn ${quoteId}`, 'Đang khôi phục trạng thái và tồn kho...');
    try {
        await patchQuoteStatusToAPI(quoteId, patchFields);
        showNotification(`Đã hoàn tác trạng thái đơn ${quoteId}!`, 'success');
        await Promise.all([
            renderQuoteList(),
            typeof updateWarehouseBadge === 'function' ? updateWarehouseBadge() : Promise.resolve(),
        ]);
    } catch (e) {
        showNotification('Lỗi hoàn tác: ' + e.message, 'error');
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
        _setQuoteRowBusy(quoteId, false);
    }
}

/* ── PREVIEW & EXPORT từ dashboard (tải chi tiết quote_items theo yêu cầu) ─ */

async function previewSavedQuote(quoteId) {
    if (!quoteId || _busyQuotes.has(quoteId)) return;
    _setQuoteRowBusy(quoteId, true);
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay(`Đang tải bản xem trước`, `Đang nạp dữ liệu in cho đơn ${quoteId}...`);
    try {
        const q = await loadQuoteIntoForm(quoteId, true);
        if (!q) return;
        if (typeof previewQuote === 'function') previewQuote();
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
        _setQuoteRowBusy(quoteId, false);
    }
}

async function exportJPGSavedQuote(quoteId) {
    if (!quoteId || _busyQuotes.has(quoteId)) return;
    _setQuoteRowBusy(quoteId, true);
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay(`Đang xuất ảnh JPG`, `Đang tạo hình ảnh báo giá ${quoteId}...`);
    try {
        const q = await loadQuoteIntoForm(quoteId, true);
        if (!q) return;
        if (typeof exportQuoteAsJPG === 'function') await exportQuoteAsJPG();
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
        _setQuoteRowBusy(quoteId, false);
    }
}
