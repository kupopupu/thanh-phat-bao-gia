/**
 * assets/js/ui/auth.js
 * --------------------------------------------------------------------------
 * Giao diện Đăng nhập & Quản lý Tài khoản Quản trị (Single Admin) – Thanh Phát ERP.
 * - Kiểm tra phiên đăng nhập qua GET /api/auth khi mở ứng dụng.
 * - Hiển thị màn hình đăng nhập toàn màn hình nếu chưa đăng nhập (HTTP 401).
 * - Cho phép chỉnh sửa Số điện thoại, Tên hiển thị và Mật khẩu trực tiếp trong app.
 * --------------------------------------------------------------------------
 */
(function () {
    'use strict';

    window.currentAdminUser = null;
    let _appBooted = false;

    function _injectAuthStyles() {
        if (document.getElementById('tpAuthStyles')) return;
        const style = document.createElement('style');
        style.id = 'tpAuthStyles';
        style.textContent = `
            #tpLoginOverlay {
                position: fixed; inset: 0; z-index: 100000;
                background: linear-gradient(135deg, #061326 0%, #0d2547 55%, #123663 100%);
                display: none; align-items: center; justify-content: center;
                padding: 20px; font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, sans-serif;
            }
            #tpLoginOverlay.show { display: flex; }
            .tp-auth-card {
                width: 100%; max-width: 400px;
                background: #ffffff; color: #0f172a;
                border-radius: 16px; padding: 32px 28px 28px;
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
                border: 1px solid rgba(255, 255, 255, 0.14);
            }
            html.dark-mode .tp-auth-card {
                background: #0f1f36; color: #e2e8f0;
                border-color: rgba(148, 163, 184, 0.2);
            }
            .tp-auth-brand { text-align: center; margin-bottom: 22px; }
            .tp-auth-brand img { height: 44px; object-fit: contain; margin-bottom: 10px; }
            .tp-auth-brand h2 { margin: 0 0 4px; font-size: 20px; font-weight: 800; color: #0b2545; }
            html.dark-mode .tp-auth-brand h2 { color: #f8fafc; }
            .tp-auth-brand p { margin: 0; font-size: 13px; color: #64748b; }
            html.dark-mode .tp-auth-brand p { color: #94a3b8; }
            .tp-auth-field { margin-bottom: 14px; }
            .tp-auth-field label {
                display: block; font-size: 12.5px; font-weight: 600;
                margin-bottom: 6px; color: #334155;
            }
            html.dark-mode .tp-auth-field label { color: #cbd5e1; }
            .tp-auth-field input {
                width: 100%; padding: 11px 13px; border-radius: 10px;
                border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a;
                font-size: 14px; font-family: inherit; outline: none; box-sizing: border-box;
                transition: border-color .15s, box-shadow .15s;
            }
            html.dark-mode .tp-auth-field input {
                background: #162a47; border-color: #334155; color: #f8fafc;
            }
            .tp-auth-field input:focus {
                border-color: #0284c7; box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.18);
            }
            .tp-auth-err {
                display: none; margin-bottom: 12px; padding: 10px 12px; border-radius: 8px;
                background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 12.5px;
            }
            html.dark-mode .tp-auth-err {
                background: rgba(185, 28, 28, 0.2); border-color: rgba(248, 113, 113, 0.4); color: #fca5a5;
            }
            .tp-auth-btn {
                width: 100%; padding: 12px; border: none; border-radius: 10px;
                background: linear-gradient(135deg, #0b2545, #0284c7); color: #fff;
                font-size: 14.5px; font-weight: 700; cursor: pointer; font-family: inherit;
                transition: opacity .15s, transform .1s;
            }
            .tp-auth-btn:hover { opacity: 0.94; }
            .tp-auth-btn:disabled { opacity: 0.6; cursor: not-allowed; }
            #tpAccountModal {
                position: fixed; inset: 0; z-index: 9500;
                background: rgba(6, 19, 38, 0.62); backdrop-filter: blur(3px);
                display: none; align-items: center; justify-content: center; padding: 16px;
            }
            #tpAccountModal.show { display: flex; }
            .tp-acc-box {
                width: 100%; max-width: 440px; background: var(--surface, #fff);
                color: var(--text-main, #0f172a); border-radius: 14px;
                padding: 22px 24px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
                border: 1px solid var(--border, #e2e8f0);
            }
            .tp-acc-hdr {
                display: flex; align-items: center; justify-content: space-between;
                margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid var(--border, #e2e8f0);
            }
            .tp-acc-hdr h3 { margin: 0; font-size: 16px; font-weight: 700; }
            .tp-acc-actions {
                display: flex; align-items: center; justify-content: space-between;
                gap: 10px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border, #e2e8f0);
            }
        `;
        document.head.appendChild(style);
    }

    function _ensureLoginOverlay() {
        _injectAuthStyles();
        let el = document.getElementById('tpLoginOverlay');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'tpLoginOverlay';
        el.innerHTML = `
            <div class="tp-auth-card">
                <div class="tp-auth-brand">
                    <img src="/assets/image/Thanh Phát Xanh.png" alt="Thanh Phát" onerror="this.style.display='none'">
                    <h2>Thanh Phát ERP</h2>
                    <p>Đăng nhập tài khoản quản trị để tiếp tục</p>
                </div>
                <form id="tpLoginForm" autocomplete="on">
                    <div id="tpLoginError" class="tp-auth-err"></div>
                    <div class="tp-auth-field">
                        <label for="tpLoginPhone">Số điện thoại</label>
                        <input type="tel" id="tpLoginPhone" name="username" autocomplete="username" placeholder="Nhập số điện thoại..." required>
                    </div>
                    <div class="tp-auth-field">
                        <label for="tpLoginPassword">Mật khẩu</label>
                        <input type="password" id="tpLoginPassword" name="password" autocomplete="current-password" placeholder="Nhập mật khẩu..." required>
                    </div>
                    <button type="submit" id="tpLoginSubmitBtn" class="tp-auth-btn">Đăng nhập</button>
                </form>
            </div>
        `;
        document.body.appendChild(el);

        document.getElementById('tpLoginForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const phoneEl = document.getElementById('tpLoginPhone');
            const passEl  = document.getElementById('tpLoginPassword');
            const errEl   = document.getElementById('tpLoginError');
            const btn     = document.getElementById('tpLoginSubmitBtn');

            const phone = (phoneEl.value || '').trim();
            const password = passEl.value || '';
            errEl.style.display = 'none';
            btn.disabled = true;
            btn.textContent = 'Đang xác thực...';

            try {
                const res = await fetch('/api/auth', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'login', phone, password }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.ok) {
                    throw new Error(data.error || 'Đăng nhập thất bại.');
                }
                window.currentAdminUser = data.user || { phone };
                passEl.value = '';
                el.classList.remove('show');
                _updateAccountUi();
                if (typeof showNotification === 'function') {
                    showNotification('Đăng nhập thành công!', 'success');
                }
                await _bootAppDataOnce(true);
            } catch (err) {
                errEl.textContent = err.message || 'Không thể đăng nhập.';
                errEl.style.display = 'block';
            } finally {
                btn.disabled = false;
                btn.textContent = 'Đăng nhập';
            }
        });
        return el;
    }

    function _ensureAccountModal() {
        _injectAuthStyles();
        let el = document.getElementById('tpAccountModal');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'tpAccountModal';
        el.addEventListener('click', (e) => { if (e.target === el) closeAccountModal(); });
        el.innerHTML = `
            <div class="tp-acc-box">
                <div class="tp-acc-hdr">
                    <h3>Cài đặt Tài khoản Quản trị</h3>
                    <button type="button" class="wh-modal-close" onclick="closeAccountModal()" title="Đóng">✕</button>
                </div>
                <form id="tpAccountForm">
                    <div id="tpAccError" class="tp-auth-err"></div>
                    <div class="tp-auth-field">
                        <label for="tpAccName">Tên hiển thị</label>
                        <input type="text" id="tpAccName" placeholder="Chủ xưởng Thanh Phát">
                    </div>
                    <div class="tp-auth-field">
                        <label for="tpAccPhone">Số điện thoại đăng nhập</label>
                        <input type="tel" id="tpAccPhone" required placeholder="0966767731">
                    </div>
                    <div class="tp-auth-field">
                        <label for="tpAccCurrentPass">Mật khẩu hiện tại <span style="color:#ef4444">*</span></label>
                        <input type="password" id="tpAccCurrentPass" required autocomplete="current-password" placeholder="Nhập mật khẩu hiện tại để xác nhận">
                    </div>
                    <div class="tp-auth-field">
                        <label for="tpAccNewPass">Mật khẩu mới (để trống nếu không đổi)</label>
                        <input type="password" id="tpAccNewPass" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự">
                    </div>
                    <div class="tp-acc-actions">
                        <button type="button" class="btn btn-secondary" style="color:#ef4444;border-color:#fecaca;" onclick="logoutAdmin()">Đăng xuất</button>
                        <div style="display:flex;gap:8px;">
                            <button type="button" class="btn btn-secondary" onclick="closeAccountModal()">Hủy</button>
                            <button type="submit" id="tpAccSaveBtn" class="btn btn-primary">Lưu thay đổi</button>
                        </div>
                    </div>
                </form>
            </div>
        `;
        document.body.appendChild(el);

        document.getElementById('tpAccountForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const errEl = document.getElementById('tpAccError');
            const btn   = document.getElementById('tpAccSaveBtn');
            errEl.style.display = 'none';
            btn.disabled = true;
            btn.textContent = 'Đang lưu...';

            try {
                const payload = {
                    name: document.getElementById('tpAccName').value.trim(),
                    phone: document.getElementById('tpAccPhone').value.trim(),
                    currentPassword: document.getElementById('tpAccCurrentPass').value,
                };
                const newPass = document.getElementById('tpAccNewPass').value;
                if (newPass) payload.newPassword = newPass;

                const res = await fetch('/api/auth', {
                    method: 'PATCH',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.ok) {
                    throw new Error(data.error || 'Không thể cập nhật tài khoản.');
                }
                window.currentAdminUser = data.user;
                _updateAccountUi();
                closeAccountModal();
                if (typeof showNotification === 'function') {
                    showNotification('Đã cập nhật thông tin tài khoản thành công!', 'success');
                }
            } catch (err) {
                errEl.textContent = err.message;
                errEl.style.display = 'block';
            } finally {
                btn.disabled = false;
                btn.textContent = 'Lưu thay đổi';
            }
        });
        return el;
    }

    function _updateAccountUi() {
        const lbl = document.getElementById('sbAccountPhone');
        if (lbl && window.currentAdminUser) {
            lbl.textContent = window.currentAdminUser.phone || 'Tài khoản';
        }
    }

    function showLoginOverlay(message) {
        const el = _ensureLoginOverlay();
        const errEl = document.getElementById('tpLoginError');
        if (errEl) {
            if (message) {
                errEl.textContent = message;
                errEl.style.display = 'block';
            } else {
                errEl.style.display = 'none';
            }
        }
        el.classList.add('show');
        setTimeout(() => {
            const p = document.getElementById('tpLoginPhone');
            if (p) p.focus();
        }, 50);
    }
    window.showLoginOverlay = showLoginOverlay;

    function openAccountModal() {
        const el = _ensureAccountModal();
        const u = window.currentAdminUser || {};
        document.getElementById('tpAccName').value = u.name || 'Chủ xưởng Thanh Phát';
        document.getElementById('tpAccPhone').value = u.phone || '';
        document.getElementById('tpAccCurrentPass').value = '';
        document.getElementById('tpAccNewPass').value = '';
        document.getElementById('tpAccError').style.display = 'none';
        el.classList.add('show');
    }
    window.openAccountModal = openAccountModal;

    function closeAccountModal() {
        const el = document.getElementById('tpAccountModal');
        if (el) el.classList.remove('show');
    }
    window.closeAccountModal = closeAccountModal;

    async function logoutAdmin() {
        try {
            await fetch('/api/auth', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'logout' }),
            });
        } catch {}
        window.currentAdminUser = null;
        _appBooted = false;
        closeAccountModal();
        if (typeof window.invalidateAppCaches === 'function') {
            window.invalidateAppCaches(['all']);
        }
        showLoginOverlay('');
    }
    window.logoutAdmin = logoutAdmin;

    async function _bootAppDataOnce(force) {
        if (_appBooted && !force) return;
        _appBooted = true;
        await Promise.all([
            typeof renderQuoteList === 'function' ? renderQuoteList() : Promise.resolve(),
            typeof initApiSync === 'function' ? initApiSync() : Promise.resolve(),
        ]);
    }

    async function checkAuthAndBoot() {
        try {
            const res = await fetch('/api/auth', { credentials: 'same-origin' });
            if (res.ok) {
                const data = await res.json();
                if (data && data.authenticated) {
                    window.currentAdminUser = data.user;
                    _updateAccountUi();
                    await _bootAppDataOnce(false);
                    return true;
                }
            }
        } catch (err) {
            console.warn('[auth] checkAuthAndBoot:', err.message);
        }
        showLoginOverlay('');
        return false;
    }
    window.checkAuthAndBoot = checkAuthAndBoot;
})();
