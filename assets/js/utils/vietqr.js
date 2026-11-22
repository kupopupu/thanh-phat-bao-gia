/**
 * utils/vietqr.js
 * --------------------------------------------------
 * Tạo mã VietQR động trực tiếp trên đúng khung ảnh mẫu gốc:
 *   - Khung viền: Giữ nguyên 100% từ 'assets/image/Mã QR Techcombank-02.png'
 *     (viền xanh bo tròn, logo TECHCOMBANK đỏ-đen phía trên, logo VIETQR và napas 247 phía dưới)
 *   - Mã QR ở giữa: Sinh tự động theo chuẩn EMVCo chứa chính xác SỐ TIỀN và NỘI DUNG chuyển khoản
 *   - Xuất ra Data URL (Base64) giúp khi xuất JPG/PDF không bao giờ bị lỗi CORS và không bao giờ mất khung
 * --------------------------------------------------
 */

const VIETQR_CONFIG = {
    bankBin: '970407',           // Techcombank Napas BIN
    accountNumber: '19038289004015',
    accountName: 'NGUYEN THANH HIEN'
};

// Bộ nhớ đệm lưu các ảnh QR đã tạo
window._vietqrFramedCache = window._vietqrFramedCache || {};

// Tiền nạp trước ảnh khung mẫu gốc
const _vietqrFrameImg = new Image();
_vietqrFrameImg.crossOrigin = 'anonymous';
_vietqrFrameImg.src = 'assets/image/Mã QR Techcombank-02.png';

/**
 * Tính mã kiểm tra CRC16-CCITT theo chuẩn EMVCo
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

function vietqrTLV(id, value) {
    const val = String(value == null ? '' : value);
    const len = String(val.length).padStart(2, '0');
    return id.padStart(2, '0') + len + val;
}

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
 * Sinh chuỗi EMVCo VietQR chuẩn NAPAS 247
 */
function generateVietQREMVCoString({ bankBin, accountNumber, amount, memo } = {}) {
    const bin = bankBin || VIETQR_CONFIG.bankBin;
    const acc = accountNumber || VIETQR_CONFIG.accountNumber;
    const numAmount = Math.round(Number(amount) || 0);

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

/**
 * Tạo canvas chứa mã QR động ở giữa trên đúng khung hình mẫu gốc Techcombank
 */
function renderFramedQRCanvas(rawQrCanvasOrDataUrl) {
    if (!_vietqrFrameImg.complete || !_vietqrFrameImg.naturalWidth) {
        return null;
    }

    // Vẽ ở độ phân giải cao x4 để siêu sắc nét khi in ấn
    const baseW = _vietqrFrameImg.naturalWidth || 152;
    const baseH = _vietqrFrameImg.naturalHeight || 188;
    const scale = 4;
    const targetW = baseW * scale; // 608px
    const targetH = baseH * scale; // 752px

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // 1. Vẽ nguyên vẹn khung hình mẫu gốc (viền xanh, logo Techcombank, logo VietQR Napas)
    ctx.drawImage(_vietqrFrameImg, 0, 0, targetW, targetH);

    // 2. Tọa độ chính xác của vùng mã QR ở giữa trong khung gốc
    const qrX = Math.round(targetW * (15.5 / 152));
    const qrY = Math.round(targetH * (31.5 / 188));
    const qrW = Math.round(targetW * (121 / 152));
    const qrH = Math.round(targetH * (121 / 188));

    // 3. Xóa trắng vùng QR cũ
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrX, qrY, qrW, qrH);

    // 4. Vẽ mã QR động mới (có chứa số tiền và nội dung)
    if (rawQrCanvasOrDataUrl) {
        if (typeof rawQrCanvasOrDataUrl === 'string') {
            const tempImg = new Image();
            tempImg.src = rawQrCanvasOrDataUrl;
            ctx.drawImage(tempImg, qrX, qrY, qrW, qrH);
        } else {
            ctx.drawImage(rawQrCanvasOrDataUrl, qrX, qrY, qrW, qrH);
        }
    }

    return canvas.toDataURL('image/png');
}

/**
 * Sinh nhanh mã QR đen trắng từ QRCode.js
 */
function generateRawQRCode(text, size = 480) {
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
 * Lấy ảnh Data URL của khung VietQR (đồng bộ)
 */
function getVietQRImageUrl({ amount, memo }) {
    const numAmount = Math.round(Number(amount) || 0);
    const safeMemo = (memo || '').trim();
    const cacheKey = `framed_${numAmount}_${safeMemo}`;

    if (window._vietqrFramedCache[cacheKey]) {
        return window._vietqrFramedCache[cacheKey];
    }

    try {
        const emvcoText = generateVietQREMVCoString({ amount: numAmount, memo: safeMemo });
        const rawQr = generateRawQRCode(emvcoText, 480);
        if (rawQr) {
            const framedDataUrl = renderFramedQRCanvas(rawQr);
            if (framedDataUrl) {
                window._vietqrFramedCache[cacheKey] = framedDataUrl;
                return framedDataUrl;
            }
        }
    } catch (e) {
        console.warn('getVietQRImageUrl render error:', e);
    }

    // Nếu ảnh khung chưa kịp nạp xong, trả về file gốc tạm thời
    return 'assets/image/Mã QR Techcombank-02.png';
}

/**
 * Đảm bảo ảnh khung QR đã render xong sẵn sàng trước khi xuất file JPG / PDF
 */
async function ensureVietQRReady({ amount, memo }) {
    const numAmount = Math.round(Number(amount) || 0);
    const safeMemo = (memo || '').trim();
    const cacheKey = `framed_${numAmount}_${safeMemo}`;

    if (window._vietqrFramedCache[cacheKey]) {
        return window._vietqrFramedCache[cacheKey];
    }

    // Đợi ảnh khung nạp xong nếu chưa nạp
    if (!_vietqrFrameImg.complete || !_vietqrFrameImg.naturalWidth) {
        await new Promise((resolve) => {
            _vietqrFrameImg.onload = resolve;
            _vietqrFrameImg.onerror = resolve;
            setTimeout(resolve, 800);
        });
    }

    return getVietQRImageUrl({ amount: numAmount, memo: safeMemo });
}

window.VIETQR_CONFIG = VIETQR_CONFIG;
window.generateVietQREMVCoString = generateVietQREMVCoString;
window.getVietQRImageUrl = getVietQRImageUrl;
window.ensureVietQRReady = ensureVietQRReady;
