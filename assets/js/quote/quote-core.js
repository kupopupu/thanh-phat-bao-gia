/**
 * quote/quote-core.js
 * --------------------------------------------------
 * Core quote lifecycle (100% Neon PostgreSQL 3NF via API).
 * --------------------------------------------------
 */

async function finalizeQuoteNumber() {
    const btn = document.getElementById('finalizeQuoteBtn');
    try {
        const name    = (document.getElementById('customerName')?.value    || '').trim();
        const phone   = (document.getElementById('customerPhone')?.value   || '').trim();
        const address = (document.getElementById('customerAddress')?.value || '').trim();
        if (!name || !phone || !address) {
            showNotification('Vui lòng nhập đủ Tên, Số điện thoại và Địa chỉ khách hàng.', 'error');
            return;
        }
        const rows = document.querySelectorAll('#itemsBody tr');
        const hasProduct = Array.from(rows).some(row => {
            if (row.getAttribute('data-points-row') === 'true') return false;
            const nameInp = row.querySelector('.product-name-cell input, .product-name-cell select');
            return nameInp && (nameInp.value || '').trim() !== '';
        });
        if (!hasProduct) {
            showNotification('Vui lòng nhập ít nhất 1 sản phẩm.', 'error');
            return;
        }

        if (btn) {
            btn.disabled = true;
            btn.style.opacity = '0.7';
            btn.textContent = 'Đang lưu...';
        }

        const isEdit = !!window.editingQuoteId;
        const targetId = isEdit ? window.editingQuoteId : (window._nextQuoteId || '');
        if (typeof showLoadingOverlay === 'function') {
            showLoadingOverlay(
                isEdit ? `Đang lưu thay đổi báo giá ${targetId}` : 'Đang lưu báo giá mới',
                'Đang đồng bộ dữ liệu lên hệ thống...'
            );
        }
        const res = await saveCurrentQuote({ id: targetId });
        const assigned = (res && res.id) || targetId;

        // Đóng modal ngay lập tức để UI mượt mà, không bị khựng chờ mạng
        if (typeof closeQuoteFormModal === 'function') closeQuoteFormModal();
        showNotification(isEdit ? ('Đã lưu thay đổi báo giá: ' + assigned) : ('Đã lưu và cấp mã báo giá: ' + assigned), 'success');

        // Cập nhật dữ liệu song song ngầm
        await Promise.all([
            fetchNextQuoteId(),
            typeof renderQuoteList === 'function' ? renderQuoteList() : Promise.resolve(),
            typeof updateWarehouseBadge === 'function' ? updateWarehouseBadge() : Promise.resolve(),
        ]);

        const disp = document.getElementById('currentQuoteDisplay');
        if (disp) disp.textContent = quoteNumber ? `Số BG: ${quoteNumber}` : '';

        return assigned;
    } catch (e) {
        console.error('finalizeQuoteNumber failed', e);
        showNotification('Lỗi lưu báo giá: ' + e.message, 'error');
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
        if (btn) {
            btn.disabled = false;
            btn.style.opacity = '1';
            btn.textContent = 'Xác nhận hoàn tất';
        }
    }
}

