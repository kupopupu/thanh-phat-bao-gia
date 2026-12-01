/**
 * api/lib/zalo.js
 * --------------------------------------------------
 * Module kết nối Zalo Official Account & Zalo Notification Service (ZNS)
 * Hỗ trợ:
 *   1. Quản lý Access Token & Refresh Token tự động (tự refresh khi token hết hạn)
 *   2. Tạo link cấp quyền OAuth (OA Permission)
 *   3. Đổi authorization code sang access_token & refresh_token
 *   4. Gửi tin nhắn thông báo thanh toán / báo giá theo SĐT qua ZNS
 *   5. Soạn tin nhắn văn bản chuẩn hóa để gửi nhanh qua Zalo Chat (zalo.me)
 * --------------------------------------------------
 */

const https = require('https');
const { getPool } = require('./db');

const ZALO_SETTINGS_KEY = 'zalo_tokens';

/**
 * Đọc cấu hình Zalo từ PostgreSQL (app_settings) hoặc biến môi trường (an toàn trên Vercel Serverless)
 */
async function getZaloConfig() {
    let savedTokens = {};
    try {
        const pool = getPool();
        const { rows } = await pool.query(`SELECT value FROM app_settings WHERE key = $1`, [ZALO_SETTINGS_KEY]);
        if (rows.length && rows[0].value) {
            savedTokens = JSON.parse(rows[0].value);
        }
    } catch (e) {
        console.warn('[zalo] Không đọc được app_settings:', e.message);
    }

    return {
        oaId: process.env.ZALO_OA_ID || savedTokens.oa_id || '',
        appId: process.env.ZALO_APP_ID || savedTokens.app_id || '',
        appSecret: process.env.ZALO_APP_SECRET || '',
        templateId: process.env.ZALO_TEMPLATE_ID || savedTokens.template_id || '',
        accessToken: savedTokens.access_token || process.env.ZALO_ACCESS_TOKEN || '',
        refreshToken: savedTokens.refresh_token || process.env.ZALO_REFRESH_TOKEN || '',
        expiresAt: savedTokens.expires_at || 0
    };
}

/**
 * Lưu token mới vào Neon PostgreSQL (bảng app_settings)
 */
