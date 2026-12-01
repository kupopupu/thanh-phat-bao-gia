/**
 * api/zalo/token.js
 * --------------------------------------------------
 * Quản lý cấu hình & trạng thái xác thực Zalo OA / Developer App
 * GET /api/zalo/token  -> Lấy trạng thái kết nối & token
 * POST /api/zalo/token -> Cập nhật token thủ công từ Zalo API Explorer
 * --------------------------------------------------
 */

const { cors } = require('../_lib/db');
const { requireAuth } = require('../_lib/auth');
const { getZaloConfig, saveZaloTokens, refreshAccessToken } = require('../_lib/zalo');

module.exports = async function handler(req, res) {
    cors(res, 'GET, POST, OPTIONS', req);

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    const user = await requireAuth(req, res);
    if (!user) return;

    const config = await getZaloConfig();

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
            oauthUrl: `https://oauth.zaloapp.com/v4/oa/permission?app_id=${config.appId}&redirect_uri=${encodeURIComponent('https://developers.zalo.me/tools/explorer')}&state=thanhphat`
        });
    }

    if (req.method === 'POST') {
        try {
            const { accessToken, refreshToken, templateId, action } = req.body || {};

            if (action === 'refresh') {
                await refreshAccessToken();
                return res.status(200).json({
                    success: true,
                    message: 'Đã tự động làm mới access token thành công'
                });
            }

            if (!accessToken && !refreshToken && !templateId) {
                return res.status(400).json({
                    success: false,
                    error: 'Cần cung cấp accessToken, refreshToken hoặc templateId để lưu'
                });
            }

            const saved = await saveZaloTokens({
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
            console.error('[api/zalo/token]', err.message);
            return res.status(500).json({
                success: false,
                error: 'Lỗi khi lưu hoặc làm mới token Zalo'
            });
        }
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' });
};
