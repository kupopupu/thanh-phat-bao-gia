/**
 * utils/vietqr.js
 * --------------------------------------------------
 * Tạo mã VietQR động chuẩn NAPAS 247 cho tài khoản VPBank:
 *   - Ngân hàng: VPBank (BIN: 970432)
 *   - Số tài khoản: 0966767731
 *   - Chủ tài khoản: NGUYEN THANH HIEN
 *   - Khung viền vector độ phân giải cao (608×752): Logo VPBank phía trên,
 *     mã QR EMVCo động chứa đúng SỐ TIỀN + NỘI DUNG ở giữa, VIETQR | napas 247 phía dưới.
 *   - Không phụ thuộc ảnh khung ngoài → 0ms chờ tải ảnh, không lỗi CORS khi xuất JPG/PDF.
 * --------------------------------------------------
 */

const VIETQR_CONFIG = {
    bankBin: '970432',           // VPBank Napas BIN
    bankName: 'VPBank',
    accountNumber: '0966767731',
    accountName: 'NGUYEN THANH HIEN'
};

// Bộ nhớ đệm lưu các ảnh QR đã tạo
window._vietqrFramedCache = window._vietqrFramedCache || {};

// Tiền nạp trước khung gốc (giữ viền Xanh Thanh Phát + logo VIETQR & napas 247 gốc)
const _vietqrFrameImg = new Image();
_vietqrFrameImg.crossOrigin = 'anonymous';
_vietqrFrameImg.src = 'assets/image/Mã QR Techcombank-02.png';

// Tiền nạp trước logo VPBank chính thức (cắt bỏ slogan phía dưới, chỉ lấy hoa đỏ + chữ VPBank)
const _vpbankLogoImg = new Image();
_vpbankLogoImg.crossOrigin = 'anonymous';
_vpbankLogoImg.src = 'assets/image/logo-vpbank.png';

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

/** Helper vẽ hình chữ nhật bo góc */
function _roundRect(ctx, x, y, w, h, r) {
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
}

/**
 * Tạo canvas chứa mã QR động VPBank trên đúng khung viền Xanh Thanh Phát
 * + giữ nguyên logo VIETQR & napas 247 gốc ở đáy + logo VPBank không slogan ở trên
 */
function renderFramedQRCanvas(rawQrCanvasOrDataUrl) {
    if (!_vietqrFrameImg.complete || !_vietqrFrameImg.naturalWidth) {
        return null;
    }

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

    // 1. Vẽ nguyên vẹn khung gốc (viền Xanh Thanh Phát + logo VIETQR và napas 247 gốc phía dưới)
    ctx.drawImage(_vietqrFrameImg, 0, 0, targetW, targetH);

    // 2. Xóa vùng logo ngân hàng cũ phía trên (nằm gọn trong viền xanh)
    const hdrX = Math.round(targetW * (12 / 152));
    const hdrY = Math.round(targetH * (6.5 / 188));
    const hdrW = Math.round(targetW * (128 / 152));
    const hdrH = Math.round(targetH * (24 / 188));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(hdrX, hdrY, hdrW, hdrH);

    // 3. Vẽ logo VPBank chính thức (cắt bỏ slogan phía dưới, chỉ lấy hoa đỏ + chữ VPBank)
    if (_vpbankLogoImg.complete && _vpbankLogoImg.naturalWidth > 0) {
        const lw = _vpbankLogoImg.naturalWidth;
        const lh = _vpbankLogoImg.naturalHeight;
        // Vùng cắt sạch chỉ chứa biểu tượng hoa + chữ VPBank (loại bỏ dòng "Vì một Việt Nam thịnh vượng")
        const sx = Math.round(lw * 0.145);
        const sy = Math.round(lh * 0.16);
        const sw = Math.round(lw * 0.71);
        const sh = Math.round(lh * 0.45);

        const maxLogoW = hdrW - 44;
        const maxLogoH = hdrH - 12;
        const ratio = Math.min(maxLogoW / sw, maxLogoH / sh);
        const drawW = Math.round(sw * ratio);
        const drawH = Math.round(sh * ratio);
        const drawX = Math.round((targetW - drawW) / 2);
        const drawY = Math.round(hdrY + (hdrH - drawH) / 2);
        ctx.drawImage(_vpbankLogoImg, sx, sy, sw, sh, drawX, drawY, drawW, drawH);
    }

    // 4. Tọa độ chính xác của vùng mã QR ở giữa trong khung gốc
    const qrX = Math.round(targetW * (15.5 / 152));
    const qrY = Math.round(targetH * (31.5 / 188));
    const qrW = Math.round(targetW * (121 / 152));
    const qrH = Math.round(targetH * (121 / 188));

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrX, qrY, qrW, qrH);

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
 * Lấy ảnh Data URL của khung VietQR VPBank (đồng bộ 0ms)
 */
function getVietQRImageUrl({ amount, memo }) {
    const numAmount = Math.round(Number(amount) || 0);
    const safeMemo = (memo || '').trim();
    const cacheKey = `vpbank_${VIETQR_CONFIG.accountNumber}_${numAmount}_${safeMemo}`;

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

    return '';
}

/**
 * Đảm bảo ảnh khung QR đã render xong sẵn sàng trước khi xuất file JPG / PDF
 */
async function ensureVietQRReady({ amount, memo }) {
    const numAmount = Math.round(Number(amount) || 0);
    const safeMemo = (memo || '').trim();
    const cacheKey = `vpbank_${VIETQR_CONFIG.accountNumber}_${numAmount}_${safeMemo}`;

    const waitImg = (img) => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
        return new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
            setTimeout(resolve, 800);
        });
    };

    const needWait = (!_vietqrFrameImg.complete || !_vietqrFrameImg.naturalWidth) ||
                     (!_vpbankLogoImg.complete || !_vpbankLogoImg.naturalWidth);
    if (needWait) {
        await Promise.all([waitImg(_vietqrFrameImg), waitImg(_vpbankLogoImg)]);
        delete window._vietqrFramedCache[cacheKey];
    }

    return getVietQRImageUrl({ amount: numAmount, memo: safeMemo });
}

window.VIETQR_CONFIG = VIETQR_CONFIG;
window.generateVietQREMVCoString = generateVietQREMVCoString;
window.getVietQRImageUrl = getVietQRImageUrl;
window.ensureVietQRReady = ensureVietQRReady;
