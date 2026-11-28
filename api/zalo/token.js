/**
 * api/zalo/token.js
 * --------------------------------------------------
 * Quản lý cấu hình & trạng thái xác thực Zalo OA / Developer App
 * GET /api/zalo/token  -> Lấy trạng thái kết nối & token
 * POST /api/zalo/token -> Cập nhật token thủ công từ Zalo API Explorer
 * --------------------------------------------------
 */

const { getZaloConfig, saveZaloTokens, refreshAccessToken } = require('../lib/zalo');

module.exports = async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    const config = getZaloConfig();

    if (req.method === 'GET') {
        const now = Date.now();
        const isExpired = config.expiresAt ? (config.expiresAt <= now) : true;
        const remainingMinutes = config.expiresAt ? Math.max(0, Math.round((config.expiresAt - now) / 60000)) : 0;

        return res.status(200).json({
            success: true,
            oaId: config.oaId,
            appId: config.appId,
            hasAppSecret: !!config.appSecret,
            hasAccessToken: !!config.accessToken,
            hasRefreshToken: !!config.refreshToken,
            hasTemplateId: !!config.templateId,
            templateId: config.templateId || null,
            isExpired,
            remainingMinutes,
            // Đường link cấp quyền OAuth Zalo OA chính thức
            oauthUrl: `https://oauth.zaloapp.com/v4/oa/permission?app_id=${config.appId}&redirect_uri=${encodeURIComponent('https://developers.zalo.me/tools/explorer')}&state=thanhphat`
        });
    }

    if (req.method === 'POST') {
        try {
            const { accessToken, refreshToken, templateId, action } = req.body || {};

            if (action === 'refresh') {
                const newAccess = await refreshAccessToken();
                return res.status(200).json({
                    success: true,
                    message: 'Đã tự động làm mới access token thành công',
                    accessToken: newAccess
                });
            }

            if (!accessToken && !refreshToken && !templateId) {
                return res.status(400).json({
                    success: false,
                    error: 'Cần cung cấp accessToken, refreshToken hoặc templateId để lưu'
                });
            }

            const saved = saveZaloTokens({
                access_token: accessToken,
                refresh_token: refreshToken,
                template_id: templateId
            });

            return res.status(200).json({
                success: true,
                message: 'Đã lưu thông tin cấu hình Zalo thành công',
                data: {
                    oa_id: saved.oa_id,
                    app_id: saved.app_id,
                    template_id: saved.template_id,
                    hasAccessToken: !!saved.access_token,
                    hasRefreshToken: !!saved.refresh_token
                }
            });
        } catch (err) {
            return res.status(500).json({
                success: false,
                error: err.message || 'Lỗi khi lưu token'
            });
        }
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' });
};
