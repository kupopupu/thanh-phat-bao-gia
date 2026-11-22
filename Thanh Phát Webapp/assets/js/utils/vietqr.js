/**
 * utils/vietqr.js
 * --------------------------------------------------
 * Tạo mã VietQR chuẩn EMVCo kèm đầy đủ khung thương hiệu (Template Compact2):
 *   - Viền xanh bo góc
 *   - Logo TECHCOMBANK phía trên
 *   - Mã QR ở giữa (tự động điền số tiền và nội dung chuyển khoản)
 *   - Logo VIETQR và napas 247 phía dưới
 *
 * Tự động chuyển đổi thành Data URL (Base64) để khi xuất ảnh JPG/PDF:
 *   - Giữ nguyên 100% khung VietQR đẹp như bản cũ
 *   - Luôn có sẵn số tiền cần chuyển
 *   - Hoàn toàn không bị lỗi CORS từ html2canvas
 * --------------------------------------------------
 */

const VIETQR_CONFIG = {
    bankBin: '970407',           // Techcombank Napas BIN
    accountNumber: '19038289004015',
    accountName: 'NGUYEN THANH HIEN'
};

/**
 * Tính mã kiểm tra CRC16-CCITT (Poly 0x1021, Init 0xFFFF) theo chuẩn EMVCo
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
 */
function vietqrTLV(id, value) {
    const val = String(value == null ? '' : value);
    const len = String(val.length).padStart(2, '0');
    return id.padStart(2, '0') + len + val;
}

/**
 * Khử dấu tiếng Việt để nội dung tương thích 100% với tất cả app ngân hàng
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
 */
function generateVietQREMVCoString({ bankBin, accountNumber, amount, memo } = {}) {
    const bin = bankBin || VIETQR_CONFIG.bankBin;
    const acc = accountNumber || VIETQR_CONFIG.accountNumber;
    const numAmount = Math.round(Number(amount) || 0);

    // Tag 38: Thông tin thụ hưởng Napas
    const guid = vietqrTLV('00', 'A000000727');
    const bankSub = vietqrTLV('00', bin) + vietqrTLV('01', acc);
    const benOrg = vietqrTLV('01', bankSub);
    const service = vietqrTLV('02', 'QRIBFTTA');
    const tag38 = vietqrTLV('38', guid + benOrg + service);

    const isDynamic = numAmount > 0;

    let payload = vietqrTLV('00', '01') +
                  vietqrTLV('01', isDynamic ? '12' : '11') +
                  tag38 +
                  vietqrTLV('53', '704');

    if (isDynamic) {
        payload += vietqrTLV('54', String(numAmount));
    }

    payload += vietqrTLV('58', 'VN');

    if (memo) {
        const cleanMemo = removeVietnameseAccents(memo).slice(0, 50);
        if (cleanMemo) {
            payload += vietqrTLV('62', vietqrTLV('08', cleanMemo));
        }
    }

    payload += '6304';
    payload += vietqrCRC16(payload);

    return payload;
}

// Bộ nhớ đệm lưu ảnh Base64
const _vietqrCache = new Map();

/**
 * Vẽ khung VietQR Compact2 hoàn chỉnh bằng Canvas (Offline fallback)
 * Bao gồm viền bo tròn, logo Techcombank, mã QR ở giữa và logo VietQR/Napas
 */
function drawVietQRCompact2Canvas(rawQrCanvasOrDataUrl) {
    const canvas = document.createElement('canvas');
    canvas.width = 540;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');

    // 1. Nền trắng
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 540, 640);

    // 2. Viền xanh bo góc bo tròn
    const r = 26;
    const x = 14, y = 14, w = 512, h = 612;
    ctx.strokeStyle = '#0e6bb7';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.stroke();

    // 3. Header: Logo TECHCOMBANK
    // Chữ TECHCOMBANK
    ctx.fillStyle = '#000000';
    ctx.font = '900 25px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TECHCOMBANK', 245, 62);

    // Biểu tượng Techcombank (2 hình thoi đỏ)
    function drawDiamond(cx, cy, size, color) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(cx, cy - size);
        ctx.lineTo(cx + size, cy);
        ctx.lineTo(cx, cy + size);
        ctx.lineTo(cx - size, cy);
        ctx.closePath();
        ctx.fill();
    }
    drawDiamond(370, 62, 14, '#E30613');
    drawDiamond(392, 62, 14, '#E30613');
    drawDiamond(370, 62, 6, '#FFFFFF');
    drawDiamond(392, 62, 6, '#FFFFFF');

    // 4. Mã QR ở giữa
    if (rawQrCanvasOrDataUrl) {
        if (typeof rawQrCanvasOrDataUrl === 'string') {
            const img = new Image();
            img.src = rawQrCanvasOrDataUrl;
            ctx.drawImage(img, 65, 105, 410, 410);
        } else {
            ctx.drawImage(rawQrCanvasOrDataUrl, 65, 105, 410, 410);
        }
    }

    // 5. Footer: Logo VIETQR + napas 247
    // VIETQR
    ctx.font = '900 23px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#E30613';
    ctx.fillText('VIET', 120, 578);
    ctx.fillStyle = '#0e6bb7';
    ctx.fillText('QR', 180, 578);

    // napas 247
    ctx.font = 'bold italic 22px Arial, sans-serif';
    ctx.fillStyle = '#0e6bb7';
    ctx.fillText('napas', 260, 578);
    ctx.fillStyle = '#78b82a';
    ctx.font = 'bold italic 24px Arial, sans-serif';
    ctx.fillText('247', 335, 578);

    return canvas.toDataURL('image/png');
}

