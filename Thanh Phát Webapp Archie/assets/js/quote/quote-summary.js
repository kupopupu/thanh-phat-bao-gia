/**
 * quote/quote-summary.js
 * --------------------------------------------------
 * Computes and displays the quote summary totals
 * (subtotal, discount, VAT, total, deposit, remaining).
 *
 * Depends on:
 *   state.js       (window.depositDisabled, editingLockedDeposit, editingDepositAmount)
 *   utils/format.js (formatCurrency)
 *   utils/dom.js    (getCellInputValue)
 * --------------------------------------------------
 */

/**
 * Compute deposit from a grand total.
 * Respects "Không cọc" toggle and any locked deposit when editing.
 * @param {number} total
 * @returns {number}
 */
function computeDepositFromTotal(total) {
    try {
        if (window.depositDisabled) return 0;
        if (window.editingLockedDeposit && typeof window.editingDepositAmount === 'number' && window.editingDepositAmount > 0) {
            return Math.round(window.editingDepositAmount);
        }
        return Math.round((Number(total) || 0) * 0.4);
    } catch (e) {
        return Math.round((Number(total) || 0) * 0.4);
    }
}

/**
 * Re-read all row totals and update the right-side summary panel.
 * Called every time a quantity, price, discount, or VAT field changes.
 */
function updateSummary() {
    try {
        // Sum the pre-formatted row-total cells (strips non-digits)
        let subtotal = 0;
        document.querySelectorAll('#itemsBody tr').forEach(row => {
            try {
                const totalCell = row.querySelector('.row-total');
                if (totalCell) {
                    const num = parseInt(String(totalCell.textContent || '').replace(/[^0-9\-]/g, '') || '0', 10);
                    subtotal += num || 0;
                }
            } catch (e) { }
        });

        const discount     = parseFloat(document.getElementById('discount').value)     || 0;
        const discountType = document.getElementById('discountType').value;
        const vat          = parseFloat(document.getElementById('vat').value)          || 0;

        const discountAmount = discountType === 'percent'
            ? subtotal * (discount / 100)
            : discount;

        const afterDiscount = subtotal - discountAmount;
        const vatAmount     = afterDiscount * (vat / 100);
        const total         = afterDiscount + vatAmount;
        const totalVal      = Number(total) || 0;
        const deposit       = computeDepositFromTotal(totalVal);
        const remaining     = Math.max(0, Math.round(totalVal - deposit));

        document.getElementById('subtotal').textContent  = formatCurrency(subtotal);
        document.getElementById('total').textContent     = formatCurrency(totalVal);
        document.getElementById('deposit').textContent   = formatCurrency(deposit);
        document.getElementById('remaining').textContent = formatCurrency(remaining);
    } catch (e) {
        console.error('updateSummary error', e);
    }
}

/**
 * Adjust the discount input's max / placeholder when the user
 * switches between "%" and "VNĐ" in the discount-type select.
 */
function updateDiscountType() {
    const type  = document.getElementById('discountType').value;
    const input = document.getElementById('discount');
    if (type === 'percent') {
        input.max = '100';
    } else {
        input.removeAttribute('max');
    }
    input.placeholder = '0';
    updateSummary();
}

/**
 * Called by the "Không cọc" toggle checkbox.
 * @param {boolean} isChecked
 */
function toggleDepositDisabled(isChecked) {
    try {
        window.depositDisabled = !!isChecked;
        updateSummary();
    } catch (e) {
        console.error('toggleDepositDisabled error', e);
    }
}
