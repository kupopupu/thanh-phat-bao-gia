/**
 * api/zalo/send.js
 * --------------------------------------------------
 * API endpoint tiếp nhận yêu cầu gửi tin nhắn thanh toán Zalo từ Webapp
 * POST /api/zalo/send
 * --------------------------------------------------
 */

const { sendPaymentZNS } = require('../lib/zalo');

module.exports = async function handler(req, res) {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    try {
        const { phone, customerName, quoteNumber, amount, bankInfo, note, viewUrl } = req.body || {};

        if (!phone) {
            return res.status(400).json({ success: false, error: 'Thiếu số điện thoại khách hàng' });
        }

        const result = await sendPaymentZNS({
            phone,
            customerName,
            quoteNumber,
            amount,
            bankInfo,
            note,
            viewUrl
        });

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (err) {
        console.error('Zalo send error:', err);
        return res.status(500).json({
            success: false,
            error: err.message || 'Lỗi khi gửi tin nhắn Zalo'
        });
    }
};
