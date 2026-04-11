/**
 * app.js
 * --------------------------------------------------
 * Application bootstrap – runs after all modules are loaded.
 * Sets up initial state, attaches global event listeners,
 * and wires DOM elements to functions defined in other modules.
 * --------------------------------------------------
 */

/* ------------------------------------------------------------------ */
/*  Quote number display                                               */
/* ------------------------------------------------------------------ */

function updateQuoteDisplay() {
    const el = document.getElementById('currentQuoteDisplay');
    if (!el) return;
    el.textContent = quoteNumber
        ? `Số BG: ${quoteNumber}`
        : 'Chưa có số BG';
}

/* ------------------------------------------------------------------ */
/*  Customer code field interactions                                   */
/* ------------------------------------------------------------------ */

function _setupCustomerCodeField() {
    const codeEl = document.getElementById('customerCode');
    if (!codeEl) return;

    // Click-to-generate new code
    codeEl.addEventListener('click', () => {
        if (!codeEl.value) {
            codeEl.value = generateNewCustomerCode();
        }
    });

    // Blur – if field left empty, generate a code
    codeEl.addEventListener('blur', () => {
        if (!codeEl.value.trim()) {
            codeEl.value = generateNewCustomerCode();
        }
    });

    // Enter key → search phone
    codeEl.addEventListener('keydown', e => {
        if (e.key === 'Enter') searchCustomerByPhone();
    });
}

/* ------------------------------------------------------------------ */
/*  Close modals on backdrop click                                     */
/* ------------------------------------------------------------------ */

function _setupModalBackdropClose() {
    const modals = [
        { id: 'previewModal',         closeFn: closePreview            },
        { id: 'deliveryPreviewModal',  closeFn: closeDeliveryPreview    },
        { id: 'finalizePreviewModal',  closeFn: closeFinalizePreview    },
        { id: 'quoteListModal',       closeFn: closeQuoteList          },
        { id: 'printInfoModal',       closeFn: closePrintInfoModal     },
    ];
    modals.forEach(({ id, closeFn }) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('click', e => {
            if (e.target === el) closeFn();
        });
    });
}

/* ------------------------------------------------------------------ */
/*  Quote search filter in the list modal                              */
/* ------------------------------------------------------------------ */

function _setupQuoteListSearch() {
    const searchEl = document.getElementById('quoteSearchInput');
    if (!searchEl) return;
    searchEl.addEventListener('input', () => renderQuoteList(searchEl.value));
}

/* ------------------------------------------------------------------ */
/*  Initialize first row listeners                                     */
/* ------------------------------------------------------------------ */

function _initFirstRow() {
    const row = document.querySelector('#itemsBody tr');
    if (row) attachRowListeners(row);
}

/* ------------------------------------------------------------------ */
/*  DOMContentLoaded                                                   */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', () => {
    // Load persisted data
    loadSavedQuotes();
    loadSavedCustomers();

    // Default VAT = 10%
    const vatEl = document.getElementById('vat');
    if (vatEl && !vatEl.value) vatEl.value = '10';

    // Initial row
    _initFirstRow();

    // Summary
    updateSummary();

    // Quote number
    quoteNumber = generateQuoteNumber();
    updateQuoteDisplay();

    // Image buttons
    updateImageUploadButtons();

    // Cup rows in print-info modal
    const cupContainer = document.getElementById('cupRowsContainer');
    if (cupContainer && !cupContainer.children.length) addCupRow();

    // Customer code
    _setupCustomerCodeField();

    // Modal backdrops
    _setupModalBackdropClose();

    // Quote list search
    _setupQuoteListSearch();

    // Dropdown close on Escape is handled by dropdown.js

    // Window resize → rescale open modals is handled by preview.js
});
