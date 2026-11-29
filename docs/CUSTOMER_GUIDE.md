# Hướng dẫn sử dụng cho khách hàng

## Bắt đầu trong workspace

Super admin cấp tài khoản và workspace. Chọn workspace trước khi nhập dữ liệu hoặc tạo key. Owner/Admin quản lý kết nối và phê duyệt; Operator làm CRM/nội dung; Viewer chỉ đọc. Dữ liệu và credential không dùng chung giữa các workspace.

Trong Content Studio, tạo hồ sơ thương hiệu: đối tượng, giọng văn, danh sách **approved facts** và nội dung tránh. Mục tiêu được chọn khi tạo kế hoạch marketing. Giá, học phí, lương, chính sách, ưu đãi và cam kết chỉ đưa vào approved facts sau khi người có trách nhiệm xác minh. AI không được xem là nguồn xác minh độc lập.

## OpenAI và Muse

1. Tích hợp → thêm key OpenAI riêng, nhập model ID được tài khoản hỗ trợ structured output và kiểm tra kết nối. Test có thể phát sinh phí.
2. Developer Console → tạo API key Muse với quyền tối thiểu. Raw key chỉ hiển thị một lần; lưu vào credential store của BOT.
3. Copy hướng dẫn gửi Muse; yêu cầu Muse thu thập các nguồn đã cho phép và gửi REST batch. Xem [muse-connector.md](muse-connector.md).
4. Chọn đúng BOT, OpenAI connection VERIFIED, brand và mục tiêu; chỉ bật tự phân tích khi chấp nhận sử dụng key/hạn mức của mình.

Key CRM cấp cho Muse không phải OpenAI key. Muse không đọc được secret của provider. Có thể nhập nguồn bằng CSV hoặc webhook có chữ ký nếu không dùng Muse. Nguồn tự khai báo không được gắn nhãn đã xác minh bởi Meta.

## Kết nối Facebook Page

Tích hợp → Kênh marketing → Facebook Page. Nhập Page ID, Graph API version và Page access token của khách. Chỉ dùng Page đã cấp quyền cho app/người dùng. Kiểm tra kết nối thành công xác nhận đọc được ID Page; việc đăng bài, video hoặc Insights còn phụ thuộc quyền của từng endpoint.

Trong Automation → Theo dõi nguồn & Sheets, tạo tập từ khóa `any` hoặc `all`, chọn Page và đồng bộ. Bộ thu thập chỉ quét một trang dữ liệu tối đa 100 bài mỗi lượt, giữ cursor để đi tiếp; không tự tìm mọi Facebook profile/nhóm/bài công khai. Cursor chỉ được commit cùng dữ liệu đã lưu. Kết thúc phân trang thì lượt sau bắt đầu lại để đo snapshot mới.

Khi token hết hạn hoặc mất quyền, ngắt kết nối hoặc thay token rồi kiểm tra lại. Thay token đưa connection về UNVERIFIED; job chưa bắt đầu phải kiểm tra lại trạng thái trước khi chạy.

## Xuất link và dữ liệu sang Google Sheets

Trong Google Cloud, bật Sheets API, tạo service account. Chia sẻ spreadsheet với email `client_email` trong JSON, quyền Editor. Trong CRM, tạo kết nối Google Sheets bằng JSON đó, Spreadsheet ID và tab riêng, ví dụ `CRM`.

Tab dùng A:F, bắt đầu dòng 2: source ID, link nguồn, nội dung, thời điểm quan sát, connector, trạng thái nguồn. Đặt tiêu đề ở dòng 1. Chọn nguồn cần xuất rồi bấm Xuất sang Sheet. CRM cấp vùng dòng cố định trước khi gọi API; retry ghi lại cùng vùng, không append lặp. Giá trị dùng RAW, không thực thi công thức trong nội dung nguồn.

Không xóa/chèn/sắp xếp các dòng trong tab CRM đang được đồng bộ. Dùng tab khác để làm báo cáo hoặc công thức. Connection mới/thay spreadsheet phải được kiểm tra và dùng tab mới nếu muốn bắt đầu lại bộ đếm.

## Quy trình marketing

