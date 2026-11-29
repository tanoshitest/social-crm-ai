# Runbook

## Deploy và rollback

1. Kiểm tra master plan, diff/migrations, target environment và required checks.
2. Push develop để staging; push/merge main để production. GitHub Actions là bộ điều phối duy nhất. Giữ deploy production serialize, không cancel migration đang chạy.
3. CI thất bại hoặc migration thất bại phải chặn deploy. Smoke phải đọc đúng RELEASE_SHA, API trả JSON/no-store và auth từ chối request không có credential.
4. Rollback app bằng GitHub Actions theo commit/version đã kiểm chứng tương thích. Không chạy rollback database tự động hoặc `db reset` trên remote.
5. Chỉ dùng migration expand–migrate–contract. Không sửa migration đã áp dụng. Worker rollback không phục hồi schema, R2 hoặc tác động bên ngoài.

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
