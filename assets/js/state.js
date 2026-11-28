/**
 * state.js
 * --------------------------------------------------
 * Runtime in-memory state (100% đồng bộ từ Neon PostgreSQL API,
 * KHÔNG lưu dữ liệu nghiệp vụ trên localStorage).
 * --------------------------------------------------
 */

// ---- Quote form state ----
let rowCount         = 1;
let quoteNumber      = '';
let currentQuoteType = 'cup'; // 'cup' | 'other'

// ---- Editing state ----
window.editingQuoteId       = null;
window.editingLockedDeposit = false;
window.editingDepositAmount = 0;
window.depositDisabled      = false;
window.depositToggleLocked  = false;
window._nextQuoteId         = '';

// ---- Image upload state ----
let uploadedImages = { design: null, mockup: null };

// ---- Product list (Excel import fallback) ----
let productList = [];

// ---- In-memory DB caches (populated strictly from Neon API) ----
let savedQuotes    = [];   // Trang báo giá hiện tại từ GET /api/quotes
let savedCustomers = {};   // Map { code: customer } từ GET /api/customers
let savedProducts  = [];   // Danh mục sản phẩm từ GET /api/products

window.savedQuotes        = savedQuotes;
window.savedCustomers     = savedCustomers;
window.savedCustomersList = [];
window.savedProducts      = savedProducts;
window.dashboardKpis      = {
    totalCount: 0,
    confirmedCount: 0,
    customerCount: 0,
    receivedAmount: 0,
    totalDebt: 0,
    totalRevenue: 0,
};
window.quotesPagination   = { page: 1, limit: 10, total: 0, totalPages: 1 };
