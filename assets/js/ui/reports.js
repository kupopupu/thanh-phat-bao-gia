/**
 * assets/js/ui/reports.js
 * --------------------------------------------------------------------------
 * Trung Tâm Thống Kê & Báo Cáo Chiến Lược – Thanh Phát ERP (100% SQL Neon DB)
 * - Render vào container độc lập #reportPage (cuộn mượt, không ghi đè Dashboard).
 * - Số liệu tổng hợp trực tiếp trên PostgreSQL (payload nhẹ ~2–5 KB).
 * - Thống nhất 100% doanh thu chốt, thực thu, công nợ, tỷ trọng sản phẩm, Pareto VIP.
 * - Biểu đồ SVG có lưới trục Y, nhãn giá trị, tooltip tương tác & ăn theo bộ lọc ngày.
 * --------------------------------------------------------------------------
 */

(function () {
    'use strict';

    let _activeTab      = 'overview'; // 'overview' | 'products' | 'customers' | 'trends'
    let _activeFilter   = 'this_month';
    let _customFrom     = '';
    let _customTo       = '';
    let _trendsYear     = new Date().getFullYear();
    let _includePending = false;
    let _lastOverviewQuotes = [];
    let _lastCustDebtMap    = {};
    let _lastTrendsMonths   = [];

    const fmt = v => new Intl.NumberFormat('vi-VN').format(Math.round(Number(v) || 0));
    const fmtShort = v => {
        const n = Number(v) || 0;
        if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'tỷ';
        if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'tr';
        if (n >= 1e3) return Math.round(n / 1e3) + 'k';
        return String(Math.round(n));
    };
    const esc = s => (typeof window.escapeHtml === 'function')
        ? window.escapeHtml(s)
        : String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    /* ── 1. TÍNH KHOẢNG NGÀY LỌC (THEO GIỜ VIỆT NAM) ─────────────────────── */

    function getFilterDateRange() {
        const now = new Date();
        const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
        const f = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

        if (_activeFilter === 'today')        return { from: f(now), to: f(now), label: 'Hôm nay' };
        if (_activeFilter === 'last_7d')      return { from: f(new Date(y, m, d - 6)), to: f(now), label: '7 ngày qua' };
        if (_activeFilter === 'this_month')   return { from: f(new Date(y, m, 1)), to: f(new Date(y, m + 1, 0)), label: `Tháng ${m + 1}/${y}` };
        if (_activeFilter === 'last_month')   return { from: f(new Date(y, m - 1, 1)), to: f(new Date(y, m, 0)), label: `Tháng ${m === 0 ? 12 : m}/${m === 0 ? y - 1 : y}` };
        if (_activeFilter === 'this_quarter') {
            const q = Math.floor(m / 3);
            return { from: f(new Date(y, q * 3, 1)), to: f(new Date(y, (q + 1) * 3, 0)), label: `Quý ${q + 1}/${y}` };
        }
        if (_activeFilter === 'this_year')    return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Năm ${y}` };
        if (_activeFilter === 'custom' && _customFrom && _customTo) {
            return { from: _customFrom, to: _customTo, label: `${_customFrom} → ${_customTo}` };
        }
        return { from: '', to: '', label: 'Toàn bộ thời gian' };
    }

    function _deltaBadge(curr, prev) {
        if (prev == null) return '';
        if (prev === 0) return curr > 0 ? `<span class="rev-kpi-badge success">Mới</span>` : '';
        const pct = Math.round(((curr - prev) / prev) * 100);
        if (pct === 0) return `<span class="rev-kpi-badge info">0% kỳ trước</span>`;
        const cls = pct > 0 ? 'success' : 'danger';
        return `<span class="rev-kpi-badge ${cls}">${pct > 0 ? '+' : ''}${pct}% kỳ trước</span>`;
    }

    /* ── 2. HELPER BIỂU ĐỒ SVG CỘT KÉP CÓ LƯỚI TRỤC Y & TOOLTIP ─────────── */

    function buildBarChartSvg(items, { chartId, onClickExpr }) {
        if (!items || !items.length) {
            return `<div style="text-align:center;padding:38px;color:var(--text-muted);font-size:12.5px;">Chưa có dữ liệu giao dịch trong khoảng thời gian này.</div>`;
        }
        const W = 720, H = 210, padL = 52, padR = 14, padT = 18, padB = 28;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const maxVal = Math.max(...items.map(x => Math.max(x.confirmed || 0, x.received || 0)), 1);

        // 4 đường lưới ngang trục Y
        const gridLines = [0, 0.33, 0.66, 1].map(ratio => {
            const val = maxVal * ratio;
            const y = padT + plotH * (1 - ratio);
            return `
                <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="${ratio === 0 ? '' : '3,3'}" stroke-width="1"/>
                <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" font-size="10" fill="var(--text-muted)" text-anchor="end">${fmtShort(val)}</text>
            `;
        }).join('');

        const n = items.length;
        const slotW = plotW / n;
        const barW  = Math.min(22, Math.max(5, Math.floor((slotW - 6) / 2)));
        const gap   = Math.max(1.5, Math.min(3, barW * 0.2));
        const labelStep = n > 16 ? Math.ceil(n / 12) : 1;

        const bars = items.map((it, i) => {
            const cx = padL + slotW * i + slotW / 2;
            const h1 = Math.max(it.confirmed > 0 ? 3 : 0, (it.confirmed / maxVal) * plotH);
            const h2 = Math.max(it.received > 0 ? 3 : 0, (it.received / maxVal) * plotH);
            const y1 = padT + plotH - h1;
            const y2 = padT + plotH - h2;
            const x1 = cx - barW - gap / 2;
            const x2 = cx + gap / 2;

            const showLbl = (i % labelStep === 0) || (i === n - 1);
            const clickAttr = onClickExpr ? `onclick="${onClickExpr(it)}"` : '';
            const tipTitle = esc(it.tipTitle || it.label);

            return `
                <g class="rev-bar-group" ${clickAttr}
                   onmouseenter="window._showRevTip(event, '${chartId}', '${tipTitle}', ${it.confirmed || 0}, ${it.received || 0}, ${it.count || 0})"
                   onmousemove="window._moveRevTip(event, '${chartId}')"
                   onmouseleave="window._hideRevTip('${chartId}')">
                    <rect x="${(padL + slotW * i).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${plotH}" fill="transparent"/>
                    <rect x="${x1.toFixed(1)}" y="${y1.toFixed(1)}" width="${barW}" height="${h1.toFixed(1)}" rx="3" fill="#0ea5e9"/>
                    <rect x="${x2.toFixed(1)}" y="${y2.toFixed(1)}" width="${barW}" height="${h2.toFixed(1)}" rx="3" fill="#10b981"/>
                    ${n <= 12 && it.confirmed > 0 ? `<text x="${cx.toFixed(1)}" y="${(Math.min(y1, y2) - 4).toFixed(1)}" font-size="9.5" font-weight="700" fill="var(--text-secondary)" text-anchor="middle">${fmtShort(it.confirmed)}</text>` : ''}
                    ${showLbl ? `<text x="${cx.toFixed(1)}" y="${H - 8}" font-size="10.5" font-weight="600" fill="var(--text-secondary)" text-anchor="middle">${esc(it.label)}</text>` : ''}
                </g>
            `;
        }).join('');

        return `
            <div class="rev-chart-box" id="${chartId}">
                <div class="rev-chart-tooltip" id="${chartId}_tip"></div>
                <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:225px;display:block;">
                    ${gridLines}
                    ${bars}
                </svg>
            </div>
        `;
    }

    window._showRevTip = function (e, chartId, title, confirmed, received, count) {
        const box = document.getElementById(chartId);
        const tip = document.getElementById(chartId + '_tip');
        if (!box || !tip) return;
        tip.innerHTML = `
            <div style="font-weight:800;margin-bottom:3px;color:#7dd3fc;">${title} (${count} đơn)</div>
            <div>Doanh thu chốt: <strong>${fmt(confirmed)}đ</strong></div>
            <div>Thực thu: <strong style="color:#4ade80;">${fmt(received)}đ</strong></div>
        `;
        tip.classList.add('show');
        window._moveRevTip(e, chartId);
    };

    window._moveRevTip = function (e, chartId) {
        const box = document.getElementById(chartId);
        const tip = document.getElementById(chartId + '_tip');
        if (!box || !tip) return;
        const rect = box.getBoundingClientRect();
        let left = e.clientX - rect.left + 12;
        if (left + tip.offsetWidth > rect.width - 8) left = e.clientX - rect.left - tip.offsetWidth - 12;
        let top = e.clientY - rect.top - tip.offsetHeight - 8;
        if (top < 6) top = e.clientY - rect.top + 14;
        tip.style.left = Math.max(6, left) + 'px';
        tip.style.top  = top + 'px';
    };

    window._hideRevTip = function (chartId) {
        const tip = document.getElementById(chartId + '_tip');
        if (tip) tip.classList.remove('show');
    };

    /* ── 3. RENDER 4 TABS ───────────────────────────────────────────────── */

    function renderOverviewTab(data, rangeLabel) {
        const k = data.kpis;
        const p = data.prevKpis;
        _lastOverviewQuotes = data.quotes || [];

        const bullets = [];
        if (k.totalCount > 0) {
            bullets.push(`Tỷ lệ chốt đơn đạt <strong>${k.winRate}%</strong> (${k.confirmedCount}/${k.totalCount} báo giá). ${k.winRate >= 70 ? 'Hiệu suất bán hàng tốt.' : 'Nên theo sát thêm các báo giá đang chờ xác nhận.'}`);
        }
        if (data.topProduct && k.totalConfirmed > 0) {
            const pct = Math.min(100, Math.round((data.topProduct.revenue / k.totalConfirmed) * 100));
            bullets.push(`Sản phẩm chủ lực (đơn chốt): <strong>${esc(data.topProduct.name)}</strong> đạt <strong>${fmt(data.topProduct.revenue)}đ</strong> (~${pct}% doanh thu chốt).`);
        }
        if (k.totalDebt > 0) {
            bullets.push(`Công nợ cần thu: <strong>${fmt(k.totalDebt)}đ</strong> (${k.debtRatio}% doanh thu chốt).${data.topDebtor ? ` Khách nợ lớn nhất: <strong>${esc(data.topDebtor.name)}</strong> (${fmt(data.topDebtor.debt)}đ).` : ''}`);
        } else if (k.confirmedCount > 0) {
            bullets.push(`Dòng tiền sạch: <strong>100% đơn chốt trong kỳ đã thu đủ tiền</strong>.`);
        }
        if (data.warehouseDeficitCount > 0) {
            bullets.push(`Cảnh báo kho: Có <strong style="color:var(--danger);">${data.warehouseDeficitCount} mặt hàng</strong> đang thiếu tồn kho cho đơn đã chốt. <a href="javascript:void(0)" onclick="showWarehousePage('DEFICIT')" style="color:var(--accent);font-weight:700;">Xem kho ngay →</a>`);
        }

        const chartItems = (data.series || []).map(s => ({
            label:     data.groupByMonth ? s.bucket.slice(5) + '/' + s.bucket.slice(2, 4) : s.bucket.slice(8, 10) + '/' + s.bucket.slice(5, 7),
            tipTitle:  data.groupByMonth ? `Tháng ${s.bucket}` : `Ngày ${s.bucket}`,
            confirmed: s.confirmed,
            received:  s.received,
            count:     s.count,
        }));

        const stMeta = [
            { key: 'completed',  label: 'Hoàn thành',    color: '#10b981' },
            { key: 'deposited',  label: 'Đã đặt cọc',    color: '#0ea5e9' },
            { key: 'no_deposit', label: 'Không cọc',     color: '#f59e0b' },
            { key: 'pending',    label: 'Chưa xác nhận', color: '#94a3b8' },
        ];
        const stMap = Object.fromEntries((data.statusBreakdown || []).map(x => [x.status, x]));
        const stRows = stMeta.map(m => {
            const row = stMap[m.key] || { count: 0, total: 0 };
            const pct = k.totalPipeline > 0 ? Math.round((row.total / k.totalPipeline) * 100) : 0;
            return `
                <div>
                    <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
                        <span style="font-weight:600;display:flex;align-items:center;gap:6px;">
                            <i style="width:8px;height:8px;border-radius:50%;background:${m.color};display:inline-block;"></i>
                            ${m.label} (${row.count})
                        </span>
                        <span style="font-weight:700;">${fmt(row.total)}đ <span style="font-weight:400;color:var(--text-muted);font-size:11px;">(${pct}%)</span></span>
                    </div>
                    <div class="rev-prog-track"><div class="rev-prog-fill" style="width:${pct}%;background:${m.color};"></div></div>
                </div>
            `;
        }).join('');

        return `
            ${bullets.length ? `
                <div class="rev-insights-box">
                    <div class="rev-insights-header">
                        <span>Đúc kết vận hành (${esc(rangeLabel)})</span>
                        <span style="font-weight:500;font-size:11px;text-transform:none;color:var(--text-muted);">Tính trực tiếp trên Neon DB</span>
                    </div>
                    <ul class="rev-insights-list">${bullets.map(b => `<li>${b}</li>`).join('')}</ul>
                </div>
            ` : ''}

            <div class="rev-kpi-grid">
                <div class="rev-kpi-card kpi-blue">
                    <div class="rev-kpi-label">Doanh thu chốt</div>
                    <div class="rev-kpi-value" style="color:#0ea5e9;">${fmt(k.totalConfirmed)}đ</div>
                    <div class="rev-kpi-sub">
                        <span class="rev-kpi-badge info">${k.confirmedCount} đơn</span>
                        ${_deltaBadge(k.totalConfirmed, p ? p.totalConfirmed : null)}
                    </div>
                </div>
                <div class="rev-kpi-card kpi-emerald">
                    <div class="rev-kpi-label">Thực thu tiền mặt</div>
                    <div class="rev-kpi-value" style="color:#10b981;">${fmt(k.received)}đ</div>
                    <div class="rev-kpi-sub">${_deltaBadge(k.received, p ? p.received : null) || '<span>Đã thu cọc & thu đủ</span>'}</div>
                </div>
                <div class="rev-kpi-card kpi-danger">
                    <div class="rev-kpi-label">Công nợ phải thu</div>
                    <div class="rev-kpi-value" style="color:${k.totalDebt > 0 ? '#ef4444' : 'var(--text-muted)'};">${fmt(k.totalDebt)}đ</div>
                    <div class="rev-kpi-sub">
                        <span class="rev-kpi-badge ${k.debtRatio > 25 ? 'danger' : 'warning'}">${k.debtRatio}% doanh thu chốt</span>
                    </div>
                </div>
                <div class="rev-kpi-card kpi-indigo">
                    <div class="rev-kpi-label">Giá trị TB / Đơn</div>
                    <div class="rev-kpi-value">${fmt(k.aov)}đ</div>
                    <div class="rev-kpi-sub"><span class="rev-kpi-badge success">${k.winRate}% tỷ lệ chốt</span></div>
                </div>
                <div class="rev-kpi-card">
                    <div class="rev-kpi-label">Tổng báo giá (Pipeline)</div>
                    <div class="rev-kpi-value" style="color:var(--text-secondary);">${fmt(k.totalPipeline)}đ</div>
                    <div class="rev-kpi-sub"><span>${k.totalCount} báo giá đã lập</span></div>
                </div>
            </div>

            <div class="rev-grid-2col">
                <div class="rev-panel">
                    <div class="rev-panel-header">
                        <h4 class="rev-panel-title">Biểu đồ Doanh thu chốt & Thực thu (${esc(rangeLabel)})</h4>
                        <div class="rev-chart-legend">
                            <span class="rev-legend-item"><i class="rev-legend-dot" style="background:#0ea5e9;"></i>Doanh thu chốt</span>
                            <span class="rev-legend-item"><i class="rev-legend-dot" style="background:#10b981;"></i>Thực thu</span>
                        </div>
                    </div>
                    ${buildBarChartSvg(chartItems, { chartId: 'revOverviewChart' })}
                </div>

                <div class="rev-panel">
                    <div class="rev-panel-header">
                        <h4 class="rev-panel-title">Cơ cấu trạng thái báo giá</h4>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:12px;margin-top:4px;">${stRows}</div>
                </div>
            </div>

            <div class="rev-panel">
                <div class="rev-panel-header">
                    <h4 class="rev-panel-title">Giao dịch trong kỳ lọc (${_lastOverviewQuotes.length} đơn gần nhất)</h4>
                    <button type="button" class="btn btn-secondary" onclick="window.exportRevenueFilterCsv()" style="padding:4px 10px;font-size:12px;">Xuất CSV kỳ này</button>
                </div>
                <div style="overflow-x:auto;max-height:340px;">
                    <table class="quote-list-table" style="width:100%;">
                        <thead><tr>
                            <th>Mã BG</th>
                            <th>Khách hàng</th>
                            <th style="text-align:center;">Ngày lập</th>
                            <th style="text-align:center;">Trạng thái</th>
                            <th style="text-align:right;">Tổng tiền</th>
                            <th style="text-align:right;">Đã thu</th>
                            <th style="text-align:right;">Còn nợ</th>
                        </tr></thead>
                        <tbody>
                            ${!_lastOverviewQuotes.length
                                ? `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--text-muted);">Không có báo giá nào trong kỳ lọc.</td></tr>`
                                : _lastOverviewQuotes.map(q => {
                                    const stBadge = q.orderStatus === 'completed' ? '<span class="badge badge-completed">Hoàn thành</span>'
                                        : (q.orderStatus === 'deposited' ? '<span class="badge badge-deposited">Đã cọc</span>'
                                        : (q.orderStatus === 'no_deposit' ? '<span class="badge badge-no-deposit">Không cọc</span>'
                                        : '<span class="badge badge-pending">Chờ duyệt</span>'));
                                    return `<tr>
                                        <td class="td-code" style="cursor:pointer;" onclick="if(typeof viewSavedQuote==='function') viewSavedQuote('${esc(q.id)}')">${esc(q.id)}</td>
                                        <td class="td-strong">${esc(q.customerName)}</td>
                                        <td style="text-align:center;" class="td-muted">${esc(q.createdDate)}</td>
                                        <td style="text-align:center;">${stBadge}</td>
                                        <td style="text-align:right;" class="td-strong">${fmt(q.total)}đ</td>
                                        <td style="text-align:right;color:#10b981;font-weight:600;">${fmt(q.received)}đ</td>
                                        <td style="text-align:right;color:${q.debt > 0 ? '#ef4444' : 'var(--text-muted)'};font-weight:${q.debt > 0 ? '700' : '400'};">${fmt(q.debt)}đ</td>
                                    </tr>`;
                                }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function renderProductsTab(data) {
        const byRev = data.byRevenue || [];
        const byQty = data.byQuantity || [];
        return `
            <div class="rev-panel">
                <div class="rev-panel-header">
                    <div>
                        <h4 class="rev-panel-title">Top 15 Sản Phẩm Theo Doanh Thu (Tổng: ${fmt(data.grandTotalRevenue)}đ)</h4>
                        <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">Tỷ trọng tính trên tổng doanh thu toàn bộ mặt hàng • Kèm tồn kho khả dụng hiện tại</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;">
                        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--text-secondary);cursor:pointer;">
                            <input type="checkbox" ${_includePending ? 'checked' : ''} onchange="window.toggleReportIncludePending(this.checked)">
                            Tính cả đơn chưa chốt
                        </label>
                        <span class="count-pill">${data.totalProducts} mặt hàng</span>
                    </div>
                </div>
                <div style="overflow-x:auto;">
                    <table class="quote-list-table" style="width:100%;">
                        <thead><tr>
                            <th style="width:44px;text-align:center;">#</th>
                            <th>Tên hàng hóa / Quy cách</th>
                            <th style="width:70px;text-align:center;">ĐVT</th>
                            <th style="width:95px;text-align:right;">Sản lượng</th>
                            <th style="width:130px;text-align:right;">Doanh thu</th>
                            <th style="width:155px;text-align:center;">Tỷ trọng tổng DT</th>
                            <th style="width:115px;text-align:center;">Tồn khả dụng</th>
                        </tr></thead>
                        <tbody>
                            ${!byRev.length
                                ? `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--text-muted);">Chưa có dữ liệu sản phẩm trong kỳ này.</td></tr>`
                                : byRev.map((p, idx) => {
                                    const rankCls = idx < 3 ? `top-${idx + 1}` : '';
                                    const stockBadge = p.productId == null
                                        ? `<span class="wh-badge neutral">Ngoài DM</span>`
                                        : (p.available < 0
                                            ? `<span class="wh-badge danger">Thiếu ${fmt(Math.abs(p.available))}</span>`
                                            : `<span class="wh-badge success">${fmt(p.available)}</span>`);
                                    return `<tr>
                                        <td style="text-align:center;"><span class="rev-rank ${rankCls}">${idx + 1}</span></td>
                                        <td class="pl-td-name td-strong">${esc(p.name)}</td>
                                        <td style="text-align:center;" class="td-muted">${esc(p.unit)}</td>
                                        <td style="text-align:right;font-weight:600;">${fmt(p.totalQty)}</td>
                                        <td style="text-align:right;" class="td-strong">${fmt(p.totalRevenue)}đ</td>
                                        <td>
                                            <div style="display:flex;align-items:center;gap:7px;">
                                                <div class="rev-prog-track" style="flex:1;"><div class="rev-prog-fill" style="width:${Math.min(100, p.sharePct)}%;"></div></div>
                                                <span style="font-size:11px;font-weight:700;min-width:38px;text-align:right;">${p.sharePct}%</span>
                                            </div>
                                        </td>
                                        <td style="text-align:center;">${stockBadge}</td>
                                    </tr>`;
                                }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="rev-panel">
                <div class="rev-panel-header">
                    <h4 class="rev-panel-title">Top 10 Mặt Hàng Tiêu Thụ Nhiều Nhất (Theo Sản Lượng)</h4>
                </div>
                <div style="overflow-x:auto;">
                    <table class="quote-list-table" style="width:100%;">
                        <thead><tr>
                            <th style="width:44px;text-align:center;">#</th>
                            <th>Sản phẩm</th>
                            <th style="width:80px;text-align:center;">ĐVT</th>
                            <th style="width:90px;text-align:center;">Số đơn</th>
                            <th style="width:120px;text-align:right;">Tổng SL</th>
                        </tr></thead>
                        <tbody>
                            ${byQty.map((p, idx) => `<tr>
                                <td style="text-align:center;"><span class="rev-rank ${idx < 3 ? 'top-' + (idx + 1) : ''}">${idx + 1}</span></td>
                                <td class="td-strong">${esc(p.name)}</td>
                                <td style="text-align:center;" class="td-muted">${esc(p.unit)}</td>
                                <td style="text-align:center;" class="td-muted">${p.orderCount}</td>
                                <td style="text-align:right;font-weight:800;color:var(--accent);">${fmt(p.totalQty)}</td>
                            </tr>`).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function renderCustomersTab(data) {
        const debtList = data.debtRanking || [];
        const vipList  = data.topVip || [];
        _lastCustDebtMap = {};
        debtList.forEach(c => { _lastCustDebtMap[c.id] = c; });

        return `
            <div class="rev-panel" style="border-left:4px solid #ef4444;">
                <div class="rev-panel-header">
                    <div>
                        <h4 class="rev-panel-title" style="color:#ef4444;">Ưu Tiên Thu Hồi Công Nợ</h4>
                        <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">Bấm "Xem đơn nợ" để mở chi tiết từng đơn và xác nhận thu đủ trực tiếp</div>
                    </div>
                    <span class="wh-badge danger">${debtList.length} khách còn nợ</span>
                </div>
                ${!debtList.length
                    ? `<div style="text-align:center;padding:24px;color:#10b981;font-weight:700;">Tuyệt vời! Không có khách hàng nào còn công nợ trong kỳ này.</div>`
                    : `<div style="overflow-x:auto;">
                        <table class="quote-list-table" style="width:100%;">
                            <thead><tr>
                                <th>Khách hàng</th>
                                <th>Số điện thoại</th>
                                <th style="text-align:center;">Số đơn nợ</th>
                                <th style="text-align:right;">Tổng nợ</th>
                                <th style="text-align:right;">Thao tác</th>
                            </tr></thead>
                            <tbody>
                                ${debtList.map(c => `<tr>
                                    <td class="td-strong">${esc(c.name)}</td>
                                    <td><a href="tel:${esc(c.phone)}" style="color:var(--accent);font-weight:600;text-decoration:none;">${esc(c.phone || '—')}</a></td>
                                    <td style="text-align:center;"><span class="count-pill">${c.debtQuotes.length} đơn</span></td>
                                    <td style="text-align:right;color:#ef4444;font-weight:800;">${fmt(c.totalDebt)}đ</td>
                                    <td style="text-align:right;">
                                        <button type="button" class="btn btn-secondary" style="padding:3px 10px;font-size:11.5px;" onclick="window.openCustomerDebtModal(${c.id})">Xem đơn nợ</button>
                                    </td>
                                </tr>`).join('')}
                            </tbody>
                        </table>
                    </div>`}
            </div>

            <div class="rev-panel">
                <div class="rev-panel-header">
                    <div>
                        <h4 class="rev-panel-title">Bảng Vàng Khách Hàng VIP (Theo Doanh Thu Chốt)</h4>
                        <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">Quy luật Pareto: Top <strong>${data.top20Count}</strong> khách hàng đóng góp <strong>${data.paretoRatio}%</strong> doanh thu chốt</div>
                    </div>
                    <span class="count-pill">${data.totalVipCount} khách hàng</span>
                </div>
                <div style="overflow-x:auto;">
                    <table class="quote-list-table" style="width:100%;">
                        <thead><tr>
                            <th style="width:44px;text-align:center;">#</th>
                            <th>Tên khách hàng</th>
                            <th>Số điện thoại</th>
                            <th style="text-align:center;">Đơn chốt</th>
                            <th style="text-align:center;">Đơn gần nhất</th>
                            <th style="text-align:right;">Doanh thu chốt</th>
                        </tr></thead>
                        <tbody>
                            ${!vipList.length
                                ? `<tr><td colspan="6" style="text-align:center;padding:28px;color:var(--text-muted);">Chưa có khách hàng chốt đơn trong kỳ lọc.</td></tr>`
                                : vipList.map((c, idx) => `<tr>
                                    <td style="text-align:center;"><span class="rev-rank ${idx < 3 ? 'top-' + (idx + 1) : ''}">${idx + 1}</span></td>
                                    <td class="td-strong">${esc(c.name)}</td>
                                    <td class="td-muted">${esc(c.phone || '—')}</td>
                                    <td style="text-align:center;"><span class="count-pill">${c.confirmedCount} đơn</span></td>
                                    <td style="text-align:center;" class="td-muted">${esc(c.lastDate)}</td>
                                    <td style="text-align:right;color:#0ea5e9;font-weight:800;">${fmt(c.confirmedSpent)}đ</td>
                                </tr>`).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function renderTrendsTab(data) {
        const year   = data.year;
        const months = data.months || [];
        _lastTrendsMonths = months;

        const yConfirmed = months.reduce((s, m) => s + m.confirmedRevenue, 0);
        const yReceived  = months.reduce((s, m) => s + m.received, 0);
        const yDebt      = months.reduce((s, m) => s + m.debt, 0);
        const yConfCount = months.reduce((s, m) => s + m.confirmedCount, 0);

        const chartItems = months.map(m => ({
            key:       m.key,
            label:     m.label,
            tipTitle:  `Tháng ${m.month}/${year}`,
            confirmed: m.confirmedRevenue,
            received:  m.received,
            count:     m.confirmedCount,
        }));

        return `
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:var(--pastel-50);padding:8px 12px;border-radius:var(--radius-md);border:1px solid var(--border);">
                <div style="display:flex;gap:6px;align-items:center;">
                    <button type="button" class="ql-pg-btn" onclick="window.changeTrendsYear(${year - 1})" title="Năm trước">‹</button>
                    <span class="count-pill" style="font-size:12.5px;padding:3px 12px;">Năm ${year}</span>
                    <button type="button" class="ql-pg-btn" onclick="window.changeTrendsYear(${year + 1})" title="Năm sau">›</button>
                    <span style="font-size:12px;color:var(--text-muted);margin-left:6px;">(${yConfCount} đơn chốt trong năm)</span>
                </div>
                <button type="button" class="btn btn-secondary" onclick="window.exportMonthlyRevenueCsv(${year})" style="padding:4px 10px;font-size:12px;">Xuất CSV Năm ${year}</button>
            </div>

            <div class="rev-kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));">
                <div class="rev-kpi-card kpi-blue">
                    <div class="rev-kpi-label">Doanh thu chốt năm ${year}</div>
                    <div class="rev-kpi-value" style="color:#0ea5e9;">${fmt(yConfirmed)}đ</div>
                    <div class="rev-kpi-sub"><span>Không gồm đơn chờ duyệt</span></div>
                </div>
                <div class="rev-kpi-card kpi-emerald">
                    <div class="rev-kpi-label">Thực thu năm</div>
                    <div class="rev-kpi-value" style="color:#10b981;">${fmt(yReceived)}đ</div>
                    <div class="rev-kpi-sub"><span>Tiền cọc & thanh toán đủ</span></div>
                </div>
                <div class="rev-kpi-card kpi-danger">
                    <div class="rev-kpi-label">Công nợ năm</div>
                    <div class="rev-kpi-value" style="color:${yDebt > 0 ? '#ef4444' : 'var(--text-muted)'};">${fmt(yDebt)}đ</div>
                    <div class="rev-kpi-sub"><span>Chưa thu hết trong năm</span></div>
                </div>
                <div class="rev-kpi-card kpi-indigo">
                    <div class="rev-kpi-label">Đơn chốt / Năm</div>
                    <div class="rev-kpi-value">${yConfCount}</div>
                    <div class="rev-kpi-sub"><span>Bấm cột tháng để xem đơn</span></div>
                </div>
            </div>

            <div class="rev-panel">
                <div class="rev-panel-header">
                    <h4 class="rev-panel-title">Biểu đồ Doanh thu chốt & Thực thu 12 tháng (${year})</h4>
                    <div class="rev-chart-legend">
                        <span class="rev-legend-item"><i class="rev-legend-dot" style="background:#0ea5e9;"></i>Doanh thu chốt</span>
                        <span class="rev-legend-item"><i class="rev-legend-dot" style="background:#10b981;"></i>Thực thu</span>
                    </div>
                </div>
                ${buildBarChartSvg(chartItems, {
                    chartId: 'revTrendsChart',
                    onClickExpr: it => `window.showMonthlyDetails('${it.key}')`,
                })}
            </div>

            <div id="monthlyDetails" class="rev-panel" style="color:var(--text-muted);font-size:12.5px;">
                Bấm vào bất kỳ cột tháng nào (T1 – T12) để tải danh sách đơn hàng của tháng đó từ Neon DB.
            </div>
        `;
    }

    /* ── 4. ĐIỀU PHỐI CHÍNH ─────────────────────────────────────────────── */

    function renderTimeFilterBarHtml() {
        const presets = [
            { id: 'all',          label: 'Tất cả' },
            { id: 'today',        label: 'Hôm nay' },
            { id: 'last_7d',      label: '7 ngày' },
            { id: 'this_month',   label: 'Tháng này' },
            { id: 'last_month',   label: 'Tháng trước' },
            { id: 'this_quarter', label: 'Quý này' },
            { id: 'this_year',    label: 'Năm nay' },
        ];
        return `
            <div class="rev-filter-bar">
                <div class="rev-filter-presets">
                    ${presets.map(p => `<button type="button" class="rev-filter-btn ${_activeFilter === p.id ? 'active' : ''}" onclick="window.setRevenueTimeFilter('${p.id}')">${p.label}</button>`).join('')}
                </div>
                <div class="rev-custom-range">
                    <span>Từ:</span>
                    <input type="date" id="revDateFrom" value="${_customFrom}" onchange="window.setRevenueCustomDate()">
                    <span>đến:</span>
                    <input type="date" id="revDateTo" value="${_customTo}" onchange="window.setRevenueCustomDate()">
                </div>
            </div>
        `;
    }

    const _reportCache = new Map();
    const _REP_CACHE_TTL_MS = 60000;
    let _repReqSeq = 0;

    window.clearReportCache = function () {
        _reportCache.clear();
    };

    function _renderTabContent(tab, data, rangeLabel) {
        if (tab === 'overview')       return renderOverviewTab(data, rangeLabel);
        if (tab === 'products')  return renderProductsTab(data);
        if (tab === 'customers') return renderCustomersTab(data);
        if (tab === 'trends')    return renderTrendsTab(data);
        return '';
    }

    async function showRevenueAnalyticsHub(activeTab, yearParam) {
        if (typeof _setActiveNav === 'function') _setActiveNav('sbNavRevenueHub');
        if (typeof _switchWorkspaceView === 'function') _switchWorkspaceView('reports');
        if (activeTab) _activeTab = activeTab;
        if (typeof yearParam === 'number' && !isNaN(yearParam)) _trendsYear = yearParam;

        const container = document.getElementById('reportPage');
        if (!container) return;

        const reqSeq = ++_repReqSeq;
        const reqTab = _activeTab;
        const range = getFilterDateRange();
        const cacheKey = `${reqTab}_${_trendsYear}_${range.from}_${range.to}_${_includePending}`;
        const cachedEntry = _reportCache.get(cacheKey);
        const cachedData = (cachedEntry && (Date.now() - cachedEntry.ts < _REP_CACHE_TTL_MS))
            ? cachedEntry.data
            : null;

        const rawPillText = reqTab === 'trends' ? `Năm ${_trendsYear}` : range.label;

        // Đảm bảo shell đã dựng, tránh giật lag khi chuyển tab
        const existingWrap = container.querySelector('.rev-hub-wrap');
        if (!existingWrap) {
            container.innerHTML = `
                <div class="rev-hub-wrap">
                    <div class="rev-hub-topbar">
                        <div class="rev-hub-title-group">
                            <h2 class="rev-hub-title">Trung Tâm Thống Kê & Báo Cáo</h2>
                            <span class="count-pill" id="revHubPill">${esc(rawPillText)}</span>
                        </div>
                        <div class="rev-hub-tabs">
                            <button type="button" class="rev-hub-tab-btn ${reqTab === 'overview'  ? 'active' : ''}" onclick="window.switchRevenueTab('overview')">Tổng quan & KPIs</button>
                            <button type="button" class="rev-hub-tab-btn ${reqTab === 'products'  ? 'active' : ''}" onclick="window.switchRevenueTab('products')">Hiệu quả Sản phẩm</button>
                            <button type="button" class="rev-hub-tab-btn ${reqTab === 'customers' ? 'active' : ''}" onclick="window.switchRevenueTab('customers')">Khách hàng & Công nợ</button>
                            <button type="button" class="rev-hub-tab-btn ${reqTab === 'trends'    ? 'active' : ''}" onclick="window.switchRevenueTab('trends')">Xu hướng 12 Tháng</button>
                        </div>
                    </div>
                    <div id="revHubFilterSlot">${reqTab !== 'trends' ? renderTimeFilterBarHtml() : ''}</div>
                    <div id="revHubContent" style="display:flex;flex-direction:column;gap:12px;">
                        ${cachedData ? _renderTabContent(reqTab, cachedData, range.label) : '<div style="text-align:center;padding:48px;color:var(--text-muted);">Đang tổng hợp số liệu từ Neon PostgreSQL...</div>'}
                    </div>
                </div>
            `;
        } else {
            // Cập nhật tab active và pill (textContent không cần esc để tránh double-escape)
            const pill = document.getElementById('revHubPill');
            if (pill) pill.textContent = rawPillText;
            existingWrap.querySelectorAll('.rev-hub-tab-btn').forEach(btn => {
                const match = btn.getAttribute('onclick')?.includes(`'${reqTab}'`);
                btn.classList.toggle('active', !!match);
            });
            const filterSlot = document.getElementById('revHubFilterSlot');
            if (filterSlot) filterSlot.innerHTML = (reqTab !== 'trends') ? renderTimeFilterBarHtml() : '';

            const contentEl = document.getElementById('revHubContent');
            if (contentEl) {
                if (cachedData) {
                    contentEl.innerHTML = _renderTabContent(reqTab, cachedData, range.label);
                } else {
                    contentEl.innerHTML = '<div style="text-align:center;padding:48px;color:var(--text-muted);">Đang tổng hợp số liệu từ Neon PostgreSQL...</div>';
                }
            }
        }

        const contentEl = document.getElementById('revHubContent');

        try {
            const qs = new URLSearchParams({ tab: reqTab });
            if (reqTab === 'trends') {
                qs.set('year', String(_trendsYear));
            } else {
                if (range.from) qs.set('from', range.from);
                if (range.to)   qs.set('to', range.to);
                if (reqTab === 'products' && _includePending) qs.set('includePending', '1');
            }

            const data = await apiFetch('/api/reports?' + qs.toString());
            _reportCache.set(cacheKey, { ts: Date.now(), data });
            // Chống race condition khi bấm chuyển tab liên tục
            if (reqSeq !== _repReqSeq) return;
            if (contentEl) {
                contentEl.innerHTML = _renderTabContent(reqTab, data, range.label);
            }
        } catch (err) {
            if (reqSeq !== _repReqSeq) return;
            if (!cachedData && contentEl) {
                contentEl.innerHTML = `<div style="text-align:center;padding:40px;color:var(--danger);">Lỗi tải báo cáo từ Neon DB: ${esc(err.message)}</div>`;
            }
        }
    }

    /* ── 5. MODAL CHI TIẾT CÔNG NỢ (THAY THẾ ALERT THÔ SƠ) ─────────────── */

    window.openCustomerDebtModal = function (custId) {
        const c = _lastCustDebtMap[custId];
        const modal = document.getElementById('whDetailModal');
        const title = document.getElementById('whDetailModalTitle');
        const body  = document.getElementById('whDetailModalBody');
        if (!c || !modal || !body) return;

        title.textContent = `Công nợ: ${c.name} (${fmt(c.totalDebt)}đ)`;
        body.innerHTML = `
            <div style="margin-bottom:10px;font-size:12.5px;color:var(--text-secondary);">
                SĐT: <strong>${esc(c.phone || '—')}</strong> • Tổng cộng <strong>${c.debtQuotes.length} đơn</strong> chưa thu đủ.
            </div>
            <table class="pl-table" style="width:100%;">
                <thead><tr>
                    <th>Mã đơn</th>
                    <th style="text-align:center;">Ngày lập</th>
                    <th style="text-align:right;">Tổng đơn</th>
                    <th style="text-align:right;">Còn nợ</th>
                    <th style="text-align:right;">Thao tác</th>
                </tr></thead>
                <tbody>
                    ${c.debtQuotes.map(q => `<tr>
                        <td class="td-code" style="cursor:pointer;" onclick="document.getElementById('whDetailModal').style.display='none'; if(typeof viewSavedQuote==='function') viewSavedQuote('${esc(q.id)}')">${esc(q.id)}</td>
                        <td style="text-align:center;" class="td-muted">${esc(q.date)}</td>
                        <td style="text-align:right;" class="td-strong">${fmt(q.total)}đ</td>
                        <td style="text-align:right;color:#ef4444;font-weight:800;">${fmt(q.debt)}đ</td>
                        <td style="text-align:right;">
                            <button type="button" class="btn btn-primary" style="padding:3px 9px;font-size:11px;" onclick="window._collectDebtFromModal('${esc(q.id)}')">Thu đủ</button>
                        </td>
                    </tr>`).join('')}
                </tbody>
            </table>
        `;
        modal.style.display = 'flex';
    };

    window._collectDebtFromModal = async function (quoteId) {
        if (typeof markFullPayment !== 'function') return;
        const ok = await markFullPayment(quoteId);
        if (ok) {
            document.getElementById('whDetailModal').style.display = 'none';
            showRevenueAnalyticsHub('customers');
        }
    };

    /* ── 6. CHI TIẾT 1 THÁNG & GLOBAL BINDINGS ─────────────────────────── */

    window.showMonthlyDetails = async function (monthKey) {
        const ct = document.getElementById('monthlyDetails');
        if (!ct) return;
        ct.innerHTML = `<div style="padding:16px;color:var(--text-muted);">Đang tải danh sách đơn tháng ${esc(monthKey)}...</div>`;
        try {
            const data = await apiFetch(`/api/reports?tab=month_detail&month=${encodeURIComponent(monthKey)}`);
            const rows = data.quotes || [];
            if (!rows.length) {
                ct.innerHTML = `<div style="padding:12px;color:var(--text-muted);">Không có báo giá nào trong tháng ${esc(monthKey)}.</div>`;
                return;
            }
            ct.innerHTML = `
                <div class="rev-panel-header">
                    <h4 class="rev-panel-title">Danh sách báo giá tháng ${esc(monthKey)} (${rows.length} đơn)</h4>
                </div>
                <div style="overflow-x:auto;max-height:300px;">
                    <table class="quote-list-table" style="width:100%;">
                        <thead><tr>
                            <th>Mã BG</th>
                            <th>Khách hàng</th>
                            <th style="text-align:center;">Ngày lập</th>
                            <th style="text-align:center;">Trạng thái</th>
                            <th style="text-align:right;">Tổng tiền</th>
                            <th style="text-align:right;">Đã thu</th>
                            <th style="text-align:right;">Còn nợ</th>
                        </tr></thead>
                        <tbody>
                            ${rows.map(q => {
                                const stBadge = q.orderStatus === 'completed' ? '<span class="badge badge-completed">Hoàn thành</span>'
                                    : (q.orderStatus === 'deposited' ? '<span class="badge badge-deposited">Đã cọc</span>'
                                    : (q.orderStatus === 'no_deposit' ? '<span class="badge badge-no-deposit">Không cọc</span>'
                                    : '<span class="badge badge-pending">Chờ duyệt</span>'));
                                return `<tr>
                                    <td class="td-code" style="cursor:pointer;" onclick="if(typeof viewSavedQuote==='function') viewSavedQuote('${esc(q.id)}')">${esc(q.id)}</td>
                                    <td class="td-strong">${esc(q.customerName)}</td>
                                    <td style="text-align:center;" class="td-muted">${esc(q.createdDate)}</td>
                                    <td style="text-align:center;">${stBadge}</td>
                                    <td style="text-align:right;" class="td-strong">${fmt(q.total)}đ</td>
                                    <td style="text-align:right;color:#10b981;">${fmt(q.received)}đ</td>
                                    <td style="text-align:right;color:${q.debt > 0 ? '#ef4444' : 'var(--text-muted)'};font-weight:${q.debt > 0 ? '700' : '400'};">${fmt(q.debt)}đ</td>
                                </tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        } catch (e) {
            ct.innerHTML = `<div style="padding:12px;color:var(--danger);">Lỗi tải chi tiết tháng: ${esc(e.message)}</div>`;
        }
    };

    window.showRevenueAnalyticsHub = showRevenueAnalyticsHub;
    window.switchRevenueTab = tab => showRevenueAnalyticsHub(tab);
    window.setRevenueTimeFilter = key => { _activeFilter = key; _customFrom = ''; _customTo = ''; showRevenueAnalyticsHub(); };
    window.setRevenueCustomDate = () => {
        const f = document.getElementById('revDateFrom')?.value;
        const t = document.getElementById('revDateTo')?.value;
        if (f && t) { _activeFilter = 'custom'; _customFrom = f; _customTo = t; showRevenueAnalyticsHub(); }
    };
    window.changeTrendsYear = y => showRevenueAnalyticsHub('trends', y);
    window.toggleReportIncludePending = checked => { _includePending = !!checked; showRevenueAnalyticsHub('products'); };

    window.exportRevenueFilterCsv = function () {
        if (!_lastOverviewQuotes.length) { showNotification('Không có dữ liệu để xuất.', 'info'); return; }
        const headers = ['Mã Báo Giá', 'Khách Hàng', 'SĐT', 'Ngày Lập', 'Trạng Thái', 'Tổng Tiền', 'Đã Thu', 'Còn Nợ'];
        const lines = [
            headers.join(','),
            ..._lastOverviewQuotes.map(q => [q.id, q.customerName, q.customerPhone, q.createdDate, q.orderStatus, q.total, q.received, q.debt].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')),
        ];
        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `BaoCao_DoanhThu_${_activeFilter}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    };

    window.exportMonthlyRevenueCsv = function (year) {
        if (!_lastTrendsMonths.length) return;
        const headers = ['Tháng', 'Đơn Chốt', 'Doanh Thu Chốt', 'Thực Thu', 'Công Nợ'];
        const lines = [
            headers.join(','),
            ..._lastTrendsMonths.map(m => [m.key, m.confirmedCount, m.confirmedRevenue, m.received, m.debt].join(',')),
        ];
        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `DoanhThu_12Thang_${year}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
})();