async function saveZaloTokens(tokenData) {
    const current = await getZaloConfig();
    const updated = {
        oa_id: current.oaId,
        app_id: current.appId,
        access_token: tokenData.access_token || current.accessToken,
        refresh_token: tokenData.refresh_token || current.refreshToken,
        expires_in: tokenData.expires_in || 86400,
        expires_at: Date.now() + ((Number(tokenData.expires_in) || 86400) - 300) * 1000,
        template_id: tokenData.template_id || current.templateId,
        updated_at: new Date().toISOString()
    };
    const pool = getPool();
    await pool.query(
        `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [ZALO_SETTINGS_KEY, JSON.stringify(updated)]
    );
    return updated;
}

/**
 * Helper gửi request HTTPS có timeout 10 giây
 */
function requestHttps(url, options = {}, postData = null) {
    return new Promise((resolve, reject) => {
        const req = https.request(url, { timeout: 10000, ...options }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    resolve({ status: res.statusCode, data: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, raw: data });
                }
            });
        });
        req.on('timeout', () => {
            req.destroy(new Error('Zalo API timeout sau 10 giây'));
        });
        req.on('error', reject);
        if (postData) {
            req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
        }
        req.end();
    });
}

/**
 * Chuẩn hóa số điện thoại Việt Nam sang định dạng 84xxxxxxxxx
 */
function formatVietnamesePhone(phone) {
    if (!phone) return '';
    let clean = String(phone).replace(/[^0-9]/g, '');
    if (clean.startsWith('0')) {
        clean = '84' + clean.slice(1);
    } else if (!clean.startsWith('84') && clean.length === 9) {
        clean = '84' + clean;
    }
    return clean;
}

/**
 * Tự động làm mới Access Token bằng Refresh Token (Dành cho Zalo OA)
 */
async function refreshAccessToken() {
    const config = await getZaloConfig();
    if (!config.appSecret) {
        throw new Error('Thiếu biến môi trường ZALO_APP_SECRET.');
    }
    if (!config.refreshToken) {
        throw new Error('Chưa có Refresh Token để tự động làm mới. Cần cấp quyền OAuth trên developers.zalo.me.');
    }

    const postParams = new URLSearchParams({
        app_id: config.appId,
        grant_type: 'refresh_token',
        refresh_token: config.refreshToken
    }).toString();

    // Endpoint chuẩn v4 dành cho Official Account (OA)
    const result = await requestHttps('https://oauth.zaloapp.com/v4/oa/access_token', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'secret_key': config.appSecret
        }
    }, postParams);

    const resData = result.data || {};
    if (resData.error) {
        throw new Error(`Lỗi Zalo OAuth (${resData.error}): ${resData.message || 'Không thể làm mới token'}`);
    }

    if (!resData.access_token) {
        throw new Error('Không nhận được access_token mới từ Zalo');
    }

    // Lưu token mới lên Neon DB
    await saveZaloTokens(resData);
    return resData.access_token;
}

/**
 * Lấy Access Token hợp lệ (tự động làm mới nếu sắp hoặc đã hết hạn)
 */
async function getValidAccessToken() {
    const config = await getZaloConfig();
    const now = Date.now();

    // Nếu còn hạn (> 5 phút) và có access token -> dùng luôn
    if (config.accessToken && config.expiresAt && config.expiresAt > now) {
        return config.accessToken;
    }

    // Nếu có refresh token -> tự động làm mới
    if (config.refreshToken) {
        try {
            return await refreshAccessToken();
        } catch (e) {
            console.warn('Tự động refresh token thất bại:', e.message);
            if (config.accessToken) return config.accessToken; // Cố gắng dùng token cũ nếu có
            throw e;
        }
    }

    if (config.accessToken) {
        return config.accessToken;
    }

    throw new Error('Chưa có Zalo Access Token. Vui lòng cấp quyền từ trang quản trị developers.zalo.me.');
}

/**
 * Đổi Authorization Code thành Access Token & Refresh Token
 */
async function exchangeAuthCode(code, codeVerifier = '') {
    const config = await getZaloConfig();
    const bodyObj = {
        app_id: config.appId,
        grant_type: 'authorization_code',
        code: code
    };
    if (codeVerifier) {
        bodyObj.code_verifier = codeVerifier;
    }

    const postParams = new URLSearchParams(bodyObj).toString();

    const result = await requestHttps('https://oauth.zaloapp.com/v4/oa/access_token', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'secret_key': config.appSecret
        }
    }, postParams);

    const resData = result.data || {};
    if (resData.error) {
        throw new Error(`Lỗi đổi Authorization Code (${resData.error}): ${resData.message || 'Thất bại'}`);
    }

    return await saveZaloTokens(resData);
}

/**
 * Gửi tin nhắn thông báo thanh toán / báo giá qua ZNS (Zalo Notification Service)
 */
async function sendPaymentZNS({ phone, customerName, quoteNumber, amount, bankInfo, note, viewUrl }) {
    const formattedPhone = formatVietnamesePhone(phone);
    if (!formattedPhone) {
        throw new Error('Số điện thoại không hợp lệ');
    }

    const config = await getZaloConfig();
    if (!config.templateId) {
        return {
            sent: false,
            fallbackUrl: `https://zalo.me/${formattedPhone.replace(/^84/, '0')}`,
            message: 'Chưa cấu hình ZALO_TEMPLATE_ID. Bạn có thể mở Zalo nhắn trực tiếp cho khách hàng.'
        };
    }

    const token = await getValidAccessToken();

    const payload = {
        phone: formattedPhone,
        template_id: config.templateId,
        template_data: {
            customer_name: customerName || 'Quý khách',
            quote_code: quoteNumber || '',
            amount: new Intl.NumberFormat('vi-VN').format(Math.round(amount || 0)) + 'đ',
            bank_info: bankInfo || 'TechcomBank - 19038289004015 - Nguyễn Thanh Hiền',
            note: note || 'Vui lòng kiểm tra và xác nhận thanh toán',
            payment_url: viewUrl || ''
        },
        tracking_id: quoteNumber || String(Date.now())
    };

    const result = await requestHttps('https://business.openapi.zalo.me/message/template', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'access_token': token
        }
    }, payload);

    return result.data;
}

/**
 * Soạn mẫu tin nhắn gửi qua Zalo Chat cá nhân / OA
 */
function composePaymentMessage({ customerName, quoteNumber, amount, bankInfo, viewUrl }) {
    const formattedAmount = new Intl.NumberFormat('vi-VN').format(Math.round(amount || 0)) + ' VNĐ';
    return `[THANH PHÁT - BÁO GIÁ & THANH TOÁN]
Kính gửi Quý khách: ${customerName || 'Quý khách'}
Mã báo giá: ${quoteNumber || ''}
Tổng số tiền thanh toán: ${formattedAmount}

THÔNG TIN CHUYỂN KHOẢN:
• Ngân hàng: Techcombank
• Số tài khoản: 19038289004015
• Chủ tài khoản: Nguyễn Thanh Hiền
• Nội dung chuyển khoản: ${customerName || ''} thanh toan ${quoteNumber || ''}

${viewUrl ? `Link xem chi tiết báo giá online:\n${viewUrl}\n` : ''}
Hotline / Zalo hỗ trợ: 0966 767 731
Thanh Phát xin trân trọng cảm ơn Quý khách!`;
}

module.exports = {
    getZaloConfig,
    saveZaloTokens,
    getValidAccessToken,
    refreshAccessToken,
    exchangeAuthCode,
    sendPaymentZNS,
    composePaymentMessage,
    formatVietnamesePhone
};
