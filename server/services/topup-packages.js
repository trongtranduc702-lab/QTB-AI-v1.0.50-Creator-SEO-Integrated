/**
 * QTB.AI — catalog thanh toán chuẩn duy nhất ở phía server.
 * Frontend chỉ gửi packageId; loại gói/coin/giá/nội dung CK luôn do server quyết định.
 */
const COIN_PACKAGES = Object.freeze([
  Object.freeze({
    id: "p500", kind: "coin", coins: 500, amount: 50000,
    priceLabel: "50.000đ", transferNote: "NAPCOIN500",
    description: "Nạp 500 QTB Credits."
  }),
  Object.freeze({
    id: "p1000", kind: "coin", coins: 1000, amount: 100000,
    priceLabel: "100.000đ", transferNote: "NAPCOIN1000",
    description: "Nạp 1.000 QTB Credits."
  }),
  Object.freeze({
    id: "p3000", kind: "coin", coins: 3000, amount: 300000,
    priceLabel: "300.000đ", transferNote: "NAPCOIN3000",
    description: "Nạp 3.000 QTB Credits."
  }),
  Object.freeze({
    id: "p5000", kind: "coin", coins: 5000, amount: 500000,
    priceLabel: "500.000đ", transferNote: "NAPCOIN5000",
    description: "Nạp 5.000 QTB Credits."
  }),
  Object.freeze({
    id: "p10000", kind: "coin", coins: 10000, amount: 1000000,
    priceLabel: "1.000.000đ", transferNote: "NAPCOIN10000",
    description: "Nạp 10.000 QTB Credits."
  })
]);

const SUBSCRIPTION_PACKAGES = Object.freeze([
  Object.freeze({
    id: "m_basic", kind: "subscription", planId: "basic", planName: "Cơ bản",
    durationDays: 30, coins: 900, amount: 99000, priceLabel: "99.000đ/tháng",
    transferNote: "GOITHANGBASIC",
    description: "30 ngày + 900 Coin. Dịch vụ AI vẫn trừ Coin theo bảng giá.",
    benefits: ["Dùng 30 ngày", "Tặng 900 Coin", "Hạn mức 20 AI video/tháng", "Hạn mức 150.000 ký tự TTS/tháng", "Tải HD"]
  }),
  Object.freeze({
    id: "m_creator", kind: "subscription", planId: "creator", planName: "Creator",
    durationDays: 30, coins: 1800, amount: 199000, priceLabel: "199.000đ/tháng",
    transferNote: "GOITHANGCREATOR",
    description: "30 ngày + 1.800 Coin, phù hợp creator dùng thường xuyên.", popular: true,
    benefits: ["Dùng 30 ngày", "Tặng 1.800 Coin", "Hạn mức 80 AI video/tháng", "Hạn mức 600.000 ký tự TTS/tháng", "Model premium"]
  }),
  Object.freeze({
    id: "m_pro", kind: "subscription", planId: "pro", planName: "Pro",
    durationDays: 30, coins: 2700, amount: 299000, priceLabel: "299.000đ/tháng",
    transferNote: "GOITHANGPRO",
    description: "30 ngày + 2.700 Coin cho khối lượng xử lý cao.",
    benefits: ["Dùng 30 ngày", "Tặng 2.700 Coin", "Hạn mức 250 AI video/tháng", "Hạn mức 2.000.000 ký tự TTS/tháng", "Priority queue + Pro exports"]
  })
]);

const PACKAGES = Object.freeze([...COIN_PACKAGES, ...SUBSCRIPTION_PACKAGES]);

function getPackage(packageId) {
  const id = String(packageId || "").trim();
  return PACKAGES.find(pkg => pkg.id === id) || null;
}

function publicPackages(kind) {
  const k = String(kind || "").trim();
  const list = k ? PACKAGES.filter(pkg => pkg.kind === k) : PACKAGES;
  return list.map(pkg => ({ ...pkg, benefits: Array.isArray(pkg.benefits) ? [...pkg.benefits] : undefined }));
}

module.exports = { PACKAGES, COIN_PACKAGES, SUBSCRIPTION_PACKAGES, getPackage, publicPackages };
