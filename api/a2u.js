// A2U Batch — NightZone Mainnet (pay THẬT trên blockchain)
// ============================================================================
// LUỒNG CHUẨN theo Pi SDK Integration Guide:
//   1. POST /v2/payments -> { identifier, recipient }
//   2. Load ví app (mỗi lần, lấy sequence mới) + base fee + timebounds
//   3. Build Stellar tx: Payment native 1 Pi -> recipient, memo = payment identifier
//   4. Ký bằng PI_WALLET_SEED, submit lên Horizon
//   5. POST /v2/payments/{id}/complete { txid }
//   -> KHÔNG dùng /approve (A2U không cần), KHÔNG dùng txid giả.
//   -> Chỉ xử lý 1 payment / 1 lần gọi (sequence ví app + Vercel Hobby timeout 10s).
//   -> Nếu body có uid hợp lệ -> chỉ pay user đó; không có uid -> pay cả 5.
// ----------------------------------------------------------------------------
// A2U LÀ TEST: dù app là Mainnet, A2U vẫn bắn Test-Pi TỪ VÍ APP TEST
// (ví test trong mục App Wallets của Portal) nên Horizon + passphrase vẫn là
// Pi Testnet — giống hệt luồng Garden Test đã chạy 5/5 on-chain 2026-11-24.
// KHÓA ADMIN: chỉ admin mới được pay. Verify accessToken qua Pi /v2/me,
// UID phải == ADMIN_UID. Không có token -> 401; token không hợp lệ -> 401;
// UID không phải admin -> 403. Khóa admin đặt TRƯỚC khi kiểm tra PI_API_KEY.
// PI_API_KEY / PI_WALLET_SEED / ADMIN_UID lấy từ Environment Variables
// trên Vercel — KHÔNG hardcode key/seed trong file này.
// ----------------------------------------------------------------------------
// LƯU Ý (2026-12-04, đã xác minh trên app Lumina909): app nhãn Mainnet chưa
// có outgoing wallet được nối trong Portal (Connected Wallet: None) nên Pi API
// trả HTTP 400 feature_not_available khi tạo payment. Đây là giới hạn của
// Portal, KHÔNG phải lỗi code. PCT kiểm tra A2U ở app Testnet ghép cặp
// (NightZone Testnet), không phải ở app Mainnet này. Khi PCT duyệt ví
// Mainnet thì outgoing wallet mới nối được và payment mới mở.
// ============================================================================

import StellarSdk from '@stellar/stellar-sdk';

// Danh sách 5 UID NightZone Mainnet (lấy qua uid.html 2026-12-03).
// Username chỉ là nhãn hiển thị — Pi API chỉ cần UID đúng.
// UID đầu tiên (thuongsheva) cũng là ADMIN_UID.
// LƯU Ý: cả 5 người phải đăng nhập 1 lần ở trang a2u.html (cấp quyền
// wallet_address) thì Pi API mới cho phép tạo payment tới ví của họ
// (thiếu quyền này sẽ lỗi missing_scope).
const TARGET_UIDS = [
  { username: "thuongsheva",        uid: "f3995c21-f13d-4161-9a41-db354b32f97d" },
  { username: "dttngan123",         uid: "748153b0-430d-46eb-a2c6-418ce97efae9" },
  { username: "thuongsheva01",      uid: "add854b9-4b48-43bd-9a52-9f3a36b1cfd3" },
  { username: "phithuong07",        uid: "7f90d8b4-b593-471a-8849-485c16f8a391" },
  { username: "tuantran123456777",  uid: "171f1304-94f7-45fc-ad1d-1a8f8cf3628f" }
];

