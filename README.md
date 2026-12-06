# Đặt cơm trưa văn phòng · BonBon

Web app để cả văn phòng chọn cơm trưa mỗi ngày: admin đăng menu, mọi người chọn món, app tổng hợp số lượng gửi quán và hiện mã VietQR để chuyển khoản cho admin.

## Cài app lên điện thoại

App dùng được ngay trên trình duyệt. Muốn có icon như app thật và nhận thông báo thì cài như sau:

- **Android (Chrome):** mở trang → menu **⋮** → **Cài đặt ứng dụng** / **Thêm vào màn hình chính**.
- **iPhone (iOS 16.4 trở lên):** mở trang bằng **Safari** → **Chia sẻ** → **Thêm vào Màn hình chính** → mở app từ icon BonBon.

## Dành cho mọi người

1. **Đăng nhập** bằng tài khoản Google công ty.
2. Tab **Chọn món**: chọn món và số lượng. Cần dặn quán gì thì ghi vào **Ghi chú cho quán** (ví dụ: ít cơm, không hành).
3. Trước giờ chốt vẫn đổi món hoặc **Huỷ đơn** được. Sau giờ chốt đơn bị khoá.
4. **Thanh toán:** quét mã VietQR hiện trong app (đã có sẵn số tiền), hoặc bấm **Chép** để lấy số tài khoản và nội dung chuyển khoản. Chuyển xong bấm **✅ Tôi đã chuyển khoản**. Trạng thái đổi thành *Báo đã chuyển* rồi *Đã nhận* khi admin xác nhận.
5. Tab **Tổng hợp**: xem hôm nay cả văn phòng đặt những gì.
6. Tab **Cá nhân** (hoặc bấm avatar góc trên): còn nợ thì thẻ **Bạn còn nợ** nằm ngay đầu trang; bên dưới là **Trợ lý bữa trưa** (khẩu vị, tự đặt), **Chi tiêu** từng tháng (tổng tiền, biểu đồ từng ngày, đã trả / còn nợ, món hay ăn) và **Từng bữa**. Bấm ‹ › để đổi tháng. Nút **Đăng xuất** nằm ở đầu tab này.
7. **Trả bữa cũ:** tab **Cá nhân** → **Từng bữa**. Bữa chưa trả có nút **Trả ›** (mã QR riêng cho bữa đó). Nợ nhiều bữa thì bấm **Trả gộp** để có một mã QR cho tổng tiền. Chuyển xong bấm **✅ Tôi đã chuyển…**. Tab Chọn món chỉ hiện dòng nhắc *Bạn còn N bữa chưa trả*.

### Gợi ý món theo khẩu vị
Tab **Cá nhân** → **Khảo sát khẩu vị** (30 giây): món thích, món không ăn được / dị ứng, độ cay, mục tiêu bữa trưa, ngân sách, thích ăn quen hay thử mới. Chỉ bạn xem được câu trả lời.
Sau đó tab **Chọn món** có thẻ **✨ Gợi ý cho bạn**: AI (Gemini) chọn tối đa 3 món trong menu hôm nay kèm lý do, có xét các món bạn đã ăn 14 ngày qua, và cảnh báo món nên tránh. Bấm **Chọn** để cho món vào giỏ. AI chưa trả lời được thì app vẫn gợi ý nhanh theo khảo sát.

### Tự đặt món khi có menu mới
Tab **Cá nhân** → **Trợ lý bữa trưa** → bật công tắc **Tự đặt khi có menu mới** (cần làm khảo sát trước). Chọn **mấy món** (1–3) và **giá mỗi món tối đa** (chọn nhanh hoặc nhập số). Khi admin đăng menu mới, app tự chọn món hợp khảo sát (bỏ món bạn không ăn được, món cay nếu không ăn cay, đồ uống / cơm thêm) và đặt giúp bạn, kèm thông báo báo món. Đơn tự đặt có chữ *🤖 tự đặt*, vẫn đổi hoặc huỷ được trước giờ chốt.
- Không đè đơn bạn đã tự chọn. Admin chỉ sửa / thêm món vào menu đã đăng thì không đặt lại.
- Không có món nào hợp (ví dụ mọi món đều đắt hơn giá tối đa) thì không đặt, bạn vẫn được nhắc như bình thường.
- Cài đặt lần đầu: `firebase deploy --only firestore:rules` và `cd worker && npx wrangler deploy`.

**Kiểm tra tự đặt trước khi deploy:**
- Luật chọn món nằm ở `worker/src/auto.js`. Worker thật, app (gợi ý món) và bản demo cùng dùng file này. Chạy `cd worker && npm test` để kiểm tra (dị ứng, ăn chay, không ăn cay, giá tối đa, không đè đơn tự chọn, sửa menu không đặt lại). `npm run deploy` chỉ deploy khi test qua.
- Thử cả luồng trên máy: `node demo/serve.mjs` → mở http://localhost:8765/?reset=1 → đăng nhập **Quản Lý BonBon** → **Quản lý** → tạo menu ngày mới → **Đăng menu**. Thông báo hiện *🤖 đã tự đặt cho N người*. Đổi sang người khác (nút 🧪) để xem đơn *🤖 tự đặt*. Dữ liệu mẫu có sẵn: Minh Anh (healthy, không hải sản, tối đa 45k), Ngọc Trâm (2 món, thích cá + hải sản), Khánh Linh (ăn chay), Gia Huy (tối đa 30k), Quốc Bảo (thích heo), Thu Hà (đã tắt).

