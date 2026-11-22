/**
 * utils/vietqr.js
 * --------------------------------------------------
 * Xử lý tạo và tải mã QR VietQR chuẩn mẫu Compact2 của Techcombank:
 *   - Giữ nguyên 100% hình ảnh khung chuẩn (Logo Techcombank, viền xanh bo góc, logo VietQR + Napas 247)
 *   - Luôn có sẵn số tiền cần chuyển (tiền cọc hoặc tổng tiền) và nội dung chuyển khoản
 *   - Chuyển thành Data URL (Base64) khi xuất JPG/PDF để không bị lỗi CORS từ html2canvas
 * --------------------------------------------------
 */

const VIETQR_CONFIG = {
    bankBin: '970407',           // Techcombank Napas BIN
    accountNumber: '19038289004015',
    accountName: 'NGUYEN THANH HIEN'
};

window._vietqrBase64Cache = window._vietqrBase64Cache || {};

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
 * Sinh chuỗi EMVCo VietQR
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
 * Tải trực tiếp ảnh VietQR gốc (định dạng Compact2) và trích xuất Base64 Data URL
 */
async function fetchVietQRCompact2Base64({ amount, memo }) {
    const numAmount = Math.round(Number(amount) || 0);
    const safeMemo = (memo || '').trim();
    const cacheKey = `c2_${numAmount}_${safeMemo}`;

    if (window._vietqrBase64Cache[cacheKey]) {
        return window._vietqrBase64Cache[cacheKey];
    }

    const qrCustomerInfo = safeMemo || 'Thanh toan';
    const svgUrl = `https://img.vietqr.io/image/TCB-19038289004015-compact2.svg?amount=${numAmount}&addInfo=${encodeURIComponent(qrCustomerInfo)}`;

    // 1. Tải ảnh gốc từ máy chủ VietQR (có đầy đủ logo Techcombank đỏ-đen, viền bo tròn và logo Napas 247)
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);

        const resp = await fetch(svgUrl, { signal: controller.signal });
        clearTimeout(timer);

        if (resp.ok) {
            const svgText = await resp.text();
            const prefix = 'data:image/png;base64,';
            const idx = svgText.indexOf(prefix);
            if (idx !== -1) {
                const end = svgText.indexOf('"', idx);
                const base64Png = svgText.substring(idx, end);
                if (base64Png && base64Png.length > 500) {
                    window._vietqrBase64Cache[cacheKey] = base64Png;
                    return base64Png;
                }
            }
        }
    } catch (err) {
        console.warn('VietQR SVG fetch failed:', err);
    }

    // 2. Fallback offline: Ghép mã QR có số tiền vào đúng khung ảnh gốc assets/image/Mã QR Techcombank-02.png
    try {
        const fallbackUrl = await generateOfflineFramedQR(numAmount, qrCustomerInfo);
        if (fallbackUrl) {
            window._vietqrBase64Cache[cacheKey] = fallbackUrl;
            return fallbackUrl;
        }
    } catch (e) {
        console.error('Offline framed QR error:', e);
    }

    return 'assets/image/Mã QR Techcombank-02.png';
}

/**
 * Vẽ đè mã QR có số tiền lên đúng khung hình mẫu gốc
 */
function generateOfflineFramedQR(amount, memo) {
    return new Promise((resolve) => {
        if (typeof QRCode === 'undefined') {
            return resolve('assets/image/Mã QR Techcombank-02.png');
        }

        const emvcoText = generateVietQREMVCoString({ amount, memo });
        const tempDiv = document.createElement('div');
        tempDiv.style.cssText = 'position:fixed;top:-9999px;left:-9999px;visibility:hidden;width:auto;height:auto;';
        document.body.appendChild(tempDiv);

        new QRCode(tempDiv, {
            text: emvcoText,
            width: 256,
            height: 256,
            colorDark: '#000000',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M
        });

        const bgImg = new Image();
        bgImg.crossOrigin = 'anonymous';
        bgImg.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = bgImg.naturalWidth || bgImg.width || 152;
                canvas.height = bgImg.naturalHeight || bgImg.height || 188;
                const ctx = canvas.getContext('2d');

                // Vẽ khung mẫu gốc
                ctx.drawImage(bgImg, 0, 0, canvas.width, canvas.height);

                // Lấy ảnh QR mới vừa tạo
                const qrCanvas = tempDiv.querySelector('canvas');
                if (qrCanvas) {
                    // Tọa độ vùng mã QR ở giữa của khung Techcombank mẫu (tỷ lệ chuẩn)
                    const qrX = Math.round(canvas.width * 0.125);
                    const qrY = Math.round(canvas.height * 0.178);
                    const qrSize = Math.round(canvas.width * 0.75);
                    ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
                }

                if (tempDiv.parentNode) tempDiv.parentNode.removeChild(tempDiv);
                resolve(canvas.toDataURL('image/png'));
            } catch (err) {
                if (tempDiv.parentNode) tempDiv.parentNode.removeChild(tempDiv);
                resolve('assets/image/Mã QR Techcombank-02.png');
            }
        };
        bgImg.onerror = () => {
            if (tempDiv.parentNode) tempDiv.parentNode.removeChild(tempDiv);
            resolve('assets/image/Mã QR Techcombank-02.png');
        };
        bgImg.src = 'assets/image/Mã QR Techcombank-02.png';
    });
}

/**
 * Trả về đường dẫn ảnh QR phù hợp nhất để hiển thị trong báo giá
 */
function getVietQRImageUrl({ amount, memo }) {
    const numAmount = Math.round(Number(amount) || 0);
    const safeMemo = (memo || '').trim();
    const cacheKey = `c2_${numAmount}_${safeMemo}`;

    // Nếu đã có Base64 trong cache, dùng ngay lập tức
    if (window._vietqrBase64Cache[cacheKey]) {
        return window._vietqrBase64Cache[cacheKey];
    }

    // Kích hoạt tải ngầm để sẵn sàng khi xuất JPG
    fetchVietQRCompact2Base64({ amount: numAmount, memo: safeMemo }).catch(() => {});

    // Dùng URL trực tiếp có khung chuẩn Compact2
    return `https://img.vietqr.io/image/TCB-19038289004015-compact2.svg?amount=${numAmount}&addInfo=${encodeURIComponent(safeMemo || 'Thanh toan')}`;
}

window.VIETQR_CONFIG = VIETQR_CONFIG;
window.generateVietQREMVCoString = generateVietQREMVCoString;
window.fetchVietQRCompact2Base64 = fetchVietQRCompact2Base64;
window.getVietQRImageUrl = getVietQRImageUrl;
