/**
 * ui/customer.js
 * --------------------------------------------------
 * Customer-related UI helpers.
 *
 * Depends on:
 *   state.js           (savedCustomers)
 *   storage/storage.js (upsertCustomer)
 * --------------------------------------------------
 */

const CUSTOMER_PHONE_MAP_KEY = 'tp_customer_phone_map_v1';

/**
 * Look up a customer by phone number and populate the form fields.
 */
function searchCustomerByPhone() {
    // Prefer the dedicated search field; fall back to the main phone field
    const searchEl = document.getElementById('customerPhoneSearch') || document.getElementById('customerPhone');
    const phone    = (searchEl ? searchEl.value : '').trim();
    if (!phone) return;

    let phoneMap = {};
    try {
        phoneMap = JSON.parse(localStorage.getItem(CUSTOMER_PHONE_MAP_KEY) || '{}');
    } catch (_) {}

    const code = phoneMap[phone];
    if (code && savedCustomers[code]) {
        const c = savedCustomers[code];
        const nameEl    = document.getElementById('customerName');
        const phoneEl   = document.getElementById('customerPhone');
        const addrEl    = document.getElementById('customerAddress');
        const codeEl    = document.getElementById('customerCode');

        if (nameEl)  nameEl.value  = c.name    || '';
        if (phoneEl) phoneEl.value = c.phone   || phone;  // populate main phone field
        if (addrEl)  addrEl.value  = c.address || '';
        if (codeEl)  codeEl.value  = code;
    } else {
        // No saved customer – at least copy phone to main field
        const phoneEl = document.getElementById('customerPhone');
        if (phoneEl && !phoneEl.value) phoneEl.value = phone;
    }
}

/**
 * Clear all customer input fields.
 */
function clearCustomerFields() {
    ['customerName', 'customerPhone', 'customerAddress', 'customerCode'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
}

/**
 * Generate a new unique customer code (e.g. KH001, KH002…).
 * @returns {string}
 */
function generateNewCustomerCode() {
    const existingCodes = Object.keys(savedCustomers);
    const nums = existingCodes
        .filter(c => /^KH\d+$/.test(c))
        .map(c => parseInt(c.replace('KH', ''), 10))
        .filter(n => !isNaN(n));
    const max = nums.length > 0 ? Math.max(...nums) : 0;
    return 'KH' + String(max + 1).padStart(3, '0');
}

/**
 * Convert unit shorthand on blur (e.g. "m2" → "m²").
 * @param {HTMLInputElement} input
 */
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
