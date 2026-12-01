/**
 * api/zalo/send.js
 * --------------------------------------------------
 * API endpoint tiếp nhận yêu cầu gửi tin nhắn thanh toán Zalo từ Webapp
 * POST /api/zalo/send
 * --------------------------------------------------
 */

const { cors, sendServerError } = require('../_lib/db');
const { requireAuth } = require('../_lib/auth');
const { sendPaymentZNS, composePaymentMessage, formatVietnamesePhone } = require('../_lib/zalo');

module.exports = async function handler(req, res) {
    cors(res, 'POST, OPTIONS', req);

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    const user = await requireAuth(req, res);
    if (!user) return;

    try {
        const { phone, customerName, quoteNumber, amount, bankInfo, note, viewUrl } = req.body || {};

        if (!phone) {
            return res.status(400).json({ success: false, error: 'Thiếu số điện thoại khách hàng' });
        }

        const formattedPhone = formatVietnamesePhone(phone);
        const directChatUrl = `https://zalo.me/${formattedPhone.replace(/^84/, '0')}`;
        const messageText = composePaymentMessage({ customerName, quoteNumber, amount, bankInfo, viewUrl });

        // Thử gửi qua ZNS nếu có template
        let znsResult = null;
        let znsError = null;
        try {
            znsResult = await sendPaymentZNS({
                phone,
                customerName,
                quoteNumber,
                amount,
                bankInfo,
                note,
                viewUrl
            });
        } catch (err) {
            znsError = err.message;
        }

        return res.status(200).json({
            success: true,
            zns: znsResult,
            znsError: znsError,
            directChatUrl,
            messageText
        });
    } catch (err) {
        console.error('Zalo send error:', err);
        return res.status(500).json({
            success: false,
            error: err.message || 'Lỗi xử lý yêu cầu Zalo'
        });
    }
};