/**
 * Sinh mã QR đen trắng bằng QRCode.js
 */
function generateRawQRCode(text, size = 420) {
    if (typeof QRCode === 'undefined') return null;
    const tempDiv = document.createElement('div');
    tempDiv.style.cssText = 'position:fixed;top:-9999px;left:-9999px;visibility:hidden;width:auto;height:auto;';
    document.body.appendChild(tempDiv);

    new QRCode(tempDiv, {
        text: text,
        width: size,
        height: size,
        colorDark: '#000000',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M
    });

    const canvas = tempDiv.querySelector('canvas');
    let res = null;
    if (canvas) {
        res = canvas;
    } else {
        const img = tempDiv.querySelector('img');
        if (img && img.src) res = img.src;
    }
    setTimeout(() => { if (tempDiv.parentNode) tempDiv.parentNode.removeChild(tempDiv); }, 200);
    return res;
}

/**
 * Lấy ảnh khung VietQR Compact2 (ưu tiên tải Base64 từ VietQR SVG, fallback vẽ Canvas)
 * @param {Object} options
 * @param {number} options.amount
 * @param {string} options.memo
 * @returns {Promise<string>} Data URL chứa đầy đủ khung viền và mã QR có số tiền
 */
async function fetchVietQRCompact2Base64({ amount, memo }) {
    const numAmount = Math.round(Number(amount) || 0);
    const safeMemo = (memo || '').trim();
    const cacheKey = `c2_${numAmount}_${safeMemo}`;

    if (_vietqrCache.has(cacheKey)) {
        return _vietqrCache.get(cacheKey);
    }

    const qrCustomerInfo = safeMemo || 'Thanh toan';
    const svgUrl = `https://img.vietqr.io/image/TCB-19038289004015-compact2.svg?amount=${numAmount}&addInfo=${encodeURIComponent(qrCustomerInfo)}`;

    // 1. Thử fetch SVG trực tiếp từ VietQR để lấy ảnh Base64 gốc có logo Techcombank + Napas247
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);

        const resp = await fetch(svgUrl, { signal: controller.signal, mode: 'cors' });
        clearTimeout(timer);

        if (resp.ok) {
            const svgText = await resp.text();
            const idx = svgText.indexOf('data:image/png;base64,');
            if (idx !== -1) {
                const end = svgText.indexOf('"', idx);
                const base64Png = svgText.substring(idx, end);
                if (base64Png && base64Png.length > 500) {
                    _vietqrCache.set(cacheKey, base64Png);
                    return base64Png;
                }
            }
        }
    } catch (err) {
        console.warn('VietQR SVG fetch failed, falling back to local canvas frame:', err);
    }

    // 2. Fallback: Tự vẽ khung Compact2 chuẩn bằng Canvas cục bộ (100% offline)
    try {
        const emvcoText = generateVietQREMVCoString({ amount: numAmount, memo: qrCustomerInfo });
        const rawQr = generateRawQRCode(emvcoText, 410);
        if (rawQr) {
            const framedDataUrl = drawVietQRCompact2Canvas(rawQr);
            if (framedDataUrl) {
                _vietqrCache.set(cacheKey, framedDataUrl);
                return framedDataUrl;
            }
        }
    } catch (err) {
        console.error('drawVietQRCompact2Canvas error:', err);
    }

    return 'assets/image/Mã QR Techcombank-02.png';
}

/**
 * Hàm đồng bộ lấy ảnh (dùng trong render template ban đầu)
 */
function getVietQRCompact2Sync({ amount, memo }) {
    const numAmount = Math.round(Number(amount) || 0);
    const safeMemo = (memo || '').trim();
    const cacheKey = `c2_${numAmount}_${safeMemo}`;

    if (_vietqrCache.has(cacheKey)) {
        return _vietqrCache.get(cacheKey);
    }

    // Nếu chưa có trong cache, kích hoạt tải ngầm ngay
    fetchVietQRCompact2Base64({ amount: numAmount, memo: safeMemo }).catch(() => {});

    // Đồng thời vẽ nhanh bằng Canvas để hiển thị ngay có khung
    try {
        const emvcoText = generateVietQREMVCoString({ amount: numAmount, memo: safeMemo });
        const rawQr = generateRawQRCode(emvcoText, 410);
        if (rawQr) {
            return drawVietQRCompact2Canvas(rawQr);
        }
    } catch (_) {}

    return `https://img.vietqr.io/image/TCB-19038289004015-compact2.svg?amount=${numAmount}&addInfo=${encodeURIComponent(safeMemo)}`;
}

window.VIETQR_CONFIG = VIETQR_CONFIG;
window.generateVietQREMVCoString = generateVietQREMVCoString;
window.fetchVietQRCompact2Base64 = fetchVietQRCompact2Base64;
window.getVietQRCompact2Sync = getVietQRCompact2Sync;