async function saveCurrentQuote(optionalData) {
    const id = (optionalData && optionalData.id) || '';
    const customerCode    = (document.getElementById('customerCode')?.value    || '').trim();
    const customerName    = (document.getElementById('customerName')?.value    || '').trim();
    const customerPhone   = (document.getElementById('customerPhone')?.value   || '').trim();
    const customerAddress = (document.getElementById('customerAddress')?.value || '').trim();

    let total = 0;
    try {
        const el = document.getElementById('total');
        if (el) {
            total = el.dataset.raw ? parseInt(el.dataset.raw, 10) || 0
                                   : parseInt((el.textContent || '0').replace(/[^\d]/g, ''), 10) || 0;
        }
    } catch (e) { }

    const items = [];
    let pointsUsed = 0;
    document.querySelectorAll('#itemsBody tr').forEach(row => {
        if (row.getAttribute('data-points-row') === 'true') {
            pointsUsed = parseInt(String(row.cells[3]?.textContent || row.cells[3]?.innerText || '0').replace(/[^0-9]/g, ''), 10) || 0;
            return;
        }
        const nameInp  = row.querySelector('.product-name-cell input, .product-name-cell select');
        const nameVal  = nameInp ? (nameInp.value || '').trim() : '';
        if (!nameVal) return;

        const unitInp  = row.querySelector('.unit-cell input');
        const unitVal  = unitInp ? (unitInp.value || '').trim() : '';
        const qtyInp   = row.querySelector('input[type="number"]');
        const qty      = qtyInp ? parseFloat(qtyInp.value || '0') : 0;
        const priceInp = row.querySelector('.price-cell input');
        const priceVnd = priceInp
            ? ((priceInp.dataset && priceInp.dataset.raw != null)
                ? parseFloat(priceInp.dataset.raw) || 0
                : parseFloat(String(priceInp.value || '').replace(/[^0-9.-]/g, '')) || 0)
            : 0;
        const discInp  = row.querySelector('.discount-cell input');
        const discVnd  = discInp
            ? ((discInp.dataset && discInp.dataset.raw != null)
                ? parseFloat(discInp.dataset.raw) || 0
                : parseFloat(String(discInp.value || '').replace(/[^0-9.-]/g, '')) || 0)
            : 0;

        items.push({
            name:      nameVal,
            unit:      unitVal,
            qty,
            price:     Math.round(priceVnd),
            discount:  Math.round(discVnd),
            lineTotal: Math.max(0, Math.round(qty * (priceVnd - discVnd))),
        });
    });

    const vatPercent      = parseFloat(document.getElementById('vat')?.value || '0') || 0;
    const quoteType       = currentQuoteType || 'cup';
    const depositDisabled = !!(document.getElementById('depositToggle')?.checked);
    const depositPercent  = parseFloat(document.getElementById('depositPercent')?.value || '40') || 40;
    let depositAmount     = 0;
    const depEl           = document.getElementById('deposit');
    if (depEl) {
        depositAmount = depEl.dataset.raw ? parseInt(depEl.dataset.raw, 10) || 0
                                          : parseInt((depEl.textContent || '0').replace(/[^\d]/g, ''), 10) || 0;
    }

    const payload = {
        id: id || undefined,
        customerCode,
        customerName,
        customerPhone,
        customerAddress,
        total,
        items,
        pointsUsed,
        vatPercent,
        quoteType,
        depositDisabled,
        depositPercent,
        depositAmount,
    };

    const res = await saveQuoteToAPI(payload);

    // Reset form state sau khi lưu thành công
    try {
        if (typeof clearCustomerFields === 'function') clearCustomerFields();
        const vatEl = document.getElementById('vat');
        if (vatEl) vatEl.value = '0';
        const tbody = document.getElementById('itemsBody');
        if (tbody) {
            tbody.innerHTML = '';
            rowCount = 0;
            addRow();
        }
        ['subtotal', 'total', 'deposit', 'remaining'].forEach(elId => {
            const el = document.getElementById(elId);
            if (el) el.textContent = '0 VNĐ';
        });
        window._quoteExportCtx        = null;
        window.editingQuoteId         = null;
        window._editingQuotePointsUsed = 0;
        window.editingLockedDeposit   = false;
        window.editingDepositAmount   = 0;
        window.depositToggleLocked    = false;
        window.depositDisabled        = false;
        const depT = document.getElementById('depositToggle');
        if (depT) { depT.checked = false; depT.disabled = false; }
        currentQuoteType = 'cup';
    } catch (e) {
        console.error('Error resetting form after save', e);
    }

    return res;
}

/**
 * Tải chi tiết 1 báo giá (bao gồm quote_items) trực tiếp từ Neon DB vào form.
 */
