/**
 * export/export-jpg.js
 * --------------------------------------------------
 * JPG export using html2canvas (Tối ưu tốc độ cao – xuất ảnh trong ~0.4–1s).
 *
 * Chiến lược tối ưu:
 *  - Nạp sẵn html2canvas ngầm khi trình duyệt rảnh (0ms chờ CDN ở lần bấm đầu)
 *  - Render trực tiếp ở scale 2 (~1588×2246, chuẩn sắc nét 200 DPI cho Zalo/Mobile/In ấn)
 *  - Bỏ bước nhân bản & resample canvas 2480×3508 thứ hai (giảm ~70% CPU & RAM)
 *  - Chạy song song VietQR + html2canvas, không reload lại ảnh cùng nguồn
 * --------------------------------------------------
 */

/** Utility: wait for images inside an element to finish loading (nhanh, không ép reload ảnh local) */
function _waitImages(el, timeout = 1200) {
    const imgs = Array.from(el.querySelectorAll('img'));
    if (!imgs.length) return Promise.resolve();
    const origin = window.location.origin;
    return Promise.all(imgs.map(img => new Promise(res => {
        if (!img.src || img.src.startsWith('data:')) {
            if (img.complete) return res(true);
        } else if (img.complete && img.naturalWidth > 0) {
            return res(true);
        } else if (!img.src.startsWith(origin) && !img.src.startsWith('/') && !img.src.startsWith('assets/')) {
            try { if (!img.crossOrigin) img.crossOrigin = 'anonymous'; } catch (_) {}
        }
        const done = () => res(true);
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, timeout);
    })));
}

/** Download or Share a canvas as JPEG (Tối ưu cho iPhone lưu thẳng vào Thư viện Ảnh Photos) */
function _downloadCanvasAsJpeg(canvas, filename, quality = 0.92) {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile && navigator.canShare && window.File && canvas.toBlob) {
        canvas.toBlob(async (blob) => {
            if (!blob) {
                _fallbackDownload(canvas, filename, quality);
                return;
            }
            try {
                const file = new File([blob], filename, { type: 'image/jpeg' });
                if (navigator.canShare({ files: [file] })) {
                    await navigator.share({
                        files: [file],
                        title: filename,
                    });
                    showNotification('Đã mở menu chia sẻ / lưu ảnh!', 'success');
                    return;
                }
            } catch (err) {
                if (err.name !== 'AbortError') {
                    console.log('Share API error, fallback to normal download:', err);
                } else {
                    return;
                }
            }
            _fallbackDownload(canvas, filename, quality);
        }, 'image/jpeg', quality);
        return;
    }

    _fallbackDownload(canvas, filename, quality);
}

function _fallbackDownload(canvas, filename, quality = 0.92) {
    if (canvas.toBlob) {
        canvas.toBlob(blob => {
            if (!blob) {
                const link = document.createElement('a');
                link.download = filename;
                link.href = canvas.toDataURL('image/jpeg', quality);
                document.body.appendChild(link);
                link.click();
                setTimeout(() => link.remove(), 200);
                return;
            }
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.download = filename;
            link.href = url;
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
                link.remove();
                URL.revokeObjectURL(url);
            }, 1000);
        }, 'image/jpeg', quality);
        return;
    }
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/jpeg', quality);
    document.body.appendChild(link);
    link.dispatchEvent(new MouseEvent('click'));
    setTimeout(() => link.remove(), 200);
}

async function _ensureHtml2Canvas() {
    if (typeof window.html2canvas !== 'undefined') return;
    if (typeof window.ensureExternalScript === 'function') {
        await window.ensureExternalScript(
            'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
            () => typeof window.html2canvas !== 'undefined'
        );
    }
}

// Pre-warm html2canvas ngầm khi trình duyệt rảnh để lần bấm Xuất JPG đầu tiên nhanh tức thì
if (typeof window !== 'undefined') {
    window.addEventListener('load', () => {
        const warm = () => _ensureHtml2Canvas().catch(() => {});
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(warm, { timeout: 3500 });
        } else {
            setTimeout(warm, 2500);
        }
    });
}

async function _captureElementToA4Jpg(pageEl, filename) {
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay('Đang xuất ảnh JPG', 'Đang kết xuất hình ảnh sắc nét...');
    const host = document.createElement('div');
    try {
        await _ensureHtml2Canvas();
        const rect = pageEl.getBoundingClientRect();
        const elW = Math.max(1, Math.round(rect.width));
        const elH = Math.max(1, Math.round(rect.height));

        host.style.cssText = 'position:fixed;top:0;left:-9999px;pointer-events:none;z-index:-1;background:#ffffff;';
        const clone = pageEl.cloneNode(true);
        clone.style.width = elW + 'px';
        clone.style.height = elH + 'px';
        clone.style.boxSizing = 'border-box';
        if (!clone.style.background) clone.style.background = '#ffffff';
        host.appendChild(clone);
        document.body.appendChild(host);

        await _waitImages(clone, 1200);

        if (typeof html2canvas === 'undefined') {
            showNotification('Thiếu thư viện html2canvas. Không thể xuất JPG.', 'error');
            return;
        }

        // Scale 2 (tối đa ~1600px chiều ngang): sắc nét 200 DPI, nhanh gấp 3-4 lần scale 3
        const renderScale = Math.min(2.2, Math.max(1.6, 1600 / elW));
        const canvas = await html2canvas(clone, {
            backgroundColor: '#ffffff',
            scale: renderScale,
            useCORS: true,
            allowTaint: false,
            logging: false,
            removeContainer: true,
            imageTimeout: 1200,
        });

        _downloadCanvasAsJpeg(canvas, filename, 0.92);
        showNotification('Đã xuất ảnh JPG thành công!', 'success');
    } catch (err) {
        console.error('html2canvas render error:', err);
        showNotification('Lỗi khi render ảnh JPG: ' + (err.message || ''), 'error');
    } finally {
        host.remove();
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
    }
}

