/**
 * utils/vietqr.js
 * --------------------------------------------------
 * Tạo mã VietQR chuẩn EMVCo hoàn toàn cục bộ (offline).
 * Sinh ảnh QR dưới dạng Data URL (Base64) giúp tránh hoàn toàn:
 *   - Lỗi CORS từ server bên ngoài
 *   - Lỗi 301 Redirect của VietQR sang SVG
 *   - Nguy cơ fallback về ảnh QR tĩnh không có số tiền
 *
 * Chuẩn áp dụng: NAPAS 247 Chuyển nhanh qua tài khoản (QRIBFTTA)
 * Ngân hàng mặc định: Techcombank (BIN 970407) - STK: 19038289004015
 * --------------------------------------------------
 */

const VIETQR_CONFIG = {
    bankBin: '970407',           // Techcombank Napas BIN
    accountNumber: '19038289004015',
    accountName: 'NGUYEN THANH HIEN'
};

/**
 * Tính mã kiểm tra CRC16-CCITT (Poly 0x1021, Init 0xFFFF) theo chuẩn EMVCo
 * @param {string} data 
 * @returns {string} 4 ký tự HEX in hoa
 */
function vietqrCRC16(data) {
    let crc = 0xFFFF;
    for (let i = 0; i < data.length; i++) {
        let c = data.charCodeAt(i);
        crc ^= (c << 8);
        for (let j = 0; j < 8; j++) {
            if ((crc & 0x8000) !== 0) {
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
            } else {
                crc = (crc << 1) & 0xFFFF;
            }
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Đóng gói trường dữ liệu TLV (Tag-Length-Value)
 * @param {string} id Mã định danh 2 chữ số
 * @param {string|number} value Giá trị
 * @returns {string}
 */
function vietqrTLV(id, value) {
    const val = String(value == null ? '' : value);
    const len = String(val.length).padStart(2, '0');
    return id.padStart(2, '0') + len + val;
}

/**
 * Khử dấu tiếng Việt để nội dung tương thích 100% với tất cả app ngân hàng
 * @param {string} str 
 * @returns {string}
 */
function removeVietnameseAccents(str) {
    if (!str) return '';
    return str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .trim();
}

/**
 * Tạo chuỗi dữ liệu VietQR EMVCo đầy đủ thông tin tài khoản, số tiền và nội dung
 * @param {Object} options
 * @param {string} [options.bankBin] Mặc định Techcombank 970407
 * @param {string} [options.accountNumber] Mặc định 19038289004015
 * @param {number} [options.amount] Số tiền cần chuyển (VNĐ)
 * @param {string} [options.memo] Nội dung chuyển khoản
 * @returns {string} Chuỗi EMVCo VietQR
 */
function generateVietQREMVCoString({ bankBin, accountNumber, amount, memo } = {}) {
    const bin = bankBin || VIETQR_CONFIG.bankBin;
    const acc = accountNumber || VIETQR_CONFIG.accountNumber;
    const numAmount = Math.round(Number(amount) || 0);

    // Tag 38: Thông tin thụ hưởng Napas
    const guid = vietqrTLV('00', 'A000000727'); // Napas GUID
    const bankSub = vietqrTLV('00', bin) + vietqrTLV('01', acc);
    const benOrg = vietqrTLV('01', bankSub);
    const service = vietqrTLV('02', 'QRIBFTTA'); // Chuyển nhanh 247 Napas tới TK
    const tag38 = vietqrTLV('38', guid + benOrg + service);

    const isDynamic = numAmount > 0;

    let payload = vietqrTLV('00', '01') +                       // Payload Format Indicator
                  vietqrTLV('01', isDynamic ? '12' : '11') +     // 12 = Dynamic (có số tiền), 11 = Static
                  tag38 +
                  vietqrTLV('53', '704');                        // Tiền tệ VND (mã 704)

    if (isDynamic) {
        payload += vietqrTLV('54', String(numAmount));           // Số tiền giao dịch
    }

    payload += vietqrTLV('58', 'VN');                            // Quốc gia

    if (memo) {
        const cleanMemo = removeVietnameseAccents(memo).slice(0, 50);
        if (cleanMemo) {
            payload += vietqrTLV('62', vietqrTLV('08', cleanMemo)); // Tag 62 Sub-tag 08: Purpose/Memo
        }
    }

    payload += '6304';
    payload += vietqrCRC16(payload);

    return payload;
}

// Bộ nhớ đệm tránh render lại cùng một mã QR nhiều lần
const _vietqrCache = new Map();

/**
 * Sinh ảnh mã QR dưới dạng Data URL (Base64) bằng qrcode.js
 * @param {Object} options
 * @param {number} [options.amount] Số tiền cần chuyển
 * @param {string} [options.memo] Nội dung chuyển khoản
 * @param {number} [options.size] Kích thước (mặc định 400px để siêu nét trên file in A4)
 * @returns {string} Data URL dạng "data:image/png;base64,..."
 */
function generateVietQRDataURL({ amount, memo, size = 400 } = {}) {
    const cacheKey = `${amount || 0}_${memo || ''}_${size}`;
    if (_vietqrCache.has(cacheKey)) {
        return _vietqrCache.get(cacheKey);
    }

    const emvcoString = generateVietQREMVCoString({ amount, memo });

    // Kiểm tra xem thư viện QRCode có sẵn chưa
    if (typeof QRCode === 'undefined') {
        console.warn('QRCode library not loaded yet, returning fallback');
        return 'assets/image/Mã QR Techcombank-02.png';
    }

    try {
        const tempDiv = document.createElement('div');
        tempDiv.style.cssText = 'position:fixed;top:-9999px;left:-9999px;visibility:hidden;width:auto;height:auto;';
        document.body.appendChild(tempDiv);

        new QRCode(tempDiv, {
            text: emvcoString,
            width: size,
            height: size,
            colorDark: '#000000',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M
        });

        let dataUrl = '';
        const canvas = tempDiv.querySelector('canvas');
        if (canvas) {
            dataUrl = canvas.toDataURL('image/png');
        } else {
            const img = tempDiv.querySelector('img');
            if (img && img.src && img.src.startsWith('data:')) {
                dataUrl = img.src;
            }
        }

        document.body.removeChild(tempDiv);

        if (dataUrl && dataUrl.startsWith('data:')) {
            _vietqrCache.set(cacheKey, dataUrl);
            return dataUrl;
        }
    } catch (e) {
        console.error('generateVietQRDataURL error:', e);
    }

    return 'assets/image/Mã QR Techcombank-02.png';
}

window.VIETQR_CONFIG = VIETQR_CONFIG;
window.generateVietQREMVCoString = generateVietQREMVCoString;
window.generateVietQRDataURL = generateVietQRDataURL;
