let rowCount = 1;
                // Generate initial quote number using daily sequence logic
                let quoteNumber = generateQuoteNumber();
                // Editing state: when loading an existing saved quote for editing
                window.editingQuoteId = null; // id of quote currently loaded into form for editing
                window.editingLockedDeposit = false; // if true, deposit amount is fixed while editing
                window.editingDepositAmount = 0; // fixed deposit amount (VND)
                // If true, deposit is disabled (no deposit). Default: false (deposit enabled 40%)
                window.depositDisabled = false;
                let currentQuoteType = 'cup'; // 'cup' hoặc 'other'

                // Minimal persistence helpers (safe stubs). These ensure the stats modal can load without
                // ReferenceError if persisted functions/variables are not defined elsewhere.
                let savedQuotes = [];
                let savedCustomers = {};
                const SAVED_QUOTES_KEY = 'tp_saved_quotes_v1';
                const SAVED_CUSTOMERS_KEY = 'tp_customers_v1';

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
                    } catch (e) {}
                }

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
                    } catch (e) {}
                }

                function upsertCustomer(code, name, phone, address, createdAt) {
                    try {
                        if (!code) return;
                        loadSavedCustomers();
                        savedCustomers[code] = {
                            code: code,
                            name: name || '',
                            phone: phone || '',
                            address: address || '',
                            updatedAt: createdAt || new Date().toISOString()
                        };
                        persistSavedCustomers();
                        // Đ�"ng thời lưu theo phone �'�f tìm kiếm nhanh
                        if (phone && phone.trim() !== '') {
                            const phoneKey = 'tp_customer_phone_map_v1';
                            let phoneMap = {};
                            try {
                                phoneMap = JSON.parse(localStorage.getItem(phoneKey) || '{}') || {};
                            } catch (e) {}
                            phoneMap[phone.trim()] = {
                                name: name || '',
                                phone: phone.trim(),
                                address: address || ''
                            };
                            try {
                                localStorage.setItem(phoneKey, JSON.stringify(phoneMap));
                            } catch (e) {}
                        }
                    } catch (e) {}
                }

                function searchCustomerByPhone() {
                    try {
                        const inp = document.getElementById('customerPhoneSearch');
                        if (!inp) return;
                        const phone = (inp.value || '').trim();
                        if (!phone) {
                            showNotification && showNotification('Nhập SĐT �'�f tìm');
                            return;
                        }
                        const phoneKey = 'tp_customer_phone_map_v1';
                        let phoneMap = {};
                        try {
                            phoneMap = JSON.parse(localStorage.getItem(phoneKey) || '{}') || {};
                        } catch (e) {}
                        const data = phoneMap[phone];
                        if (!data) {
                            showNotification && showNotification('�O Chưa lưu khách này');
                            return;
                        }
                        const nameEl = document.getElementById('customerName');
                        const phoneEl = document.getElementById('customerPhone');
                        const addrEl = document.getElementById('customerAddress');
                        if (nameEl) nameEl.value = data.name || '';
                        if (phoneEl) phoneEl.value = data.phone || phone;
                        if (addrEl) addrEl.value = data.address || '';
                        showNotification && showNotification('�o. Đã nạp thông tin khách');
                    } catch (e) {
                        console.error('searchCustomerByPhone error', e);
                    }
                }

                // Hàm chọn loại báo giá
                function selectQuoteType(type) {
                    currentQuoteType = type;

                    // Cập nhật trạng thái nút
                    const cupBtn = document.getElementById('quoteTypeCup');
                    const otherBtn = document.getElementById('quoteTypeOther');

                    // Lấy các element cần ẩn/hi�?n
                    const addImageBtn = document.getElementById('addImageBtn');
                    const finalizeDropdownBtn = document.getElementById('finalizeDropdownBtn');
                    const finalizeDropdownDivider = document.getElementById('finalizeDropdownDivider');

                    if (type === 'cup') {
                        cupBtn.classList.add('active');
                        otherBtn.classList.remove('active');

                        // Cập nhật s�' báo giá v�>i prefix phù hợp (re-generate using same logic)
                        quoteNumber = generateQuoteNumber();

                        // Hi�fn th�< các tính n�fng �'ặc bi�?t cho báo giá ly
                        addImageBtn.style.display = 'inline-block';
                        finalizeDropdownBtn.style.display = 'block';
                        finalizeDropdownDivider.style.display = 'block';

                        // Hi�fn th�< thông báo
                        showNotification('Chế �'�T: In ly');
                    } else {
                        otherBtn.classList.add('active');
                        cupBtn.classList.remove('active');

                        // Cập nhật s�' báo giá v�>i prefix phù hợp (re-generate using same logic)
                        quoteNumber = generateQuoteNumber();

                        // Ẩn các tính n�fng �'ặc bi�?t cho báo giá in khác
                        addImageBtn.style.display = 'none';
                        finalizeDropdownBtn.style.display = 'none';
                        finalizeDropdownDivider.style.display = 'none';

                        // Hi�fn th�< thông báo
                        showNotification('Chế �'�T: In ấn khác');
                    }

                    // Reset form khi thay �'�.i loại báo giá
                    resetFormForQuoteType();
                    // Ensure existing rows match the new quote type (dropdowns only for 'cup')
                    convertRowsForQuoteType();
                }

                // Product list loaded from Excel file
                let productList = []; // [{name, unit, price}]

                function handleProductXlsx(event) {
                    // Only allow importing product list when creating 'in ly' quotes
                    if (typeof currentQuoteType !== 'undefined' && currentQuoteType !== 'cup') {
                        alert('�s�️ Import sản phẩm ch�? dành cho chế �'�T In Ly. Hãy chuy�fn sang In Ly r�"i thử lại.');
                        // reset input so user can re-select later
                        event.target.value = '';
                        return;
                    }
                    const file = event.target.files[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = function(e) {
                        try {
                            const data = new Uint8Array(e.target.result);
                            const workbook = XLSX.read(data, {
                                type: 'array'
                            });
                            const firstSheetName = workbook.SheetNames[0];

                            const worksheet = workbook.Sheets[firstSheetName];
                            const json = XLSX.utils.sheet_to_json(worksheet, {
                                header: 1
                            });
                            // Expect header row: [Tên hàng hóa, ĐVT, Đơn giá]
                            productList = [];
                            for (let i = 1; i < json.length; i++) {
                                const row = json[i];
                                if (!row || !row[0]) continue;
                                productList.push({
                                    name: String(row[0]).trim(),
                                    unit: row[1] ? String(row[1]).trim() : '',
                                    price: row[2] ? parseFloat(String(row[2]).toString().replace(/,/g, '')) || 0 : 0
                                });
                            }
                            alert('�o. Đã tải ' + productList.length + ' sản phẩm từ Excel');
                        } catch (err) {
                            console.error('Error parsing product xlsx', err);
                            alert('�O Không th�f �'ọc file sản phẩm. Hãy ki�fm tra �'�<nh dạng Excel.');
                        }
                    };
                    reader.readAsArrayBuffer(file);
                    // reset input so same file can be reselected
                    event.target.value = '';
                }

                // Helper: build product <select> element HTML
                function buildProductSelect(selectedName) {
                    // Create an editable input with a datalist so user sees a dropdown but can type freely.
                    const wrapper = document.createElement('div');
                    wrapper.style.width = '100%';
                    wrapper.style.display = 'block';

                    const input = document.createElement('input');
                    input.type = 'text';
                    input.placeholder = selectedName || '-- Chọn hàng hóa hoặc gõ m�>i --';
                    input.style.width = '100%';
                    input.style.padding = '6px';
                    input.setAttribute('list', 'product-datalist-' + Math.random().toString(36).slice(2, 8));

                    const dlId = input.getAttribute('list');
                    const datalist = document.createElement('datalist');
                    datalist.id = dlId;
                    productList.forEach(p => {
                        const opt = document.createElement('option');
                        opt.value = p.name;
                        datalist.appendChild(opt);
                    });

                    // Handler: when user selects an existing product name (exact match), auto-fill unit and price
                    input.addEventListener('change', function() {
                        const tr = this.closest('tr');
                        const val = (this.value || '').trim();
                        const found = productList.find(x => x.name === val);
                        if (tr && found) {
                            const unitCell = tr.cells[2];
                            const priceCell = tr.cells[4];
                            if (unitCell) {
                                let inp = unitCell.querySelector('input');
                                if (!inp) {
                                    unitCell.innerHTML = '';
                                    inp = document.createElement('input');
                                    inp.type = 'text';
                                    inp.addEventListener('change', (e) => updateRowTotal(e.target));
                                    unitCell.appendChild(inp);
                                }
                                inp.value = found.unit || '';
                            }
                            if (priceCell) {
                                let inp = priceCell.querySelector('input');
                                if (!inp) {
                                    priceCell.innerHTML = '';
                                    inp = document.createElement('input');
                                    inp.type = 'text';
                                    inp.dataset = inp.dataset || {};
                                    inp.dataset.raw = '';
                                    priceCell.appendChild(inp);
                                    attachPriceBehavior(inp);
                                }
                                // store full VND in dataset.raw and display formatted
                                inp.dataset.raw = String(found.price || 0);
                                inp.value = formatVndShort((parseFloat(inp.dataset.raw || 0) || 0));
                                updateRowTotal(inp);
                            }
                        }
                    });

                    wrapper.appendChild(input);
                    wrapper.appendChild(datalist);
                    return wrapper;
                }

                function resetFormForQuoteType() {
                    // Reset bảng hàng hóa về 1 dòng v�>i placeholder phù hợp
                    const tbody = document.getElementById('itemsBody');
                    let placeholder = '';
                    let unitPlaceholder = '';

                    if (currentQuoteType === 'cup') {
                        placeholder = 'Ly giấy 12oz, Ly nhựa PP 16oz...';
                        unitPlaceholder = 'Thùng';
                    } else {
                        placeholder = 'Banner, Poster, Sticker, Namecard...';
                        unitPlaceholder = 'Cái';
                    }

                    // Build initial row with product select in name column so selection autofills unit and price
                    tbody.innerHTML = '';
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                <td>1</td>
                <td class="product-name-cell"></td>
                <td class="unit-cell"></td>
                <td><input type="number" placeholder="1" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                <td class="price-cell"></td>
                <td class="row-total">0</td>
                <td><button class="remove-btn" onclick="removeRow(this)" disabled>Xóa</button></td>
            `;
                    tbody.appendChild(tr);
                    // populate product select if productList loaded and quote type is 'cup', otherwise create text input fallback
                    const nameCell = tr.querySelector('.product-name-cell');
                    if (currentQuoteType === 'cup' && productList && productList.length) {
                        nameCell.appendChild(buildProductSelect('Chọn hàng hóa'));
                    } else {
                        const inp = document.createElement('input');
                        inp.type = 'text';
                        inp.placeholder = placeholder;
                        inp.onchange = function(e) {
                            updateRowTotal(e.target);
                        };
                        nameCell.appendChild(inp);
                    }
                    // unit and price default inputs
                    const unitCell = tr.querySelector('.unit-cell');
                    const unitInp = document.createElement('input');
                    unitInp.type = 'text';
                    unitInp.placeholder = unitPlaceholder;
                    unitInp.onchange = function(e) {
                        updateRowTotal(e.target);
                        handleUnitChange(unitInp);
                    };
                    unitCell.appendChild(unitInp);
                    const priceCell = tr.querySelector('.price-cell');
                    const priceInp = document.createElement('input');
                    priceInp.type = 'text';
                    priceInp.placeholder = '.000�'';
                    priceInp.dataset = priceInp.dataset || {};
                    priceInp.dataset.raw = '';
                    priceCell.appendChild(priceInp);
                    attachPriceBehavior(priceInp);
                    rowCount = 1;
                    updateSummary();
                }

                // Convert existing table rows when quote type changes.
                // If switching to 'cup' and productList exists, replace plain name inputs with selects.
                // If switching away from 'cup', replace selects with plain inputs so imported data isn't used.
                function convertRowsForQuoteType() {
                    const rows = document.querySelectorAll('#itemsBody tr');
                    rows.forEach(row => {
                        const nameCell = row.querySelector('.product-name-cell');
                        if (!nameCell) return;

                        const existingSelect = nameCell.querySelector('select');
                        const existingInput = nameCell.querySelector('input');

                        if (currentQuoteType === 'cup') {
                            if (productList && productList.length) {
                                if (!existingSelect) {
                                    const currentValue = existingInput ? existingInput.value : '';
                                    nameCell.innerHTML = '';
                                    nameCell.appendChild(buildProductSelect(currentValue));
                                }
                            } else {
                                // no productList; ensure plain input exists
                                if (!existingInput && !existingSelect) {
                                    const inp = document.createElement('input');
                                    inp.type = 'text';
                                    inp.placeholder = 'Ly giấy 12oz, Ly nhựa PP 16oz...';
                                    inp.addEventListener('change', (e) => updateRowTotal(e.target));
                                    nameCell.appendChild(inp);
                                }
                            }
                        } else {
                            // not cup: remove any selects and replace with plain input
                            if (existingSelect) {
                                const val = existingSelect.value || '';
                                nameCell.innerHTML = '';
                                const inp = document.createElement('input');
                                inp.type = 'text';
                                inp.value = val;
                                inp.placeholder = 'Banner, Poster, Sticker, Namecard...';
                                inp.addEventListener('change', (e) => updateRowTotal(e.target));
                                nameCell.appendChild(inp);
                            } else if (!existingInput && !existingSelect) {
                                const inp = document.createElement('input');
                                inp.type = 'text';
                                inp.placeholder = 'Banner, Poster, Sticker, Namecard...';
                                inp.addEventListener('change', (e) => updateRowTotal(e.target));
                                nameCell.appendChild(inp);
                            }
                        }
                    });
                }

                function generateNewCustomerCode() {
                    // Mã KH �'ã loại bỏ; dùng s�' �'i�?n thoại. Giữ hàm �'�f tránh l�-i gọi.
                    const btn = event && event.target;
                    if (btn) {
                        const original = btn.innerHTML;
                        btn.innerHTML = 'Mã KH = SĐT';
                        btn.style.background = '#6c757d';
                        setTimeout(() => {
                            btn.innerHTML = original;
                            btn.style.background = '#1D75AE';
                        }, 1500);
                    }
                    const cc = document.getElementById('customerCode');
                    if (cc) cc.value = '';
                }

                function clearCustomerFields() {
                    try {
                        const cc = document.getElementById('customerCode');
                        if (cc) {
                            cc.value = '';
                            cc.readOnly = true;
                            cc.placeholder = 'Nhập mã KH cũ hoặc tạo mã m�>i';
                            cc.style.background = '#f8f9fa';
                        }
                        const cn = document.getElementById('customerName');
                        if (cn) cn.value = '';
                        const cp = document.getElementById('customerPhone');
                        if (cp) cp.value = '';
                        const ca = document.getElementById('customerAddress');
                        if (ca) ca.value = '';
                        showNotification && typeof showNotification === 'function' && showNotification('�o. Đã xóa thông tin khách hàng tạm thời');
                    } catch (e) {
                        console.error('clearCustomerFields error', e);
                    }
                }

                // Cho phép ch�?nh sửa mã khách hàng khi click vào ô input
                document.addEventListener('DOMContentLoaded', function() {
                    const customerCodeInput = document.getElementById('customerCode');
                    customerCodeInput.addEventListener('click', function() {
                        this.readOnly = false;
                        this.placeholder = 'Nhập mã khách hàng cũ hoặc �'�f tr�'ng �'�f tạo m�>i';
                        this.style.background = '#fff';
                    });

                    // Autofill on blur or Enter: customer persistence removed, so skip autofill
                    customerCodeInput.addEventListener('blur', function() {
                        const v = (this.value || '').trim();
                        if (!v) {
                            this.readOnly = true;
                            this.placeholder = 'Nhập mã KH cũ hoặc tạo mã m�>i';
                            this.style.background = '#f8f9fa';
                        }
                    });

                    // Also handle Enter key to trigger lookup immediately
                    customerCodeInput.addEventListener('keydown', function(e) {
                        if (e.key === 'Enter') {
                            // customer persistence removed: no autofill available
                        }
                    });
                });

                // Hàm xử lý thay �'�.i �'ơn v�< tính
                function handleUnitChange(input) {
                    const value = input.value.toLowerCase().trim();
                    if (value === 'm2' || value === 'm²') {
                        input.value = 'm²';
                    }
                }

                function addRow() {
                    rowCount++;
                    const tbody = document.getElementById('itemsBody');
                    const newRow = document.createElement('tr');

                    let placeholder = '';
                    let unitPlaceholder = '';

                    if (currentQuoteType === 'cup') {
                        placeholder = 'Ly giấy 12oz, Ly nhựa PP 16oz...';
                        unitPlaceholder = 'Thùng';
                    } else {
                        placeholder = 'Banner, Poster, Sticker, Namecard...';
                        unitPlaceholder = 'Cái';
                    }

                    newRow.innerHTML = `
                <td>${rowCount}</td>
                <td class="product-name-cell"></td>
                <td class="unit-cell"></td>
                <td><input type="number" placeholder="1" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                <td class="price-cell"></td>
                <td class="row-total">0</td>
                <td><button class="remove-btn" onclick="removeRow(this)">Xóa</button></td>
            `;
                    tbody.appendChild(newRow);
                    // populate product select or fallback input for name
                    const nameCellNew = newRow.querySelector('.product-name-cell');
                    // Only use imported product dropdowns for 'cup' quote type
                    if (currentQuoteType === 'cup' && productList && productList.length) {
                        nameCellNew.appendChild(buildProductSelect());
                    } else {
                        const inp = document.createElement('input');
                        inp.type = 'text';
                        inp.placeholder = placeholder;
                        inp.onchange = function(e) {
                            updateRowTotal(e.target);
                        };
                        nameCellNew.appendChild(inp);
                    }
                    // unit and price inputs
                    const unitCellNew = newRow.querySelector('.unit-cell');
                    const unitInpNew = document.createElement('input');
                    unitInpNew.type = 'text';
                    unitInpNew.placeholder = unitPlaceholder;
                    unitInpNew.onchange = function(e) {
                        updateRowTotal(e.target);
                        handleUnitChange(unitInpNew);
                    };
                    unitCellNew.appendChild(unitInpNew);
                    const priceCellNew = newRow.querySelector('.price-cell');
                    const priceInpNew = document.createElement('input');
                    priceInpNew.type = 'text';
                    priceInpNew.placeholder = '.000�'';
                    priceInpNew.dataset = priceInpNew.dataset || {};
                    priceInpNew.dataset.raw = '';
                    priceCellNew.appendChild(priceInpNew);
                    attachPriceBehavior(priceInpNew);
                    // Attach live calculation listeners to the newly added row
                    attachRowListeners(newRow);
                    updateRemoveButtons();
                }

                function removeRow(button) {
                    const row = button.closest('tr');
                    row.remove();
                    updateRowNumbers();
                    updateSummary();
                    updateRemoveButtons();
                }

                function updateRowNumbers() {
                    const rows = document.querySelectorAll('#itemsBody tr');
                    rows.forEach((row, index) => {
                        row.cells[0].textContent = index + 1;
                    });
                    rowCount = rows.length;
                }

                // Enable/disable remove buttons so the first single row can't be removed
                function updateRemoveButtons() {
                    try {
                        const rows = Array.from(document.querySelectorAll('#itemsBody tr'));
                        rows.forEach((row, idx) => {
                            const btn = row.querySelector('.remove-btn');
                            if (!btn) return;
                            if (rows.length <= 1) {
                                btn.disabled = true;
                            } else {
                                btn.disabled = false;
                            }
                        });
                    } catch (e) {
                        // ignore
                    }
                }

                // (Deprecated older exportDeliveryAsJPG removed; unified logic defined later)

                // Update summary values in the main UI (subtotal, total, deposit, remaining)
                function updateSummary() {
                    try {
                        // Sum the visible "Thành tiền" column (which holds formatted VND like "1.250.000 VNĐ")
                        let subtotal = 0;
                        const rows = document.querySelectorAll('#itemsBody tr');
                        rows.forEach(row => {
                            try {
                                const totalCell = row.querySelector('.row-total');
                                if (totalCell) {
                                    // strip non-digit characters except minus, then parse as integer (VND)
                                    const txt = String(totalCell.textContent || '').replace(/[^0-9\-]/g, '') || '0';
                                    const v = parseInt(txt, 10) || 0;
                                    subtotal += v;
                                    return; // continue to next row
                                }

                                // fallback: compute from quantity and price (price is stored as thousands)
                                const quantity = parseFloat(getCellInputValue(row, 3)) || 0;
                                const priceThousands = parseFloat(getCellInputValue(row, 4)) || 0;
                                // priceThousands is actually full VND here
                                subtotal += quantity * priceThousands;
                            } catch (inner) {
                                // ignore row parse errors
                            }
                        });

                        const discount = parseFloat(document.getElementById('discount').value) || 0;
                        const discountType = document.getElementById('discountType').value;
                        const vat = parseFloat(document.getElementById('vat').value) || 0;

                        let discountAmount = 0;
                        if (discountType === 'percent') {
                            discountAmount = subtotal * (discount / 100);
                        } else {
                            discountAmount = discount;
                        }

                        const afterDiscount = subtotal - discountAmount;
                        const vatAmount = afterDiscount * (vat / 100);
                        const total = afterDiscount + vatAmount;
                        // If editing a loaded quote with a locked deposit, keep that deposit fixed
                        let deposit;
                        if (window.editingLockedDeposit && typeof window.editingDepositAmount === 'number' && window.editingDepositAmount > 0) {
                            deposit = window.editingDepositAmount;
                        } else if (window.depositDisabled) {
                            // When deposit disabled via toggle, deposit is 0
                            deposit = 0;
                        } else {
                            deposit = Math.round(total * 0.4);
                        }
                        const totalVal = Number(total) || 0;
                        const depositVal = Number(deposit) || 0;
                        const remaining = Math.max(0, Math.round(totalVal - depositVal));

                        document.getElementById('subtotal').textContent = formatCurrency(subtotal);
                        document.getElementById('total').textContent = formatCurrency(totalVal);
                        document.getElementById('deposit').textContent = formatCurrency(depositVal);
                        document.getElementById('remaining').textContent = formatCurrency(remaining);
                    } catch (e) {
                        console.error('updateSummary error', e);
                    }
                }

                // Toggle handler for 'Không cọc' checkbox
                function toggleDepositDisabled(isChecked) {
                    try {
                        window.depositDisabled = !!isChecked;
                        // Update UI label for deposit row if needed
                        const depositLabel = document.querySelector('.summary-row span');
                        // Recompute summary
                        updateSummary();
                    } catch (e) {
                        console.error('toggleDepositDisabled error', e);
                    }
                }

                // Safe helper to read input value from a td cell: checks for input, then select, then textContent
                function getCellInputValue(row, cellIndex) {
                    try {
                        const cell = row.cells[cellIndex];
                        if (!cell) return '';
                        const inp = cell.querySelector('input');
                        if (inp) {
                            // If this is a price-input, return the raw thousands value stored in dataset.raw
                            if (inp.classList && inp.classList.contains('price-input')) {
                                return inp.dataset && inp.dataset.raw != null ? inp.dataset.raw : (inp.value || '').replace(/[^0-9]/g, '') || '';
                            }
                            return inp.value;
                        }
                        const sel = cell.querySelector('select');
                        if (sel) return sel.value;
                        return cell.textContent.trim();
                    } catch (e) {
                        return '';
                    }
                }

                function updateDiscountType() {
                    const discountType = document.getElementById('discountType').value;
                    const discountInput = document.getElementById('discount');

                    if (discountType === 'percent') {
                        discountInput.max = '100';
                        discountInput.placeholder = '0';
                    } else {
                        discountInput.removeAttribute('max');
                        discountInput.placeholder = '0';
                    }

                    updateSummary();
                }

                function formatCurrency(amount) {
                    return new Intl.NumberFormat('vi-VN').format(amount) + ' VNĐ';
                }

                // Helper tính tiền cọc: nếu bật "Không cọc" trả về 0, nếu có khóa deposit khi edit thì ưu tiên, mặc �'�<nh 40%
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

                function escapeHtml(str) {
                    return String(str || '').replace(/[&<>"'`]/g, function(s) {
                        return ({
                            '&': '&amp;',
                            '<': '&lt;',
                            '>': '&gt;',
                            '"': '&quot;',
                            "'": "&#39;",
                            "`": "&#96;"
                        })[s];
                    });
                }

                // Short formatter for inline price inputs: returns e.g. "1.000�'"
                function formatVndShort(amount) {
                    try {
                        return new Intl.NumberFormat('vi-VN').format(amount) + '�'';
                    } catch (e) {
                        return String(amount) + '�'';
                    }
                }

                // Recalculate a single row's total and update summary
                function updateRowTotal(el) {
                    try {
                        // el can be any input inside the row; find the row element
                        const row = el.closest('tr');
                        if (!row) return;

                        const qtyInput = row.querySelector('input[type="number"][placeholder="1"]') || row.querySelectorAll('input[type="number"]')[0];
                        const priceInput = row.querySelector('.price-input');

                        const qty = parseFloat(qtyInput ? qtyInput.value : 0) || 0;
                        let priceRaw = 0;
                        if (priceInput) {
                            // dataset.raw now stores full VND (digits only)
                            priceRaw = parseFloat(priceInput.dataset && priceInput.dataset.raw ? priceInput.dataset.raw : (String(priceInput.value || '').replace(/[^0-9]/g, ''))) || 0;
                        } else {
                            // fallback: try cell index 4
                            priceRaw = parseFloat(getCellInputValue(row, 4)) || 0;
                        }
                        const price = priceRaw; // price is full VND
                        const total = qty * price;

                        const totalCell = row.querySelector('.row-total');
                        if (totalCell) {
                            totalCell.textContent = formatCurrency(total);
                        }

                        // Update global summary
                        updateSummary();
                    } catch (e) {
                        console.error('updateRowTotal error', e);
                    }
                }

                // Attach 'input' listeners to quantity and price fields so calculation happens as user types
                function attachRowListeners(row) {
                    const numberInputs = row.querySelectorAll('input[type="number"]');
                    numberInputs.forEach(inp => {
                        // update both on typing (input) and when focus leaves (change)
                        inp.addEventListener('input', (ev) => updateRowTotal(ev.target));
                        inp.addEventListener('change', (ev) => updateRowTotal(ev.target));
                    });
                    // Ensure any existing numeric price input is converted to a price-input
                    try {
                        const priceCell = row.cells[4];
                        if (priceCell) {
                            let existingPrice = priceCell.querySelector('input');
                            if (existingPrice) {
                                // If it's not already a price-input, convert it
                                if (!existingPrice.classList || !existingPrice.classList.contains('price-input')) {
                                    // preserve raw numeric value
                                    const raw = String(existingPrice.value || (existingPrice.dataset && existingPrice.dataset.raw) || '').replace(/[^0-9]/g, '') || '';
                                    // create or reuse the element but ensure it's text and has dataset.raw
                                    try {
                                        existingPrice.type = 'text';
                                    } catch (e) {}
                                    existingPrice.classList.add('price-input');
                                    existingPrice.dataset = existingPrice.dataset || {};
                                    existingPrice.dataset.raw = raw;
                                    // display formatted only when we have a numeric raw value
                                    try {
                                        const rawNum = parseFloat(raw) || 0;
                                        if (raw !== '' && rawNum > 0) {
                                            // dataset.raw now stores full VND, so display directly (no *1000)
                                            existingPrice.value = formatVndShort(rawNum);
                                        } else {
                                            existingPrice.value = '';
                                        }
                                    } catch (e) {}
                                    attachPriceBehavior(existingPrice);
                                }
                            }
                        }
                    } catch (e) {
                        // ignore
                    }
                }

                // Attach behavior to a price input: store raw thousands in dataset.raw, show formatted VND on blur
                function attachPriceBehavior(el) {
                    if (!el) return;
                    el.classList.add('price-input');
                    // initialize dataset.raw if missing
                    if (!el.dataset) el.dataset = {};
                    // default to empty raw so the input appears blank until user types
                    if (el.dataset.raw == null) el.dataset.raw = String((String(el.value || '').replace(/[^0-9]/g, '')) || '');

                    // Always display formatted VND (e.g. "500.000�'").
                    // On input accept digits, store raw thousands, immediately format to VND and update totals.
                    // Keep raw digits while typing. Format only on blur or Enter to avoid digit-shift issues.
                    el.addEventListener('focus', function() {
                        try {
                            // show raw digits when focused
                            this.value = this.dataset && this.dataset.raw != null ? String(this.dataset.raw) : '';
                            if (this.setSelectionRange) {
                                const len = this.value.length;
                                this.setSelectionRange(len, len);
                            }
                        } catch (e) {}
                    });

                    el.addEventListener('input', function() {
                        try {
                            const input = this;
                            const before = input.value || '';
                            const selectionStart = input.selectionStart || before.length;
                            // cleaned digits-only (full VND)
                            const cleaned = String(before).replace(/[^0-9]/g, '');
                            input.dataset.raw = cleaned || '';

                            // format with thousand separators for display while typing
                            const formatted = cleaned === '' ? '' : new Intl.NumberFormat('vi-VN').format(parseInt(cleaned, 10));
                            input.value = formatted;

                            // restore caret position based on number of digits before original caret
                            const digitsBefore = (before.slice(0, selectionStart).match(/[0-9]/g) || []).length;
                            if (formatted) {
                                let pos = 0;
                                let digitsSeen = 0;
                                for (let i = 0; i < formatted.length; i++) {
                                    if (/[0-9]/.test(formatted[i])) digitsSeen++;
                                    pos = i + 1;
                                    if (digitsSeen >= digitsBefore) break;
                                }
                                try {
                                    input.setSelectionRange(pos, pos);
                                } catch (e) {}
                            } else {
                                try {
                                    input.setSelectionRange(0, 0);
                                } catch (e) {}
                            }
                        } catch (e) {
                            this.dataset.raw = '';
                        }
                        // update totals immediately using raw (full VND)
                        updateRowTotal(this);
                    });

                    // Paste: normalize pasted content to digits
                    el.addEventListener('paste', function() {
                        const self = this;
                        setTimeout(() => {
                            try {
                                const cleaned = String(self.value || '').replace(/[^0-9]/g, '');
                                self.dataset.raw = cleaned || '';
                                // show formatted while typing
                                self.value = cleaned === '' ? '' : new Intl.NumberFormat('vi-VN').format(parseInt(cleaned, 10));
                            } catch (e) {
                                self.dataset.raw = '';
                            }
                            updateRowTotal(self);
                        }, 0);
                    });

                    // Format on blur (finalize) and on Enter key
                    el.addEventListener('blur', function() {
                        try {
                            const raw = parseFloat(this.dataset.raw || '') || 0;
                            if (this.dataset.raw != null && String(this.dataset.raw).trim() !== '' && raw > 0) {
                                // dataset.raw stores full VND value
                                this.value = formatVndShort(raw);
                            } else {
                                this.value = '';
                            }
                        } catch (e) {}
                        updateRowTotal(this);
                    });
                    el.addEventListener('keydown', function(e) {
                        if (e.key === 'Enter') {
                            try {
                                const raw = parseFloat(this.dataset.raw || '') || 0;
                                if (this.dataset.raw != null && String(this.dataset.raw).trim() !== '' && raw > 0) {
                                    this.value = formatVndShort(raw);
                                } else {
                                    this.value = '';
                                }
                            } catch (er) {}
                            updateRowTotal(this);
                            // blur so formatting persists
                            try {
                                this.blur();
                            } catch (er) {}
                        }
                    });
                    // ensure initial display is formatted if raw exists
                    try {
                        const raw0 = parseFloat(el.dataset.raw || '0') || 0;
                        if (raw0 > 0) el.value = formatVndShort(raw0);
                        else el.value = '';
                    } catch (e) {}
                }

                // Helper to get price value (full VND) from a row �?" returns numeric VND (dataset.raw holds full VND)
                function getPriceThousandsFromRow(row) {
                    try {
                        if (!row) return 0;
                        const cell = row.cells[4];
                        if (!cell) return 0;
                        const inp = cell.querySelector('input');
                        if (!inp) return 0;
                        if (inp.dataset && inp.dataset.raw != null) return parseFloat(inp.dataset.raw) || 0;
                        // fallback: strip non-digits from displayed value and parse
                        const v = String(inp.value || '').replace(/[^0-9]/g, '');
                        return parseFloat(v) || 0;
                    } catch (e) {
                        return 0;
                    }
                }

                // Initialize listeners for existing rows on script load
                document.addEventListener('DOMContentLoaded', () => {
                    const rows = document.querySelectorAll('#itemsBody tr');
                    rows.forEach(r => attachRowListeners(r));
                });

                function exportToPDF() {
                    try {
                        const tempContainer = document.createElement('div');
                        // Create temp container sized to A4 at 96dpi (~px values) but we'll scale canvas to higher DPI later
                        // 210mm x 297mm at 96dpi �?^ 794 x 1123 px. We'll render at scale 3 for higher quality and then fit to A4 pixels.
                        tempContainer.style.cssText = `
                    position: absolute;
                    top: -9999px;
                    left: -9999px;
                    width: 794px; /* A4 portrait CSS width (~96dpi) */
                    height: 1123px; /* A4 portrait CSS height (~96dpi) */
                    background: white;
                    padding: 0;
                    font-family: Arial, sans-serif;
                    display: flex;
                    flex-direction: column;
                    box-sizing: border-box;
                `;
                        // Use the full-width JPG template so PDF visually matches JPG export
                        tempContainer.innerHTML = generateQuoteHTMLFullWidth();
                        document.body.appendChild(tempContainer);

                        // Render at higher scale for clarity (3x) then fit into a standard A4 pixel canvas
                        html2canvas(tempContainer, {
                            backgroundColor: '#ffffff',
                            scale: 3,
                            useCORS: true,
                            windowWidth: Math.round(794 * 3),
                            windowHeight: Math.round(1123 * 3)
                        }).then(canvas => {
                            // Scale to exact A4 portrait pixels 2480x3508
                            // Target high-resolution A4 portrait pixels (approx 300 DPI): 2480 x 3508
                            const targetW = 2480;
                            const targetH = 3508;
                            const scale = Math.min(targetW / canvas.width, targetH / canvas.height);
                            const drawW = Math.round(canvas.width * scale);
                            const drawH = Math.round(canvas.height * scale);
                            const offsetX = Math.floor((targetW - drawW) / 2);
                            const offsetY = Math.floor((targetH - drawH) / 2);
                            const a4Canvas = document.createElement('canvas');
                            a4Canvas.width = targetW;
                            a4Canvas.height = targetH;
                            const ctx = a4Canvas.getContext('2d');
                            ctx.fillStyle = '#FFFFFF';
                            ctx.fillRect(0, 0, targetW, targetH);
                            ctx.imageSmoothingQuality = 'high';
                            ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, offsetX, offsetY, drawW, drawH);

                            const imgData = a4Canvas.toDataURL('assets/image/jpeg', 0.95);
                            const pdf = new jsPDF('p', 'mm', 'a4');
                            pdf.addImage(imgData, 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight());
                            pdf.save('BaoGia_' + quoteNumber + '.pdf');
                            document.body.removeChild(tempContainer);
                        });
                    } catch (error) {
                        alert('Có l�-i khi xuất PDF. Vui lòng thử lại!');
                        console.error('PDF Export Error:', error);
                    }
                }

                function exportDeliveryNote() {
                    try {
                        // Create a temporary container with the same HTML used for preview so PDF matches JPG
                        const tempContainer = document.createElement('div');
                        tempContainer.style.cssText = `
                    position: absolute;
                    top: -9999px;
                    left: -9999px;
                    width: 1123px; /* A4 landscape CSS width (~96dpi) */
                    height: 794px; /* A4 landscape CSS height (~96dpi) */
                    background: white;
                    padding: 0;
                    font-family: Arial, sans-serif;
                    box-sizing: border-box;
                `;

                        // Use the exact delivery HTML generator used by preview
                        tempContainer.innerHTML = generateDeliveryHTML();
                        document.body.appendChild(tempContainer);

                        if (typeof html2canvas === 'undefined') {
                            alert('�s�️ Tính n�fng xuất PDF cần thư vi�?n html2canvas.');
                            document.body.removeChild(tempContainer);
                            return;
                        }

                        // Render to canvas then embed into a landscape A4 pdf
                        // Render at higher scale for better image quality (3x) for landscape
                        html2canvas(tempContainer, {
                            backgroundColor: '#ffffff',
                            scale: 3,
                            useCORS: true,
                            windowWidth: Math.round(1123 * 3),
                            windowHeight: Math.round(794 * 3)
                        }).then(canvas => {
                            try {
                                const imgData = canvas.toDataURL('assets/image/jpeg', 0.95);
                                const pdf = new jsPDF('l', 'mm', 'a4');
                                const pdfW = pdf.internal.pageSize.getWidth();
                                const pdfH = pdf.internal.pageSize.getHeight();

                                // Fit the canvas image into the PDF page preserving aspect
                                pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);
                                pdf.save('PhieuGiaoHang_' + quoteNumber + '.pdf');
                            } catch (err) {
                                console.error('Error embedding delivery canvas into PDF', err);
                                alert('L�-i khi tạo PDF phiếu giao hàng. Xem console �'�f biết chi tiết.');
                            } finally {
                                document.body.removeChild(tempContainer);
                            }
                        }).catch(err => {
                            console.error('html2canvas (delivery PDF) failed:', err);
                            alert('L�-i khi chụp n�Ti dung �'�f xuất PDF. Xem console �'�f biết chi tiết.');
                            document.body.removeChild(tempContainer);
                        });
                        return;
                    } catch (error) {
                        alert('Có l�-i khi xuất PDF. Vui lòng thử lại!');
                        console.error('Delivery PDF Export Error:', error);
                    }
                }

                function previewQuote() {
                    try {
                        const contentEl = document.getElementById('previewContent');
                        if (!contentEl) return;
                        let previewHTML;
                        try {
                            previewHTML = generateQuoteHTMLFullWidth();
                        } catch (genErr) {
                            console.error('generateQuoteHTMLFullWidth error:', genErr);
                            previewHTML = `<div style="padding:20px;color:#c00;font-weight:600;">L�-i tạo n�Ti dung báo giá: ${genErr.message}</div>`;
                        }
                        const a4Wrapper = `
                        <div class="preview-inner">
                            <div class="a4-page" style="width:210mm; height:297mm; box-sizing:border-box; background:white;">
                                ${previewHTML}
                            </div>
                        </div>`;
                        contentEl.innerHTML = a4Wrapper;
                        document.getElementById('previewModal').style.display = 'block';
                        document.body.style.overflow = 'hidden';
                        setTimeout(() => scalePreviewContent('previewContent'), 60);
                        setTimeout(() => scalePreviewContent('previewContent'), 400);
                    } catch (e) {
                        console.error('previewQuote fatal error', e);
                        alert('Không th�f xem trư�>c báo giá. Vui lòng ki�fm tra dữ li�?u hoặc thử lại.');
                    }
                }

                function closePreview() {
                    document.getElementById('previewModal').style.display = 'none';
                    document.body.style.overflow = 'auto';
                }

                function previewDeliveryNote() {
                    const customerName = document.getElementById('customerName').value || 'Chưa nhập';
                    const customerPhone = document.getElementById('customerPhone').value || 'Chưa nhập';
                    const customerAddress = document.getElementById('customerAddress').value || 'Chưa nhập';

                    // Tạo bảng hàng hóa cho phiếu giao hàng
                    let itemsHTML = '';
                    const rows = document.querySelectorAll('#itemsBody tr');
                    let itemCount = 0;
                    rows.forEach((row, index) => {
                        const itemName = getCellInputValue(row, 1) || '';
                        const unit = getCellInputValue(row, 2) || '';
                        const quantity = parseFloat(getCellInputValue(row, 3)) || 0;

                        if (itemName) {
                            const rowBg = index % 2 === 0 ? '#f8f9fa' : 'white';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                            <td style="padding: 4px; text-align: center; border: 1px solid #ddd; font-size: 10px;">${index + 1}</td>
                            <td style="padding: 4px; border: 1px solid #ddd; font-size: 10px;">${itemName}</td>
                            <td style="padding: 4px; text-align: center; border: 1px solid #ddd; font-size: 10px;">${unit}</td>
                            <td style="padding: 4px; text-align: center; border: 1px solid #ddd; font-size: 10px;">${quantity}</td>
                            <td style="padding: 4px; border: 1px solid #ddd; font-size: 10px; height: 22px;"></td>
                        </tr>
                    `;
                            itemCount++;
                        }
                    });

                    // Pad to 10 rows by default
                    if (itemCount < 10) {
                        const pad = 10 - itemCount;
                        for (let i = 0; i < pad; i++) {
                            const displayIndex = itemCount + i + 1;
                            const rowBg = (displayIndex - 1) % 2 === 0 ? '#f8f9fa' : 'white';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                            <td style="padding: 4px; text-align: center; border: 1px solid #ddd; font-size: 10px; color: #adb5bd;">${displayIndex}</td>
                            <td style="padding: 4px; border: 1px solid #ddd; height: 22px; font-size: 10px;"></td>
                            <td style="padding: 4px; text-align: center; border: 1px solid #ddd; font-size: 10px;"></td>
                            <td style="padding: 4px; text-align: center; border: 1px solid #ddd; font-size: 10px;"></td>
                            <td style="padding: 4px; border: 1px solid #ddd; font-size: 10px;"></td>
                        </tr>
                    `;
                        }
                    }

                    const deliveryHTML = `
                    <!-- PHIẾU GIAO H�?NG LANDSCAPE -->
                    <div style="width:100%; height:100%; border:2px solid rgba(29,117,174,0.25); border-radius:8px; padding:12px; box-sizing: border-box; position:relative; font-family:'Be Vietnam Pro', Arial, sans-serif; font-size:11px; line-height:1.35; background:#fff;">
                    
                    <!-- Header: Blue background, compact; logo left with contact under it (phone+email same line), title and code/date on the right -->
                        <div style="display: grid; grid-template-columns: 260px 1fr 260px; gap: 12px; align-items: start; margin-bottom: 12px; padding: 10px; background: #1D75AE; color: white; border-radius: 6px;">
                            <div style="display:flex; flex-direction:column; gap:6px; align-items:flex-start;">
                                <img src="assets/image/Thanh Phát Trắng.png" alt="Thanh Phát" style="height:70px; object-fit:contain; display:block; margin-top:10px;" />
                                <div style="font-size:15px; color:rgba(255,255,255,0.95); line-height:1.2; margin-top:5px;">
                                    <div>ĐT: 0966 767 731 </div>
                                    <div style="white-space: nowrap; overflow: visible;">
                                        114/12 hẻm Quản Cơ Thành, K. Bình Th�>i 2, P. Bình Đức, An Giang
                                </div>
                            </div>

                            </div>
                            <div></div>
                            <div style="text-align:right; color: white;">
                                <h2 style="margin:40px 0 0 -300px; font-size:48px; font-weight:800; font-style:italic; font-family:'Be Vietnam Pro','Be Vietnam Pro Medium','Be Vietnam Pro Bold',Arial,sans-serif; white-space:nowrap; word-break:keep-all; overflow:visible; text-overflow:unset; line-height:1; text-align:right;">
                                    PHIẾU GIAO H�?NG
                                </h2>
                                <div style="margin-top:6px; font-size:12px;">Mã: <strong>${quoteNumber}</strong></div>
                                <div style="font-size:12px;">Ngày: <strong>${new Date().toLocaleDateString('vi-VN')}</strong></div>
                            </div>
                        </div>

                   <!-- Thông tin người nhận hàng - full width, icon SVG -->
<div style="margin-bottom: 16px;">
  <div style="width: 100%; padding: 14px; border: 2px solid #1D75AE; border-radius: 10px; background: #f8f9fa; box-sizing: border-box;">
    <h3 style="color: #1D75AE; margin: 0 0 10px 0; font-size: 16px; font-weight: 700; text-align:center;">
      TH�"NG TIN NGƯ�oI NHẬN H�?NG
    </h3>

    <!-- Lư�>i chia 2 c�Tt -->
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 12px; text-align: left;">
      
      <!-- Họ và tên -->
      <div>
        <p style="margin: 0 0 6px 0; font-size: 13px; color: #1D75AE; font-weight:700; display:flex; align-items:center; gap:6px;">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="#1D75AE" viewBox="0 0 24 24"><path d="M12 12c2.67 0 8 1.34 8 4v4H4v-4c0-2.66 5.33-4 8-4Zm0-2a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"/></svg>
          Họ và tên:
        </p>
        <div style="padding: 8px; background: white; border: 1.8px solid #1D75AE; border-radius: 6px; font-size: 13px; color: #333;">
          ${customerName}
        </div>
      </div>

      <!-- S�' �'i�?n thoại -->
      <div>
        <p style="margin: 0 0 6px 0; font-size: 13px; color: #1D75AE; font-weight:700; display:flex; align-items:center; gap:6px;">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="#1D75AE" viewBox="0 0 24 24"><path d="M6.62 10.79a15.464 15.464 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.05-.24 11.72 11.72 0 0 0 3.68.59 1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1A17.93 17.93 0 0 1 3 6a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1 11.72 11.72 0 0 0 .59 3.68 1 1 0 0 1-.24 1.05Z"/></svg>
          S�' �'i�?n thoại:
        </p>
        <div style="padding: 8px; background: white; border: 1.8px solid #1D75AE; border-radius: 6px; font-size: 13px; color: #333;">
          ${customerPhone}
        </div>
      </div>
    </div>

    <!-- Đ�<a ch�? nhận hàng -->
    <div>
      <p style="margin: 0 0 6px 0; font-size: 13px; color: #1D75AE; font-weight:700; display:flex; align-items:center; gap:6px;">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="#1D75AE" viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5Z"/></svg>
        Đ�<a ch�? nhận hàng:
      </p>
      <div style="padding: 8px; background: white; border: 1.8px solid #1D75AE; border-radius: 6px; font-size: 13px; color: #333;">
        ${customerAddress}
      </div>
    </div>
  </div>
</div>


                 <!-- Phần chính: Danh sách hàng hóa full width -->
<div style="width: 100%; margin-bottom: 15px; box-sizing: border-box;">
    
  <!-- C�Tt trái: Danh sách hàng hóa -->
  <div style="position: relative; width: 100%; box-sizing: border-box;">
    <h3 style="color: #1D75AE; margin: 10px 0 12px 0; font-size: 15px; font-weight: 700; text-align:center;">
  DANH SÁCH H�?NG H�"A
</h3>


    <!-- Table -->
    <div style="width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch;">
      <table style="width:100%; border-collapse: collapse; border: 2px solid #1D75AE; border-radius: 8px; overflow: hidden; box-sizing: border-box;">
        <thead>
          <tr style="background: #1D75AE; color: white; line-height: 1.1;">
            <th style="padding: 5px 7px; font-size: 13px; width: 6%;">STT</th>
            <th style="padding: 5px 7px; font-size: 13px; width: 50%;">Tên hàng hóa</th>
            <th style="padding: 5px 7px; font-size: 13px; width: 10%;">ĐVT</th>
            <th style="padding: 5px 7px; font-size: 13px; width: 12%;">SL</th>
            <th style="padding: 5px 7px; font-size: 13px; width: 22%;">Ghi chú</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHTML}
        </tbody>
      </table>
    </div>
  </div>
</div>


                        
                    <!-- Payment + QR block to mirror báo giá branding -->
                    <div style="margin-top:18px; display:flex; gap:16px; align-items:stretch;">
                        <div style="flex:1; background:#FFFFFF; padding:14px; border-radius:8px; display:flex; gap:12px; align-items:center; border:1.5px solid #1D75AE;">
                            <div style="background:#FFFFFF; padding:8px; border-radius:8px; box-shadow:0 1px 2px rgba(0,0,0,0.06); display:flex; align-items:center; justify-content:center;">
                                <img src="assets/image/Mã QR Techcombank-02.png" alt="QR Techcombank" style="max-width:140px; max-height:180px; width:auto; height:auto; display:block;" crossorigin="anonymous" />
                            </div>
                            <div style="flex:1; font-size:13px; color:#333; line-height:1.4;">
                                <div style="font-weight:700; color:#1D75AE; margin-bottom:6px;">TH�"NG TIN THANH TOÁN</div>
                                <div><strong>Ngân hàng:</strong> TechcomBank</div>
                                <div><strong>S�' TK:</strong> 19038289004015</div>
                                <div><strong>Chủ TK:</strong> Nguy�.n Thanh Hi�fn</div>
                                <div><strong>N�Ti dung:</strong> Thanh toán phiếu giao hàng ${quoteNumber}</div>
                            </div>
                        </div>
                        <div style="flex:0.6; background:#1D75AE; color:#fff; padding:14px; border-radius:8px; display:flex; flex-direction:column; justify-content:center; font-size:12px; gap:6px;">
                            <div style="font-weight:700; font-size:14px; text-align:center;">XÁC NHẬN</div>
                            <div style="height:80px; border-bottom:1px dashed rgba(255,255,255,0.3);"></div>
                            <div style="text-align:center; font-weight:600;">Người Giao Hàng</div>
                        </div>
                    </div>

                    <!-- Footer message -->
                    <div style="width:100%; margin-top:14px;">
                        <hr style="border:none; border-top:2px solid #1D75AE; margin:0 0 8px 0;" />
                        <div style="text-align:center; font-size:13px; color:#1D75AE; font-weight:600;">Cảm ơn quý khách �'ã tin tư�Yng sử dụng d�<ch vụ của chúng tôi!</div>
                    </div>
                    </div>`;

                    // Wrap in A4 landscape page for consistent scaling/export
                    const a4Wrapper = `<div class="preview-inner"><div class="a4-page" style="width:297mm; height:210mm; box-sizing:border-box; background:#fff;">${deliveryHTML}</div></div>`;
                    document.getElementById('deliveryPreviewContent').innerHTML = a4Wrapper;
                    document.getElementById('deliveryPreviewModal').style.display = 'block';
                    document.body.style.overflow = 'hidden';
                    setTimeout(() => scalePreviewContent('deliveryPreviewContent'), 60);
                    setTimeout(() => scalePreviewContent('deliveryPreviewContent'), 400);
                }

                function closeDeliveryPreview() {
                    document.getElementById('deliveryPreviewModal').style.display = 'none';
                    document.body.style.overflow = 'auto';
                }

                // Improved scale preview helper: waits for images, wraps in .preview-scale and centers the scaled page
                async function scalePreviewContent(contentId) {
                    try {
                        const content = document.getElementById(contentId);
                        if (!content) return;
                        const inner = content.querySelector('.preview-inner');
                        if (!inner) return;

                        // helper: wait for images inside element to load or timeout
                        const waitForImages = (el, timeout = 1200) => new Promise(res => {
                            const imgs = Array.from(el.querySelectorAll('img'));
                            if (imgs.length === 0) return res(true);
                            let remaining = imgs.length;
                            const done = () => {
                                remaining--;
                                if (remaining <= 0) res(true);
                            };
                            imgs.forEach(img => {
                                if (img.complete && img.naturalWidth !== 0) return done();
                                img.addEventListener('load', done);
                                img.addEventListener('error', done);
                                // ensure we don't hang forever
                                setTimeout(done, timeout);
                            });
                        });

                        await waitForImages(inner, 1200);

                        // reset any previous transform and ensure natural size
                        inner.style.transform = '';
                        inner.style.margin = '0';
                        inner.style.display = 'block';

                        // ensure there's a wrapper .preview-scale to hold the scaled content and size it
                        let wrapper = inner.parentElement;
                        if (!wrapper || !wrapper.classList || !wrapper.classList.contains('preview-scale')) {
                            wrapper = document.createElement('div');
                            wrapper.className = 'preview-scale';
                            // move inner into wrapper
                            content.replaceChild(wrapper, inner);
                            wrapper.appendChild(inner);
                        }

                        // measure natural inner size using an offscreen clone to avoid interference from current styles
                        const measurer = document.createElement('div');
                        measurer.style.cssText = 'position:absolute; top:-99999px; left:-99999px; visibility:hidden; width:auto; height:auto; overflow:visible;';
                        const clone = inner.cloneNode(true);
                        // remove any transforms on clone
                        clone.style.transform = '';
                        clone.style.margin = '0';
                        clone.style.display = 'block';
                        measurer.appendChild(clone);
                        document.body.appendChild(measurer);
                        // wait for images in clone to load
                        await (new Promise(res => {
                            const imgs = Array.from(clone.querySelectorAll('img'));
                            if (imgs.length === 0) return res(true);
                            let remaining = imgs.length;
                            const done = () => {
                                remaining--;
                                if (remaining <= 0) res(true);
                            };
                            imgs.forEach(img => {
                                if (img.complete && img.naturalWidth !== 0) return done();
                                img.addEventListener('load', done);
                                img.addEventListener('error', done);
                                setTimeout(done, 1200);
                            });
                        }));

                        const innerW = clone.scrollWidth || clone.offsetWidth;
                        const innerH = clone.scrollHeight || clone.offsetHeight;
                        const contW = content.clientWidth - 12; // padding allowance
                        const contH = content.clientHeight - 12;
                        // clean up measurer
                        document.body.removeChild(measurer);
                        if (innerW <= 0 || innerH <= 0 || contW <= 0 || contH <= 0) return;

                        // compute scale.
                        // If the preview contains images, prefer to fit by height (so image fills modal height),
                        // but cap by width to avoid horizontal overflow. Otherwise fit to both dimensions.
                        const hasImage = clone.querySelectorAll('img').length > 0;
                        let scale;
                        if (hasImage) {
                            // scale to fit height first
                            const scaleH = contH / innerH;
                            scale = Math.min(scaleH, 1);
                            // if scaled width still overflows, reduce to width-fit
                            if (innerW * scale > contW) {
                                scale = contW / innerW;
                            }
                        } else {
                            scale = Math.min(contW / innerW, contH / innerH, 1);
                        }

                        // size wrapper to the scaled footprint so flex centering works
                        wrapper.style.width = Math.round(innerW * scale) + 'px';
                        wrapper.style.height = Math.round(innerH * scale) + 'px';
                        wrapper.style.display = 'inline-block';

                        // apply transform on inner
                        inner.style.transformOrigin = 'top left';
                        inner.style.transform = `scale(${scale})`;

                        // ensure content centers the wrapper
                        content.style.display = 'flex';
                        content.style.alignItems = 'center';
                        content.style.justifyContent = 'center';
                        content.style.overflow = 'hidden';

                        return scale;
                    } catch (e) {
                        console.error('scalePreviewContent error', e);
                    }
                }

                // Recompute scale on resize for visible previews
                window.addEventListener('resize', () => {
                    ['previewContent', 'deliveryPreviewContent', 'finalizePreviewContent'].forEach(id => {
                        const modal = document.getElementById(id.replace('Content', 'Modal'));
                        if (modal && modal.style && modal.style.display === 'block') {
                            scalePreviewContent(id);
                        }
                    });
                });

                // Đóng modal khi click bên ngoài
                document.getElementById('previewModal').addEventListener('click', function(e) {
                    if (e.target === this) {
                        closePreview();
                    }
                });

                document.getElementById('deliveryPreviewModal').addEventListener('click', function(e) {
                    if (e.target === this) {
                        closeDeliveryPreview();
                    }
                });

                document.getElementById('finalizePreviewModal').addEventListener('click', function(e) {
                    if (e.target === this) {
                        closeFinalizePreview();
                    }
                });

                // Menu Hamburger Functions
                function toggleMenu() {
                    // Hamburger menu removed; keep this function as a no-op to maintain compatibility
                    return;
                }

                // Menu Functions - Báo cáo & Th�'ng kê

                function showCustomerList() {
                    alert('�Y'� DANH SÁCH KHÁCH H�?NG\n\n�Y"< Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ hi�fn th�<:\n�?� Danh sách tất cả khách hàng\n�?� L�<ch sử báo giá của từng khách\n�?� Thông tin liên h�? chi tiết\n�?� Tìm kiếm và lọc nâng cao\n�?� Phân loại khách hàng (VIP, thường)\n�?� Ghi chú và theo dõi tương tác');
                    toggleMenu();
                }

                function showInventoryStats() {
                    alert('�Y"� THỐNG K�S NHẬP H�?NG\n\n�Y"^ Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ hi�fn th�<:\n�?� T�.ng giá tr�< hàng nhập theo tháng\n�?� Danh sách nhà cung cấp\n�?� Theo dõi t�"n kho\n�?� Cảnh báo hết hàng\n�?� Phân tích chi phí nhập hàng\n�?� Báo cáo xuất nhập t�"n');
                    toggleMenu();
                }

                // Menu Functions - Báo cáo doanh thu
                function showTotalRevenue() {
                    alert('�Y'� T�"NG DOANH THU\n\n�Y"S Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ hi�fn th�<:\n�?� T�.ng doanh thu từ trư�>c �'ến nay\n�?� Doanh thu n�fm hi�?n tại\n�?� So sánh v�>i n�fm trư�>c\n�?� Bi�fu �'�" t�fng trư�Yng\n�?� Phân tích theo sản phẩm\n�?� Mục tiêu và thực hi�?n');
                    toggleMenu();
                }

                function showMonthlyRevenue() {
                    alert('�Y". DOANH THU THEO THÁNG\n\n�Y"^ Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ hi�fn th�<:\n�?� Doanh thu 12 tháng gần nhất\n�?� Bi�fu �'�" c�Tt theo tháng\n�?� Tháng có doanh thu cao nhất\n�?� Xu hư�>ng t�fng/giảm\n�?� So sánh cùng kỳ n�fm trư�>c\n�?� Dự báo tháng tiếp theo');
                    toggleMenu();
                }

                function showCustomRevenue() {
                    const startDate = prompt('�Y". Nhập ngày bắt �'ầu (dd/mm/yyyy):', '01/01/2024');
                    const endDate = prompt('�Y". Nhập ngày kết thúc (dd/mm/yyyy):', new Date().toLocaleDateString('vi-VN'));

                    if (startDate && endDate) {
                        alert(`�Y-"️ DOANH THU T�TY CH�ON\n\n�Y"S Thời gian: ${startDate} - ${endDate}\n\n�Y"^ Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ hi�fn th�<:\n�?� T�.ng doanh thu trong khoảng thời gian\n�?� S�' lượng �'ơn hàng\n�?� Giá tr�< trung bình m�-i �'ơn\n�?� Top khách hàng trong kỳ\n�?� Sản phẩm bán chạy nhất\n�?� Bi�fu �'�" chi tiết theo ngày`);
                    }
                    toggleMenu();
                }

                // Menu Functions - Cài �'ặt thông tin
                function editCompanyInfo() {
                    alert('�Y�� C�?I ĐẶT TH�"NG TIN C�"NG TY\n\n�sT️ Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ có th�f ch�?nh sửa:\n�?� Tên công ty và slogan\n�?� Đ�<a ch�? trụ s�Y chính\n�?� S�' �'i�?n thoại và email\n�?� Website và mạng xã h�Ti\n�?� Logo công ty\n�?� Thông tin giấy phép kinh doanh');

                    // Demo cài �'ặt cơ bản
                    const confirm = window.confirm('Bạn có mu�'n thử cài �'ặt cơ bản không?');
                    if (confirm) {
                        const newName = prompt('Nhập tên công ty m�>i:', 'TECHCOM');
                        const newPhone = prompt('Nhập s�' �'i�?n thoại m�>i:', '0966 767 731');
                        const newEmail = prompt('Nhập email m�>i:', 'thanhhien.po24@gmail.com');

                        if (newName && newPhone && newEmail) {
                            alert('�o. Thông tin công ty �'ã �'ược cập nhật!\n\n�Y"� Lưu ý: Thay �'�.i sẽ áp dụng cho các báo giá m�>i.');
                        }
                    }
                    toggleMenu();
                }

                function editBankInfo() {
                    alert('�Y�� C�?I ĐẶT TH�"NG TIN NG�,N H�?NG\n\n�sT️ Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ có th�f ch�?nh sửa:\n�?� Tên ngân hàng\n�?� S�' tài khoản\n�?� Tên chủ tài khoản\n�?� Chi nhánh\n�?� Mã QR thanh toán\n�?� H�- trợ nhiều tài khoản');

                    // Demo cài �'ặt cơ bản
                    const confirm = window.confirm('Bạn có mu�'n thử cài �'ặt cơ bản không?');
                    if (confirm) {
                        const newBank = prompt('Nhập tên ngân hàng:', 'TechcomBank');
                        const newAccount = prompt('Nhập s�' tài khoản:', '19038289004015');
                        const newAccountName = prompt('Nhập tên chủ tài khoản:', 'Nguy�.n Thanh Hi�fn');

                        if (newBank && newAccount && newAccountName) {
                            alert('�o. Thông tin ngân hàng �'ã �'ược cập nhật!');
                        }
                    }
                    toggleMenu();
                }

                function templateSettings() {
                    alert('�YZ� C�?I ĐẶT MẪU BÁO GIÁ\n\n�sT️ Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ có th�f tùy ch�?nh:\n�?� Màu sắc chủ �'ạo (brand color)\n�?� Font chữ và kích thư�>c\n�?� Layout và b�' cục\n�?� Logo và header design\n�?� Footer và thông tin liên h�?\n�?� Điều khoản và �'iều ki�?n\n�?� Ngôn ngữ hi�fn th�<');
                    toggleMenu();
                }

                // Menu Functions - Tải dữ li�?u
                function downloadStatistics() {
                    alert('�Y"S TẢI THỐNG K�S EXCEL\n\n�Y"� Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ tải về file Excel chứa:\n�?� Th�'ng kê báo giá t�.ng hợp\n�?� Doanh thu theo tháng\n�?� Danh sách khách hàng\n�?� Sản phẩm bán chạy\n�?� Bi�fu �'�" và phân tích\n�?� Báo cáo chi tiết');

                    // Demo tạo file Excel �'ơn giản
                    const confirm = window.confirm('Bạn có mu�'n tải file demo không?');
                    if (confirm) {
                        createDemoExcelFile('Thong_Ke_Tong_Hop');
                    }
                    toggleMenu();
                }

                function downloadCustomerData() {
                    alert('�Y'� TẢI DỮ LI�?U KHÁCH H�?NG\n\n�Y"� Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ tải về file Excel chứa:\n�?� Danh sách tất cả khách hàng\n�?� Thông tin liên h�? chi tiết\n�?� L�<ch sử giao d�<ch\n�?� Phân loại khách hàng\n�?� Ghi chú và theo dõi\n�?� Th�'ng kê mua hàng');

                    const confirm = window.confirm('Bạn có mu�'n tải file demo không?');
                    if (confirm) {
                        createDemoExcelFile('Danh_Sach_Khach_Hang');
                    }
                    toggleMenu();
                }

                function downloadRevenueReport() {
                    const reportType = prompt('�Y"S Chọn loại báo cáo doanh thu:\n\n1. Báo cáo tháng hi�?n tại\n2. Báo cáo quý hi�?n tại\n3. Báo cáo n�fm hi�?n tại\n4. Báo cáo tùy chọn\n\nNhập s�' (1-4):', '1');

                    if (reportType >= 1 && reportType <= 4) {
                        const reportNames = {
                            '1': 'Doanh_Thu_Thang_' + (new Date().getMonth() + 1),
                            '2': 'Doanh_Thu_Quy_' + Math.ceil((new Date().getMonth() + 1) / 3),
                            '3': 'Doanh_Thu_Nam_' + new Date().getFullYear(),
                            '4': 'Doanh_Thu_Tuy_Chon'
                        };

                        alert(`�Y'� TẢI BÁO CÁO DOANH THU\n\n�Y"� Tính n�fng �'ang �'ược phát tri�fn!\n\nSẽ tải về file Excel chứa:\n�?� T�.ng doanh thu trong kỳ\n�?� Chi tiết theo ngày/tháng\n�?� So sánh v�>i kỳ trư�>c\n�?� Bi�fu �'�" xu hư�>ng\n�?� Phân tích sản phẩm\n�?� Dự báo kỳ tiếp theo`);

                        const confirm = window.confirm('Bạn có mu�'n tải file demo không?');
                        if (confirm) {
                            createDemoExcelFile(reportNames[reportType]);
                        }
                    }
                    toggleMenu();
                }

                // Hàm tạo file Excel demo
                function createDemoExcelFile(fileName) {
                    try {
                        // Tạo n�Ti dung CSV �'ơn giản (có th�f m�Y bằng Excel)
                        let csvContent = '';

                        if (fileName.includes('Thong_Ke')) {
                            csvContent = `Báo cáo th�'ng kê t�.ng hợp - ${new Date().toLocaleDateString('vi-VN')}\n\n`;
                            csvContent += `Ch�? s�',Giá tr�<,Ghi chú\n`;
                            csvContent += `T�.ng s�' báo giá,25,Từ �'ầu n�fm\n`;
                            csvContent += `Báo giá thành công,18,Tỷ l�? 72%\n`;
                            csvContent += `T�.ng doanh thu,450000000,VNĐ\n`;
                            csvContent += `Khách hàng m�>i,12,Tháng này\n`;
                            csvContent += `Sản phẩm bán chạy,Ly giấy 12oz,Top 1\n`;
                        } else if (fileName.includes('Khach_Hang')) {
                            csvContent = `Danh sách khách hàng - ${new Date().toLocaleDateString('vi-VN')}\n\n`;
                            csvContent += `STT,Mã KH,Tên khách hàng,S�' �'i�?n thoại,Đ�<a ch�?,Loại KH,T�.ng giao d�<ch\n`;
                            csvContent += `1,KH001,Công ty ABC,0901234567,TP.HCM,VIP,50000000\n`;
                            csvContent += `2,KH002,Quán cafe XYZ,0912345678,Hà N�Ti,Thường,25000000\n`;
                            csvContent += `3,KH003,Nhà hàng DEF,0923456789,Đà Nẵng,VIP,75000000\n`;
                        } else {
                            csvContent = `Báo cáo doanh thu - ${fileName} - ${new Date().toLocaleDateString('vi-VN')}\n\n`;
                            csvContent += `Thời gian,Doanh thu,S�' �'ơn hàng,Ghi chú\n`;
                            csvContent += `Tuần 1,25000000,8,T�fng 15%\n`;
                            csvContent += `Tuần 2,30000000,10,T�fng 20%\n`;
                            csvContent += `Tuần 3,28000000,9,Giảm 7%\n`;
                            csvContent += `Tuần 4,35000000,12,T�fng 25%\n`;
                        }

                        // Tạo và tải file
                        const blob = new Blob([csvContent], {
                            type: 'text/csv;charset=utf-8;'
                        });
                        const link = document.createElement('a');
                        const url = URL.createObjectURL(blob);
                        link.setAttribute('href', url);
                        link.setAttribute('download', fileName + '_' + new Date().toISOString().slice(0, 10) + '.csv');
                        link.style.visibility = 'hidden';
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);

                        showNotification('�Y"S Đã tải file demo thành công! File có th�f m�Y bằng Excel.');
                    } catch (error) {
                        alert('�O Có l�-i khi tạo file. Vui lòng thử lại!');
                        console.error('Excel Export Error:', error);
                    }
                }

                function clearAllData() {
                    if (confirm('! CẢNH BÁO!\n\nBạn có chắc chắn mu�'n xóa tất cả dữ li�?u?\nHành �'�Tng này không th�f hoàn tác!')) {
                        // Clear all form data
                        document.getElementById('customerCode').value = '';
                        document.getElementById('customerName').value = '';
                        document.getElementById('customerPhone').value = '';
                        document.getElementById('customerAddress').value = '';
                        document.getElementById('discount').value = '';
                        document.getElementById('vat').value = '10';

                        // Reset table to 1 row
                        const tbody = document.getElementById('itemsBody');
                        tbody.innerHTML = `
                    <tr>
                        <td>1</td>
                        <td><input type="text" placeholder="Nhập tên hàng hóa" onchange="updateRowTotal(this)"></td>
                        <td><input type="text" placeholder="Cái" onchange="updateRowTotal(this)"></td>
                        <td><input type="number" placeholder="1" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                                        <td><input type="number" placeholder="" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                        <td class="row-total">0</td>
                        <td><button class="remove-btn" onclick="removeRow(this)" disabled>Xóa</button></td>
                    </tr>
                `;
                        rowCount = 1;
                        updateSummary();
                        alert('�o" Đã xóa tất cả dữ li�?u thành công!');
                    }
                    toggleMenu();
                }

                function exportData() {
                    const data = {
                        customerCode: document.getElementById('customerCode').value,
                        customerName: document.getElementById('customerName').value,
                        customerPhone: document.getElementById('customerPhone').value,
                        customerAddress: document.getElementById('customerAddress').value,
                        discount: document.getElementById('discount').value,
                        discountType: document.getElementById('discountType').value,
                        vat: document.getElementById('vat').value,
                        items: []
                    };

                    // Get all items
                    const rows = document.querySelectorAll('#itemsBody tr');
                    rows.forEach(row => {
                        const item = {
                            name: row.cells[1].querySelector('input').value,
                            unit: row.cells[2].querySelector('input').value,
                            quantity: row.cells[3].querySelector('input').value,
                            price: row.cells[4].querySelector('input') ? (row.cells[4].querySelector('input').dataset && row.cells[4].querySelector('input').dataset.raw ? row.cells[4].querySelector('input').dataset.raw : row.cells[4].querySelector('input').value) : ''
                        };
                        if (item.name) data.items.push(item);
                    });

                    const dataStr = JSON.stringify(data, null, 2);
                    const dataBlob = new Blob([dataStr], {
                        type: 'application/json'
                    });
                    const url = URL.createObjectURL(dataBlob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = 'backup_baogi_' + new Date().toISOString().slice(0, 10) + '.json';
                    link.click();

                    alert('�-� Dữ li�?u �'ã �'ược sao lưu thành công!');
                    toggleMenu();
                }

                function importData() {
                    const input = document.createElement('input');
                    input.type = 'file';
                    input.accept = '.json';
                    input.onchange = function(e) {
                        const file = e.target.files[0];
                        if (file) {
                            const reader = new FileReader();
                            reader.onload = function(e) {
                                try {
                                    const data = JSON.parse(e.target.result);

                                    // Restore customer info
                                    document.getElementById('customerCode').value = data.customerCode || '';
                                    document.getElementById('customerName').value = data.customerName || '';
                                    document.getElementById('customerPhone').value = data.customerPhone || '';
                                    document.getElementById('customerAddress').value = data.customerAddress || '';
                                    document.getElementById('discount').value = data.discount || '';
                                    document.getElementById('discountType').value = data.discountType || 'percent';
                                    document.getElementById('vat').value = data.vat || '10';

                                    // Restore items
                                    const tbody = document.getElementById('itemsBody');
                                    tbody.innerHTML = '';

                                    if (data.items && data.items.length > 0) {
                                        data.items.forEach((item, index) => {
                                            const row = document.createElement('tr');
                                            row.innerHTML = `
                                        <td>${index + 1}</td>
                                        <td><input type="text" value="${item.name}" onchange="updateRowTotal(this)"></td>
                                        <td><input type="text" value="${item.unit}" onchange="updateRowTotal(this)"></td>
                                        <td><input type="number" value="${item.quantity}" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                                        <td><input type="number" value="${item.price}" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                                        <td class="row-total">0</td>
                                        <td><button class="remove-btn" onclick="removeRow(this)">Xóa</button></td>
                                    `;
                                            tbody.appendChild(row);
                                        });
                                        rowCount = data.items.length;
                                    } else {
                                        // Add default row if no items
                                        tbody.innerHTML = `
                                    <tr>
                                        <td>1</td>
                                        <td><input type="text" placeholder="Nhập tên hàng hóa" onchange="updateRowTotal(this)"></td>
                                        <td><input type="text" placeholder="Cái" onchange="updateRowTotal(this)"></td>
                                        <td><input type="number" placeholder="1" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                                        <td><input type="number" placeholder="" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                                        <td class="row-total">0</td>
                                        <td><button class="remove-btn" onclick="removeRow(this)" disabled>Xóa</button></td>
                                    </tr>
                                `;
                                        rowCount = 1;
                                    }

                                    updateRemoveButtons();
                                    updateSummary();
                                    alert('�-� Dữ li�?u �'ã �'ược khôi phục thành công!');
                                } catch (error) {
                                    alert('�o. L�-i: File không �'úng �'�<nh dạng!');
                                }
                            };
                            reader.readAsText(file);
                        }
                    };
                    input.click();
                    toggleMenu();
                }

                function showHelp() {
                    alert('? HƯ�sNG DẪN SỬ DỤNG\n\n1. �-� Nhập thông tin khách hàng\n2. �-� Thêm hàng hóa và giá\n3. �-� Điều ch�?nh chiết khấu và VAT\n4. �-? Xem trư�>c báo giá\n5. �-� Xuất PDF\n\n�s� Sử dụng menu hamburger �'�f truy cập thêm tính n�fng!');
                    toggleMenu();
                }

                function showAbout() {
                    alert('�-� TH�"NG TIN PHI�SN BẢN\n\n�-� Ứng dụng: Báo giá TECHCOM\n�-� Phiên bản: 2.0\n�-? Phát tri�fn: Thanh Phát\n�-� H�- trợ: 0966 767 731\n\n+ Tính n�fng m�>i:\n�?� Menu hamburger\n�?� Chiết khấu theo % và VNĐ\n�?� Phiếu giao hàng\n�?� Sao lưu/khôi phục dữ li�?u');
                    toggleMenu();
                }

                // Dropdown Functions
                function toggleDropdown(dropdownId) {
                    const dropdown = document.getElementById(dropdownId);
                    const button = dropdown.previousElementSibling;

                    // Close all other dropdowns
                    document.querySelectorAll('.dropdown-menu').forEach(menu => {
                        if (menu.id !== dropdownId) {
                            menu.classList.remove('active');
                            menu.previousElementSibling.classList.remove('active');
                        }
                    });

                    // Toggle current dropdown
                    dropdown.classList.toggle('active');
                    button.classList.toggle('active');
                }

                function closeDropdown(dropdownId) {
                    const dropdown = document.getElementById(dropdownId);
                    const button = dropdown.previousElementSibling;
                    dropdown.classList.remove('active');
                    button.classList.remove('active');
                }

                // Close dropdowns when clicking outside
                document.addEventListener('click', function(e) {
                    if (!e.target.closest('.dropdown-container')) {
                        document.querySelectorAll('.dropdown-menu').forEach(menu => {
                            menu.classList.remove('active');
                            menu.previousElementSibling.classList.remove('active');
                        });
                    }
                });

                // JPG Export Functions
                async function exportQuoteAsJPG() {
                    try {
                        // 1) M�Y �'úng preview và render CHÍNH PHẦN �'ang xem (.a4-page) �'�f �'ảm bảo 100%
                        previewQuote();
                        const previewRoot = document.getElementById('previewContent');
                        const innerWrap = previewRoot ? previewRoot.querySelector('.preview-inner') : null;
                        const pageEl = previewRoot ? previewRoot.querySelector('.a4-page') : null;
                        if (!pageEl || !innerWrap) {
                            alert('Không tìm thấy khung A4 �'�f xuất.');
                            return;
                        }

                        // 2) Tạm bỏ transform thu nhỏ của preview �'�f chụp khung thật
                        const prevTransform = innerWrap.style.transform;
                        const prevTransformOrigin = innerWrap.style.transformOrigin;
                        innerWrap.style.transform = '';
                        innerWrap.style.transformOrigin = 'top left';

                        // 3. Chờ font
                        if (document.fonts && document.fonts.ready) {
                            try {
                                await document.fonts.ready;
                            } catch (e) {}
                        }

                        // 4) Chờ ảnh của phần preview (không �'�.i thu�Tc tính ảnh �'�f tránh khác bi�?t)
                        const imgs = Array.from(pageEl.querySelectorAll('img'));
                        await Promise.all(imgs.map(img => new Promise(resolve => {
                            if (img.complete && img.naturalWidth) return resolve(true);
                            const done = () => resolve(true);
                            img.addEventListener('load', done, {
                                once: true
                            });
                            img.addEventListener('error', done, {
                                once: true
                            });
                            setTimeout(done, 2500);
                        })));

                        // 5) Tạo bản sao px của .a4-page �'�f render �.n �'�<nh, tránh �'ơn v�< mm và các overlay
                        const rect = pageEl.getBoundingClientRect();
                        const elW = Math.max(1, rect.width);
                        const elH = Math.max(1, rect.height);
                        const captureHost = document.createElement('div');
                        captureHost.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;z-index:-1;background:#ffffff;';
                        const clone = pageEl.cloneNode(true);
                        clone.style.width = elW + 'px';
                        clone.style.height = elH + 'px';
                        clone.style.boxSizing = 'border-box';
                        // ensure white bg
                        if (!clone.style.background || clone.style.background === '') clone.style.background = '#ffffff';
                        captureHost.appendChild(clone);
                        document.body.appendChild(captureHost);

                        // Chờ ảnh trong bản clone (thêm CORS nhẹ nhàng)
                        const cloneImgs = Array.from(clone.querySelectorAll('img'));
                        await Promise.all(cloneImgs.map(img => new Promise(resolve => {
                            try {
                                img.crossOrigin = 'anonymous';
                            } catch (e) {}
                            if (img.complete && img.naturalWidth) return resolve(true);
                            const done = () => resolve(true);
                            img.addEventListener('load', done, {
                                once: true
                            });
                            img.addEventListener('error', done, {
                                once: true
                            });
                            setTimeout(done, 2500);
                        })));

                        // Khôi phục transform cho preview ngay khi �'ã clone xong
                        innerWrap.style.transform = prevTransform;
                        innerWrap.style.transformOrigin = prevTransformOrigin;

                        // 6. Ki�fm tra thư vi�?n
                        if (typeof html2canvas === 'undefined') {
                            alert('�s�️ Thiếu html2canvas. Không th�f xuất JPG.');
                            captureHost.remove();
                            return;
                        }

                        // 7. Render v�>i scale kh�>p A4 �'�f canvas ~ 2480x3508
                        const targetW = 2480,
                            targetH = 3508;
                        const scaleX = targetW / elW;
                        const scaleY = targetH / elH;
                        const renderScale = Math.min(scaleX, scaleY);

                        let canvas;
                        try {
                            canvas = await html2canvas(clone, {
                                backgroundColor: '#ffffff',
                                scale: renderScale,
                                useCORS: true,
                                foreignObjectRendering: false,
                                logging: false
                            });
                        } catch (errRender) {
                            console.error('Render JPG l�-i:', errRender);
                            alert('Không render �'ược JPG. Xem console �'�f biết thêm.');
                            captureHost.remove();
                            return;
                        }

                        // 7. Nếu kích thư�>c canvas l�?ch 1-2 px, map �'úng A4 �'�f file �'�"ng nhất
                        let out = canvas;
                        if (canvas.width !== targetW || canvas.height !== targetH) {
                            const fix = document.createElement('canvas');
                            fix.width = targetW;
                            fix.height = targetH;
                            const ctx = fix.getContext('2d');
                            ctx.fillStyle = '#FFFFFF';
                            ctx.fillRect(0, 0, targetW, targetH);
                            ctx.imageSmoothingQuality = 'high';
                            ctx.drawImage(canvas, 0, 0, targetW, targetH);
                            out = fix;
                        }

                        // 8. Tạo file
                        const link = document.createElement('a');
                        link.download = 'BaoGia_' + (quoteNumber || 'NA') + '.jpg';
                        link.href = out.toDataURL('assets/image/jpeg', 0.95);
                        document.body.appendChild(link);
                        link.dispatchEvent(new MouseEvent('click'));
                        setTimeout(() => link.remove(), 50);
                        // dọn dẹp bản clone và �'óng modal
                        captureHost.remove();
                        closePreview();
                    } catch (e) {
                        console.error('ExportQuoteJPG general error:', e);
                        alert('Xuất JPG thất bại. Thử lại hoặc dùng PDF.');
                    }
                }

                async function exportDeliveryAsJPG() {
                    try {
                        previewDeliveryNote();
                        const deliveryContentEl = document.getElementById('deliveryPreviewContent');
                        const page = deliveryContentEl.querySelector('.a4-page');
                        const html = page ? page.outerHTML : deliveryContentEl.innerHTML;
                        closeDeliveryPreview();

                        const tempContainer = document.createElement('div');
                        tempContainer.style.cssText = 'position:absolute;top:-9999px;left:-9999px;z-index:-1;width:297mm;min-height:210mm;background:#fff;padding:0;';
                        tempContainer.innerHTML = html;
                        document.body.appendChild(tempContainer);

                        if (document.fonts && document.fonts.ready) {
                            try {
                                await document.fonts.ready;
                            } catch (e) {}
                        }

                        const imgs = Array.from(tempContainer.querySelectorAll('img'));
                        await Promise.all(imgs.map(img => new Promise(resolve => {
                            try {
                                img.crossOrigin = 'anonymous';
                            } catch (e) {}
                            if (img.complete && img.naturalWidth) return resolve(true);
                            const done = ok => resolve(ok);
                            img.addEventListener('load', () => done(true));
                            img.addEventListener('error', () => done(false));
                            setTimeout(() => done(img.complete && img.naturalWidth), 3000);
                        }))).then(results => {
                            results.forEach((ok, idx) => {
                                if (!ok) {
                                    const badImg = imgs[idx];
                                    if (badImg) {
                                        const fb = document.createElement('div');
                                        fb.style.cssText = 'width:90px;height:90px;background:#fff;border:1px solid #ddd;border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#333;';
                                        fb.textContent = 'Ảnh l�-i';
                                        badImg.replaceWith(fb);
                                    }
                                }
                            });
                        });

                        if (typeof html2canvas === 'undefined') {
                            alert('�s�️ Thiếu thư vi�?n html2canvas. Không th�f xuất JPG.');
                            tempContainer.remove();
                            return;
                        }

                        let canvas;
                        try {
                            canvas = await html2canvas(tempContainer.querySelector('.a4-page'), {
                                backgroundColor: '#ffffff',
                                scale: 2.5,
                                useCORS: true,
                                foreignObjectRendering: true,
                                logging: false
                            });
                        } catch (err) {
                            console.error('html2canvas delivery l�-i:', err);
                            alert('Render JPG phiếu giao hàng thất bại.');
                            tempContainer.remove();
                            return;
                        }

                        const targetW = 3508,
                            targetH = 2480; // A4 landscape pixel dimensions (297mm x 210mm at ~300 DPI)
                        const scaleFit = Math.min(targetW / canvas.width, targetH / canvas.height);
                        const dw = Math.round(canvas.width * scaleFit);
                        const dh = Math.round(canvas.height * scaleFit);
                        const ox = Math.floor((targetW - dw) / 2);
                        const oy = Math.floor((targetH - dh) / 2);
                        const a4 = document.createElement('canvas');
                        a4.width = targetW;
                        a4.height = targetH;
                        const ctx = a4.getContext('2d');
                        ctx.fillStyle = '#FFFFFF';
                        ctx.fillRect(0, 0, targetW, targetH);
                        ctx.imageSmoothingQuality = 'high';
                        ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, ox, oy, dw, dh);

                        const dataUrl = a4.toDataURL('assets/image/jpeg', 0.92);
                        const link = document.createElement('a');
                        link.download = 'PhieuGiaoHang_' + (quoteNumber || 'NA') + '.jpg';
                        link.href = dataUrl;
                        document.body.appendChild(link);
                        link.dispatchEvent(new MouseEvent('click'));
                        setTimeout(() => link.remove(), 50);
                        tempContainer.remove();
                    } catch (e) {
                        console.error('ExportDeliveryJPG general error:', e);
                        alert('Xuất JPG phiếu giao hàng thất bại. Dùng PDF thay thế.');
                    }
                }

                function exportAllAsJPG() {
                    if (confirm('�YZ� Xuất tất cả file JPG?\n\nSẽ tạo 2 file:\n�?� Báo giá JPG\n�?� Phiếu giao hàng JPG')) {
                        exportQuoteAsJPG();
                        setTimeout(() => {
                            exportDeliveryAsJPG();
                        }, 1000);
                    }
                }

                function generateQuoteHTMLFullWidth() {
                    const customerName = document.getElementById('customerName').value || 'Chưa nhập';
                    const customerPhone = document.getElementById('customerPhone').value || 'Chưa nhập';
                    const customerAddress = document.getElementById('customerAddress').value || 'Chưa nhập';

                    // Calculate totals
                    let subtotal = 0;
                    const rows = document.querySelectorAll('#itemsBody tr');

                    rows.forEach(row => {
                        const quantity = parseFloat(getCellInputValue(row, 3)) || 0;
                        // Price cell value is full VND
                        const priceRaw = parseFloat(getCellInputValue(row, 4)) || 0;
                        const price = priceRaw;
                        subtotal += quantity * price;
                    });

                    const discount = parseFloat(document.getElementById('discount').value) || 0;
                    const discountType = document.getElementById('discountType').value;
                    const vat = parseFloat(document.getElementById('vat').value) || 0;

                    let discountAmount = 0;
                    if (discountType === 'percent') {
                        discountAmount = subtotal * (discount / 100);
                    } else {
                        discountAmount = discount;
                    }

                    const afterDiscount = subtotal - discountAmount;
                    const vatAmount = afterDiscount * (vat / 100);
                    const total = afterDiscount + vatAmount;
                    const totalVal = Number(total) || 0;
                    const deposit = computeDepositFromTotal(totalVal);
                    const remaining = Math.max(0, Math.round(totalVal - deposit));

                    // Generate items HTML (pad to 12 rows if < 12 items)
                    let itemsHTML = '';
                    let itemCount = 0;
                    rows.forEach((row, index) => {
                        const itemName = row.cells[1].querySelector('input').value || '';
                        const unit = row.cells[2].querySelector('input').value || '';
                        const quantity = parseFloat(row.cells[3].querySelector('input').value) || 0;
                        const priceThousands = (getPriceThousandsFromRow(row)) || 0;
                        const price = priceThousands; // already full VND
                        const itemTotal = quantity * price;

                        if (itemName) {
                            const rowBg = index % 2 === 0 ? '#ffffff' : '#f8f9fa';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                            <td style="padding: 8px 10px; text-align: center; border-right: 1px solid #e9ecef; font-size: 13px; font-weight: 500; color: #495057;">${index + 1}</td>
                            <td style="padding: 8px 10px; border-right: 1px solid #e9ecef; font-size: 13px; color: #2c3e50; font-weight: 500;">${itemName}</td>
                            <td style="padding: 8px 10px; text-align: center; border-right: 1px solid #e9ecef; font-size: 13px; color: #495057; font-weight: 500;">${unit}</td>
                            <td style="padding: 8px 10px; text-align: center; border-right: 1px solid #e9ecef; font-size: 13px; color: #495057; font-weight: 600;">${quantity}</td>
                            <td style="padding: 8px 10px; text-align: right; border-right: 1px solid #e9ecef; font-size: 13px; color: #2c3e50; font-weight: 600; font-family: 'Be Vietnam Pro', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">${new Intl.NumberFormat('vi-VN').format(price)}?</td>
                            <td style="padding: 8px 10px; text-align: right; font-size: 13px; color: #1D75AE; font-weight: 700; font-family: 'Be Vietnam Pro', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">${new Intl.NumberFormat('vi-VN').format(itemTotal)}?</td>
                        </tr>
                    `;
                            itemCount++;
                        }
                    });

                    if (itemCount < 10) {
                        const pad = 10 - itemCount;
                        for (let i = 0; i < pad; i++) {
                            const displayIndex = itemCount + i + 1;
                            const rowBg = (displayIndex - 1) % 2 === 0 ? '#ffffff' : '#f8f9fa';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                            <td style="padding: 5px 6px; text-align: center; border-right: 1px solid #e9ecef; font-size: 10px; color: #adb5bd;">${displayIndex}</td>
                            <td style="padding: 5px 6px; border-right: 1px solid #e9ecef; height: 16px; font-size: 10px;"></td>
                            <td style="padding: 5px 6px; text-align: center; border-right: 1px solid #e9ecef; font-size: 10px;"></td>
                            <td style="padding: 5px 6px; text-align: center; border-right: 1px solid #e9ecef; font-size: 10px;"></td>
                            <td style="padding: 5px 6px; text-align: right; border-right: 1px solid #e9ecef; font-size: 10px;"></td>
                            <td style="padding: 5px 6px; text-align: right; font-size: 10px;"></td>
                        </tr>
                    `;
                        }
                    }

                    return `
                <div style="font-family: 'Be Vietnam Pro', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #2c3e50; width:100%; padding:0; box-sizing: border-box;">
                    <div style="width:100%; max-width:920px; padding: 16px; box-sizing: border-box; background:#ffffff; border-radius:6px;">
                        <!-- Header (logo left, contact under logo; title right, extrabold italic) -->
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px; padding:18px 26px; background:#1D75AE; color:white; border-radius:10px;">
                            <div style="display:flex; align-items:center; gap:14px;">
                                <div style="display:flex; flex-direction:column; align-items:flex-start; gap:6px;">
                                    <img src="assets/image/Thanh Phát Trắng.png" alt="Thanh Phát" style="height:64px; object-fit:contain; display:block;" crossorigin="anonymous" />
                                    <div style="font-size:12px; color:rgba(255,255,255,0.95); line-height:1.2;">
                                        <div>0966 767 731</div>
                                        <div>thanhhien.po24@gmail.com</div>
                                        <div>Đ�<a ch�?: S�' 114/12 hẻm Quản Cơ Thành, K. Bình Th�>i 2, P. Bình Đức, An Giang</div>
                                    </div>
                                </div>
                            </div>
                            <div style="text-align:right; min-width:180px;">
                                <h1 style="margin:0; font-size:48px; letter-spacing:2px; font-weight:900; font-style:italic; text-transform:uppercase; margin-right:0px;">BÁO GIÁ</h1>
                                <div style="font-size:13px; margin-top:6px;">S�': ${quoteNumber}</div>
                                <div style="font-size:12px;">${new Date().toLocaleDateString('vi-VN')}</div>
                            </div>
                        </div>

                        <!-- Customer Info (Name / Phone / Code evenly spaced; Address on next line) -->
                        <div style="margin-bottom: 12px; padding: 12px; background: #f8f9fa; border-radius: 8px; border-left: 5px solid #1D75AE;">
                                    <div style="font-size:13px;">
                                        <div style="display:flex; justify-content:space-between; gap:12px; margin-bottom:6px; align-items:center; flex-wrap:wrap;">
                                            <div style="flex:1; min-width:120px;"><span style="font-weight:700;">Tên KH:</span> <span style="font-weight:500;">${customerName}</span></div>
                                            <div style="flex:1; min-width:120px; text-align:center;"><span style="font-weight:700;">ĐT:</span> <span style="font-weight:500;">${customerPhone}</span></div>
                                            <div style="flex:1; min-width:120px; text-align:right;"><span style="font-weight:700;">Mã KH:</span> <span style="font-weight:500;">${customerPhone}</span></div>
                                        </div>
                                        <div><span style="font-weight:700;">Đ�<a ch�?:</span> <span style="font-weight:500;">${customerAddress}</span></div>
                                    </div>
                                </div>

                        <!-- Items Table (full width, spaced rows) -->
                       <!-- Items Table (full width, spaced rows) -->
<div style="margin-bottom: 12px;">
    <table style="width:100%; border-collapse:separate; border-spacing:0; font-size:15px; border-radius:8px; overflow:hidden; font-family: 'Be Vietnam Pro', Arial, sans-serif;">
        <thead>
            <tr style="background:#1D75AE; color:white;">
                <th style="padding:10px 8px; border:1px solid rgba(255,255,255,0.2); width:6%; font-size:14px;">STT</th>
                <th style="padding:10px 8px; border:1px solid rgba(255,255,255,0.2); width:54%; font-size:14px;">Tên hàng hóa</th>
                <th style="padding:10px 8px; border:1px solid rgba(255,255,255,0.2); width:10%; font-size:14px;">ĐVT</th>
                <th style="padding:10px 8px; border:1px solid rgba(255,255,255,0.2); width:8%; font-size:14px;">SL</th>
                <th style="padding:10px 8px; border:1px solid rgba(255,255,255,0.2); width:12%; font-size:14px;">Đơn giá</th>
                <th style="padding:10px 8px; border:1px solid rgba(255,255,255,0.2); width:10%; font-size:14px;">Thành tiền</th>
            </tr>
        </thead>
        <tbody>
            ${itemsHTML}
        </tbody>
    </table>
</div>


                        <!-- Summary: payment info (left) + totals (right) side-by-side (equal height, QR image kept at original ratio) -->
                        <div style="margin-top:20px; display:flex; gap:16px; align-items:flex-start;">

                            <!-- Payment info (left, wider) -->
                            <div style="flex:1.6; background:#FFFFFF; padding:14px; border-radius:8px; display:flex; gap:4px; align-items:stretch;">
                              <div style="display:flex; align-items:center; justify-content:center;">
                                    <div style="background:#FFFFFF; padding:8px; border-radius:8px; box-shadow:0 1px 2px rgba(0,0,0,0.06); display:flex; align-items:center; justify-content:center;margin-left:-35px;">
                                        <img src="https://img.vietqr.io/assets/image/TCB-19038289004015-compact2.png?amount=${window.depositDisabled ? remaining : deposit}&addInfo=${encodeURIComponent((customerName && customerName.trim() !== '' && customerName !== 'Chưa nhập') ? (customerName + ' thanh toán ' + quoteNumber) : ('Thanh toán ' + quoteNumber))}" alt="QR Techcombank" style="max-width:225px; max-height:330px; width:auto; height:auto; display:block;" crossorigin="anonymous" onerror="this.onerror=null;this.src='assets/image/Mã QR Techcombank-02.png';" />
                                    </div>
                                </div>
                                <div style="flex:1; font-size:15px; color:#333; line-height:1.4;">
                                    <div style="font-weight:700; color:#1D75AE; margin-bottom:6px;">TH�"NG TIN CHUY�,N KHOẢN</div>
                                    <div><strong>Ngân hàng:</strong> TechcomBank</div>
                                    <div style="white-space:nowrap;"><strong>S�' tài khoản:</strong> 19038289004015</div>
                                    <div style="white-space:nowrap;"><strong>Chủ tài khoản:</strong> Nguy�.n Thanh Hi�fn</div>
                                    <div><strong>N�Ti dung:</strong> ${(customerName && customerName.trim() !== '' && customerName !== 'Chưa nhập') ? (customerName + ' thanh toán ' + quoteNumber) : ('Thanh toán ' + quoteNumber)}</div>
                                </div>
                                
                            </div>

                            <!-- Totals (right box styled like sample) -->
                            <div style="flex:0.9; background:#1D75AE; color:white; padding: 18px; border-radius:8px; display:flex; flex-direction:column; gap:8px; align-items:flex-start; min-width:200px;">
                                <div style="width:100%; display:flex; justify-content:space-between; font-size:13px;"><span>T�.ng tiền hàng:</span><span>${formatCurrency(subtotal)}</span></div>
                                <div style="width:100%; display:flex; justify-content:space-between; font-size:13px;"><span>Chiết khấu:</span><span>-${formatCurrency(discountAmount)}</span></div>
                                <div style="width:100%; display:flex; justify-content:space-between; font-size:13px;"><span>VAT (${vat}%):</span><span>${formatCurrency(vatAmount)}</span></div>
                                <div style="width:100%; border-top:1px solid rgba(255,255,255,0.25); padding-top:8px; display:flex; justify-content:space-between; font-size:15px; font-weight:800;"><span>T�"NG:</span><span>${formatCurrency(total)}</span></div>
                                <div style="width:100%; display:flex; justify-content:space-between; font-size:13px;"><span>${window.depositDisabled ? 'Cọc' : 'Cọc (40%)'}:</span><span>${formatCurrency(deposit)}</span></div>
                                <div style="width:100%; display:flex; justify-content:space-between; font-size:13px;"><span>${window.depositDisabled ? 'Còn lại' : 'Còn lại (60%)'}:</span><span>${formatCurrency(remaining)}</span></div>
                            </div>
                        </div>

                        <!-- Notes (left) and Signature (right) under corresponding boxes -->
                        <div style="margin-top:12px; display:flex; gap:16px; align-items:flex-start;">
                            <div style="flex:1.6;">
                                <div style="background:transparent; padding:8px; font-size:18px; color:#333;">
                                    <div style="font-weight:700; color:#1D75AE; margin-bottom:6px;">LƯU Ý</div>
                                    <div>- Giá �'ã bao g�"m in ấn và MI�"N PHÍ vận chuy�fn.</div>
                                    <div>- Thời gian giao hàng: 4-7 ngày làm vi�?c.</div>
                                    <div>- Báo giá có hi�?u lực trong 7 ngày.</div>
                                </div>
                            </div>
                            <div style="flex:0.9; display:flex; flex-direction:column; align-items:center;">
                                <div style="width:100%; text-align:center; font-size:13px; color:#333;">
                                    <div style="font-weight:700; color:#1D75AE; margin-bottom:6px;">Người Lập Báo Giá</div>
                                    <div style="height:80px; border-bottom:1px dashed rgba(0,0,0,0.0); margin-bottom:8px;"></div>
                                    <div style="font-weight:700;">Nguy�.n Thanh Hi�fn</div>
                                
                                </div>
                            </div>
                        </div>

   

                    <!-- Bottom divider and centered message -->
                    <div style="width: 100%; margin-top: 18px;">
                        <hr style="border: none; border-top: 2px solid #1D75AE; margin: 0 0 10px 0;" />
                        <div style="text-align:center; font-size:14px; color:#1D75AE; line-height:1.4; font-weight:700;">
                            <div>Nếu có bất kỳ �'iều gì khiến quý khách không hài lòng xin hãy liên h�? �'�f �'ược giải quyết,</div>
                            <div style="font-size:16px; letter-spacing:1px;">Cảm ơn quý khách �'ã sử dụng d�<ch vụ!</div>
                        </div>
                    </div>

                </div>
            `;
                }

                function generateQuoteHTMLLandscape() {
                    const customerName = document.getElementById('customerName').value || 'Chưa nhập';
                    const customerPhone = document.getElementById('customerPhone').value || 'Chưa nhập';
                    const customerAddress = document.getElementById('customerAddress').value || 'Chưa nhập';

                    // Calculate totals
                    let subtotal = 0;
                    const rows = document.querySelectorAll('#itemsBody tr');

                    rows.forEach(row => {
                        const quantity = parseFloat(row.cells[3].querySelector('input').value) || 0;
                        const priceVnd = (getPriceThousandsFromRow(row)) || 0; // returns full VND
                        const price = priceVnd;
                        subtotal += quantity * price;
                    });

                    const discount = parseFloat(document.getElementById('discount').value) || 0;
                    const discountType = document.getElementById('discountType').value;
                    const vat = parseFloat(document.getElementById('vat').value) || 0;

                    let discountAmount = 0;
                    if (discountType === 'percent') {
                        discountAmount = subtotal * (discount / 100);
                    } else {
                        discountAmount = discount;
                    }

                    const afterDiscount = subtotal - discountAmount;
                    const vatAmount = afterDiscount * (vat / 100);
                    const total = afterDiscount + vatAmount;
                    const totalVal = Number(total) || 0;
                    const deposit = computeDepositFromTotal(totalVal);
                    const remaining = Math.max(0, Math.round(totalVal - deposit));

                    // Generate items HTML (pad to 10 rows if < 10 items)
                    let itemsHTML = '';
                    let itemCount = 0;
                    rows.forEach((row, index) => {
                        const itemName = row.cells[1].querySelector('input').value || '';
                        const unit = row.cells[2].querySelector('input').value || '';
                        const quantity = parseFloat(row.cells[3].querySelector('input').value) || 0;
                        const priceVnd = (getPriceThousandsFromRow(row)) || 0; // full VND
                        const price = priceVnd;
                        const itemTotal = quantity * price;

                        if (itemName) {
                            const rowBg = index % 2 === 0 ? '#f8f9fa' : 'white';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                            <td style="padding: 10px 8px; text-align: center; border: 1px solid #ddd; font-size: 13px;">${index + 1}</td>
                            <td style="padding: 10px 8px; border: 1px solid #ddd; font-size: 13px;">${itemName}</td>
                            <td style="padding: 10px 8px; text-align: center; border: 1px solid #ddd; font-size: 13px;">${unit}</td>
                            <td style="padding: 10px 8px; text-align: center; border: 1px solid #ddd; font-size: 13px;">${quantity}</td>
                            <td style="padding: 10px 8px; text-align: right; border: 1px solid #ddd; font-size: 13px; font-family: 'Be Vietnam Pro', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">${new Intl.NumberFormat('vi-VN').format(price)}</td>
                            <td style="padding: 10px 8px; text-align: right; border: 1px solid #ddd; font-size: 13px; font-family: 'Be Vietnam Pro', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">${new Intl.NumberFormat('vi-VN').format(itemTotal)}</td>
                        </tr>
                    `;
                            itemCount++;
                        }
                    });

                    if (itemCount < 10) {
                        const pad = 10 - itemCount;
                        for (let i = 0; i < pad; i++) {
                            const displayIndex = itemCount + i + 1;
                            const rowBg = (displayIndex - 1) % 2 === 0 ? '#f8f9fa' : 'white';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                                <td style="padding: 10px 8px; text-align: center; border: 1px solid #ddd; font-size: 13px;">${displayIndex}</td>
                                <td style="padding: 10px 8px; border: 1px solid #ddd; height: 20px; font-size: 13px;"></td>
                                <td style="padding: 10px 8px; text-align: center; border: 1px solid #ddd; font-size: 13px;"></td>
                                <td style="padding: 10px 8px; text-align: center; border: 1px solid #ddd; font-size: 13px;"></td>
                                <td style="padding: 10px 8px; text-align: right; border: 1px solid #ddd; font-size: 13px;"></td>
                                <td style="padding: 10px 8px; text-align: right; border: 1px solid #ddd; font-size: 13px;"></td>
                            </tr>
                    `;
                        }
                    }

                    return `
                <div style="font-family: 'Be Vietnam Pro', Arial, sans-serif; font-size: 13px; line-height: 1.3; color: #333; height: 100%; display: flex; flex-direction: column;">
                    <!-- Header -->
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 15px; padding: 15px; background: #1D75AE; color: white; border-radius: 8px; min-height: 60px; flex-shrink: 0;">
                        <div style="display: flex; align-items: flex-start; gap: 12px;">
                            <div style="font-size:14px; font-weight:700;">Thanh Phát</div>
                            <div style="font-size: 9px; line-height: 1.2;">
        
                                <p style="margin: 1px 0;">114/12 hẻm Quản Cơ Thành, K. Bình Th�>i 2, P. Bình Đức, An Giang</p>
                                <p style="margin: 1px 0;">Phường Bình Đức, TP Long Xuyên</p>
                                <p style="margin: 1px 0;">ĐT: 0966 767 731</p>
                                <p style="margin: 1px 0;">thanhhien.po24@gmail.com</p>
                            </div>
                        </div>
                        <div style="text-align: center; flex: 1;">
                            <h2 style="margin: 0; font-size: 28px; font-weight: bold;">BÁO GIÁ</h2>
                            <p style="margin: 5px 0 0 0; font-size: 11px;">S�': ${quoteNumber}</p>
                        </div>
                        <div style="text-align: right; font-size: 9px; line-height: 1.2;">
                            <p style="margin: 0; font-weight: bold;">Ngày:</p>
                            <p style="margin: 1px 0;">${new Date().toLocaleDateString('vi-VN')}</p>
                        </div>
                    </div>

                    <!-- Main Content rewritten as single column: Customer Info + Items -->
                    <div style="display:flex; flex-direction:column; gap:12px; flex:1;">
                        <div style="margin-bottom: 15px; padding: 12px; background: #f8f9fa; border-radius: 6px; border-left: 4px solid #1D75AE; flex-shrink: 0;">
                            <h3 style="margin: 0 0 8px 0; color: #1D75AE; font-size: 14px; font-weight: bold;">TH�"NG TIN KHÁCH H�?NG</h3>
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
                                <div>
                                    <p style="margin: 4px 0; font-size: 11px;"><strong>Tên khách hàng:</strong> ${customerName}</p>
                                    <p style="margin: 4px 0; font-size: 11px;"><strong>S�' �'i�?n thoại:</strong> ${customerPhone}</p>
                                </div>
                                <div>
                                    <p style="margin: 4px 0; font-size: 11px;"><strong>Đ�<a ch�?:</strong> ${customerAddress}</p>
                                    <p style="margin: 4px 0; font-size: 11px;"><strong>Ngày báo giá:</strong> ${new Date().toLocaleDateString('vi-VN')}</p>
                                </div>
                            </div>
                        </div>

                        <div style="flex: 1; display: flex; flex-direction: column;">
                            <h3 style="margin: 0 0 8px 0; color: #1D75AE; font-size: 14px; font-weight: bold;">CHI TIẾT H�?NG H�"A</h3>
                            <div style="flex: 1; overflow: hidden;">
                                <table style="width: 100%; border-collapse: collapse; border: 2px solid #1D75AE; border-radius: 6px; overflow: hidden; height: 100%; font-family: 'Be Vietnam Pro', Arial, sans-serif; font-size:13px;">
                                <thead>
                                    <tr style="background: #1D75AE; color: white;">
                                        <th style="padding: 10px 8px; border: 1px solid rgba(255,255,255,0.2); font-size: 13px; font-weight: bold;">STT</th>
                                        <th style="padding: 10px 8px; border: 1px solid rgba(255,255,255,0.2); font-size: 13px; font-weight: bold;">Tên hàng hóa</th>
                                        <th style="padding: 10px 8px; border: 1px solid rgba(255,255,255,0.2); font-size: 13px; font-weight: bold;">ĐVT</th>
                                        <th style="padding: 10px 8px; border: 1px solid rgba(255,255,255,0.2); font-size: 13px; font-weight: bold;">SL</th>
                                        <th style="padding: 10px 8px; border: 1px solid rgba(255,255,255,0.2); font-size: 13px; font-weight: bold;">Đơn giá</th>
                                        <th style="padding: 10px 8px; border: 1px solid rgba(255,255,255,0.2); font-size: 13px; font-weight: bold;">Thành tiền</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${itemsHTML}
                                </tbody>
                                </table>
                            </div>
                        </div>

                        <!-- Summary row: payment info (left) + totals (right) -->
                        <div style="display:flex; gap:12px; align-items:flex-start; margin-top:8px;">
                            <div style="flex:1.4; padding: 12px; background: #f8f9fa; border-radius: 6px;">
                                <h4 style="margin: 0 0 8px 0; color: #1D75AE; font-size: 12px; font-weight: bold;">TH�"NG TIN CHUY�,N KHOẢN</h4>
                                <div style="font-size: 11px; line-height: 1.3;">
                                    <p style="margin: 2px 0;"><strong>Ngân hàng:</strong> TechcomBank</p>
                                    <p style="margin: 2px 0;"><strong>S�' tài khoản:</strong> 19038289004015</p>
                                    <p style="margin: 2px 0;"><strong>Chủ tài khoản:</strong> Nguy�.n Thanh Hi�fn</p>
                                    <p style="margin: 2px 0;"><strong>N�Ti dung:</strong> Thanh toán báo giá ${quoteNumber}</p>
                                </div>
                            </div>

                            <div style="flex:0.9; padding: 12px; background: #1D75AE; color: white; border-radius: 6px; display:flex; flex-direction:column; justify-content:flex-start;">
                                <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:6px;"><span>T�.ng tiền hàng:</span><span>${formatCurrency(subtotal)}</span></div>
                                <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:6px;"><span>Chiết khấu:</span><span>-${formatCurrency(discountAmount)}</span></div>
                                <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:6px;"><span>VAT (${vat}%):</span><span>${formatCurrency(vatAmount)}</span></div>
                                <div style="border-top:1px solid rgba(255,255,255,0.3); padding-top:8px; display:flex; justify-content:space-between; font-size:14px; font-weight:700;"><span>T�"NG THANH TOÁN:</span><span>${formatCurrency(total)}</span></div>
                                <div style="margin-top:8px; display:flex; justify-content:space-between; font-size:12px;"><span>${window.depositDisabled ? 'Tiền cọc' : 'Tiền cọc (40%)'}:</span><span>${formatCurrency(deposit)}</span></div>
                            </div>
                        </div>

                        <div style="text-align:center; margin-top:12px;">
                            <div style="font-size:13px; color:#333;">Người lập báo giá</div>
                            <div style="width:220px; height:60px; border-bottom:2px solid #333; margin:10px auto;"></div>
                            <div style="font-size:12px; color:#333;">(Người báo giá))</div>
                        </div>
                    </div>
                    </div>

                    <!-- Footer -->
                    <div style="margin-top: auto; padding-top: 10px; border-top: 2px solid #1D75AE; text-align: center; flex-shrink: 0;">
                        <!-- Footer thank-you removed as requested -->
                    </div>
                </div>
            `;
                }

                function generateQuoteHTML() {
                    const customerName = document.getElementById('customerName').value || 'Chưa nhập';
                    const customerPhone = document.getElementById('customerPhone').value || 'Chưa nhập';
                    const customerAddress = document.getElementById('customerAddress').value || 'Chưa nhập';

                    // Calculate totals
                    let subtotal = 0;
                    const rows = document.querySelectorAll('#itemsBody tr');

                    rows.forEach(row => {
                        const quantity = parseFloat(row.cells[3].querySelector('input').value) || 0;
                        const priceVnd = (getPriceThousandsFromRow(row)) || 0; // full VND
                        const price = priceVnd;
                        subtotal += quantity * price;
                    });

                    const discount = parseFloat(document.getElementById('discount').value) || 0;
                    const discountType = document.getElementById('discountType').value;
                    const vat = parseFloat(document.getElementById('vat').value) || 0;

                    let discountAmount = 0;
                    if (discountType === 'percent') {
                        discountAmount = subtotal * (discount / 100);
                    } else {
                        discountAmount = discount;
                    }

                    const afterDiscount = subtotal - discountAmount;
                    const vatAmount = afterDiscount * (vat / 100);
                    const total = afterDiscount + vatAmount;
                    const totalVal = Number(total) || 0;
                    const deposit = computeDepositFromTotal(totalVal);
                    const remaining = Math.max(0, Math.round(totalVal - deposit));

                    // Generate items HTML (pad to 8 rows if < 10 items)
                    let itemsHTML = '';
                    let itemCount = 0;
                    rows.forEach((row, index) => {
                        const itemName = row.cells[1].querySelector('input').value || '';
                        const unit = row.cells[2].querySelector('input').value || '';
                        const quantity = parseFloat(row.cells[3].querySelector('input').value) || 0;
                        const priceVnd = (getPriceThousandsFromRow(row)) || 0; // full VND
                        const price = priceVnd;
                        const itemTotal = quantity * price;

                        if (itemName) {
                            const rowBg = index % 2 === 0 ? '#f8f9fa' : 'white';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                            <td style="padding: 10px; text-align: center; border: 1px solid #ddd; font-size: 13px;">${index + 1}</td>
                            <td style="padding: 10px; border: 1px solid #ddd; font-size: 13px;">${itemName}</td>
                            <td style="padding: 10px; text-align: center; border: 1px solid #ddd; font-size: 13px;">${unit}</td>
                            <td style="padding: 10px; text-align: center; border: 1px solid #ddd; font-size: 13px;">${quantity}</td>
                            <td style="padding: 10px; text-align: right; border: 1px solid #ddd; font-size: 13px;">${new Intl.NumberFormat('vi-VN').format(price)}</td>
                            <td style="padding: 10px; text-align: right; border: 1px solid #ddd; font-size: 13px;">${new Intl.NumberFormat('vi-VN').format(itemTotal)}</td>
                        </tr>
                    `;
                            itemCount++;
                        }
                    });

                    if (itemCount < 10) {
                        const pad = 10 - itemCount;
                        for (let i = 0; i < pad; i++) {
                            const displayIndex = itemCount + i + 1;
                            const rowBg = (displayIndex - 1) % 2 === 0 ? '#f8f9fa' : 'white';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                            <td style="padding: 10px; text-align: center; border: 1px solid #ddd; font-size: 13px;">${displayIndex}</td>
                            <td style="padding: 10px; border: 1px solid #ddd; height: 25px; font-size: 13px;"></td>
                            <td style="padding: 10px; text-align: center; border: 1px solid #ddd; font-size: 13px;"></td>
                            <td style="padding: 10px; text-align: center; border: 1px solid #ddd; font-size: 13px;"></td>
                            <td style="padding: 10px; text-align: right; border: 1px solid #ddd; font-size: 13px;"></td>
                            <td style="padding: 10px; text-align: right; border: 1px solid #ddd; font-size: 13px;"></td>
                        </tr>
                    `;
                        }
                    }

                    return `
                <div style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.4; color: #333; height: 100%; display: flex; flex-direction: column;">
                    <!-- Header -->
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; padding: 20px; background: #1D75AE; color: white; border-radius: 8px; min-height: 80px; flex-shrink: 0;">
                        <div style="display: flex; align-items: flex-start; gap: 15px;">
                            <img src="assets/image/Thanh Phát Trắng.png" alt="Thanh Phát" style="height: 40px; object-fit: contain; display: block;" crossorigin="anonymous" />
                            <div style="font-size: 11px; line-height: 1.3;">
                    
                                <p style="margin: 2px 0;">114/12 hẻm Quản Cơ Thành, K. Bình Th�>i 2, P. Bình Đức, An Giang</p>
                                <p style="margin: 2px 0;">Phường Bình Đức, TP Long Xuyên</p>
                                <p style="margin: 2px 0;">ĐT: 0966 767 731</p>
                                <p style="margin: 2px 0;">thanhhien.po24@gmail.com</p>
                            </div>
                        </div>
                        <div style="text-align: center; flex: 1;">
                            <h2 style="margin: 0; font-size: 36px; font-weight: bold;">BÁO GIÁ</h2>
                            <p style="margin: 8px 0 0 0; font-size: 14px;">S�': ${quoteNumber}</p>
                        </div>
                        <div style="text-align: right; font-size: 11px; line-height: 1.3;">
                            <p style="margin: 0; font-weight: bold;">Ngày:</p>
                            <p style="margin: 2px 0;">${new Date().toLocaleDateString('vi-VN')}</p>
                        </div>
                    </div>

                    <!-- Customer Info -->
                    <div style="margin-bottom: 20px; padding: 18px; background: #f8f9fa; border-radius: 8px; border-left: 5px solid #1D75AE; flex-shrink: 0;">
                        <h3 style="margin: 0 0 12px 0; color: #1D75AE; font-size: 18px; font-weight: bold;">TH�"NG TIN KHÁCH H�?NG</h3>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
                            <div>
                                <p style="margin: 6px 0; font-size: 14px;"><strong>Tên khách hàng:</strong> ${customerName}</p>
                                <p style="margin: 6px 0; font-size: 14px;"><strong>S�' �'i�?n thoại:</strong> ${customerPhone}</p>
                            </div>
                            <div>
                                <p style="margin: 6px 0; font-size: 14px;"><strong>Đ�<a ch�?:</strong> ${customerAddress}</p>
                                <p style="margin: 6px 0; font-size: 14px;"><strong>Ngày báo giá:</strong> ${new Date().toLocaleDateString('vi-VN')}</p>
                            </div>
                        </div>
                    </div>

                    <!-- Items Table -->
                    <div style="margin-bottom: 20px; flex: 1; display: flex; flex-direction: column;">
                        <h3 style="margin: 0 0 12px 0; color: #1D75AE; font-size: 18px; font-weight: bold;">CHI TIẾT H�?NG H�"A</h3>
                        <div style="flex: 1; overflow: hidden;">
                            <table style="width: 100%; border-collapse: collapse; border: 2px solid #1D75AE; border-radius: 8px; overflow: hidden; height: 100%;">
                            <thead>
                                <tr style="background: #1D75AE; color: white;">
                                        <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2); font-size: 14px; font-weight: bold;">STT</th>
                                        <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2); font-size: 14px; font-weight: bold;">Tên hàng hóa</th>
                                        <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2); font-size: 14px; font-weight: bold;">ĐVT</th>
                                        <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2); font-size: 14px; font-weight: bold;">SL</th>
                                        <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2); font-size: 14px; font-weight: bold;">Đơn giá</th>
                                        <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2); font-size: 14px; font-weight: bold;">Thành tiền</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${itemsHTML}
                            </tbody>
                        </table>
                        </div>
                    </div>

                    <!-- Summary: payment info (left) + totals (right) side-by-side -->
                    <div style="margin-top: 20px; display:flex; gap:12px; align-items:flex-start;">
                        <div style="flex:1.4; padding: 12px; background: #f8f9fa; border-radius: 8px;">
                            <h4 style="margin: 0 0 8px 0; color: #1D75AE; font-size: 14px; font-weight: bold;">TH�"NG TIN CHUY�,N KHOẢN</h4>
                            <div style="font-size: 12px; line-height: 1.4;">
                                <p style="margin: 4px 0;"><strong>Ngân hàng:</strong> TechcomBank</p>
                                <p style="margin: 4px 0;"><strong>S�' tài khoản:</strong> 19038289004015</p>
                                <p style="margin: 4px 0;"><strong>Chủ tài khoản:</strong> Nguy�.n Thanh Hi�fn</p>
                                <p style="margin: 4px 0;"><strong>N�Ti dung:</strong> Thanh toán báo giá ${quoteNumber}</p>
                            </div>
                        </div>

                        <div style="flex:0.9; padding: 12px; background: #1D75AE; color: white; border-radius: 8px; display:flex; flex-direction:column; justify-content:flex-start;">
                            <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:6px;"><span>T�.ng tiền hàng:</span><span>${formatCurrency(subtotal)}</span></div>
                            <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:6px;"><span>Chiết khấu:</span><span>-${formatCurrency(discountAmount)}</span></div>
                            <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:6px;"><span>VAT (${vat}%):</span><span>${formatCurrency(vatAmount)}</span></div>
                            <div style="border-top:1px solid rgba(255,255,255,0.3); padding-top:8px; display:flex; justify-content:space-between; font-size:15px; font-weight:700;"><span>T�"NG THANH TOÁN:</span><span>${formatCurrency(total)}</span></div>
                            <div style="margin-top:8px; display:flex; justify-content:space-between; font-size:13px;"><span>${window.depositDisabled ? 'Tiền cọc' : 'Tiền cọc (40%)'}:</span><span>${formatCurrency(deposit)}</span></div>
                        </div>
                    </div>

                    <div style="text-align:center; margin-top:12px;">
                        <div style="font-size:13px; color:#333;">Người lập báo giá</div>
                        <div style="width:220px; height:60px; border-bottom:2px solid #333; margin:10px auto;"></div>
                        <div style="font-size:12px; color:#333;">(Ký tên & �'óng dấu)</div>
                    </div>

                    <!-- Footer -->
                    <div style="margin-top: auto; padding-top: 15px; border-top: 2px solid #1D75AE; text-align: center; flex-shrink: 0;">
                        <p style="margin: 5px 0; color: #1D75AE; font-weight: bold; font-size: 14px;">Cảm ơn Quý khách �'ã tin tư�Yng sử dụng d�<ch vụ của Thanh Phát!</p>
                        <p style="margin: 5px 0; font-size: 12px; color: #666;">Liên h�?: 0966 767 731 | thanhhien.po24@gmail.com</p>
                    </div>
                </div>
            `;
                }

                function generateDeliveryHTML() {
                    const customerName = document.getElementById('customerName').value || 'Chưa nhập';
                    const customerPhone = document.getElementById('customerPhone').value || 'Chưa nhập';
                    const customerAddress = document.getElementById('customerAddress').value || 'Chưa nhập';

                    let itemsHTML = '';
                    const rows = document.querySelectorAll('#itemsBody tr');
                    rows.forEach((row, index) => {
                        const itemName = row.cells[1].querySelector('input').value || '';
                        const unit = row.cells[2].querySelector('input').value || '';
                        const quantity = parseFloat(row.cells[3].querySelector('input').value) || 0;

                        if (itemName) {
                            const rowBg = index % 2 === 0 ? '#f8f9fa' : 'white';
                            itemsHTML += `
                        <tr style="background: ${rowBg};">
                            <td style="padding: 8px; text-align: center; border: 1px solid #ddd;">${index + 1}</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">${itemName}</td>
                            <td style="padding: 8px; text-align: center; border: 1px solid #ddd;">${unit}</td>
                            <td style="padding: 8px; text-align: center; border: 1px solid #ddd;">${quantity}</td>
                            <td style="padding: 8px; border: 1px solid #ddd; height: 30px;"></td>
                        </tr>
                    `;
                        }
                    });

                    return `
                <div style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.4; color: #333;">
                    <!-- Header -->
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; padding: 20px; background: #1D75AE; color: white; border-radius: 10px;">
                        <div style="display: flex; align-items: center; gap: 15px;"><div style="font-size:16px; font-weight:700;">Thanh Phát</div></div>
                        <div style="text-align: center;">
                            <h2 style="margin: 0; font-size: 28px; font-weight: bold;">PHIẾU GIAO H�?NG</h2>
                            <p style="margin: 5px 0 0 0; font-size: 12px;">Mã: ${quoteNumber} | ${new Date().toLocaleDateString('vi-VN')}</p>
                        </div>
                    </div>

                    <!-- Customer Info -->
                    <div style="margin-bottom: 20px; padding: 20px; border: 3px solid #1D75AE; border-radius: 12px; background: #f8f9fa;">
                        <h3 style="margin: 0 0 15px 0; color: #1D75AE; text-align: center; font-size: 18px;">�o. TH�"NG TIN NGƯ�oI NHẬN H�?NG</h3>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px;">
                            <div>
                                <p style="margin: 0 0 5px 0; color: #1D75AE; font-weight: bold;">�Y'� Họ và tên:</p>
                                <div style="padding: 10px; background: white; border: 2px solid #1D75AE; border-radius: 6px;">${customerName}</div>
                            </div>
                            <div>
                                <p style="margin: 0 0 5px 0; color: #1D75AE; font-weight: bold;">�Y"� S�' �'i�?n thoại:</p>
                                <div style="padding: 10px; background: white; border: 2px solid #1D75AE; border-radius: 6px;">${customerPhone}</div>
                            </div>
                        </div>
                        <div>
                            <p style="margin: 0 0 5px 0; color: #1D75AE; font-weight: bold;">�Y�� Đ�<a ch�? nhận hàng:</p>
                            <div style="padding: 10px; background: white; border: 2px solid #1D75AE; border-radius: 6px;">${customerAddress}</div>
                        </div>
                    </div>

                    <!-- Items Table -->
                    <div style="margin-bottom: 20px;">
                        <h3 style="margin: 0 0 10px 0; color: #1D75AE;">�Y"< DANH SÁCH H�?NG H�"A</h3>
                        <table style="width: 100%; border-collapse: collapse; border: 2px solid #1D75AE; border-radius: 8px; overflow: hidden;">
                            <thead>
                                <tr style="background: #1D75AE; color: white;">
                                    <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2);">STT</th>
                                    <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2);">Tên hàng hóa</th>
                                    <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2);">ĐVT</th>
                                    <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2);">SL</th>
                                    <th style="padding: 12px; border: 1px solid rgba(255,255,255,0.2);">Ghi chú</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${itemsHTML}
                            </tbody>
                        </table>
                    </div>

                    <!-- Footer -->
                    <div style="text-align: center; border-top: 2px solid #1D75AE; padding-top: 15px;">
                        <p style="margin: 5px 0; color: #1D75AE; font-weight: bold; font-size: 16px;">�Y�? TECHCOM - Cam kết chất lượng và d�<ch vụ t�'t nhất!</p>
                        <p style="margin: 5px 0; font-size: 12px; color: #666;">Cảm ơn Quý khách �'ã tin tư�Yng và sử dụng d�<ch vụ của chúng tôi</p>
                    </div>
                </div>
            `;
                }

                // Image Management
                let uploadedImages = {
                    design: null,
                    mockup: null
                };

                function uploadImage() {
                    // Cập nhật giao di�?n modal theo loại báo giá
                    updatePrintInfoModalForQuoteType();
                    // Tự �'�Tng tải danh sách sản phẩm từ báo giá
                    loadCupsFromQuote();
                    // Reset trạng thái nút khi m�Y modal
                    resetImageUploadButtons();
                    // M�Y modal thông tin in ấn trư�>c
                    document.getElementById('printInfoModal').style.display = 'block';
                    document.body.style.overflow = 'hidden';
                    // Scale inner content to fit modal without scrolling
                    setTimeout(scalePrintInfoModal, 40);
                }

                function updatePrintInfoModalForQuoteType() {
                    const productListLabel = document.getElementById('productListLabel');
                    const addProductBtn = document.getElementById('addProductBtn');
                    const productTypeHeader = document.getElementById('productTypeHeader');
                    const quantityHeader = document.getElementById('quantityHeader');

                    if (currentQuoteType === 'cup') {
                        productListLabel.textContent = 'Danh sách ly in:';
                        addProductBtn.textContent = 'Thêm ly';
                        productTypeHeader.textContent = 'Loại ly';
                        quantityHeader.textContent = 'S�' lượng (Thùng)';
                    } else {
                        productListLabel.textContent = 'Danh sách sản phẩm in:';
                        addProductBtn.textContent = 'Thêm sản phẩm';
                        productTypeHeader.textContent = 'Loại sản phẩm';
                        quantityHeader.textContent = 'S�' lượng';
                    }
                }

                function resetImageUploadButtons() {
                    const designBtn = document.getElementById('designBtn');
                    const mockupBtn = document.getElementById('mockupBtn');

                    if (designBtn) {
                        if (uploadedImages.design) {
                            designBtn.innerHTML = '�o. Đã chọn hình ảnh in';
                            designBtn.style.background = '#28a745';
                        } else {
                            designBtn.innerHTML = 'Chọn hình ảnh in';
                            designBtn.style.background = '#1D75AE';
                        }
                    }

                    if (mockupBtn) {
                        if (uploadedImages.mockup) {
                            mockupBtn.innerHTML = '�o. Đã chọn hình mockup';
                            mockupBtn.style.background = '#28a745';
                        } else {
                            mockupBtn.innerHTML = 'Chọn hình ảnh mockup';
                            mockupBtn.style.background = '#28a745';
                        }
                    }
                }

                function loadCupsFromQuote() {
                    const container = document.getElementById('cupRowsContainer');
                    container.innerHTML = ''; // Xóa danh sách cũ

                    // Lấy tất cả hàng hóa từ báo giá
                    const rows = document.querySelectorAll('#itemsBody tr');
                    let cupIndex = 0;

                    rows.forEach(row => {
                        const itemName = row.cells[1].querySelector('input').value || '';
                        const quantity = parseFloat(row.cells[3].querySelector('input').value) || 0;

                        // Ki�fm tra theo loại báo giá
                        let shouldAdd = false;
                        if (currentQuoteType === 'cup') {
                            // V�>i báo giá ly: ki�fm tra nếu tên hàng hóa có chứa từ "ly"
                            shouldAdd = itemName.toLowerCase().includes('ly') && quantity > 0;
                        } else {
                            // V�>i in ấn khác: lấy tất cả sản phẩm
                            shouldAdd = itemName.trim() !== '' && quantity > 0;
                        }

                        if (shouldAdd) {
                            addCupRowWithData(itemName, quantity);
                            cupIndex++;
                        }
                    });

                    // Nếu không có sản phẩm nào, thêm 1 dòng tr�'ng
                    if (cupIndex === 0) {
                        addCupRow();
                    }
                }

                function addCupRow() {
                    addCupRowWithData('', 0);
                }

                function addCupRowWithData(cupName = '', quantity = 0) {
                    const container = document.getElementById('cupRowsContainer');
                    const rowId = 'cupRow_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);

                    const rowDiv = document.createElement('div');
                    rowDiv.id = rowId;
                    rowDiv.style.cssText = 'padding: 10px; border-bottom: 1px solid #f0f0f0; background: white;';

                    let placeholder = '';
                    let quantityPlaceholder = '';

                    if (currentQuoteType === 'cup') {
                        placeholder = 'Nhập loại ly (VD: Ly giấy 12oz, Ly nhựa PP...)';
                        quantityPlaceholder = 'Thùng';
                    } else {
                        placeholder = 'Nhập sản phẩm (VD: Banner 2x3m, Poster A3...)';
                        quantityPlaceholder = 'S�' lượng';
                    }

                    rowDiv.innerHTML = `
                <div style="display: grid; grid-template-columns: 2fr 1fr 40px; gap: 10px; align-items: center;">
                    <input type="text" placeholder="${placeholder}" value="${cupName}" 
                           style="padding: 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 13px;">
                    <input type="number" placeholder="${quantityPlaceholder}" min="1" value="${quantity || ''}" 
                           style="padding: 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 13px; text-align: center;">
                    <button onclick="removeCupRow('${rowId}')" 
                            style="background: #dc3545; color: white; border: none; padding: 6px; border-radius: 4px; cursor: pointer; font-size: 12px;">
                        Xóa
                    </button>
                </div>
            `;

                    container.appendChild(rowDiv);

                    // Cập nhật trạng thái nút xóa
                    updateCupRemoveButtons();
                }

                function removeCupRow(rowId) {
                    const row = document.getElementById(rowId);
                    if (row) {
                        row.remove();
                        updateCupRemoveButtons();
                    }
                }

                function updateCupRemoveButtons() {
                    const container = document.getElementById('cupRowsContainer');
                    const rows = container.children;

                    // Disable nút xóa nếu ch�? có 1 dòng
                    for (let i = 0; i < rows.length; i++) {
                        const removeBtn = rows[i].querySelector('button');
                        if (removeBtn) {
                            removeBtn.disabled = rows.length <= 1;
                            removeBtn.style.opacity = rows.length <= 1 ? '0.5' : '1';
                            removeBtn.style.cursor = rows.length <= 1 ? 'not-allowed' : 'pointer';
                        }
                    }
                }

                function closePrintInfoModal() {
                    document.getElementById('printInfoModal').style.display = 'none';
                    document.body.style.overflow = 'auto';
                    // reset any transform applied
                    const inner = document.getElementById('printInfoModalInner');
                    if (inner) {
                        inner.style.transform = '';
                    }
                }

                // Scale the modal inner content so it fits inside the modal box without internal scrolling
                function scalePrintInfoModal() {
                    const modalBox = document.getElementById('printInfoModalBox');
                    const content = document.getElementById('printInfoModalContent');
                    const inner = document.getElementById('printInfoModalInner');
                    if (!modalBox || !content || !inner) return;

                    // clear transform to measure natural size
                    inner.style.transform = '';

                    // measure inner natural size (offsetWidth/Height)
                    const naturalW = inner.offsetWidth || inner.scrollWidth;
                    const naturalH = inner.offsetHeight || inner.scrollHeight;

                    // available space inside content (leave room for header and buttons)
                    const availableW = content.clientWidth - 40; // padding allowance
                    const availableH = content.clientHeight - 40; // padding allowance

                    if (naturalW <= 0 || naturalH <= 0) return;

                    // compute scale to fit both dimensions, don't upscale above 1
                    const scaleX = availableW / naturalW;
                    const scaleY = availableH / naturalH;
                    const scale = Math.min(1, Math.min(scaleX, scaleY));

                    // center by applying scale transform (transform-origin is center)
                    inner.style.transform = `scale(${scale})`;
                }

                // Rescale when window resizes while modal is open
                window.addEventListener('resize', function() {
                    if (document.getElementById('printInfoModal') && document.getElementById('printInfoModal').style.display !== 'none') {
                        scalePrintInfoModal();
                    }
                });

                function proceedToImageUpload(imageType) {
                    const printColor = document.getElementById('printColor').value.trim();
                    const colorCount = parseInt(document.getElementById('colorCount').value) || 1;

                    // If printColor is missing, allow the user to continue after confirmation
                    if (!printColor) {
                        const cont = confirm('Bạn chưa nhập màu in. Bạn có mu�'n tiếp tục chọn ảnh trư�>c và nhập thông tin sau không?');
                        if (!cont) return;
                    }

                    // Lấy danh sách ly từ container
                    const container = document.getElementById('cupRowsContainer');
                    const cupRows = container.children;
                    const cupList = [];

                    let hasValidCup = false;
                    for (let i = 0; i < cupRows.length; i++) {
                        const inputs = cupRows[i].querySelectorAll('input');
                        const cupName = inputs[0].value.trim();
                        const quantity = parseInt(inputs[1].value) || 0;

                        if (cupName && quantity > 0) {
                            cupList.push({
                                name: cupName,
                                quantity: quantity
                            });
                            hasValidCup = true;
                        }
                    }


                    if (!hasValidCup) {
                        const cont2 = confirm('Bạn chưa thêm sản phẩm in. Bạn có mu�'n tiếp tục chọn ảnh trư�>c và thêm sản phẩm sau không?');
                        if (!cont2) return;
                    }

                    // Lưu thông tin in ấn và loại ảnh
                    window.printInfo = {
                        color: printColor,
                        colorCount: colorCount,
                        cupList: cupList
                    };
                    window.currentImageType = imageType;

                    // M�Y file picker nhưng KH�"NG �'óng modal
                    document.getElementById('imageUpload').removeAttribute('multiple');
                    document.getElementById('imageUpload').click();
                }



                function handleImageUpload(event) {
                    const file = event.target.files[0];
                    if (!file) return;

                    if (file.type.startsWith('assets/image/')) {
                        const reader = new FileReader();
                        reader.onload = function(e) {
                            const imageType = window.currentImageType || 'design';
                            const imageTypeText = imageType === 'design' ? 'hình ảnh in' : 'hình ảnh mockup';

                            uploadedImages[imageType] = {
                                name: file.name,
                                data: e.target.result,
                                size: file.size,
                                uploadDate: new Date().toLocaleString('vi-VN'),
                                printInfo: window.printInfo || null
                            };

                            showNotification(`�o. Đã thêm ${imageTypeText}: ${file.name}`);

                            // Cập nhật trạng thái nút trong modal
                            updateImageUploadButtons();
                        };
                        reader.readAsDataURL(file);
                    }

                    // Reset file input
                    event.target.value = '';
                }

                // Quote number daily sequence key (kept for numbering, but quote persistence removed)
                const QUOTE_SEQ_KEY = 'tp_quote_seq_v1';

                // generateQuoteNumber(): BG + YY + - + DDMM + NNN where NNN is the next daily sequence (candidate)
                // This function does NOT increment/persist the sequence; it only returns the next formatted candidate.
                function generateQuoteNumber() {
                    try {
                        const now = new Date();
                        const year2 = String(now.getFullYear()).slice(-2); // e.g. 2025 -> '25'
                        const dd = String(now.getDate()).padStart(2, '0');
                        const mm = String(now.getMonth() + 1).padStart(2, '0');
                        const dayKey = `${now.getFullYear()}-${mm}-${dd}`; // ISO-ish day key

                        // read seq object from localStorage
                        let seqObj = null;
                        try {
                            seqObj = JSON.parse(localStorage.getItem(QUOTE_SEQ_KEY) || 'null');
                        } catch (e) {
                            seqObj = null;
                        }
                        let nextSeq = 1;
                        if (seqObj && seqObj.date === dayKey) {
                            nextSeq = (parseInt(seqObj.seq, 10) || 0) + 1;
                        } else {
                            nextSeq = 1;
                        }
                        const seqStr = String(nextSeq).padStart(3, '0');
                        return `BG${year2}-${dd}${mm}${seqStr}`;
                    } catch (e) {
                        // fallback
                        return 'BG' + new Date().getFullYear() + String(Date.now()).slice(-6);
                    }
                }

                // incrementQuoteSeqAndGet(): increments/persists the daily sequence and returns the assigned formatted quote number
                function incrementQuoteSeqAndGet() {
                    try {
                        const now = new Date();
                        const year2 = String(now.getFullYear()).slice(-2);
                        const dd = String(now.getDate()).padStart(2, '0');
                        const mm = String(now.getMonth() + 1).padStart(2, '0');
                        const dayKey = `${now.getFullYear()}-${mm}-${dd}`;

                        let seqObj = null;
                        try {
                            seqObj = JSON.parse(localStorage.getItem(QUOTE_SEQ_KEY) || 'null');
                        } catch (e) {
                            seqObj = null;
                        }
                        if (!seqObj || seqObj.date !== dayKey) {
                            seqObj = {
                                date: dayKey,
                                seq: 1
                            };
                        } else {
                            seqObj.seq = (parseInt(seqObj.seq, 10) || 0) + 1;
                        }
                        try {
                            localStorage.setItem(QUOTE_SEQ_KEY, JSON.stringify(seqObj));
                        } catch (e) {}

                        const seqStr = String(seqObj.seq).padStart(3, '0');
                        return `BG${year2}-${dd}${mm}${seqStr}`;
                    } catch (e) {
                        return 'BG' + new Date().getFullYear() + String(Date.now()).slice(-6);
                    }
                }

                // finalizeQuoteNumber(): assign the next persistent quote number, update global and UI, and disable the finalize button
                function finalizeQuoteNumber() {
                    try {
                        // If we're editing an existing saved quote, save changes to the same ID instead of issuing a new one
                        if (window.editingQuoteId) {
                            const assigned = window.editingQuoteId;
                            const saved = saveCurrentQuote({
                                id: assigned
                            });
                            // refresh candidate for a new quote
                            window.quoteNumber = generateQuoteNumber();
                            const disp = document.getElementById('currentQuoteDisplay');
                            if (disp) disp.textContent = window.quoteNumber;
                            // clear editing state handled by saveCurrentQuote
                            showNotification('�o. Đã lưu thay �'�.i cho báo giá: ' + assigned);
                            return assigned;
                        }

                        // Normal flow: increment sequence and get assigned id
                        const assigned = incrementQuoteSeqAndGet();

                        // Save current quote using the assigned id (this will clear the form and reset quoteNumber)
                        const saved = saveCurrentQuote({
                            id: assigned
                        });

                        // After saving, generate a fresh candidate for the next quote and show it
                        window.quoteNumber = generateQuoteNumber();
                        const disp = document.getElementById('currentQuoteDisplay');
                        if (disp) disp.textContent = window.quoteNumber;

                        // Re-enable finalize button for next quote (user can finalize again when ready)
                        const btn = document.getElementById('finalizeQuoteBtn');
                        if (btn) {
                            btn.disabled = false;
                            btn.style.opacity = '1';
                            btn.textContent = 'Xác nhận �'ã xong báo giá';
                        }

                        showNotification('�o. Đã lưu và cấp mã báo giá: ' + assigned);
                        return assigned;
                    } catch (e) {
                        console.error('Finalize quote number failed', e);
                        alert('Không th�f cấp mã báo giá, xem console �'�f biết chi tiết.');
                    }
                }

                // Save current quote data (extended fields) �?" call when user wants to archive a quote
                function saveCurrentQuote(optionalData) {
                    // Build a lightweight quote summary with customer details
                    // if optionalData.id provided, use it (used by finalize flow)
                    const id = (optionalData && optionalData.id) || window.quoteNumber || ('BG' + Date.now());
                    const customerCode = (document.getElementById('customerCode') && document.getElementById('customerCode').value.trim()) || '';
                    const customerName = (document.getElementById('customerName') && document.getElementById('customerName').value.trim()) || '';
                    const customerPhone = (document.getElementById('customerPhone') && document.getElementById('customerPhone').value.trim()) || '';
                    const customerAddress = (document.getElementById('customerAddress') && document.getElementById('customerAddress').value.trim()) || '';

                    // try to compute total from the summary area if exists
                    let total = 0;
                    try {
                        // Prefer the UI's 'T�"NG THANH TOÁN' element so saved total matches what the user sees
                        const totalEl = document.getElementById('total') || document.getElementById('subtotal') || document.getElementById('summaryTotal') || document.getElementById('quoteTotal');
                        if (totalEl) total = parseFloat((totalEl.textContent || totalEl.value || '0').replace(/[^0-9.-]+/g, '')) || 0;
                    } catch (e) {
                        total = 0;
                    }

                    // By default when saving: totalPayment = total (t�.ng tiền hàng), and balance (còn nợ) = total
                    // Until user confirms deposit, balance remains full amount. If optionalData.balance provided, use that.
                    let balance = 0;
                    try {
                        if (optionalData && optionalData.balance != null) {
                            balance = optionalData.balance;
                        } else {
                            balance = total;
                        }
                    } catch (e) {
                        balance = total;
                    }
                    const createdAt = new Date().toISOString();

                    // collect item rows (if any) to persist the full quote content
                    const items = [];
                    try {
                        const rows = document.querySelectorAll('#itemsBody tr');
                        rows.forEach(row => {
                            try {
                                const nameCell = row.querySelector('.product-name-cell');
                                let nameVal = '';
                                if (nameCell) {
                                    const inp = nameCell.querySelector('input, select');
                                    if (inp) nameVal = inp.value || inp.textContent || '';
                                }
                                const unitCell = row.querySelector('.unit-cell');
                                const unitInp = unitCell ? unitCell.querySelector('input') : null;
                                const unitVal = unitInp ? (unitInp.value || '') : '';
                                const qtyInp = row.querySelector('input[type="number"]');
                                const qty = qtyInp ? parseFloat(qtyInp.value || '0') : 0;
                                const priceInp = row.querySelector('.price-cell input') || row.querySelector('.price-cell');
                                // price stored as thousands in dataset.raw when using our UX
                                // Normalize price from the cell into a full VND value (priceVnd).
                                // For backward compatibility we also store a priceThousands field (rounded thousands).
                                let priceVnd = 0;
                                try {
                                    if (priceInp && priceInp.dataset && priceInp.dataset.raw != null) {
                                        // dataset.raw stores full VND (digits only)
                                        priceVnd = parseFloat(priceInp.dataset.raw) || 0;
                                    } else if (priceInp) {
                                        // fallback: parse displayed value (contains separators) as full VND
                                        priceVnd = parseFloat(String(priceInp.value || priceInp.textContent || '0').replace(/[^0-9.-]/g, '')) || 0;
                                    }
                                } catch (e) {
                                    priceVnd = 0;
                                }
                                const priceThousands = Math.round(priceVnd / 1000);
                                const lineTotal = Math.round(qty * priceVnd);
                                items.push({
                                    name: String(nameVal || ''),
                                    unit: unitVal,
                                    qty,
                                    // keep both for compatibility: price in VND and its thousands representation
                                    price: priceVnd,
                                    priceThousands,
                                    lineTotal
                                });
                            } catch (inner) {}
                        });
                    } catch (e) {}

                    // Capture pricing controls so we can restore exactly as saved
                    const discountValue = (function() {
                        try {
                            return parseFloat(document.getElementById('discount').value || '0') || 0;
                        } catch (e) {
                            return 0;
                        }
                    })();
                    const discountType = (function() {
                        try {
                            return document.getElementById('discountType').value || 'percent';
                        } catch (e) {
                            return 'percent';
                        }
                    })();
                    const vatPercent = (function() {
                        try {
                            return parseFloat(document.getElementById('vat').value || '10') || 0;
                        } catch (e) {
                            return 0;
                        }
                    })();
                    const quoteType = (function() {
                        try {
                            return currentQuoteType || 'cup';
                        } catch (e) {
                            return 'cup';
                        }
                    })();
                    const depositDisabled = (function() {
                        try {
                            return !!document.getElementById('depositToggle').checked;
                        } catch (e) {
                            return false;
                        }
                    })();

                    // deposit amount as currently shown in UI (VND)
                    let depositAmount = 0;
                    try {
                        const depEl = document.getElementById('deposit');
                        if (depEl) depositAmount = parseFloat((depEl.textContent || depEl.value || '0').toString().replace(/[^0-9.-]+/g, '')) || 0;
                    } catch (e) {
                        depositAmount = 0;
                    }

                    const summary = {
                        id,
                        customerCode,
                        customerName,
                        customerPhone,
                        customerAddress,
                        total,
                        items,
                        // pricing controls for full restore
                        discountValue,
                        discountType,
                        vatPercent,
                        quoteType,
                        depositDisabled,
                        depositAmount,
                        // depositConfirmed: whether deposit (40%) has been received. default false
                        depositConfirmed: false,
                        // paid: fully paid (balance = 0)
                        paid: false,
                        // balance stored as convenience but will be recalculated in views
                        balance,
                        createdAt
                    };
                    // If editing an existing quote (editingQuoteId set) or optionalData.id matches an existing saved quote, update instead of inserting duplicate
                    try {
                        loadSavedQuotes();
                        const existingIdx = savedQuotes.findIndex(q => q.id === id);
                        if (existingIdx !== -1) {
                            // merge minimal fields (preserve createdAt from original)
                            summary.createdAt = savedQuotes[existingIdx].createdAt || summary.createdAt;
                            savedQuotes[existingIdx] = summary;
                        } else if (window.editingQuoteId && window.editingQuoteId === id) {
                            // replace by id
                            const idx2 = savedQuotes.findIndex(q => q.id === window.editingQuoteId);
                            if (idx2 !== -1) savedQuotes[idx2] = summary;
                            else savedQuotes.unshift(summary);
                        } else {
                            savedQuotes.unshift(summary);
                        }
                    } catch (e) {
                        // fallback: unshift
                        savedQuotes.unshift(summary);
                    }
                    // Upsert customer record so codes remain unique and recent info is stored
                    try {
                        if (customerCode) upsertCustomer(customerCode, customerName, customerPhone, customerAddress, createdAt);
                    } catch (e) {}
                    // keep recent 200 only
                    if (savedQuotes.length > 200) savedQuotes.length = 200;
                    persistSavedQuotes();

                    // After successful save: clear the form and reset the UI for a fresh quote
                    try {
                        // Clear customer fields
                        const cc = document.getElementById('customerCode');
                        if (cc) {
                            cc.value = '';
                            cc.readOnly = true;
                            cc.placeholder = 'Nhập mã KH cũ hoặc tạo mã m�>i';
                            cc.style.background = '#f8f9fa';
                        }
                        const cn = document.getElementById('customerName');
                        if (cn) cn.value = '';
                        const cp = document.getElementById('customerPhone');
                        if (cp) cp.value = '';
                        const ca = document.getElementById('customerAddress');
                        if (ca) ca.value = '';

                        // Reset items table to one empty row and reset counters
                        const tbody = document.getElementById('itemsBody');
                        if (tbody) {
                            tbody.innerHTML = '';
                            rowCount = 0; // addRow will increment
                            addRow();
                        }

                        // Reset summary fields
                        try {
                            document.getElementById('subtotal').textContent = '0 VNĐ';
                        } catch (e) {}
                        try {
                            document.getElementById('total').textContent = '0 VNĐ';
                        } catch (e) {}
                        try {
                            document.getElementById('deposit').textContent = '0 VNĐ';
                        } catch (e) {}
                        try {
                            document.getElementById('remaining').textContent = '0 VNĐ';
                        } catch (e) {}

                        // reset quoteNumber for a new quote (use daily sequence generator)
                        quoteNumber = generateQuoteNumber();
                        // clear editing state
                        window.editingQuoteId = null;
                        window.editingLockedDeposit = false;
                        window.editingDepositAmount = 0;
                        // reset deposit toggle
                        try {
                            const depT = document.getElementById('depositToggle');
                            if (depT) depT.checked = false;
                            window.depositDisabled = false;
                        } catch (e) {}
                        // reset quote type UI back to currentQuoteType default ('cup' initially)
                        try {
                            const cupBtn = document.getElementById('quoteTypeCup');
                            const otherBtn = document.getElementById('quoteTypeOther');
                            if (cupBtn && otherBtn) {
                                cupBtn.classList.add('active');
                                otherBtn.classList.remove('active');
                            }
                            const addImageBtn = document.getElementById('addImageBtn');
                            const finalizeDropdownBtn = document.getElementById('finalizeDropdownBtn');
                            const finalizeDropdownDivider = document.getElementById('finalizeDropdownDivider');
                            if (addImageBtn) addImageBtn.style.display = 'inline-block';
                            if (finalizeDropdownBtn) finalizeDropdownBtn.style.display = 'block';
                            if (finalizeDropdownDivider) finalizeDropdownDivider.style.display = 'block';
                            currentQuoteType = 'cup';
                        } catch (e) {}
                    } catch (e) {
                        console.error('Error clearing form after save', e);
                    }

                    return summary;
                }

                // Render the list of saved quotes into the modal table body
                function renderQuoteList() {
                    try {
                        loadSavedQuotes();
                        const tbody = document.getElementById('quoteListTableBody');
                        if (!tbody) return;
                        const q = (document.getElementById('quoteListSearch') && document.getElementById('quoteListSearch').value || '').toLowerCase();
                        tbody.innerHTML = '';
                        const rows = (savedQuotes || []).filter(it => {
                            if (!q) return true;
                            const id = (it.id || '').toLowerCase();
                            const code = (it.customerCode || '').toLowerCase();
                            return id.includes(q) || code.includes(q);
                        }).map((it, idx) => {
                            const tr = document.createElement('tr');
                            tr.style.background = idx % 2 === 0 ? 'white' : '#f9fafb';
                            const total = typeof it.total === 'number' ? it.total : (parseFloat(it.total || '0') || 0);
                            tr.innerHTML = `
                                <td style="padding:8px 10px; border-bottom:1px solid #f1f5f9; color:#475569;">${idx + 1}</td>
                                <td style="padding:8px 10px; border-bottom:1px solid #f1f5f9; color:#0f172a; font-weight:600;">${escapeHtml(it.id || '')}</td>
                                <td style="padding:8px 10px; border-bottom:1px solid #f1f5f9; color:#334155;">${escapeHtml(it.customerCode || '')}</td>
                                <td style="padding:8px 10px; border-bottom:1px solid #f1f5f9; color:#0f172a; text-align:right;">${formatCurrency(total)}</td>
                                <td style="padding:8px 10px; border-bottom:1px solid #f1f5f9; text-align:center;">
                                    <button onclick="viewSavedQuote('${(it.id || '').replace(/'/g, "&#39;")}')" style="padding:6px 10px; font-size:12px; background:#1D75AE; color:white; border:none; border-radius:6px; cursor:pointer;">Xem báo giá</button>
                                </td>
                            `;
                            return tr;
                        });
                        rows.forEach(tr => tbody.appendChild(tr));
                    } catch (e) {
                        console.error('renderQuoteList error', e);
                    }
                }

                function showQuoteList() {
                    try {
                        renderQuoteList();
                        const m = document.getElementById('quoteListModal');
                        if (m) m.style.display = 'block';
                        document.body.style.overflow = 'hidden';
                    } catch (e) {}
                }

                function closeQuoteList() {
                    try {
                        const m = document.getElementById('quoteListModal');
                        if (m) m.style.display = 'none';
                        document.body.style.overflow = 'auto';
                    } catch (e) {}
                }

                function viewSavedQuote(id) {
                    try {
                        closeQuoteList();
                        loadQuoteIntoForm(id);
                    } catch (e) {
                        console.error('viewSavedQuote error', e);
                    }
                }

                // Load a saved quote into the form exactly as saved
                function loadQuoteIntoForm(id) {
                    try {
                        loadSavedQuotes();
                        const q = (savedQuotes || []).find(x => x.id === id);
                        if (!q) {
                            alert('Không tìm thấy báo giá: ' + id);
                            return;
                        }

                        // Set editing context so finalize will update this quote
                        window.editingQuoteId = q.id;
                        window.quoteNumber = q.id;
                        const disp = document.getElementById('currentQuoteDisplay');
                        if (disp) disp.textContent = q.id;

                        // Fill customer fields
                        try {
                            document.getElementById('customerCode').value = q.customerCode || '';
                        } catch (e) {}
                        try {
                            document.getElementById('customerName').value = q.customerName || '';
                        } catch (e) {}
                        try {
                            document.getElementById('customerPhone').value = q.customerPhone || '';
                        } catch (e) {}
                        try {
                            document.getElementById('customerAddress').value = q.customerAddress || '';
                        } catch (e) {}

                        // Restore quote type UI without resetting the form
                        try {
                            const qt = q.quoteType || 'cup';
                            currentQuoteType = qt;
                            const cupBtn = document.getElementById('quoteTypeCup');
                            const otherBtn = document.getElementById('quoteTypeOther');
                            if (cupBtn && otherBtn) {
                                if (qt === 'cup') {
                                    cupBtn.classList.add('active');
                                    otherBtn.classList.remove('active');
                                } else {
                                    otherBtn.classList.add('active');
                                    cupBtn.classList.remove('active');
                                }
                            }
                            const addImageBtn = document.getElementById('addImageBtn');
                            const finalizeDropdownBtn = document.getElementById('finalizeDropdownBtn');
                            const finalizeDropdownDivider = document.getElementById('finalizeDropdownDivider');
                            if (qt === 'cup') {
                                if (addImageBtn) addImageBtn.style.display = 'inline-block';
                                if (finalizeDropdownBtn) finalizeDropdownBtn.style.display = 'block';
                                if (finalizeDropdownDivider) finalizeDropdownDivider.style.display = 'block';
                            } else {
                                if (addImageBtn) addImageBtn.style.display = 'none';
                                if (finalizeDropdownBtn) finalizeDropdownBtn.style.display = 'none';
                                if (finalizeDropdownDivider) finalizeDropdownDivider.style.display = 'none';
                            }
                        } catch (e) {}

                        // Restore discount/vat controls
                        try {
                            document.getElementById('discount').value = (typeof q.discountValue === 'number' ? q.discountValue : 0);
                        } catch (e) {}
                        try {
                            document.getElementById('discountType').value = q.discountType || 'percent';
                        } catch (e) {}
                        try {
                            document.getElementById('vat').value = (typeof q.vatPercent === 'number' ? q.vatPercent : 10);
                        } catch (e) {}

                        // Restore deposit toggle + lock deposit exactly as saved
                        try {
                            const depToggle = document.getElementById('depositToggle');
                            const isDisabled = !!q.depositDisabled;
                            if (depToggle) depToggle.checked = isDisabled;
                            window.depositDisabled = isDisabled;
                            if (!isDisabled) {
                                window.editingLockedDeposit = true;
                                window.editingDepositAmount = (typeof q.depositAmount === 'number' ? q.depositAmount : 0);
                            } else {
                                window.editingLockedDeposit = false;
                                window.editingDepositAmount = 0;
                            }
                        } catch (e) {}

                        // Restore items
                        try {
                            const tbody = document.getElementById('itemsBody');
                            tbody.innerHTML = '';
                            rowCount = 0;
                            const items = Array.isArray(q.items) ? q.items : [];
                            items.forEach((it, index) => {
                                const row = document.createElement('tr');
                                rowCount++;
                                row.innerHTML = `
                                    <td>${rowCount}</td>
                                    <td class="product-name-cell"></td>
                                    <td class="unit-cell"></td>
                                    <td><input type="number" placeholder="1" min="0" step="0.01" onchange="updateRowTotal(this)"></td>
                                    <td class="price-cell"></td>
                                    <td class="row-total">0</td>
                                    <td><button class="remove-btn" onclick="removeRow(this)">Xóa</button></td>
                                `;
                                tbody.appendChild(row);
                                // name cell (no dropdown reuse here; just input)
                                const nameCell = row.querySelector('.product-name-cell');
                                const nameInp = document.createElement('input');
                                nameInp.type = 'text';
                                nameInp.value = (it.name || '');
                                nameInp.onchange = function(e) {
                                    updateRowTotal(e.target);
                                };
                                nameCell.appendChild(nameInp);
                                // unit
                                const unitCell = row.querySelector('.unit-cell');
                                const unitInp = document.createElement('input');
                                unitInp.type = 'text';
                                unitInp.value = (it.unit || '');
                                unitInp.onchange = function(e) {
                                    updateRowTotal(e.target);
                                    handleUnitChange(unitInp);
                                };
                                unitCell.appendChild(unitInp);
                                // quantity
                                const qtyInp = row.querySelector('td:nth-child(4) input');
                                if (qtyInp) qtyInp.value = (typeof it.qty === 'number' ? it.qty : (parseFloat(it.quantity || '0') || 0));
                                // price (use full VND value from saved data)
                                const priceCell = row.querySelector('.price-cell');
                                const priceInp = document.createElement('input');
                                priceInp.type = 'text';
                                priceInp.dataset = priceInp.dataset || {};
                                const vnd = (typeof it.price === 'number' ? it.price : (typeof it.priceThousands === 'number' ? (it.priceThousands * 1000) : 0));
                                priceInp.dataset.raw = String(vnd || '');
                                priceCell.appendChild(priceInp);
                                attachPriceBehavior(priceInp);
                                // compute row total now
                                updateRowTotal(priceInp);
                            });
                            updateRemoveButtons();
                        } catch (e) {
                            console.error('Restore items error', e);
                        }

                        // Recompute summary after restoring fields
                        updateSummary();

                        showNotification('�Y"< Đang ch�?nh sửa báo giá: ' + q.id);
                    } catch (e) {
                        console.error('loadQuoteIntoForm error', e);
                        alert('Có l�-i khi tải báo giá.');
                    }
                }





                function previewFinalizeQuote() {
                    const customerName = document.getElementById('customerName').value;
                    const customerPhone = document.getElementById('customerPhone').value;

                    if (!customerName || !customerPhone) {
                        alert('! Vui lòng nhập �'ầy �'ủ thông tin khách hàng trư�>c khi ch�'t file!');
                        return;
                    }

                    // Tạo n�Ti dung xem trư�>c ch�'t file
                    const finalizeHTML = generateFinalizeHTML();
                    document.getElementById('finalizePreviewContent').innerHTML = `<div class="preview-inner">${finalizeHTML}</div>`;
                    document.getElementById('finalizePreviewModal').style.display = 'block';
                    document.body.style.overflow = 'hidden';
                    setTimeout(() => scalePreviewContent('finalizePreviewContent'), 60);
                    setTimeout(() => scalePreviewContent('finalizePreviewContent'), 400);
                }

                function closeFinalizePreview() {
                    document.getElementById('finalizePreviewModal').style.display = 'none';
                    document.body.style.overflow = 'auto';
                }

                function confirmFinalizeQuote() {
                    const customerName = document.getElementById('customerName').value;
                    const customerPhone = document.getElementById('customerPhone').value;

                    // Simulate saving to system
                    try {
                        const assigned = finalizeQuoteNumber();
                        showNotification('�o" Đã ch�'t file và lưu báo giá: ' + (assigned || ''));
                    } catch (e) {
                        showNotification('�o" Đã ch�'t file thành công v�>i khách hàng!');
                    }
                }

                function exportFinalizeToPDF() {
                    try {
                        // Prefer rendering the on-screen preview if available so PDF/JPG match exactly
                        const previewInner = document.querySelector('#finalizePreviewContent .preview-inner');
                        let wrapper = null;

                        if (previewInner) {
                            // Clone the visible preview and render the clone offscreen to avoid affecting UI
                            const clone = previewInner.cloneNode(true);
                            wrapper = document.createElement('div');
                            wrapper.style.cssText = `position:absolute;top:-9999px;left:-9999px;width:900px;background:white;padding:30px;box-sizing:border-box;font-family: Arial, sans-serif;`;
                            wrapper.appendChild(clone);
                            document.body.appendChild(wrapper);
                        } else {
                            // Fallback: generate the HTML directly (existing behavior)
                            wrapper = document.createElement('div');
                            wrapper.style.cssText = `position:absolute;top:-9999px;left:-9999px;width:900px;background:white;padding:30px;box-sizing:border-box;font-family: Arial, sans-serif;`;
                            wrapper.innerHTML = generateFinalizeHTML();
                            document.body.appendChild(wrapper);
                        }

                        if (typeof html2canvas === 'undefined') {
                            alert('�s�️ Tính n�fng xuất PDF cần thư vi�?n html2canvas.');
                            if (wrapper && wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
                            return;
                        }

                        // Remove any CSS transforms that might have been applied to the preview clone
                        try {
                            wrapper.style.transform = '';
                        } catch (e) {}

                        html2canvas(wrapper, {
                            backgroundColor: '#ffffff',
                            scale: 3,
                            useCORS: true,
                            height: wrapper.scrollHeight,
                            width: wrapper.scrollWidth,
                            windowWidth: Math.round(794 * 3),
                            windowHeight: Math.round(1123 * 3)
                        }).then(canvas => {
                            try {
                                const imgData = canvas.toDataURL('assets/image/jpeg', 0.95);
                                const pdf = new jsPDF('p', 'mm', 'a4');
                                const pdfW = pdf.internal.pageSize.getWidth();
                                const pdfH = pdf.internal.pageSize.getHeight();
                                pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);
                                pdf.save('ChotFile_' + quoteNumber + '.pdf');
                            } catch (err) {
                                console.error('Error embedding finalize canvas into PDF', err);
                                alert('L�-i khi tạo PDF ch�'t file. Xem console �'�f biết chi tiết.');
                            } finally {
                                if (wrapper && wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
                            }
                        }).catch(err => {
                            console.error('html2canvas (finalize PDF) failed:', err);
                            alert('L�-i khi chụp n�Ti dung �'�f xuất PDF. Xem console �'�f biết chi tiết.');
                            if (wrapper && wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
                        });
                        return;
                    } catch (error) {
                        alert('Có l�-i khi xuất PDF ch�'t file. Vui lòng thử lại!');
                        console.error('Finalize PDF Export Error:', error);
                    }
                }

                function exportFinalizeAsJPG() {
                    try {
                        // Prefer rendering the on-screen preview if available so JPG matches the preview
                        const previewInner = document.querySelector('#finalizePreviewContent .preview-inner');
                        let wrapper = null;

                        if (previewInner) {
                            const clone = previewInner.cloneNode(true);
                            wrapper = document.createElement('div');
                            wrapper.style.cssText = `position:absolute;top:-9999px;left:-9999px;width:900px;background:white;padding:30px;box-sizing:border-box;font-family: Arial, sans-serif;`;
                            wrapper.appendChild(clone);
                            document.body.appendChild(wrapper);
                        } else {
                            wrapper = document.createElement('div');
                            wrapper.style.cssText = `position:absolute;top:-9999px;left:-9999px;width:900px;background:white;padding:30px;box-sizing:border-box;font-family: Arial, sans-serif;`;
                            wrapper.innerHTML = generateFinalizeHTML();
                            document.body.appendChild(wrapper);
                        }

                        if (typeof html2canvas !== 'undefined') {
                            // ensure no transforms
                            try {
                                wrapper.style.transform = '';
                            } catch (e) {}
                            html2canvas(wrapper, {
                                backgroundColor: '#ffffff',
                                scale: 3,
                                useCORS: true,
                                height: wrapper.scrollHeight,
                                width: wrapper.scrollWidth,
                                windowWidth: Math.round(794 * 3),
                                windowHeight: Math.round(1123 * 3)
                            }).then(canvas => {
                                const link = document.createElement('a');
                                link.download = 'ChotFile_' + quoteNumber + '.jpg';
                                link.href = canvas.toDataURL('assets/image/jpeg', 0.9);
                                link.click();
                                if (wrapper && wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
                                showNotification('�Y"� Đã xuất file JPG ch�'t file thành công!');
                            }).catch(err => {
                                console.error('html2canvas (finalize JPG) failed:', err);
                                if (wrapper && wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
                                alert('L�-i khi chụp n�Ti dung �'�f xuất JPG. Xem console �'�f biết chi tiết.');
                            });
                        } else {
                            // Fallback: create a simple image export (kept for environments without html2canvas)
                            const canvas = document.createElement('canvas');
                            const ctx = canvas.getContext('2d');
                            canvas.width = 800;
                            canvas.height = 1000;

                            // White background
                            ctx.fillStyle = '#ffffff';
                            ctx.fillRect(0, 0, canvas.width, canvas.height);

                            // Header
                            ctx.fillStyle = '#1D75AE';
                            ctx.fillRect(0, 0, canvas.width, 80);

                            // Title
                            ctx.fillStyle = '#ffffff';
                            ctx.font = 'bold 24px Arial';
                            ctx.textAlign = 'center';
                            ctx.fillText('XÁC NHẬN MẪU IN', canvas.width / 2, 50);

                            // Customer info
                            ctx.fillStyle = '#333333';
                            ctx.font = '16px Arial';
                            ctx.textAlign = 'left';
                            ctx.fillText('Khách hàng: ' + (document.getElementById('customerName').value || 'Chưa nhập'), 50, 130);
                            ctx.fillText('SĐT: ' + (document.getElementById('customerPhone').value || 'Chưa nhập'), 50, 160);
                            ctx.fillText('Mã BG: ' + quoteNumber, 50, 190);
                            ctx.fillText('Ngày: ' + new Date().toLocaleDateString('vi-VN'), 50, 220);

                            // Note
                            ctx.fillStyle = '#dc3545';
                            ctx.font = 'bold 18px Arial';
                            ctx.textAlign = 'center';
                            ctx.fillText('VUI L�'NG KI�,M TRA KỸ TRƯ�sC KHI XÁC NHẬN', canvas.width / 2, 300);

                            // Export
                            const link = document.createElement('a');
                            link.download = 'ChotFile_' + quoteNumber + '.jpg';
                            link.href = canvas.toDataURL('assets/image/jpeg', 0.9);
                            link.click();

                            if (wrapper && wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
                            showNotification('�Y"� Đã xuất file JPG ch�'t file thành công!');
                        }
                    } catch (error) {
                        alert('Có l�-i khi xuất JPG ch�'t file. File PDF vẫn �'ược tạo thành công!');
                        console.error('Finalize JPG Export Error:', error);
                    }
                }

                function generateFinalizeHTML() {
                    const customerName = document.getElementById('customerName').value || 'Chưa nhập';
                    const customerPhone = document.getElementById('customerPhone').value || 'Chưa nhập';
                    const customerAddress = document.getElementById('customerAddress').value || 'Chưa nhập';
                    const customerCode = document.getElementById('customerCode').value || 'Chưa có mã';

                    // Layout 2 c�Tt: Thông tin in ấn bên trái, Hình ảnh mockup bên phải
                    let mainContentSection = '';

                    // Lấy thông tin in ấn từ ảnh design hoặc mockup
                    const printInfo = (uploadedImages.design && uploadedImages.design.printInfo) || (uploadedImages.mockup && uploadedImages.mockup.printInfo) || null;

                    // Tạo c�Tt trái - Thông tin in ấn g�Tp chung trong 1 shape vuông
                    let leftColumnHTML = '';
                    if (printInfo) {
                        // Tạo danh sách ly
                        let cupListHTML = '';
                        if (printInfo.cupList && printInfo.cupList.length > 0) {
                            printInfo.cupList.forEach((cup, index) => {
                                cupListHTML += `
                            <div style="padding: 8px; background: white; border: 1px solid #e0e0e0; border-radius: 6px; margin-bottom: 6px; display: flex; justify-content: space-between; align-items: center;">
                                <span style="font-size: 11px; color: #333; flex: 1;">�Y�� ${cup.name}</span>
                                <span style="font-size: 11px; font-weight: bold; color: #1D75AE;">${cup.quantity} thùng</span>
                            </div>
                        `;
                            });
                        }

                        leftColumnHTML = `
                    <div style="padding: 20px; background: white; border: 3px solid #1D75AE; border-radius: 15px; height: 400px; display: flex; flex-direction: column;">
                        <h3 style="color: #1D75AE; margin: 0 0 20px 0; font-size: 16px; text-align: center; border-bottom: 2px solid #1D75AE; padding-bottom: 10px;">TH�"NG TIN IN ẤN</h3>
                        
                        <!-- Màu in -->
                        <div style="margin-bottom: 20px;">
                            <h4 style="margin: 0 0 8px 0; color: #1D75AE; font-size: 13px; font-weight: bold;">�YZ� TH�"NG TIN M�?U IN:</h4>
                            <div style="padding: 10px; background: #f8f9fa; border: 2px solid #1D75AE; border-radius: 8px;">
                                <p style="margin: 0 0 5px 0; font-size: 14px; font-weight: bold; color: #333; text-align: center;">${printInfo.color}</p>
                                <p style="margin: 0; font-size: 12px; color: #666; text-align: center;">${printInfo.colorCount} màu</p>
                            </div>
                        </div>
                        
                        <!-- Danh sách ly -->
                        <div style="flex: 1;">
                            <h4 style="margin: 0 0 10px 0; color: #1D75AE; font-size: 13px; font-weight: bold;">�Y"< DANH SÁCH LY IN:</h4>
                            <div style="max-height: 200px; overflow-y: auto;">
                                ${cupListHTML}
                            </div>
                        </div>
                    </div>
                `;
                    } else {
                        leftColumnHTML = `
                    <div style="padding: 20px; background: #fff5f5; border: 3px dashed #dc3545; border-radius: 15px; text-align: center; height: 400px; display: flex; flex-direction: column; justify-content: center; align-items: center;">
                        <div style="font-size: 48px; margin-bottom: 15px;">�Y"<</div>
                        <h3 style="color: #dc3545; margin: 0 0 10px 0; font-size: 16px;">CHƯA C�" TH�"NG TIN IN ẤN</h3>
                        <p style="margin: 0; font-size: 12px; color: #666; text-align: center;">
                            Vui lòng thêm thông tin in ấn<br>
                            trư�>c khi ch�'t file
                        </p>
                    </div>
                `;
                    }

                    // Tạo c�Tt phải - Ch�? hi�fn th�< hình ảnh mockup
                    let rightColumnHTML = '';
                    if (uploadedImages.mockup) {
                        rightColumnHTML = `
                    <div style="height: 400px; display: flex; flex-direction: column;">
                        <h4 style="color: #28a745; margin: 0 0 15px 0; font-size: 16px; text-align: center; border-bottom: 2px solid #28a745; padding-bottom: 10px;">H�ONH ẢNH MOCKUP</h4>
                        <div style="flex: 1; border: 3px solid #28a745; border-radius: 15px; padding: 15px; background: white; display: flex; flex-direction: column;">
                            <div style="flex: 1; display: flex; align-items: center; justify-content: center; background: #f8f9fa; border-radius: 10px;">
                                <img src="${uploadedImages.mockup.data}" alt="Hình ảnh mockup" style="max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 8px;">
                            </div>
                        </div>
                    </div>
                `;
                    } else {
                        rightColumnHTML = `
                    <div style="padding: 20px; background: #fff5f5; border: 3px dashed #dc3545; border-radius: 15px; text-align: center; height: 400px; display: flex; flex-direction: column; justify-content: center; align-items: center;">
                        <div style="font-size: 64px; margin-bottom: 15px;">�Y"�</div>
                        <h3 style="color: #dc3545; margin: 0 0 10px 0; font-size: 18px;">CHƯA C�" H�ONH ẢNH MOCKUP</h3>
                        <p style="margin: 0; font-size: 13px; color: #666; text-align: center;">
                            Chưa có hình ảnh mockup �'ược thêm vào.<br>
                            Vui lòng thêm hình ảnh mockup �'�f<br>
                            khách hàng có th�f xem trư�>c sản phẩm.
                        </p>
                    </div>
                `;
                    }

                    // Tạo phần hình ảnh in l�>n �Y trên
                    let designImageSection = '';
                    if (uploadedImages.design) {
                        designImageSection = `
                    <!-- Hình ảnh in l�>n �Y trên cùng -->
                    <div style="margin-bottom: 25px;">
                        <div style="border: 4px solid #1D75AE; border-radius: 15px; padding: 20px; background: white; text-align: center;">
                            <div style="background: #f8f9fa; border-radius: 10px; padding: 20px; min-height: 350px; display: flex; align-items: center; justify-content: center;">
                                <img src="${uploadedImages.design.data}" alt="Hình ảnh in" style="max-width: 100%; max-height: 350px; object-fit: contain; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
                            </div>
                        </div>
                    </div>
                `;
                    } else {
                        designImageSection = `
                    <!-- Placeholder cho hình ảnh in -->
                    <div style="margin-bottom: 25px;">
                        <div style="border: 4px dashed #dc3545; border-radius: 15px; padding: 40px; background: #fff5f5; text-align: center; min-height: 350px; display: flex; flex-direction: column; justify-content: center; align-items: center;">
                            <div style="font-size: 80px; margin-bottom: 20px; opacity: 0.5;">�Y-�️</div>
                            <h4 style="color: #dc3545; margin: 0 0 10px 0; font-size: 22px;">CHƯA C�" H�ONH ẢNH IN</h4>
                            <p style="margin: 0; font-size: 16px; color: #666;">
                                Vui lòng thêm hình ảnh in trư�>c khi ch�'t file v�>i khách hàng
                            </p>
                        </div>
                    </div>
                `;
                    }

                    mainContentSection = `
                ${designImageSection}
                
                <!-- Layout 2 c�Tt vuông cân �'�'i: Thông tin in ấn và Hình ảnh mockup -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 25px; margin-bottom: 20px;">
                    <!-- C�Tt trái: Thông tin in ấn (ô vuông) -->
                    ${leftColumnHTML}
                    
                    <!-- C�Tt phải: Hình ảnh mockup (ô vuông) -->
                    ${rightColumnHTML}
                </div>
            `;

                    return `
                <div style="font-family: Arial, sans-serif; font-size: 13px; line-height: 1.4; color: #333;">
                    
                    <!-- Header �'�"ng b�T v�>i các mẫu khác -->
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; padding: 20px; background: #1D75AE; color: white; border-radius: 10px; margin: -15px -15px 20px -15px;">
                        <div style="display: flex; align-items: center; gap: 15px;">
                            <div style="width: 50px; height: 50px; background: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 16px; font-weight: bold; color: #1D75AE;">TC</div>
                            <div>
                                <h1 style="margin: 0; font-size: 18px;">TECHCOM</h1>
                                <p style="margin: 0; font-size: 10px; opacity: 0.8;">Giải pháp công ngh�?</p>
                            </div>
                        </div>
                        <div style="text-align: right; font-size: 9px;">
                            <p style="margin: 1px 0;">114/12 hẻm Quản Cơ Thành, K. Bình Th�>i 2, P. Bình Đức, An Giang</p>
                            <p style="margin: 1px 0;">TP Long Xuyên, An Giang</p>
                            <p style="margin: 1px 0;">ĐT: 0966 767 731 | Email: thanhhien.po24@gmail.com</p>
                        </div>
                    </div>

                    <!-- Dòng chữ xác nhận mẫu in l�>n �Y giữa -->
                    <div style="margin-bottom: 25px; text-align: center;">
                        <h2 style="margin: 0; font-size: 24px; color: #1D75AE; font-weight: bold; text-transform: uppercase; letter-spacing: 1px;">
                            XÁC NHẬN MẪU IN
                        </h2>
                        <p style="margin: 8px 0 0 0; font-size: 14px; color: #666; font-style: italic;">
                            Vui lòng ki�fm tra kỹ thông tin trư�>c khi xác nhận
                        </p>
                    </div>

                    <!-- Thông tin khách hàng -->
                    <div style="margin-bottom: 20px; padding: 15px; background: #f8f9fa; border-radius: 10px; border-left: 4px solid #1D75AE;">
                        <h3 style="color: #1D75AE; margin: 0 0 12px 0; font-size: 14px;">TH�"NG TIN KHÁCH H�?NG</h3>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
                            <div>
                                <p style="margin: 4px 0; font-size: 12px;"><strong>Mã KH:</strong> ${customerCode}</p>
                                <p style="margin: 4px 0; font-size: 12px;"><strong>Tên:</strong> ${customerName}</p>
                                <p style="margin: 4px 0; font-size: 12px;"><strong>SĐT:</strong> ${customerPhone}</p>
                            </div>
                            <div>
                                <p style="margin: 4px 0; font-size: 12px;"><strong>Đ�<a ch�?:</strong> ${customerAddress}</p>
                                <p style="margin: 4px 0; font-size: 12px;"><strong>S�' BG:</strong> ${quoteNumber}</p>
                                <p style="margin: 4px 0; font-size: 12px;"><strong>Ngày:</strong> ${new Date().toLocaleDateString('vi-VN')}</p>
                            </div>
                        </div>
                    </div>

                    ${mainContentSection}

                    <!-- Lưu ý dành cho khách hàng -->
                    <div style="padding: 20px; background: #fff3cd; border: 2px solid #ffc107; border-radius: 12px; margin-bottom: 20px;">
                        <h3 style="color: #856404; margin: 0 0 15px 0; font-size: 16px; text-align: center;">
                            LƯU Ý QUAN TR�ONG D�?NH CHO KHÁCH H�?NG
                        </h3>
                        <div style="background: white; padding: 15px; border-radius: 8px; border-left: 4px solid #ffc107;">
                            <ul style="margin: 0; padding-left: 20px; font-size: 12px; color: #856404; line-height: 1.6;">
                                <li><strong>Vui lòng ki�fm tra kỹ mẫu in và thông tin</strong> trư�>c khi xác nhận ch�'t file</li>
                                <li><strong>Ki�fm tra màu sắc, kích thư�>c, n�Ti dung text</strong> có chính xác không</li>
                                <li><strong>Sau khi in, sản phẩm không th�f sửa �'�.i</strong> �'ược nữa</li>
                                <li><strong>Nếu có sai sót sau khi ch�'t và �'ã tiến hành in</strong>, Thanh Phát xin phép <strong style="color: #dc3545;">KH�"NG CH�SU TRÁCH NHI�?M</strong> về sản phẩm �'ã in</li>
                                <li><strong>Khách hàng vui lòng xác nhận lại lần cu�'i</strong> trư�>c khi ấn "Xác nhận ch�'t file"</li>
                            </ul>
                        </div>
                        <div style="text-align: center; margin-top: 15px; padding: 10px; background: #ffeaa7; border-radius: 6px;">
                            <p style="margin: 0; font-size: 13px; color: #856404; font-weight: bold;">
                                �Y"z Liên h�? ngay: <strong>0966 767 731</strong> nếu cần h�- trợ hoặc có thắc mắc
                            </p>
                        </div>
                    </div>

                    <!-- Footer -->
                    <div style="text-align: center; border-top: 2px solid #1D75AE; padding-top: 15px;">
                        <p style="margin: 5px 0; font-size: 12px; color: #1D75AE; font-weight: bold;">�Y�? TECHCOM - Cam kết chất lượng và d�<ch vụ t�'t nhất!</p>
                        <p style="margin: 5px 0; font-size: 10px; color: #666;">Cảm ơn Quý khách �'ã tin tư�Yng và sử dụng d�<ch vụ của chúng tôi</p>
                    </div>
                </div>
            `;
                }

                function updateImageUploadButtons() {
                    const designBtn = document.getElementById('designBtn');
                    const mockupBtn = document.getElementById('mockupBtn');

                    if (designBtn && uploadedImages.design) {
                        designBtn.innerHTML = '�o. Đã chọn hình ảnh in';
                        designBtn.style.background = '#28a745';
                    }

                    if (mockupBtn && uploadedImages.mockup) {
                        mockupBtn.innerHTML = '�o. Đã chọn hình mockup';
                        mockupBtn.style.background = '#28a745';
                    }
                }

                function showNotification(message) {
                    // Create notification element
                    const notification = document.createElement('div');
                    notification.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                background: #1D75AE;
                color: white;
                padding: 12px 20px;
                border-radius: 8px;
                box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                z-index: 10000;
                font-size: 14px;
                font-weight: 500;
                max-width: 300px;
                animation: slideIn 0.3s ease;
            `;

                    notification.textContent = message;
                    document.body.appendChild(notification);

                    // Auto remove after 3 seconds
                    setTimeout(() => {
                        notification.style.animation = 'slideOut 0.3s ease';
                        setTimeout(() => {
                            if (notification.parentNode) {
                                notification.parentNode.removeChild(notification);
                            }
                        }, 300);
                    }, 3000);
                }

                // Add CSS animations for notifications
                const style = document.createElement('style');
                style.textContent = `
            @keyframes slideIn {
                from { transform: translateX(100%); opacity: 0; }
                to { transform: translateX(0); opacity: 1; }
            }
            @keyframes slideOut {
                from { transform: translateX(0); opacity: 1; }
                to { transform: translateX(100%); opacity: 0; }
            }
        `;
                document.head.appendChild(style);



                // Initialize
                document.getElementById('vat').value = '10';
                updateSummary();

                function updateQuoteDisplay() {
                    const disp = document.getElementById('currentQuoteDisplay');
                    if (disp) disp.textContent = window.quoteNumber || generateQuoteNumber();
                    const btn = document.getElementById('finalizeQuoteBtn');
                    if (btn) {
                        // disable if already finalized (we consider finalized if seq storage matches current displayed number)
                        try {
                            const seqObj = JSON.parse(localStorage.getItem(QUOTE_SEQ_KEY) || 'null');
                            if (seqObj) {
                                const today = new Date();
                                const dd = String(today.getDate()).padStart(2, '0');
                                const mm = String(today.getMonth() + 1).padStart(2, '0');
                                const dayKey = `${today.getFullYear()}-${mm}-${dd}`;
                                if (seqObj.date === dayKey && window.quoteNumber && window.quoteNumber.includes(seqObj.seq.toString().padStart(3, '0'))) {
                                    btn.disabled = true;
                                    btn.style.opacity = '0.6';
                                    btn.textContent = 'Đã xác nhận';
                                }
                            }
                        } catch (e) {}
                    }
                }

                document.addEventListener('DOMContentLoaded', function() {
                    updateQuoteDisplay();
                });