const PI_API_BASE = 'https://api.minepi.com'; // Platform API — CHUNG cho Testnet + Mainnet
const HORIZON_URL = 'https://api.testnet.minepi.com'; // Stellar Testnet (Horizon) — A2U là Test-Pi
const NETWORK_PASSPHRASE = 'Pi Testnet'; // A2U luôn chạy trên Testnet, kể cả app Mainnet
// Địa chỉ ví app test (xem trong Portal > App Wallets). Đặt PI_APP_WALLET trong
// Vercel env khi đã biết địa chỉ — nếu chưa đặt thì bỏ qua bước đối chiếu này.
const EXPECTED_WALLET = process.env.PI_APP_WALLET || null;
const AMOUNT = '1'; // 1 Test-Pi / user, CỐ ĐỊNH (không lấy từ body để tránh rút sạch ví)

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Chi ho tro POST.' });
  }

  // --- KHOA ADMIN ---
  // Chi admin moi duoc pay A2U. Verify accessToken qua Pi /v2/me, UID phai == ADMIN_UID.
  // Khong co token -> 401; token khong hop le -> 401; UID khong phai admin -> 403.
  // ADMIN_UID lay tu bien moi truong Vercel, fallback UID admin cua app NightZone Mainnet
  // (thuongsheva — UID dau tien trong TARGET_UIDS). UID khong phai secret — bao mat
  // nam o viec verify accessToken.
  const ADMIN_UID = process.env.ADMIN_UID || 'f3995c21-f13d-4161-9a41-db354b32f97d';
  const _adminBody = parseBody(req.body);
  const _accessToken = _adminBody.accessToken;
  if (!_accessToken) {
    return res.status(401).json({ success: false, error: 'Thieu accessToken — dang nhap Pi (nut 1) truoc khi pay.' });
  }
  try {
    const _meRes = await fetch('https://api.minepi.com/v2/me', { headers: { Authorization: `Bearer ${_accessToken}` } });
    const _meData = await _meRes.json().catch(() => ({}));
    if (!_meRes.ok || !_meData.uid) {
      return res.status(401).json({ success: false, error: 'accessToken khong hop le.' });
    }
    if (_meData.uid !== ADMIN_UID) {
      return res.status(403).json({ success: false, error: '403 Forbidden — Chi chinh chu (admin) moi duoc pay A2U.' });
    }
  } catch (e) {
    return res.status(401).json({ success: false, error: 'accessToken khong hop le.' });
  }

  try {
    const apiKey = process.env.PI_API_KEY;
    const seed = process.env.PI_WALLET_SEED;
    if (!apiKey) throw new Error('Thieu PI_API_KEY trong Environment Variables tren Vercel!');
    if (!seed) throw new Error('Thieu PI_WALLET_SEED trong Environment Variables tren Vercel!');

    const keypair = StellarSdk.Keypair.fromSecret(seed);
    const appWallet = keypair.publicKey();
    if (EXPECTED_WALLET && appWallet !== EXPECTED_WALLET) {
      throw new Error(`PI_WALLET_SEED khong khop vi app Test (${EXPECTED_WALLET}). Dung lai de tranh pay nham vi!`);
    }

    const server = new StellarSdk.Horizon.Server(HORIZON_URL);

    // Chon danh sach pay: body.uid hop le -> 1 user; khong co uid -> ca 5
    let targets = TARGET_UIDS;
    const body = parseBody(req.body);
    if (body.uid) {
      const one = TARGET_UIDS.find(u => u.uid === body.uid);
      if (!one) {
        return res.status(400).json({ success: false, error: 'UID khong nam trong danh sach 5 UID A2U.' });
      }
      targets = [one];
    }

    // Kiem tra so du vi app truoc khi pay (can tong + phi du phong)
    const appAccount = await server.loadAccount(appWallet);
    const nativeBal = appAccount.balances.find(b => b.asset_type === 'native');
    const balance = parseFloat(nativeBal ? nativeBal.balance : '0');
    const need = targets.length * parseFloat(AMOUNT) + 0.01;
    if (balance < need) {
      return res.status(402).json({
        success: false,
        error: `Vi app chi con ${balance} Test-Pi, can toi thieu ${need} Test-Pi de pay ${targets.length} UID. Nap Test-Pi vao ${appWallet} roi chay lai.`,
        balance
      });
    }

    // Fee + timebounds (lay 1 lan cho ca batch)
    let fee = StellarSdk.BASE_FEE;
    try { fee = await server.fetchBaseFee(); } catch (_) { /* giu BASE_FEE */ }
    let timebounds = { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 180 };
    try { timebounds = await server.fetchTimebounds(180); } catch (_) { /* giu mac dinh */ }

    const results = [];
    for (let i = 0; i < targets.length; i++) {
      const user = targets[i];
      try {
        const r = await payOne(user, { apiKey, keypair, appWallet, server, fee, timebounds });
        results.push({
          index: i + 1, username: user.username, uid: user.uid,
          ok: true, paymentId: r.paymentId, txid: r.txid, to: r.to
        });
      } catch (payErr) {
        console.error(`Loi A2U cho UID ${user.uid}:`, payErr.message);
        results.push({
          index: i + 1, username: user.username, uid: user.uid,
          ok: false, error: payErr.message
        });
      }
      if (i < targets.length - 1) await new Promise(r => setTimeout(r, 1500));
    }

    const okCount = results.filter(r => r.ok).length;
    const allOk = okCount === results.length;
    return res.status(200).json({
      success: allOk,
      message: allOk
        ? `Da pay that ${results.length} UID tren blockchain.`
        : `Hoan tat ${okCount}/${results.length} UID — xem chi tiet trong data (co UID that bai).`,
      data: results
    });
  } catch (e) {
    console.error('Fatal A2U Error:', e);
    return res.status(500).json({ success: false, error: e.message });
  }
}

