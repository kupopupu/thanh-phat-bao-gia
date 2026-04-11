/**
 * ui/menu.js
 * --------------------------------------------------
 * Left sidebar menu toggle and all menu action handlers.
 *
 * Depends on:
 *   state.js           (savedQuotes, savedCustomers)
 *   storage/storage.js (persistSavedQuotes, persistSavedCustomers)
 *   ui/notification.js (showNotification)
 * --------------------------------------------------
 */

/* ------------------------------------------------------------------ */
/*  Sidebar visibility                                                  */
/* ------------------------------------------------------------------ */

function toggleMenu() {
    const menu = document.getElementById('menuInline');
    if (!menu) return;
    const isVisible = menu.style.display !== 'none' && menu.style.display !== '';
    menu.style.display = isVisible ? 'none' : 'block';
}

/* ------------------------------------------------------------------ */
/*  Placeholder report modals (alert stubs)                            */
/* ------------------------------------------------------------------ */

function showCustomerList() {
    const count = Object.keys(savedCustomers).length;
    alert(`Danh sách khách hàng:\n${count} khách hàng đã lưu.`);
}

function showInventoryStats() {
    alert('Tính năng thống kê tồn kho đang phát triển.');
}

function showTotalRevenue() {
    const total = savedQuotes.reduce((sum, q) => {
        const t = parseFloat(q.total) || 0;
        return sum + t;
    }, 0);
    alert(`Tổng doanh thu (từ ${savedQuotes.length} báo giá đã lưu):\n${new Intl.NumberFormat('vi-VN').format(total)} đ`);
}

function showMonthlyRevenue() {
    alert('Tính năng thống kê doanh thu theo tháng đang phát triển.');
}

function showCustomRevenue() {
    alert('Tính năng thống kê doanh thu tùy chọn đang phát triển.');
}

function editCompanyInfo() {
    alert('Tính năng chỉnh sửa thông tin công ty đang phát triển.');
}

function editBankInfo() {
    alert('Tính năng chỉnh sửa thông tin ngân hàng đang phát triển.');
}

function templateSettings() {
    alert('Tính năng cài đặt mẫu in đang phát triển.');
}

function showHelp() {
    alert(
        'HƯỚNG DẪN SỬ DỤNG\n\n' +
        '1. Nhập thông tin khách hàng\n' +
        '2. Chọn loại báo giá (In Ly / In Khác)\n' +
        '3. Thêm sản phẩm và số lượng\n' +
        '4. Kiểm tra tổng tiền và đặt cọc\n' +
        '5. Xem preview rồi xuất PDF / JPG\n' +
        '6. Lưu báo giá để tra cứu sau\n'
    );
}

function showAbout() {
    alert(
        'THANH PHÁT – BÁO GIÁ\n\n' +
        'Phần mềm quản lý báo giá in ấn\n' +
        'Phiên bản: 2.0\n' +
        'Liên hệ: 0966 767 731\n' +
        'Email: thanhhien.po24@gmail.com'
    );
}

/* ------------------------------------------------------------------ */
/*  Download statistics / data                                         */
/* ------------------------------------------------------------------ */

function downloadStatistics() {
    const data = savedQuotes.map(q => ({
        'Số BG': q.quoteNumber || '',
        'Khách hàng': q.customerName || '',
        'SĐT': q.customerPhone || '',
        'Tổng tiền': q.total || 0,
        'Ngày': q.date || '',
    }));
    _downloadCsvOrAlert(data, 'thongke_baogia.csv', 'Thống kê báo giá');
}

function downloadCustomerData() {
    const data = Object.values(savedCustomers).map(c => ({
        'Mã KH': c.code || '',
        'Tên': c.name || '',
        'SĐT': c.phone || '',
        'Địa chỉ': c.address || '',
    }));
    _downloadCsvOrAlert(data, 'danh_sach_khach_hang.csv', 'Danh sách khách hàng');
}

function downloadRevenueReport() {
    downloadStatistics();
}

function _downloadCsvOrAlert(rows, filename, label) {
    if (!rows.length) {
        alert(`Chưa có dữ liệu ${label}.`);
        return;
    }
    const headers = Object.keys(rows[0]);
    const lines   = [
        headers.join(','),
        ...rows.map(r => headers.map(h => `"${String(r[h]).replace(/"/g, '""')}"`).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showNotification(`Đã tải file ${filename}!`);
}

/* ------------------------------------------------------------------ */
/*  Demo Excel template                                                 */
/* ------------------------------------------------------------------ */

function createDemoExcelFile(fileName) {
    // Build a minimal XLSX template via a downloadable CSV for simplicity
    const demoRows = [
        ['TÊN', 'ĐVT', 'GIÁ (nghìn đồng)'],
        ['Ly in 8oz', 'Cái', '8'],
        ['Ly in 12oz', 'Cái', '10'],
        ['Ly in 16oz', 'Cái', '12'],
        ['Túi giấy A4', 'Cái', '5'],
        ['Hộp carton', 'Cái', '15'],
    ];
    const lines   = demoRows.map(r => r.map(c => `"${c}"`).join(','));
    const blob    = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url     = URL.createObjectURL(blob);
    const a       = document.createElement('a');
    a.href        = url;
    a.download    = fileName || 'mau_san_pham.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showNotification('Đã tải file mẫu!');
}

/* ------------------------------------------------------------------ */
/*  Data management                                                     */
/* ------------------------------------------------------------------ */

function clearAllData() {
    if (!confirm('Xóa toàn bộ dữ liệu đã lưu? Hành động này không thể hoàn tác!')) return;
    localStorage.clear();
    savedQuotes.length    = 0;
    Object.keys(savedCustomers).forEach(k => delete savedCustomers[k]);
    showNotification('Đã xóa toàn bộ dữ liệu!');
}

function exportData() {
    const payload = {
        quotes:    savedQuotes,
        customers: savedCustomers,
        exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `tp_backup_${new Date().toLocaleDateString('vi-VN').replace(/\//g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showNotification('Đã xuất file sao lưu!');
}

function importData() {
    const input    = document.createElement('input');
    input.type     = 'file';
    input.accept   = '.json';
    input.onchange = e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = ev => {
            try {
                const data = JSON.parse(ev.target.result);
                if (data.quotes) {
                    savedQuotes.length = 0;
                    data.quotes.forEach(q => savedQuotes.push(q));
                    persistSavedQuotes();
                }
                if (data.customers) {
                    Object.keys(savedCustomers).forEach(k => delete savedCustomers[k]);
                    Object.assign(savedCustomers, data.customers);
                    persistSavedCustomers();
                }
                showNotification('Đã nhập dữ liệu thành công!');
            } catch (_) {
                showNotification('Lỗi: file không hợp lệ!');
            }
        };
        reader.readAsText(file, 'utf-8');
    };
    input.click();
}
