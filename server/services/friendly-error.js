/**
 * friendly-error.js — Đổi lỗi kỹ thuật (yt-dlp/ffmpeg/AI) sang thông báo dễ hiểu cho khách.
 * Giữ nguyên log kỹ thuật để admin xem; chỉ đổi DÒNG TIÊU ĐỀ lỗi hiển thị cho người dùng.
 */
function friendlyError(raw) {
  const m = (raw || "").toLowerCase();

  if (/cookie|sign in|log ?in|fresh cookies|account|đăng nhập|captcha|verify/.test(m))
    return "Video này cần đăng nhập/cookie hoặc xác minh mới tải được. Hãy upload cookies.txt nếu bạn có quyền tải video đó. (Đã hoàn xu)";

  if (/unsupported url|not a valid url|generic|extract/.test(m))
    return "Link chưa đúng. Hãy dán LINK VIDEO trực tiếp (không phải link trang chủ/tuyển chọn). (Đã hoàn xu)";

  if (/geo|region|country|not available|403|blocked|chặn/.test(m))
    return "Video này không hỗ trợ ở khu vực của hệ thống. Bạn thử video khác nhé. (Đã hoàn xu)";

  if (/private|unavailable|removed|deleted|404|not found|đã xoá/.test(m))
    return "Video không tồn tại hoặc đang ở chế độ riêng tư. (Đã hoàn xu)";

  if (/ffmpeg|merg|postprocess/.test(m))
    return "Server chưa nhận ffmpeg nên không xử lý/ghép được video. Cài ffmpeg rồi restart server. (Đã hoàn xu)";

  if (/openai|gemini|whisper|api key|chép lời|dịch/.test(m))
    return "Tính năng phụ đề đang tạm gián đoạn, bạn thử lại sau nhé. (Đã hoàn xu)";

  if (/timeout|timed out|network|econn|fetch failed|kết nối/.test(m))
    return "Kết nối tới video bị gián đoạn. Bạn thử lại nhé. (Đã hoàn xu)";

  return "Không tải được video này. Bạn thử video khác hoặc nền tảng khác nhé. (Đã hoàn xu)";
}

module.exports = { friendlyError };