// Parse body an toàn (Vercel thường parse sẵn JSON; chuỗi thì parse tay)
function parseBody(body) {
  if (!body) return {};
  if (typeof body === 'object') return body;
  if (typeof body === 'string') {
    try { return JSON.parse(body); } catch (_) { return {}; }
  }
  return {};
}

// Pay thật 1 user: create -> Stellar tx (ký + submit) -> complete
// Nếu Pi API báo có payment đang dở (ongoing_payment_found) thì hủy payment dở
// đó (thường là test cũ bị kẹt) rồi thử tạo lại 1 lần.
async function payOne(user, ctx, retried) {
  const { apiKey, keypair, appWallet, server, fee, timebounds } = ctx;

  // 1. Tạo payment trên Pi API (body PHẢI bọc trong { payment: ... } theo pi-backend SDK chính thức)
  const createRes = await fetch(`${PI_API_BASE}/v2/payments`, {
    method: 'POST',
    headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      payment: {
        uid: user.uid,
        amount: parseFloat(AMOUNT),
        memo: `NightZone A2U Reward for ${user.username}`,
        metadata: { type: 'batch_a2u_nightzone' }
      }
    })
  });
  const createData = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    const blocking = createData.payment;
    if (createData.error === 'ongoing_payment_found' && blocking && blocking.identifier && !retried) {
      console.log(`Phat hien payment do ${blocking.identifier} (tu ${blocking.created_at}, ${blocking.amount} Pi), dang huy de tao moi...`);
      const cancelRes = await fetch(`${PI_API_BASE}/v2/payments/${blocking.identifier}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json' }
      });
      const cancelData = await cancelRes.json().catch(() => ({}));
      if (cancelRes.ok) {
        console.log(`Da huy payment do ${blocking.identifier}, thu tao lai...`);
        return payOne(user, ctx, true);
      }
      throw new Error(`Co payment do ${blocking.identifier} chan tao moi; huy that bai: ${cancelData.message || cancelData.error || JSON.stringify(cancelData)}`);
    }
    throw new Error(`Tao payment that bai (HTTP ${createRes.status}): ${createData.message || createData.error || JSON.stringify(createData)}`);
  }
  const paymentId = createData.identifier || createData.id;
  const recipient = createData.recipient || createData.to_address;
  if (!paymentId) throw new Error('Pi API khong tra payment identifier.');
  if (!recipient) throw new Error('Pi API khong tra dia chi vi nguoi nhan (recipient).');
  if (Buffer.byteLength(paymentId, 'utf8') > 28) {
    throw new Error(`Payment identifier dai ${paymentId.length} ky tu (>28 byte, khong lam memo Stellar duoc).`);
  }

  // 2. Load lại account (sequence mới) + build Stellar tx (memo = paymentId)
  const account = await server.loadAccount(appWallet);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: String(fee),
    networkPassphrase: NETWORK_PASSPHRASE,
    timebounds
  })
    .addOperation(StellarSdk.Operation.payment({
      destination: recipient,
      asset: StellarSdk.Asset.native(),
      amount: AMOUNT
    }))
    .addMemo(StellarSdk.Memo.text(paymentId))
    .build();

  // 3. Ký bằng seed ví app + submit lên blockchain
  tx.sign(keypair);
  let submitRes;
  try {
    submitRes = await server.submitTransaction(tx);
  } catch (e) {
    const detail = e.response && e.response.data
      ? JSON.stringify(e.response.data.extras || e.response.data)
      : e.message;
    throw new Error(`Submit len blockchain that bai: ${detail}`);
  }
  const txid = submitRes.id || submitRes.hash;
  if (!txid) throw new Error('Blockchain khong tra txid sau khi submit.');

  // 4. Complete trên Pi API với txid THẬT
  const completeRes = await fetch(`${PI_API_BASE}/v2/payments/${paymentId}/complete`, {
    method: 'POST',
    headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ txid })
  });
  const completeData = await completeRes.json().catch(() => ({}));
  if (!completeRes.ok) {
    throw new Error(`Complete that bai (HTTP ${completeRes.status}): ${completeData.message || JSON.stringify(completeData)} (txid: ${txid})`);
  }

  return { paymentId, txid, to: recipient };
}
