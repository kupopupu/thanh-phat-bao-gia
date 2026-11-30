/**
 * ui/customer.js
 * --------------------------------------------------
 * Customer autocomplete & loyalty points UI (100% từ Neon DB cache).
 * --------------------------------------------------
 */

let _custDropHideTimer = null;

function buildCustomerSuggestions() {
    const list = Array.isArray(window.savedCustomersList) ? window.savedCustomersList : [];
    return list.map(c => ({
        code:         c.code || '',
        name:         c.name || '',
        phone:        c.phone || '',
        address:      c.address || '',
        availablePts: Number(c.availablePts) || 0,
    }));
}

function showCustDropdown(field, term) {
    clearTimeout(_custDropHideTimer);
    const dd  = document.getElementById('custDropdown');
    const inp = document.getElementById(field === 'name' ? 'customerName' : 'customerPhone');
    if (!dd || !inp) return;

    const q = (term || '').trim().toLowerCase();
    if (!q) { dd.style.display = 'none'; return; }

    const all = buildCustomerSuggestions();
    const matches = all.filter(c => {
        if (field === 'name')  return c.name.toLowerCase().includes(q);
        if (field === 'phone') return c.phone.toLowerCase().includes(q);
        return false;
    }).slice(0, 8);

    if (!matches.length) { dd.style.display = 'none'; return; }

    dd.innerHTML = matches.map((c, i) =>
        `<div class="cust-drop-item" onmousedown="selectCustSuggestion(${i})">
            <span class="cust-drop-name">${escapeHtml(c.name || '(chưa có tên)')}</span>
            <span class="cust-drop-phone">${escapeHtml(c.phone)}</span>
            ${c.address ? `<div class="cust-drop-addr">${escapeHtml(c.address)}</div>` : ''}
        </div>`
    ).join('');
    dd._matches = matches;

    const rect = inp.getBoundingClientRect();
    dd.style.left   = rect.left + 'px';
    dd.style.top    = (rect.bottom + 2) + 'px';
    dd.style.width  = rect.width + 'px';
    dd.style.display = 'block';
}

function selectCustSuggestion(idx) {
    const dd = document.getElementById('custDropdown');
    if (!dd || !dd._matches) return;
    const c = dd._matches[idx];
    if (!c) return;
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
    setVal('customerCode',    c.code);
    setVal('customerName',    c.name);
    setVal('customerPhone',   c.phone);
    setVal('customerAddress', c.address);
    dd.style.display = 'none';
    _updatePointsDisplay(c.phone);
}

function hideCustDropdownDelayed() {
    _custDropHideTimer = setTimeout(() => {
        const dd = document.getElementById('custDropdown');
        if (dd) dd.style.display = 'none';
    }, 200);
}

function searchCustomerByPhone() {
    const searchEl = document.getElementById('customerPhoneSearch') || document.getElementById('customerPhone');
    const phone    = (searchEl ? searchEl.value : '').trim();
    if (!phone) return;
    const c = buildCustomerSuggestions().find(x => x.phone === phone);
    if (c) {
        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
        setVal('customerCode',    c.code);
        setVal('customerName',    c.name);
        setVal('customerPhone',   c.phone);
        setVal('customerAddress', c.address);
    }
}

