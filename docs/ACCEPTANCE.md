# Checklist nghiệm thu bản cài đặt của khách

Chỉ đánh PASS khi có bằng chứng trên đúng environment, SHA và tài khoản được phép. Mỗi bản cài đặt có database/token/model/quyền khác nhau; CI xanh không thay các thử nghiệm này. Không dùng dữ liệu thật của khách cho fixture nếu chưa được cho phép.

| Nhóm | Kiểm tra bắt buộc | Bằng chứng cần lưu |
|---|---|---|
| Cài mới | Cấu hình customer riêng, staging/prod khác project, repo/account mismatch bị chặn | Deploy map đã review, preflight và Actions run |
| Database | Tất cả migrations chạy từ zero; nâng cấp append-only; tenant/RLS/role/direct RPC | CI SQL tests, migration logs và live staging test |
| Auth | Mời/kích hoạt/reset/expiry/replay/logout; SMTP nhận thư; admin cần AAL2 | Tài khoản fixture không gửi cho người ngoài, ảnh/timestamp không có token |
| CRM | Ba packs; quan hệ, version conflict, bulk rollback, import/dedupe/export | Browser và API tests theo industry |
| Vault | Secret chỉ hiện lúc nhập/issued key, ownership, thay token/disable/revoke | Không thấy raw/ciphertext trong browser API/log; job cũ bị chặn |
| Muse | Tạo Custom Connector bằng CRM key; `/me`, import, read job/result và revoke | Muse thật + HTTP/job IDs; không ghi key |
| AI text | Model được phép, structured output, quota, timeout, output sai, source injection | Usage và job steps của request thật; kiểm tra nội dung bằng người |
| Topic gate | Chưa duyệt không viết, sửa phiên bản phải duyệt lại | SQL/UI gate và workflow state |
| Ảnh | Sản phẩm thật, reference đúng workspace, output R2 riêng, duyệt bằng mắt | Model, input/output asset IDs, usage; đánh giá logo/chữ/sản phẩm |
| Video | Model Replicate version đúng schema/reference; pending/poll/download; không POST lại khi có prediction ID | Prediction ID, output file, thời lượng/kích thước/chất lượng, bill |
| Meta đọc | Page/task/token/app role và quyền đúng; keyword/cursor; mất quyền/rate limit | Page thử nghiệm, Graph version, ingestion run/source IDs |
| Sheets | Service account Editor, tab riêng, vùng RAW, retry không trùng, quyền bị thu hồi | Vùng A:F trước/sau, export job ID |
| Kiểm tra bài | Claim thiếu nguồn, số liệu, avoid words, local corpus similarity | Output có nhãn phạm vi và phản hồi người duyệt |
| Duyệt cuối | Target/version/media/checksum/expiry; sửa trong Content Studio sau duyệt chặn đăng | Approval ID, checksum, test queued job cancellation |
| Meta đăng | Đăng text, ảnh, video đã duyệt lên Page thử nghiệm có quyền | Remote ID/link thật; video phải xử lý xong, chưa rõ kết quả phải đối soát |
| Nhóm/thủ công | Gói bàn giao đúng phiên bản, người có quyền đăng, nhập link kết quả | Manifest/file/link; ghi provenance human-reported, không gọi là Groups API |
| Đo lường | Metric names đúng version/quyền, missing=null, snapshots có thời điểm | Raw metrics + source link; không kết luận A/B nhân quả |
| Scheduler | Browser đóng vẫn chạy; pause/resume/run-now; timezone/DST; bỏ lượt lỡ | Job IDs, next_run_at UTC + hiển thị local |
| Runtime | Outbox sau crash, duplicate delivery, stale lease, concurrency, retry/DLQ | Actual queue gate + fault injection; không tính phí/đăng lặp |
| Vận hành | Outage, credential rotation, reconcile, cảnh báo queue age/DLQ, xóa dữ liệu theo quyền | Runbook diễn tập và người chịu trách nhiệm |
| Backup | Backup DB + vault/R2; restore vào project riêng; đo RPO/RTO | Counts/checksums, thời điểm, thời gian khôi phục |

## Quy trình test nhà cung cấp

1. Dùng workspace và Page/Sheet/model thử nghiệm riêng.
2. Người có quyền xác nhận chi phí/quyền trước khi chạy bước phát sinh tiền hoặc đăng công khai.
3. Lưu IDs, SHA, thời điểm, model version và kết quả; không lưu token/session/secret vào repo.
4. Tắt lịch, revoke fixture keys, suspend fixture workspace và dọn file/bài test theo quyền sau nghiệm thu.
5. Chức năng chưa có key/quyền/tài khoản test giữ **UNVERIFIED**, không ghi PASS từ mock.

## Hồ sơ bàn giao

- Commit SHA và ZIP hash từ `pnpm package:handoff`.
- Actions run của staging/production, schema version và mapping resource của khách.
- Danh sách tài khoản quản trị/đầu mối vận hành, giao credential qua kênh riêng.
- Danh sách capability đã test thật, capability chưa test, lỗi còn mở và bước xử lý.
- Kết quả restore drill và lịch backup; nguồn nào chưa được phép phải giữ tắt.

Bộ source cung cấp adapter và quy trình để khách cài đặt. Không đánh đồng “đủ code trong repo” với “mọi tài khoản bên ngoài đã có quyền và được nghiệm thu”.
