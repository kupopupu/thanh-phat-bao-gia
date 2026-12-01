/**
 * export/export-pdf.js
 * --------------------------------------------------
 * PDF export using jsPDF + html2canvas (lazy-loaded on demand).
 * Đã loại bỏ code bị trùng lặp để đảm bảo VietQR, font và timeout ảnh luôn chạy chuẩn.
 * --------------------------------------------------
 */

const _JSPDF_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/1.5.3/jspdf.min.js';
const _H2C_CDN   = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';

async function _ensurePdfLibs() {
    if (typeof window.ensureExternalScript === 'function') {
        await Promise.all([
            window.ensureExternalScript(_JSPDF_CDN, () => typeof window.jsPDF !== 'undefined'),
            window.ensureExternalScript(_H2C_CDN,   () => typeof window.html2canvas !== 'undefined'),
        ]);
    }
}

/**
 * Render HTML into an off-screen container, capture with html2canvas,
 * fit cleanly into A4 jsPDF (supports multi-page if content overflows) and save.
 */
async function _renderAndSavePDF(htmlContent, orientation, filename) {
    showNotification('Đang xuất PDF…', 'info');

    try {
        await _ensurePdfLibs();
    } catch (libErr) {
        console.error('PDF library load error:', libErr);
        showNotification('Không tải được thư viện xuất PDF. Kiểm tra kết nối mạng!', 'error');
        return;
    }

    const isLandscape = orientation === 'l';
    const cssW = isLandscape ? 1123 : 794;
    const cssH = isLandscape ? 794  : 1123;

    const container = document.createElement('div');
    container.style.cssText = [
        'position:fixed',
        'top:0',
        'left:-9999px',
        `width:${cssW}px`,
        isLandscape ? `height:${cssH}px` : `min-height:${cssH}px`,
        'background:#fff',
        'padding:0',
        'font-family:Arial,sans-serif',
        'display:flex',
        'flex-direction:column',
        'box-sizing:border-box',
        'overflow:hidden',
        'z-index:-1',
    ].join(';');
    container.innerHTML = htmlContent;
    document.body.appendChild(container);

    // Chờ font chữ sẵn sàng
    if (document.fonts && document.fonts.ready) {
        try { await document.fonts.ready; } catch (_) {}
    }

    // Chờ toàn bộ ảnh (có timeout 2500ms chống treo)
    const imgs = Array.from(container.querySelectorAll('img'));
    await Promise.all(imgs.map(img => new Promise(res => {
        if (img.complete && img.naturalWidth) return res();
        img.onload  = res;
        img.onerror = res;
        setTimeout(res, 2500);
    })));

    try {
        const canvas = await html2canvas(container, {
            backgroundColor: '#ffffff',
            scale: 3,
            useCORS: true,
            allowTaint: false,
            width: container.offsetWidth,
            height: container.offsetHeight,
            logging: false,
        });

        const pdf   = new jsPDF(orientation, 'mm', 'a4');
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();

        // Nếu nội dung gọn trong 1 trang A4 → căn vừa khít 1 trang
        const singleRatio = Math.min(pageW / canvas.width, pageH / canvas.height);
        if (canvas.height / canvas.width <= (pageH / pageW) * 1.04) {
            const drawW = canvas.width * singleRatio;
            const drawH = canvas.height * singleRatio;
            const offX  = (pageW - drawW) / 2;
            const offY  = (pageH - drawH) / 2;
            pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', offX, offY, drawW, drawH);
        } else {
            // Nội dung dài nhiều trang → cắt theo từng trang A4
            const widthRatio = pageW / canvas.width;
            const pageCanvasH = Math.floor(pageH / widthRatio);
            let srcY = 0;
            let page = 0;
            while (srcY < canvas.height) {
                if (page > 0) pdf.addPage();
                const sliceH = Math.min(pageCanvasH, canvas.height - srcY);
                const sliceCanvas = document.createElement('canvas');
                sliceCanvas.width  = canvas.width;
                sliceCanvas.height = sliceH;
                const sctx = sliceCanvas.getContext('2d');
                sctx.fillStyle = '#ffffff';
                sctx.fillRect(0, 0, canvas.width, sliceH);
                sctx.drawImage(canvas, 0, srcY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
                pdf.addImage(sliceCanvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, pageW, sliceH * widthRatio);
                srcY += sliceH;
                page++;
            }
        }

        pdf.save(filename);
        showNotification('Đã xuất PDF thành công!', 'success');
    } catch (err) {
        console.error('PDF export error:', err);
        showNotification('Lỗi khi xuất PDF. Vui lòng thử lại!', 'error');
    } finally {
        if (container.parentNode) container.parentNode.removeChild(container);
    }
}

/** Export main quote as portrait A4 PDF */
async function exportToPDF() {
    if (typeof ensureQuoteVietQRReady === 'function') {
        await ensureQuoteVietQRReady();
    }
    const html = generateQuoteHTMLFullWidth();
    const name = document.getElementById('customerName')?.value || 'BaoGia';
    await _renderAndSavePDF(html, 'p', `BaoGia_${name}_${quoteNumber}.pdf`);
}

/** Export delivery note as landscape A4 PDF */
async function exportDeliveryNote() {
    const html = generateDeliveryHTML();
    const name = document.getElementById('customerName')?.value || 'GiaoHang';
    await _renderAndSavePDF(html, 'l', `PhieuGiao_${name}_${quoteNumber}.pdf`);
}

/** Export finalize / print-approval as portrait A4 PDF */
async function exportFinalizeToPDF() {
    const html = generateFinalizeHTML();
    const name = document.getElementById('customerName')?.value || 'XacNhan';
    await _renderAndSavePDF(html, 'p', `XacNhanMauIn_${name}_${quoteNumber}.pdf`);
}