function clearCustomerFields() {
    ['customerName', 'customerPhone', 'customerAddress', 'customerCode'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    _updatePointsDisplay('');
    _removePointsRow();
}

function generateNewCustomerCode() {
    // Mã KH được tự động sinh bởi PostgreSQL sequence (KH00001...)
    return '';
}

function handleUnitChange(input) {
    if (!input) return;
    const unitMap = {
        'm2': 'm²', 'M2': 'm²',
        'cm2': 'cm²', 'CM2': 'cm²',
        'dm2': 'dm²', 'DM2': 'dm²',
    };
    const key = input.value.trim();
    if (unitMap[key]) input.value = unitMap[key];
}

// ── Điểm tích lũy (đọc trực tiếp từ SQL aggregated availablePts) ────────────
let _currentCustomerPoints = 0;
window._currentCustomerPoints = 0;

function _updatePointsDisplay(phone, directPoints) {
    const bar   = document.getElementById('customerPointsBar');
    const valEl = document.getElementById('pointsDisplayVal');
    const badge = document.getElementById('pointsAppliedBadge');
    if (!bar) return;

    const ph = (phone || '').trim();
    if (!ph && (directPoints == null || directPoints === '')) {
        bar.style.display = 'none';
        _currentCustomerPoints = 0;
        window._currentCustomerPoints = 0;
        return;
    }

    let pts = 0;
    if (typeof directPoints === 'number' && !isNaN(directPoints)) {
        pts = directPoints;
    } else {
        const found = (window.savedCustomersList || []).find(c => (c.phone || '').trim() === ph);
        if (found && found.availablePts != null) {
            pts = Number(found.availablePts) || 0;
        } else if (window._editingQuoteCustomerPoints != null) {
            pts = Number(window._editingQuoteCustomerPoints) || 0;
        } else if (window._quoteExportCtx && window._quoteExportCtx.customerPoints != null) {
            pts = Number(window._quoteExportCtx.customerPoints) || 0;
        }
    }

    // Nếu đang sửa đơn có sử dụng điểm, cộng trả tạm điểm của chính đơn đó vào khả dụng
    if (window.editingQuoteId && window._editingQuotePointsUsed > 0) {
        pts += Number(window._editingQuotePointsUsed) || 0;
    }

    _currentCustomerPoints = Math.max(0, pts);
    window._currentCustomerPoints = _currentCustomerPoints;
    if (valEl) valEl.textContent = _currentCustomerPoints.toLocaleString('vi-VN');
    if (badge) badge.style.display = 'none';
    bar.style.display = 'flex';
}

function openUsePointsModal() {
    const modal = document.getElementById('usePointsModal');
    const avail = document.getElementById('usePointsAvail');
    const inp   = document.getElementById('usePointsInput');
    const errEl = document.getElementById('usePointsError');
    if (!modal) return;
    if (avail) avail.textContent = _currentCustomerPoints.toLocaleString('vi-VN');
    if (inp)   { inp.value = ''; inp.max = Math.min(100, _currentCustomerPoints); }
    if (errEl) errEl.style.display = 'none';
    modal.style.display = 'flex';
}

function closeUsePointsModal() {
    const modal = document.getElementById('usePointsModal');
    if (modal) modal.style.display = 'none';
}

function confirmUsePoints() {
    const inp   = document.getElementById('usePointsInput');
    const errEl = document.getElementById('usePointsError');
    const pts   = parseInt((inp ? inp.value : ''), 10) || 0;

    const showErr = (msg) => {
        if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
    };

    if (pts < 50) { showErr('Cần tối thiểu 50 điểm.'); return; }
    if (pts > 100) { showErr('Tối đa 100 điểm mỗi đơn.'); return; }
    if (pts > _currentCustomerPoints) {
        showErr('Điểm nhập vượt quá số điểm hiện có (' + _currentCustomerPoints + ' điểm).'); return;
    }

    applyPointsRow(pts);
    closeUsePointsModal();

    const badge   = document.getElementById('pointsAppliedBadge');
    const amtSpan = document.getElementById('pointsAppliedAmt');
    if (badge)   badge.style.display = 'inline';
    if (amtSpan) amtSpan.textContent = pts;
}

function _removePointsRow() {
    const existing = document.querySelector('#itemsBody tr[data-points-row]');
    if (existing) {
        existing.remove();
        document.querySelectorAll('#itemsBody tr').forEach((r, i) => {
            if (r.cells[0]) r.cells[0].textContent = i + 1;
        });
        if (typeof updateSummary === 'function') updateSummary();
    }
    const badge = document.getElementById('pointsAppliedBadge');
    if (badge) badge.style.display = 'none';
}
