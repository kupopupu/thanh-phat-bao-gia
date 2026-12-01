/**
 * app.js
 * --------------------------------------------------
 * Application bootstrap – 100% Neon PostgreSQL driven.
 * --------------------------------------------------
 */

function updateQuoteDisplay() {
    const el = document.getElementById('currentQuoteDisplay');
    if (!el) return;
    el.textContent = quoteNumber ? `Số BG: ${quoteNumber}` : 'Tự động cấp số BG';
}

function openQuoteFormModal() {
    const modal = document.getElementById('quoteFormModal');
    if (!modal) return;
    modal.style.display = 'block';
    document.body.style.overflow = 'hidden';
    modal.scrollTop = 0;
}

async function openNewQuoteModal() {
    try {
        ['customerName', 'customerPhone', 'customerAddress', 'customerCode'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });

        if (typeof _updatePointsDisplay === 'function') _updatePointsDisplay('');

        const tbody = document.getElementById('itemsBody');
        if (tbody) {
            tbody.innerHTML = `<tr>
                <td style="text-align:center;color:var(--text-sub);">1</td>
                <td class="product-name-cell"></td>
                <td class="unit-cell"><input type="text" placeholder="Thùng" onchange="updateRowTotal(this); handleUnitChange(this)"></td>
                <td><input type="number" placeholder="1" min="0" step="1" onchange="updateRowTotal(this)"></td>
                <td class="price-cell"></td>
                <td class="discount-cell"></td>
                <td class="row-total">0đ</td>
                <td style="text-align:center;">
                    <button type="button" class="btn-save-item is-empty" disabled onclick="saveRowItemToCatalog(this)" title="Nhập tên hàng hóa để lưu">
                        <span>Lưu SP</span>
                    </button>
                </td>
                <td style="text-align:center;"><button class="remove-btn" onclick="removeRow(this)" disabled title="Xóa dòng">✕</button></td>
            </tr>`;
            const row = tbody.querySelector('tr');
            if (row) {
                if (typeof buildProductSelect === 'function') {
                    row.querySelector('.product-name-cell').appendChild(buildProductSelect());
                }
                const priceInp = document.createElement('input');
                priceInp.type = 'text'; priceInp.placeholder = '.000đ'; priceInp.dataset.raw = '';
                row.querySelector('.price-cell').appendChild(priceInp);
                if (typeof attachPriceBehavior === 'function') attachPriceBehavior(priceInp);

                const discInp = document.createElement('input');
                discInp.type = 'text'; discInp.placeholder = '0đ'; discInp.dataset.raw = '';
                discInp.dataset.negativeDisplay = '1';
                discInp.classList.add('discount-input');
                row.querySelector('.discount-cell').appendChild(discInp);
                if (typeof attachPriceBehavior === 'function') attachPriceBehavior(discInp);
                if (typeof attachRowListeners === 'function') attachRowListeners(row);
                if (typeof updateRowSaveBtnStatus === 'function') updateRowSaveBtnStatus(row);
            }
        }

        ['discount', 'vat'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = id === 'vat' ? '0' : '';
        });
        const pctInp = document.getElementById('depositPercent');
        if (pctInp) pctInp.value = 40;
        const depInp = document.getElementById('depositAmountInput');
        if (depInp) { depInp.value = '0 VNĐ'; depInp.dataset.raw = 0; }
        window._customDepositManual = false;
        const depToggle = document.getElementById('depositToggle');
        if (depToggle) {
            depToggle.disabled = false;
            depToggle.checked = false;
        }
        window.depositToggleLocked  = false;
        window.editingLockedDeposit = false;
        window.editingDepositAmount = 0;
        if (typeof toggleDepositDisabled === 'function') toggleDepositDisabled(false);
        if (typeof selectQuoteType === 'function') selectQuoteType('cup');

        window.editingQuoteId          = null;
        window._editingQuotePointsUsed = 0;
        quoteNumber = generateQuoteNumber();
        updateQuoteDisplay();
        if (typeof updateSummary === 'function') updateSummary();

        const title = document.getElementById('quoteFormModalTitle');
        if (title) title.textContent = 'Lập báo giá mới';
        const finalizeBtn = document.getElementById('finalizeQuoteBtn');
        if (finalizeBtn) {
            const svg = finalizeBtn.querySelector('svg');
            if (svg) {
                finalizeBtn.innerHTML = svg.outerHTML + ' Xác nhận hoàn tất';
            } else {
                finalizeBtn.textContent = 'Xác nhận hoàn tất';
            }
        }

        // Mở modal ngay tức thì 0ms, không đơ UI
        openQuoteFormModal();

        // Lấy số báo giá tiếp theo từ DB ngầm và cập nhật
        if (typeof fetchNextQuoteId === 'function') {
            fetchNextQuoteId().then(() => {
                if (!window.editingQuoteId) {
                    quoteNumber = generateQuoteNumber();
                    updateQuoteDisplay();
                }
            }).catch(() => {});
        }
    } catch (err) {
        console.error('Error resetting quote modal state:', err);
        openQuoteFormModal();
    }
}
window.openNewQuoteModal = openNewQuoteModal;

function closeQuoteFormModal() {
    const modal = document.getElementById('quoteFormModal');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = '';
}

function _setupModalBackdropClose() {
    const modals = [
        { id: 'previewModal',         closeFn: closePreview         },
        { id: 'deliveryPreviewModal', closeFn: closeDeliveryPreview },
        { id: 'finalizePreviewModal', closeFn: closeFinalizePreview },
        { id: 'printInfoModal',       closeFn: closePrintInfoModal  },
    ];
    modals.forEach(({ id, closeFn }) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('click', e => {
            if (e.target === el) closeFn();
        });
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    const vatEl = document.getElementById('vat');
    if (vatEl && !vatEl.value) vatEl.value = '0';

    if (typeof resetFormForQuoteType === 'function') resetFormForQuoteType();
    if (typeof updateSummary === 'function') updateSummary();
    if (typeof updateImageUploadButtons === 'function') updateImageUploadButtons();

    const cupContainer = document.getElementById('cupRowsContainer');
    if (cupContainer && !cupContainer.children.length && typeof addCupRow === 'function') addCupRow();

    _setupModalBackdropClose();

    // Kiểm tra xác thực đăng nhập trước khi tải dữ liệu từ Neon PostgreSQL
    if (typeof window.checkAuthAndBoot === 'function') {
        await window.checkAuthAndBoot();
    } else {
        await Promise.all([
            typeof renderQuoteList === 'function' ? renderQuoteList() : Promise.resolve(),
            typeof initApiSync === 'function' ? initApiSync() : Promise.resolve(),
        ]);
    }
});
