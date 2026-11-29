# Runbook

## Deploy và rollback

1. Kiểm tra master plan, diff/migrations, target environment và required checks.
2. Push develop để staging; push/merge main để production. GitHub Actions là bộ điều phối duy nhất. Giữ deploy production serialize, không cancel migration đang chạy.
3. CI thất bại hoặc migration thất bại phải chặn deploy. Smoke phải đọc đúng RELEASE_SHA, API trả JSON/no-store và auth từ chối request không có credential.
4. Rollback app bằng GitHub Actions theo commit/version đã kiểm chứng tương thích. Không chạy rollback database tự động hoặc `db reset` trên remote.
5. Chỉ dùng migration expand–migrate–contract. Không sửa migration đã áp dụng. Worker rollback không phục hồi schema, R2 hoặc tác động bên ngoài.
6. Với runtime Muse: triển khai và kiểm chứng đúng SHA trên staging trước khi promote cùng SHA lên main. `deploy.mjs` provision queue/DLQ theo map, deploy consumer trước producer rồi chạy `verify-jobs.mjs`. Gate chỉ dùng fixture tổng hợp, không gọi provider hoặc gửi email. Không bỏ gate khi lỗi permission/Queues; xem HTTP code và sửa quyền CI hoặc resource đã khai báo.

## Theo dõi xử lý Muse

- Cấu hình và REST contract: [muse-connector.md](muse-connector.md). Key CRM khác key OpenAI; BOT phải có grant được owner cấp tường minh qua policy.
- `/api/v1/capabilities` chỉ báo jobs khả dụng khi runtime đã qua gate và heartbeat trong 5 phút. Heartbeat mất hoặc runtime tắt sẽ hoãn job đã nhận; dữ liệu/outbox/reservation vẫn được giữ. Cron kiểm tra outbox mỗi phút. Kiểm tra consumer/DLQ, health exact SHA và job steps khi có backlog.
- `retry_scheduled` chỉ tự thử lại lỗi biết chắc chưa có kết quả tính phí (429). Timeout, kết quả provider không rõ, hoặc consumer mất lease sau `provider.start` giữ job/reservation ở `reconciliation_required`; không tự tạo job thay thế. Đối chiếu usage của provider bằng quyền của owner trước khi xử lý thủ công. UI hiện trạng thái và mã lỗi, không nhận lệnh settle từ BOT.
- DLQ chứa job ID, không chứa provider secret. Khôi phục qua outbox/lease, không phát lại một paid call đã bắt đầu chỉ vì queue giao lại. Queue probe mới xác nhận delivery/exactly-once activity; crash/retry/accounting còn có SQL/unit gates. Không dùng các gate này để đánh live AI hay Muse client VERIFIED.

## Backup/restore

Chọn chính sách backup/PITR của Supabase theo plan tài khoản. Restore vào **project thử nghiệm riêng**, chạy tenant/auth/relations/smoke và so sánh số lượng/checksums theo dataset được phép. Ghi thời điểm backup, RPO/RTO đo được và lệnh thực tế trong master plan. Chưa có restore drill; không đánh dấu P10 pass.

## Secrets và AI

- Secret AI mã hóa AES-GCM nonce mới, AAD gắn tenant/owner/provider/connection/version; key nằm Worker secrets.
- Giữ key version cũ khi rotate để đọc credential cũ; re-encrypt bằng job được audit trước khi xóa key cũ. Rotation UI chưa hoàn thiện.
- Connection lỗi không fallback sang key admin. Provider timeout giữ reservation ở reconciliation, không giả release chi phí chưa biết.
- Usage là usage của app, không phải toàn bộ bill provider.
- CRM API key chỉ lưu SHA-256 digest, trả raw key một lần; revoke/membership/workspace phải kiểm tra lại trên mỗi request.

## Blockers trước go-live

Branch protection bị giới hạn gói GitHub hiện tại; cấu hình SMTP/custom domain nếu dùng; kích hoạt và MFA admin thật; live source và AI key/model; queue/outbox/retry/DLQ; Workflows scheduler; OAuth/MCP client; pilot ba ngành; load/security review; backup/restore drill. Token CI và BOT REST roundtrip đã kiểm chứng. Các module chưa đạt gate giữ tắt và không công bố hỗ trợ.

## Marketing, media và OAuth

- Luồng và credential: [CUSTOMER_GUIDE.md](CUSTOMER_GUIDE.md), [API_INTEGRATION.md](API_INTEGRATION.md). Connection test đọc thông tin tài khoản không chứng minh đã có quyền publish/Insights hoặc model video nhận đúng reference schema.
- Approval gắn checksum, version, target và expiry. Khi đổi nội dung/media, chạy kiểm tra và duyệt lại; không sửa SQL để ép queued job vượt approval. Video có external ID chỉ poll; không tạo prediction mới để xử lý job chậm.
- Job `reconciliation_required`: dừng lịch liên quan, đối chiếu request/remote ID và bill với người sở hữu credential. Super admin có AAL2 và quyền Owner/Admin workspace ghi actual units, kết luận và ghi chú đối soát. Không đoán 0 usage để giải phóng quota. Kết quả chưa rõ không tự retry thao tác tính phí/đăng bài.
- Scheduler ghi thời điểm UTC và múi giờ IANA; bỏ các lượt đã lỡ, không chạy dồn. Lịch pause không enqueue tự động; Run now là hành động riêng có audit. Trước khi nghỉ dịch vụ, pause lịch và hủy plan chưa đăng.
- Xem Queues backlog/DLQ, job age/error codes, Cron heartbeat, Workflow instances chờ topic approval, R2 dung lượng và KV usage. Workflows đọc lại approval DB; event không tự cấp quyền. CI release gate dùng fixture, không thay theo dõi production liên tục.
- OAuth: Connected Bots revoke là trạng thái DB có hiệu lực ngay với token đã cấp/refresh/job chưa chạy. KV namespace phải riêng môi trường. Không xóa namespace để rotate một client. Request consent hết hạn 10 phút, token 1 giờ, grant/refresh 7 ngày. Metadata đăng ký client do client cung cấp, không coi tên/logo là xác minh danh tính.
- Backup media R2 với metadata/checksums, database và đủ vault key versions. OAuth grant có thể cấp lại; không dùng KV backup thay DB/vault. Restore vào resources thử nghiệm riêng, giữ lịch/publish tắt cho đến khi kiểm tra xong để tránh đăng lại.
- Fixtures phát hành chỉ là workspace tổng hợp bị suspend và user bị ban sau gate; file PNG thử vài byte giữ private cùng workspace fixture, không chứa dữ liệu khách. Nếu dọn, đối chiếu đúng workspace/prefix và quy trình retention trước khi xóa.
