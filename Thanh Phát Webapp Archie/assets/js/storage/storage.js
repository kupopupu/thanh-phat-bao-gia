/**
 * storage/storage.js
 * --------------------------------------------------
 * All localStorage read/write operations.
 * Depends on: state.js  (savedQuotes, savedCustomers, constants)
 * --------------------------------------------------
 */

// ---- Quotes ------------------------------------------------

function loadSavedQuotes() {
    try {
        const raw = localStorage.getItem(SAVED_QUOTES_KEY) || '[]';
        savedQuotes = JSON.parse(raw) || [];
    } catch (e) {
        savedQuotes = [];
    }
}

function persistSavedQuotes() {
    try {
        localStorage.setItem(SAVED_QUOTES_KEY, JSON.stringify(savedQuotes || []));
    } catch (e) { }
}

// ---- Customers ---------------------------------------------

function loadSavedCustomers() {
    try {
        const raw = localStorage.getItem(SAVED_CUSTOMERS_KEY) || '{}';
        savedCustomers = JSON.parse(raw) || {};
    } catch (e) {
        savedCustomers = {};
    }
}

function persistSavedCustomers() {
    try {
        localStorage.setItem(SAVED_CUSTOMERS_KEY, JSON.stringify(savedCustomers || {}));
    } catch (e) { }
}

/**
 * Create or update a customer record in localStorage.
 * Also maintains a fast phone→info lookup map.
 */
function upsertCustomer(code, name, phone, address, createdAt) {
    try {
        if (!code) return;
        loadSavedCustomers();
        savedCustomers[code] = {
            code,
            name:      name    || '',
            phone:     phone   || '',
            address:   address || '',
            updatedAt: createdAt || new Date().toISOString(),
        };
        persistSavedCustomers();

        // Also maintain a phone → info map for fast lookup
        if (phone && phone.trim() !== '') {
            const PHONE_MAP_KEY = 'tp_customer_phone_map_v1';
            let phoneMap = {};
            try { phoneMap = JSON.parse(localStorage.getItem(PHONE_MAP_KEY) || '{}') || {}; } catch (e) { }
            phoneMap[phone.trim()] = { name: name || '', phone: phone.trim(), address: address || '' };
            try { localStorage.setItem(PHONE_MAP_KEY, JSON.stringify(phoneMap)); } catch (e) { }
        }
    } catch (e) {
        console.error('upsertCustomer error', e);
    }
}
