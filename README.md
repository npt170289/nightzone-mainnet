# NightZone Mainnet — Full Code (local build, chưa push/deploy)

Hub cổng chào hệ sinh thái: 303 Garden Station, Lumina 909, Lovely Animals.
Build 100% từ đầu theo mẫu Lumina909 (`~/workspace/lumina909/`), nội dung/design
theo hub Testnet (`~/workspace/nightzone-t1/public/`).

## Files đã có sẵn từ trước (KHÔNG động vào)
- `uid.html` (1,872 B), `validation-key.txt` (129 B), `cap-quyen-vi.html` (1,948 B)
  — đã live và đúng, giữ nguyên.

## Cấu trúc
- `index.html` — hub: hero 3 thứ tiếng, 3 thẻ thành viên, collage "Khoảnh khắc"
  (17 ảnh, KHÔNG video), giới thiệu thành viên, bản đồ, footer.
- `a2u.html` — trang BẮN 5 UID (Pi login username + payments + wallet_address,
  sandbox:false). `admin.html` — dashboard đặt bàn (x-admin-key).
- `privacy.html`, `terms.html` — chỉ liên hệ email npt170289@gmail.com, KHÔNG
  tên công ty. Hub KHÔNG nhận đặt bàn, KHÔNG xử lý thanh toán.
- `data/members.json` — Garden 270 món · 24 nhóm; Lumina 242 món · 19 nhóm.
- `css/main.css`, `css/manh-ghep.css`, `js/main.js`, `js/manh-ghep.js`
  (hiệu ứng Mảnh ghép: ảnh ghép từ tiles, ~1s, gỡ overlay ~1.2s sau khi ráp),
  `js/chatbot.js` (modal Nội bộ + tab AI), `js/chatbot-intent.js` (Direction A,
  Tier 1, Garden/Lumina, VI/EN/CN), `js/pi-sdk.js` (sandbox:false).
- `api/a2u.js` — REAL-PAY (không txid giả), khóa admin trước, kiểm tra số dư,
  1 Test-Pi/UID. `api/_supabase.js`, `api/bookings.js`, `api/chats.js`,
  `api/chat-limit.js` (20 câu/ngày/trình duyệt), `api/cancel-payment.js`,
  `api/admin/bookings.js` — Supabase venue `nightzone-mainnet`.
- `package.json` (`@stellar/stellar-sdk@^11.2.0`, ESM), `vercel.json`
  (rewrites `/admin` → `/admin.html`, còn lại → `/index.html`). KHÔNG có
  thư mục `public/` — mọi file ở root.
- `images/` — 18 ảnh hub + `og-image.jpg` (copy từ og-nightzone.jpg).

## ⚠️ 3 điều PHẢI BIẾT trước khi deploy/test
1. **A2U riêng của app Mainnet sẽ trả HTTP 400 `feature_not_available`** cho tới
   khi PCT duyệt ví Mainnet — vì app chưa có outgoing wallet được nối trong
   Portal (Connected Wallet: None). Đây là giới hạn của Portal, KHÔNG phải
   lỗi code (đã xác minh y hệt trên app Lumina909 ngày 2026-12-04).
2. **PCT kiểm tra A2U ở app Testnet ghép cặp (NightZone Testnet), KHÔNG phải
   ở app Mainnet này.** App Mainnet bản thân nó không có yêu cầu pay A2U.
   Trước khi nộp đơn ví Mainnet cho app này, PHẢI audit lại
   `api/pay5uid.js` + `api/clear-ket.js` của app NightZone Testnet (kiểm tra
   có Stellar real-pay không — bài học từ vụ Lumia fake-pay 2026-12-03).
3. **Env vars phải set trong Vercel project `nightzone-mainnet`** (KHÔNG ghi
   giá trị vào code/repo):
   - `PI_API_KEY` — API key của app NightZone Mainnet (lấy trong Portal)
   - `PI_WALLET_SEED` — seed ví app Test của NightZone Mainnet
   - `SUPABASE_URL` — `https://nomlzojtricugtcunhjw.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` — key Secret mới (`sb_secret_...`), KHÔNG
     dùng legacy service_role JWT (bị khai tử đầu 2027)
   - `ADMIN_PASSWORD` — mật khẩu trang /admin
   - `ADMIN_UID` — `f3995c21-f13d-4161-9a41-db354b32f97d` (thuongsheva)
   - (tùy chọn) `PI_APP_WALLET` — địa chỉ ví app Test, để backend đối chiếu
     seed; chưa biết thì để trống.

## Deploy (khi sẵn sàng)
Push lên repo `npt170289/nightzone-mainnet` (Git auto-deploy đã bật).
Vercel project `nightzone-mainnet` → https://nightzone-mainnet.vercel.app.
KHÔNG đổi URL nào trong Pi Portal (đã set + verify domain xong).