1. **Tạo kế hoạch:** chọn brand, nguồn 1–10 bản ghi và OpenAI connection đã kiểm tra. Tạo kế hoạch chưa gọi model.
2. **Nghiên cứu:** AI đề xuất chủ đề, góc nhìn, đối tượng và trích dẫn nguyên văn từ nguồn. Mở link gốc, xem missing facts; không duyệt nếu nguồn/claim chưa đủ.
3. **Duyệt chủ đề:** Owner/Admin xác nhận phiên bản chủ đề. Khi chạy Daily Content qua Workflows, trạng thái duyệt trong database mới cho phép chuyển tiếp sang viết bài.
4. **Viết bài:** tạo draft có version trong Content Studio. Có thể biên tập và lưu phiên bản mới. Sửa bài làm mất hiệu lực kiểm tra/duyệt cũ.
5. **Ảnh/video:** tải ảnh sản phẩm thật vào thư viện (PNG/JPEG/WebP, tối đa 8 MB), Owner/Admin kiểm tra bằng mắt và duyệt trước khi dùng làm reference. Ảnh dùng OpenAI image-edit model được tài khoản cho phép. Video dùng Replicate model version 64 ký tự hex hỗ trợ ảnh tham chiếu; tên input và tham số theo model.
6. **Duyệt media:** AI có thể làm sai nhãn, logo, hình dáng, claim hoặc chữ. So sánh với sản phẩm gốc. Chỉ xác nhận media sau khi kiểm tra. Muốn giữ nhiều phương án, bỏ liên kết phương án không dùng trước khi duyệt bài; tự đăng một bài dùng một ảnh hoặc một video.
7. **Kiểm tra nội dung:** model chỉ ra claim thiếu nguồn. Kiểm tra deterministic rà nội dung tránh, số liệu chưa có fact và độ giống 4-gram với tối đa 100 phiên bản khác trong workspace. Đây không phải kiểm tra đạo văn toàn Internet hoặc chứng nhận sự thật.
8. **Duyệt cuối:** xác nhận đã đọc nguồn, caption, ảnh/video và quyền kênh; chọn Page. Approval gắn checksum của bản nội dung/media và target, hết hạn sau 7 ngày. Sửa nội dung hoặc thay media sau duyệt sẽ chặn job đăng.
9. **Hẹn đăng:** chọn thời gian theo timezone workspace trong thời hạn approval. Backend lưu UTC và thực hiện khi browser đóng. Không bỏ qua gate duyệt để đăng.
10. **Đo lường:** sau khi có remote ID/link, lấy Insights. Nhập metric names hiện được tài khoản/Graph API version hỗ trợ khi cấu hình Page. Dữ liệu thiếu để null; không biến thành số 0. Snapshot lưu thời điểm và raw metrics. So sánh bài là quan sát, không tự kết luận quan hệ nhân quả A/B.

Mỗi bước AI có thể dùng token/phí thật. Ảnh/video giữ reservation dự phòng 50.000 đơn vị/lượt, text giữ 40.000; đây là hạn mức kiểm soát của app, **không phải báo giá tiền**. Khi provider trả token usage thì settle theo usage; media không trả token phù hợp được đánh estimated. Xem bill provider để đối soát chi phí tiền.

## Nhóm Facebook và đăng thủ công

CRM không tự đăng nhóm qua Groups API đã bị gỡ. Dùng luồng **Bàn giao để đăng nhóm / đăng thủ công** sau khi kiểm tra và duyệt: tải caption/nguồn/manifest media, tải file từ thư viện rồi người có quyền đăng thủ công hoặc qua công cụ được phép. Nhập link bài đã đăng để ghi nhận kết quả; link này là thông tin do người đăng cung cấp, không phải xác minh của Graph API.

## Lịch và automation

- **Daily Content:** chọn brand, key AI và mục tiêu; lấy tối đa 5 nguồn gần nhất để tạo kế hoạch/research rồi chờ người duyệt. Không tự duyệt hay đăng.
- **Đồng bộ nguồn:** chọn tập Page/từ khóa, thời gian hoặc khoảng cách.
- **Nguồn → CRM:** quy tắc từ khóa tường minh, pipeline/stage hợp lệ, tối đa 5 nguồn chưa chuyển mỗi lượt. Không tự tạo thông tin liên hệ hoặc kết luận khách đủ điều kiện.
- **Follow-up:** hồ sơ mở lâu chưa cập nhật, chỉ tạo nhắc việc khi chưa có công việc chưa hoàn tất; tối đa 5 hồ sơ/lượt.

Lịch chạy trên server, dùng timezone workspace. Có tạm dừng/bật lại/chạy ngay; bỏ qua backlog lượt lỡ, không chạy dồn hàng trăm lần sau outage. Khoảng cách tối thiểu 60 phút; giờ cố định dùng IANA timezone và tính lại qua thời điểm DST. Tạm dừng trước khi xoay key/đổi quyền nếu không muốn phát sinh lượt mới.

## Khi có lỗi

Xem Automation → Nhật ký chạy: job ID, trạng thái, attempt và error code. Không gửi raw key trong ảnh chụp/log hỗ trợ.

- `provider_unauthorized`: kiểm tra token, model và quyền; thay credential, test lại.
- `provider_rate_limited`: chờ retry có giới hạn; giảm lịch/concurrency.
- `budget_exceeded`: kiểm tra reservation và quota workspace; không sửa quota để bỏ qua bill chưa đối soát.
- `version_conflict` / `authority_revoked`: tải lại bản mới, kiểm tra approval/quyền; không chạy lại bản cũ.
- `reconciliation_required`: yêu cầu có thể đã đến provider/Facebook. Đối chiếu bill, prediction ID hoặc bài đã đăng trước khi kết luận; không tạo yêu cầu tính phí/đăng thứ hai chỉ vì chưa thấy phản hồi. Chỉ super admin có MFA và membership trong workspace được ghi kết quả đối soát/actual units, có audit; workspace owner không tự giải phóng reservation này.
- `setup_required` / `missing_media`: kiểm tra R2 binding, file gốc và cấu hình triển khai.

## Handover cho người vận hành

Bàn giao quyền repo, tài khoản Cloudflare/Supabase, vault backup, thông tin SMTP/Meta/Google theo kênh riêng; không đặt credential trong ZIP source. Chạy checklist nghiệm thu, lưu bằng chứng theo từng tài khoản/model/provider; mục chưa test phải ghi UNVERIFIED. Hướng dẫn cài đặt ở [INSTALLATION.md](INSTALLATION.md), vận hành/rollback ở [RUNBOOK.md](RUNBOOK.md).