/** Export main quote as portrait A4 JPG (nhanh, sắc nét, không giật màn hình) */
async function exportQuoteAsJPG() {
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay('Đang xuất ảnh báo giá', 'Đang tạo mã VietQR và kết xuất ảnh JPG...');
    try {
        await Promise.all([
            typeof ensureQuoteVietQRReady === 'function' ? ensureQuoteVietQRReady() : Promise.resolve(),
            _ensureHtml2Canvas(),
        ]);
        const html = generateQuoteHTMLFullWidth();
        const filename = `BaoGia_${(document.getElementById('customerName') || {}).value || 'BaoGia'}_${quoteNumber}.jpg`;
        await _renderDirectHtmlToJpg(html, 794, 1123, filename);
    } catch (err) {
        console.error('exportQuoteAsJPG error:', err);
        showNotification('Xuất JPG thất bại. Thử lại hoặc dùng PDF.', 'error');
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
    }
}

/**
 * Direct fast renderer: render HTML vào container ẩn ở scale 2 và xuất thẳng Blob JPEG
 * (bỏ bước copy sang canvas 2480x3508 thứ hai giúp tăng tốc 3x–4x)
 */
async function _renderDirectHtmlToJpg(htmlContent, cssW, cssH, filename) {
    await _ensureHtml2Canvas();
    const container = document.createElement('div');
    container.style.cssText = `position:fixed;top:0;left:-9999px;width:${cssW}px;height:${cssH}px;background:#fff;padding:0;box-sizing:border-box;overflow:hidden;pointer-events:none;`;
    container.innerHTML = htmlContent;
    document.body.appendChild(container);

    // Đảm bảo ảnh QR trong container dùng Base64 đã cache sẵn
    const qrImgs = container.querySelectorAll('img[src*="Mã QR"], img[src*="vietqr"], img[alt*="QR"]');
    const framedKeys = Object.keys(window._vietqrFramedCache || {});
    if (framedKeys.length > 0) {
        const latestFramed = window._vietqrFramedCache[framedKeys[framedKeys.length - 1]];
        qrImgs.forEach(img => {
            if (!img.src || !img.src.startsWith('data:')) {
                img.src = latestFramed;
            }
        });
    }

    await _waitImages(container, 1200);

    try {
        const canvas = await html2canvas(container, {
            backgroundColor: '#ffffff',
            scale: 2,
            width: cssW,
            height: cssH,
            windowWidth: cssW,
            windowHeight: cssH,
            useCORS: true,
            allowTaint: false,
            logging: false,
            removeContainer: true,
            imageTimeout: 1200,
        });

        _downloadCanvasAsJpeg(canvas, filename, 0.92);
        showNotification('Đã xuất ảnh JPG thành công!', 'success');
    } catch (err) {
        console.error('Direct JPG render error:', err);
        showNotification('Lỗi khi xuất JPG: ' + (err.message || ''), 'error');
    } finally {
        container.remove();
    }
}

/** Export delivery note as landscape JPG */
async function exportDeliveryAsJPG() {
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay('Đang xuất phiếu giao hàng', 'Đang kết xuất ảnh JPG...');
    try {
        const html = generateDeliveryHTML();
        await _renderDirectHtmlToJpg(html, 1123, 794, `PhieuGiao_${document.getElementById('customerName').value || 'GiaoHang'}_${quoteNumber}.jpg`);
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
    }
}

/** Export finalize as portrait JPG */
async function exportFinalizeAsJPG() {
    if (typeof showLoadingOverlay === 'function') showLoadingOverlay('Đang xuất mẫu xác nhận in', 'Đang kết xuất ảnh JPG...');
    try {
        const html = generateFinalizeHTML();
        await _renderDirectHtmlToJpg(html, 794, 1123, `XacNhanMauIn_${document.getElementById('customerName').value || 'XacNhan'}_${quoteNumber}.jpg`);
    } finally {
        if (typeof hideLoadingOverlay === 'function') hideLoadingOverlay();
    }
}

/** Export both quote + delivery sequentially */
async function exportAllAsJPG() {
    await exportQuoteAsJPG();
    await new Promise(res => setTimeout(res, 400));
    await exportDeliveryAsJPG();
}