async function loadQuoteIntoForm(id, silent = false) {
    try {
        const q = await fetchQuoteDetail(id);
        if (!q || !q.id) {
            showNotification('Không tìm thấy báo giá: ' + id, 'error');
            return null;
        }

        window.editingQuoteId               = q.id;
        window._editingQuotePointsUsed      = Number(q.pointsUsed) || 0;
        window._editingQuoteCustomerPoints  = Number(q.customerPoints) || 0;
        window._quoteExportCtx              = q;
        quoteNumber                         = q.id;
        const disp = document.getElementById('currentQuoteDisplay');
        if (disp) disp.textContent = `Số BG: ${q.id}`;

        document.getElementById('customerCode').value    = q.customerCode    || '';
        document.getElementById('customerName').value    = q.customerName    || '';
        document.getElementById('customerPhone').value   = q.customerPhone   || '';
        document.getElementById('customerAddress').value = q.customerAddress || '';

        if (typeof _updatePointsDisplay === 'function') {
            _updatePointsDisplay(q.customerPhone || '', q.customerPoints);
        }

        const qt = q.quoteType || 'cup';
        currentQuoteType = qt;
        const cupBtn   = document.getElementById('quoteTypeCup');
        const otherBtn = document.getElementById('quoteTypeOther');
        if (cupBtn && otherBtn) {
            qt === 'cup' ? (cupBtn.classList.add('active'), otherBtn.classList.remove('active'))
                         : (otherBtn.classList.add('active'), cupBtn.classList.remove('active'));
        }

        document.getElementById('vat').value = (typeof q.vatPercent === 'number' ? q.vatPercent : 0);

        const depToggle         = document.getElementById('depositToggle');
        const isDisabled        = !!q.depositDisabled;
        const isDepositedLocked = (q.orderStatus === 'deposited' && (Number(q.depositAmount) || 0) > 0);
        if (depToggle) {
            depToggle.checked  = isDisabled;
            depToggle.disabled = isDepositedLocked;
        }
        window.depositDisabled     = isDisabled;
        window.depositToggleLocked = isDepositedLocked;
        if (isDepositedLocked) {
            window.editingLockedDeposit = true;
            window.editingDepositAmount = Number(q.depositAmount) || 0;
        } else {
            window.editingLockedDeposit = false;
            window.editingDepositAmount = 0;
        }

        const depInp = document.getElementById('depositAmountInput');
        const pctInp = document.getElementById('depositPercent');
        const depAmt = Number(q.depositAmount) || 0;
        const totAmt = Number(q.total) || 0;
        const depPct = q.depositPercent != null ? q.depositPercent : (totAmt > 0 && depAmt > 0 ? Math.round((depAmt / totAmt) * 100) : 40);

        if (pctInp) { pctInp.value = depPct; pctInp.disabled = isDisabled; }
        if (depInp) {
            depInp.value       = formatCurrency(depAmt);
            depInp.dataset.raw = depAmt;
            depInp.disabled    = isDisabled;
        }
        window._customDepositManual = true;

        window._quoteExportCtx = {
            orderStatus:    q.orderStatus || 'pending',
            depositAmount:  Number(q.depositAmount) || 0,
            createdAt:      q.createdAt || q.savedAt || null,
            paid:           !!q.paid,
            receivedAmount: Number(q.receivedAmount) || 0,
        };

        // Items
        const tbody = document.getElementById('itemsBody');
        tbody.innerHTML = '';
        rowCount = 0;
        (Array.isArray(q.items) ? q.items : []).forEach(it => {
            const row = document.createElement('tr');
            rowCount++;
            row.innerHTML = `
                <td style="text-align:center;color:var(--text-sub);">${rowCount}</td>
                <td class="product-name-cell"></td>
                <td class="unit-cell"></td>
                <td><input type="number" placeholder="1" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                <td class="price-cell"></td>
                <td class="discount-cell"></td>
                <td class="row-total">0đ</td>
                <td style="text-align:center;">
                    <button type="button" class="btn-save-item" onclick="saveRowItemToCatalog(this)">
                        <span>Lưu SP</span>
                    </button>
                </td>
                <td style="text-align:center;"><button class="remove-btn" onclick="removeRow(this)" title="Xóa dòng">✕</button></td>
            `;
            tbody.appendChild(row);

            row.querySelector('.product-name-cell').appendChild(buildProductSelect(it.name || ''));

            const unitInp = document.createElement('input');
            unitInp.type = 'text';
            unitInp.value = it.unit || '';
            unitInp.onchange = e => { updateRowTotal(e.target); handleUnitChange(unitInp); };
            row.querySelector('.unit-cell').appendChild(unitInp);

            const qtyInp = row.querySelector('td:nth-child(4) input');
            if (qtyInp) qtyInp.value = typeof it.qty === 'number' ? it.qty : (parseFloat(it.qty || '0') || 0);

            const priceInp = document.createElement('input');
            priceInp.type = 'text';
            priceInp.dataset.raw = String(Number(it.price) || 0);
            row.querySelector('.price-cell').appendChild(priceInp);
            attachPriceBehavior(priceInp);

            const discInp = document.createElement('input');
            discInp.type = 'text';
            discInp.dataset.raw = String(Number(it.discount) || 0);
            discInp.classList.add('discount-input');
            row.querySelector('.discount-cell').appendChild(discInp);
            attachPriceBehavior(discInp);

            if (typeof attachRowListeners === 'function') attachRowListeners(row);
            if (typeof updateRowSaveBtnStatus === 'function') updateRowSaveBtnStatus(row);
            updateRowTotal(priceInp);
        });

        try {
            if (q.pointsUsed && Number(q.pointsUsed) > 0 && typeof applyPointsRow === 'function') {
                applyPointsRow(Number(q.pointsUsed));
                const badge   = document.getElementById('pointsAppliedBadge');
                const amtSpan = document.getElementById('pointsAppliedAmt');
                if (badge)   badge.style.display = 'inline';
                if (amtSpan) amtSpan.textContent = String(q.pointsUsed);
            }
        } catch (e) { }

        updateRemoveButtons();
        updateSummary();

        const finalizeBtn = document.getElementById('finalizeQuoteBtn');
        if (finalizeBtn) finalizeBtn.textContent = 'Lưu thay đổi báo giá';

        if (!silent) showNotification('Đang chỉnh sửa báo giá: ' + q.id);
        return q;
    } catch (e) {
        console.error('loadQuoteIntoForm error', e);
        showNotification('Lỗi tải chi tiết báo giá: ' + e.message, 'error');
        return null;
    }
}
