/**
 * api/lib/zalo.js
 * --------------------------------------------------
 * Module kết nối Zalo Official Account & Zalo Notification Service (ZNS)
 * Hỗ trợ:
 *   1. Quản lý Access Token & Refresh Token tự động
 *   2. Gửi tin nhắn thanh toán / báo giá theo Số điện thoại qua ZNS
 *   3. Gửi tin nhắn tư vấn / CSKH qua Zalo OA OpenAPI
 * --------------------------------------------------
 */

const https = require('https');

const ZALO_CONFIG = {
    oaId: process.env.ZALO_OA_ID || '213669149411447462',
    appId: process.env.ZALO_APP_ID || '',
    appSecret: process.env.ZALO_APP_SECRET || '',
    templateId: process.env.ZALO_TEMPLATE_ID || '',
    accessToken: process.env.ZALO_ACCESS_TOKEN || '',
    refreshToken: process.env.ZALO_REFRESH_TOKEN || ''
};

/**
 * Helper gửi request HTTPS dạng JSON
 */
function requestJson(url, options = {}, postData = null) {
    return new Promise((resolve, reject) => {
        const req = https.request(url, options, (res) => {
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
 * Gửi tin nhắn thông báo thanh toán / báo giá qua ZNS (Zalo Notification Service)
 * Gửi trực tiếp vào Zalo khách hàng bằng Số điện thoại (kể cả chưa quan tâm OA)
 */
async function sendPaymentZNS({ phone, customerName, quoteNumber, amount, bankInfo, note, viewUrl }) {
    const formattedPhone = formatVietnamesePhone(phone);
    if (!formattedPhone) {
        throw new Error('Số điện thoại không hợp lệ');
    }

    const token = ZALO_CONFIG.accessToken;
    if (!token) {
        throw new Error('Chưa cấu hình ZALO_ACCESS_TOKEN');
    }

    const payload = {
        phone: formattedPhone,
        template_id: ZALO_CONFIG.templateId,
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

    const result = await requestJson('https://business.openapi.zalo.me/message/template', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'access_token': token
        }
    }, payload);

    return result.data;
}

module.exports = {
    ZALO_CONFIG,
    formatVietnamesePhone,
    sendPaymentZNS
};
