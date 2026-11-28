/**
 * utils/helpers.js
 * Quote-number helpers (lấy từ Neon DB, không dùng localStorage).
 */

function generateQuoteNumber() {
    if (window._nextQuoteId) return window._nextQuoteId;
    const year2 = String(new Date().getFullYear()).slice(-2);
    return `${year2}.0001`;
}

function incrementQuoteSeqAndGet() {
    return window._nextQuoteId || '';
}