### Bật thông báo
Bấm biểu tượng **chuông** → **Cho phép thông báo** → **Gửi thử cho máy này** để kiểm tra. Bạn sẽ được báo khi có menu mới và được nhắc 15 phút trước giờ chốt nếu chưa đặt. Thông báo vẫn đến khi app đã đóng.

> iPhone chỉ bật được thông báo khi mở app từ icon trên màn hình chính, không bật được trong Safari.

## Dành cho admin

- **Lần đầu:** tab **Quản lý** → nhập ngân hàng, số tài khoản, giờ chốt → **Lưu cài đặt**.
- **Đăng menu mỗi ngày:** tab **Quản lý** → dán menu dạng chữ (ví dụ `Cơm gà 35k`, `Cơm sườn 40.000`) → **✨ Đọc menu** → kiểm tra và sửa giá nếu cần → **🚀 Đăng menu**. Mọi người sẽ nhận được thông báo.
- **Thêm món sau khi đã đăng:** sửa danh sách rồi bấm **Cập nhật menu**.
- **Chọn ngày và giờ chốt:** khi đăng menu, chọn **Menu cho ngày** và **Chốt đơn lúc (ngày giờ)**. Muốn đổi giờ chốt thì sửa ô đó rồi bấm **Cập nhật menu**.
- **Đăng menu ngày mai:** sau khi chốt đơn hôm nay, tab **Quản lý** → **📅 Tạo menu ngày mai** → dán menu → **🚀 Đăng menu**. Mọi người chuyển sang đặt cho ngày mai; tổng hợp chỉ tính món của menu đang hiện.
- **Qua ngày mới menu cũ không tự mất.** Menu chỉ đổi khi admin đăng menu ngày khác, hoặc mất khi admin bấm **🗑️ Xoá menu** (đơn đã đặt vẫn được lưu).
- **Nhắc người chưa đặt:** tab **Tổng hợp** → **🔔 Nhắc bằng thông báo**, hoặc **Chép tin nhắc** để gửi qua chat.
- **Gửi quán:** tab **Tổng hợp** → **📋 Chép tin gửi quán** (đã gộp số lượng và ghi chú), hoặc **⬇️ Excel** để tải bảng tổng hợp.
- **Thu tiền:** khi đã nhận được tiền của ai thì bấm **Đã nhận tiền** cạnh tên người đó. Bấm nhầm thì bấm **Bỏ xác nhận**.

### Báo cáo tháng
Tab **Cá nhân** → **Cả văn phòng**: tổng tiền, số bữa và số nợ của từng người trong tháng, bấm **Xem từng bữa** để xem chi tiết, **⬇️ Excel tháng** để tải bảng (2 sheet: tổng hợp và chi tiết).

Cài đặt lần đầu cho tính năng này và gợi ý món: `firebase deploy --only firestore:rules` (thêm `prefs`, `suggestions`, `reports`) và `cd worker && npx wrangler deploy` (thêm `/suggest`, dùng chung `GEMINI_API_KEY`). Mỗi người hỏi AI tối đa 6 lần mỗi ngày; cùng menu và cùng khảo sát thì dùng lại kết quả cũ, không tốn lượt.

### Gói Firebase miễn phí (Spark) có đủ không?
Giới hạn mỗi ngày: 50.000 lượt đọc, 20.000 lượt ghi, 20.000 lượt xoá. Dung lượng tối đa 1 GiB. App đã tiết kiệm như sau:
- **Lịch sử ăn:** ngày đã qua được giữ trên máy, mở lại báo cáo chỉ đọc vài ngày mới. Tháng đã xong thì admin tự lưu một bản tổng hợp (`reports/{tháng}`, mỗi người một bản trong `people/`) khi mở tab Quản lý hoặc Cá nhân đầu tháng. Sau đó xem tháng cũ chỉ tốn **1 lượt đọc**. Đã trả hay chưa vẫn lấy theo thời gian thực từ danh sách "chưa trả".
- **Ảnh menu** là phần nặng nhất (tới khoảng 850 KB mỗi ngày) nên chỉ giữ ảnh của **menu đang hiện**. Đăng menu ngày khác thì ảnh menu cũ bị xoá ngay. Menu, đơn và báo cáo vẫn giữ, chỉ mất ảnh gốc của các ngày cũ.
- **Gợi ý AI** chỉ đọc lịch sử 14 ngày, cùng menu thì dùng lại kết quả cũ.
- Ước tính cho văn phòng 30 người: khoảng 5.000–15.000 lượt đọc mỗi ngày, dưới 300 lượt ghi. Dữ liệu đơn khoảng 10 MB mỗi năm. Xem số thật tại Firebase Console → Firestore → **Usage**.

### Trả gộp và công nợ

- Người còn nợ bữa cũ thấy dòng nhắc ở tab Chọn món. Bấm vào sẽ sang **Cá nhân → Từng bữa** để trả từng bữa (nội dung `COM DDMM <tên>`) hoặc **Trả gộp** (nội dung `CONG NO <tên>`).
- **Quản lý → Công nợ:** xem ai còn nợ trong 62 ngày gần nhất, nhận đủ tiền thì bấm **Đã nhận đủ** để xác nhận tất cả các bữa của người đó.
- Lần đầu dùng cần deploy index: `firebase deploy --only firestore:rules,firestore:indexes` (index tạo mất vài phút).

## Gặp lỗi?

- App không hiện menu mới: đóng hẳn app rồi mở lại.
- Không nhận được thông báo: bấm chuông → **Kiểm tra lại**. Xem thêm trong cài đặt điện thoại xem có đang tắt thông báo của app không.
- Vẫn không được thì báo admin.
