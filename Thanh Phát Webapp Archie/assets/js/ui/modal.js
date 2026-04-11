/**
 * ui/modal.js
 * --------------------------------------------------
 * Quote-list modal: show, filter, render, and load saved quotes.
 *
 * Depends on:
 *   state.js           (savedQuotes)
 *   quote/quote-core.js (loadQuoteIntoForm)
 *   utils/format.js    (formatCurrency, escapeHtml)
 * --------------------------------------------------
 */

/** Open the saved-quotes list modal. */
function showQuoteList() {
    const modal = document.getElementById('quoteListModal');
    if (!modal) return;
    renderQuoteList('');
    modal.style.display = 'flex';
}

/** Close the saved-quotes list modal. */
function closeQuoteList() {
    const modal = document.getElementById('quoteListModal');
    if (modal) modal.style.display = 'none';
}

/**
 * Render quote list rows filtered by a search term.
 * @param {string} searchTerm
 */
function renderQuoteList(searchTerm) {
    const container = document.getElementById('quoteListContainer');
    if (!container) return;

    const term = (searchTerm || '').toLowerCase().trim();
    const filtered = savedQuotes.filter(q => {
        if (!term) return true;
        return (
            (q.quoteNumber   || '').toLowerCase().includes(term) ||
            (q.customerName  || '').toLowerCase().includes(term) ||
            (q.customerPhone || '').toLowerCase().includes(term)
        );
    });

    if (!filtered.length) {
        container.innerHTML = '<div style="text-align:center;padding:32px;color:#aaa;">Không tìm thấy báo giá nào.</div>';
        return;
    }

    // Sort newest first
    const sorted = [...filtered].sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));

    container.innerHTML = sorted.map(q => {
        const date  = q.savedAt ? new Date(q.savedAt).toLocaleDateString('vi-VN') : '—';
        const total = q.total   ? formatCurrency(q.total) : '—';
        return `
        <div class="quote-list-item" style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background 0.15s;" onmouseover="this.style.background='#f0f7ff'" onmouseout="this.style.background=''"  onclick="viewSavedQuote('${escapeHtml(q.id)}')">
            <div style="flex:1;min-width:0;">
                <div style="font-weight:700;font-size:14px;color:#1D75AE;">${escapeHtml(q.quoteNumber || q.id)}</div>
                <div style="font-size:13px;color:#333;margin-top:2px;">${escapeHtml(q.customerName || '—')}</div>
                <div style="font-size:12px;color:#888;">${escapeHtml(q.customerPhone || '')} • ${date}</div>
            </div>
            <div style="text-align:right;min-width:90px;">
                <div style="font-weight:700;font-size:14px;color:#28a745;">${total}</div>
                <button onclick="event.stopPropagation();viewSavedQuote('${escapeHtml(q.id)}')" style="margin-top:4px;background:#1D75AE;color:#fff;border:none;border-radius:6px;padding:4px 12px;font-size:12px;cursor:pointer;font-family:inherit;">Xem</button>
            </div>
        </div>`;
    }).join('');
}

/**
 * Load a saved quote into the form and close the modal.
 * @param {string} id   Quote id
 */
function viewSavedQuote(id) {
    loadQuoteIntoForm(id);
    closeQuoteList();
}
