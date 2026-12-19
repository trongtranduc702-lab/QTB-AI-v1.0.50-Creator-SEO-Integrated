/**
 * Duyệt giao dịch thanh toán (nạp Coin hoặc gói tháng).
 * Dùng chung cho admin duyệt tay và SePay webhook.
 */
const { getUser, findUserIdByReferralCode } = require('../data/db');
const ledger = require('./coin-ledger');
const { activateSubscription } = require('./subscription');
const growth = require('./growth-lifecycle');
const accountSecurity = require('./account-security');

function makeInvoiceNo(request){
  const stamp=new Date().toISOString().slice(0,10).replace(/-/g,'');
  return `QTB-${stamp}-${String(request.id||'').replace(/[^a-z0-9]/gi,'').slice(-8).toUpperCase()}`;
}

function addCoins(db, request, user, amount, title, type = 'topup') {
  const coins = Number(amount || 0);
  if (!(coins > 0)) return;
  const before = user.balance;
  user.balance += coins;
  ledger.recordCoin(db, {
    userId: request.userId,
    delta: coins,
    feature: 'coin',
    type,
    sourceId: request.id,
    title,
    note: request.transactionRef || request.note || 'Thanh toán được duyệt',
    balanceBefore: before,
    balanceAfter: user.balance,
  });
}

function grantSubscription(db, request, user) {
  const pkg = {
    planId: request.planId,
    planName: request.planName,
    durationDays: (request.durationDays || 30) + (Number(request.couponBonusDays)||0),
    id: request.packageId,
    replaceCurrentPeriod: !!request.prorationReplaceCurrentPeriod
  };
  const subscription = activateSubscription(user, pkg, request.id);
  addCoins(db, request, user, request.coins, `Coin kèm gói ${subscription.planName}`, 'subscription_bonus');
  addCoins(db, request, user, request.couponBonusCoins, `Thưởng coupon ${request.couponCode || ''}`.trim(), 'coupon_bonus');
  if (request.couponId) growth.redeemCoupon(db, request.userId, request.couponId, request.id);

  request.status = 'approved';
  request.approvedAt = new Date().toISOString();
  request.invoiceNo = request.invoiceNo || makeInvoiceNo(request);
  request.subscriptionEndsAt = subscription.endsAt;
  request.subscriptionPlan = subscription.planName;
  if (user.email) accountSecurity.enqueueEmail(db,{userId:request.userId,to:user.email,type:'payment_success',title:'Thanh toán gói QTB.AI thành công',message:`Gói ${subscription.planName} đã được kích hoạt đến ${new Date(subscription.endsAt).toLocaleDateString('vi-VN')}.`,actionUrl:`${String(process.env.APP_BASE_URL||'http://localhost:3000').replace(/\/$/,'')}/coin-topup.html`});
  if (user.pendingPlanChange && user.pendingPlanChange.targetPlanId === subscription.planId) delete user.pendingPlanChange;
  return { ok: true, newBalance: user.balance, referralBonus: 0, subscription };
}

function grantCoinTopup(db, request, user) {
  addCoins(db, request, user, request.coins, 'Nạp Coin', 'topup');
  addCoins(db, request, user, request.couponBonusCoins, `Thưởng coupon ${request.couponCode || ''}`.trim(), 'coupon_bonus');
  if (request.couponId) growth.redeemCoupon(db, request.userId, request.couponId, request.id);

  let referralBonus = 0;
  if (user.referredBy) {
    const referrerId = findUserIdByReferralCode(db, user.referredBy);
    if (referrerId && referrerId !== request.userId) {
      referralBonus = Math.round(Number(request.coins || 0) * 0.10);
      if (referralBonus > 0) {
        const beforeBonus = user.balance;
        user.balance += referralBonus;
        ledger.recordCoin(db, {
          userId: request.userId,
          delta: referralBonus,
          feature: 'coin',
          type: 'referral_bonus',
          sourceId: request.id,
          title: 'Thưởng giới thiệu khi nạp coin',
          note: 'Thưởng 10% từ mã giới thiệu',
          balanceBefore: beforeBonus,
          balanceAfter: user.balance,
        });
      }

      const ref = db.users[referrerId];
      ref.affiliate = ref.affiliate || { earnings: 0, withdrawable: 0, referredCount: 0 };
      const rate = (ref.affiliate.earnings || 0) >= 1000 ? 0.15 : 0.10;
      const commission = Math.round(Number(request.coins || 0) * rate);
      ref.affiliate.earnings = (ref.affiliate.earnings || 0) + commission;
      ref.affiliate.withdrawable = (ref.affiliate.withdrawable || 0) + commission;

      db.affiliateLog = db.affiliateLog || [];
      db.affiliateLog.push({
        referrerId, fromUserId: request.userId, fromName: user.name || request.userId,
        coins: commission, baseCoins: request.coins, rate, at: new Date().toISOString()
      });

      if (!user.firstTopupRewarded) {
        if (!db.settings) db.settings = {};
        const bonus = typeof db.settings.referralSignupBonus === 'number' ? db.settings.referralSignupBonus : 1.5;
        if (bonus > 0) {
          ref.affiliate.earnings += bonus;
          ref.affiliate.withdrawable += bonus;
          db.affiliateLog.push({
            referrerId, fromUserId: request.userId, fromName: user.name || request.userId,
            coins: bonus, baseCoins: 0, rate: 'signup-bonus', type: 'signup_bonus',
            at: new Date().toISOString()
          });
        }
      }
    }
  }
  user.firstTopupRewarded = true;

  request.status = 'approved';
  request.approvedAt = new Date().toISOString();
  request.invoiceNo = request.invoiceNo || makeInvoiceNo(request);
  if (user.email) accountSecurity.enqueueEmail(db,{userId:request.userId,to:user.email,type:'payment_success',title:'Nạp Coin QTB.AI thành công',message:`${Number(request.coins||0).toLocaleString('vi-VN')} Coin đã được cộng vào tài khoản.`,actionUrl:`${String(process.env.APP_BASE_URL||'http://localhost:3000').replace(/\/$/,'')}/coin-topup.html`});
  if (referralBonus) request.referralBonus = referralBonus;
  return { ok: true, newBalance: user.balance, referralBonus };
}

function grantTopup(db, request) {
  if (!request || request.status !== 'pending') return { ok: false };
  const user = getUser(db, request.userId);
  if (request.kind === 'subscription') return grantSubscription(db, request, user);
  return grantCoinTopup(db, request, user);
}

module.exports = { grantTopup };
