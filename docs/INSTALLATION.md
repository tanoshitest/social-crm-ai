# Cài đặt Social CRM AI cho khách hàng

Tài liệu dành cho **một bản cài đặt mới trong tài khoản của khách**. Không tái sử dụng database, token, vault key hoặc cấu hình deploy của đơn vị bàn giao. Source code và tài liệu cấu hình không chứa key AI hay dữ liệu khách hàng.

## 1. Thành phần và điều kiện

- Node.js 24; pnpm **9.15.9** (theo `packageManager` trong package.json).
- Repository GitHub riêng, có quyền cấu hình Actions và Environments.
- Một Cloudflare account có Workers, Queues, R2, KV và Workflows; bật dịch vụ/billing cần thiết trên account của khách.
- Hai Supabase projects khác nhau: staging và production; lưu mật khẩu database trong secret manager.
- Tài khoản OpenAI API có model structured output và image editing nếu dùng ảnh. API key không phải tài khoản ChatGPT.
- Video dùng Replicate và model có hỗ trợ ảnh tham chiếu; có token/billing riêng. Sora Videos API đã ngừng hoạt động, code không gọi endpoint này.
- Facebook Page: Meta app, Page access token, quyền đọc/đăng/Insights tương ứng và quyền thực hiện công việc trên Page. Khách chịu trách nhiệm App Review/Business Verification nếu triển khai cho người ngoài app.
- Google Sheets: bật Sheets API, tạo service account và chia sẻ một spreadsheet cho email service account với quyền Editor.

Các adapter có code và contract tests. Quyền thật, model entitlement, chi phí, chất lượng ảnh/video và việc đăng lên tài khoản thật phải được nghiệm thu theo [ACCEPTANCE.md](ACCEPTANCE.md). Groups API và tìm kiếm mọi bài viết Facebook không được công bố là khả năng của sản phẩm.

## 2. Nhận source và chạy bản minh họa

Giải nén source hoặc clone repository được cấp quyền. Chạy trong thư mục có package.json của Social CRM AI:

```sh
corepack enable
corepack prepare pnpm@9.15.9 --activate
pnpm install --frozen-lockfile
pnpm dev
```

Mở `http://127.0.0.1:5173/demo`. Demo chỉ xem và có nhãn dữ liệu mẫu. Khi chưa có Supabase, đăng nhập sẽ bị khóa; demo không thực hiện AI, đăng bài hay gửi dữ liệu.

## 3. Tạo cấu hình triển khai riêng

Copy `install/customer.example.json` thành `install/customer.json`; thay tất cả placeholder:

- `repository`: GitHub `owner/repo` của khách.
- `cloudflare_account_id`: account ID 32 ký tự hex, không phải zone ID.
- `workers_subdomain`: subdomain Workers của account, không gồm `.workers.dev`.
- `app_prefix`: tên riêng chữ thường/số/dấu gạch ngang, ví dụ `acme-crm`.
- Hai `supabase_ref`: project ref 20 chữ thường từ dashboard.
- Hai `origin`: địa chỉ HTTPS staging và production. Nếu chưa có domain, dùng Workers URL theo prefix/subdomain.

```sh
pnpm setup:configure install/customer.json
```

Script tạo lại `deploy/resources.json`: worker, consumer, queue/DLQ, R2 bucket, workflow, project và origin của **bản cài đặt này**. Commit file này trong fork của khách. File input không chứa secret. Preflight chặn deploy khi GitHub repo hoặc Cloudflare account không trùng bản cấu hình, giúp tránh deploy nhầm bản của đơn vị bàn giao.

Nếu dùng custom domain, cấu hình route/domain cho Worker tại Cloudflare và dùng đúng origin trong map, Auth redirects và GitHub secret. `jobs_origin` vẫn là Workers URL của consumer; không dùng domain app để đoán địa chỉ consumer.

Nếu nhận ZIP không có Git history, tạo repo GitHub trống/private của khách. Sau khi cấu hình resources, vault và Environments, tạo Git repository local trên nhánh `develop`, commit source rồi push vào repo đó. Ví dụ:

```sh
git init -b develop
git add .
git commit -m "Initial customer installation"
git remote add origin <CUSTOMER_GITHUB_REPO_URL>
git push -u origin develop
```

Không chạy `git init` lại nếu đã clone repo. Lần đầu, đặt `develop` làm default branch để GitHub nhận Deploy workflow; sau khi staging đạt, tạo/promote `main` cùng SHA và có thể đổi default branch thành `main`. Với fork riêng, tạo `develop` từ code đã cấu hình và push staging trước. Không push bản chưa qua staging lên `main` để cài lần đầu.

## 4. Tạo vault key khác nhau cho hai môi trường

```sh
pnpm setup:vault .env.vault-staging.local
pnpm setup:vault .env.vault-production.local
```

Script tạo file mới, không ghi đè và không in key ra terminal. `.env.*` đã bị gitignore. Mỗi file gồm `VAULT_ACTIVE_VERSION` và `VAULT_KEYS` JSON; đưa giá trị tương ứng vào secret manager và GitHub Environment. Backup các phiên bản vault key ở vị trí riêng với database backup. Không mất key cũ khi rotate; nếu mất, không thể giải mã credential đã lưu.

## 5. GitHub Environments và secrets

Tạo Environments **staging** và **production** tại Settings → Environments. Mỗi môi trường có các secret sau:

| Secret | Giá trị |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Trùng `_installation.cloudflare_account_id` |
| `CLOUDFLARE_API_TOKEN` | Token giới hạn account, đủ quyền Workers Scripts Edit, Workers KV Storage Edit, Queues Edit, Workers R2 Storage Edit, Workflows Edit và Account Settings Read; thêm quyền theo routes/domain nếu dùng; không dùng phiên OAuth trên máy cá nhân |
| `DATABASE_URL` | PostgreSQL connection URI của đúng project, có mật khẩu URI-encoded; dùng direct hoặc session pooler cho migration |
| `SUPABASE_URL` | `https://<project_ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | API anon key của project |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key; chỉ server/Actions được giữ |
| `VAULT_ACTIVE_VERSION` | Ví dụ `v1`, theo file vừa tạo |
| `VAULT_KEYS` | JSON các key version của đúng môi trường |
| `APP_ORIGIN` | Trùng origin trong deploy map, không có path |

Không đặt OpenAI, Meta hoặc service account Google của người dùng vào frontend hay CI. Người dùng nhập các credential đó trong Integration Center; server mã hóa trước khi lưu.

Nên bảo vệ nhánh và yêu cầu review/checks nếu gói GitHub hỗ trợ. CI là một pipeline; không bật thêm Cloudflare Git automatic deployment cạnh pipeline này.

## 6. Supabase Auth và database

Trong mỗi project:

1. Tắt public sign-up. Chỉ người quản trị cấp tài khoản.
2. Cấu hình Site URL theo origin và redirect allowlist chính xác: `/auth/callback`, `/auth/reset`; thêm local origin chỉ trên staging nếu cần.
3. Bật TOTP MFA. Super admin cần phiên AAL2 trước khi quản lý workspace/tài khoản.
4. Cấu hình SMTP riêng nếu dùng gửi thư mời/reset password; kiểm chứng gửi/nhận và hạn mức. Có thể bàn giao link dùng một lần qua kênh an toàn trong khi chưa bật SMTP.
5. Không cho anon truy cập schema private, không mở generic client write cho bảng nhạy cảm. Migrations đã thiết lập grants/RLS/RPC; không tắt RLS để xử lý lỗi giao diện.

Migrations trong `supabase/migrations` là append-only. Pipeline chạy preview và apply migration trước khi triển khai producer. Không sửa file đã chạy, không `db reset` trên remote. Backup database trước các đợt nâng cấp.

Local Supabase có thể khởi động bằng Supabase CLI/Docker theo cấu hình repo. File local `.dev.vars` cần anon/service URL và vault key riêng; Jobs Worker cần các biến tương tự. Local queue/media/workflow development bindings cần cấu hình Wrangler tương ứng; việc demo chạy được không chứng minh các dịch vụ này đã kết nối.

## 7. Phát hành staging rồi production

1. Push branch `develop` để chạy CI: lint, typecheck, SQL/RLS tests, adapter tests, audit, build và Playwright.
2. Sau CI thành công, Deploy workflow checkout đúng SHA, preflight và migrate schema.
3. Pipeline provision queue/DLQ, bucket R2 private, namespace OAuth KV riêng từng môi trường và Workflows; deploy consumer trước producer; lưu secret qua stdin.
4. Smoke kiểm tra SHA, API/SPA, auth, private cache và headers. Queue gate tạo fixture tổng hợp, kiểm tra nhập/replay/key revoke và job chạy thật; không gửi email hoặc gọi model có tính phí.
5. Chỉ khi staging deployment và các gate thành công, promote **cùng SHA** lên `main` (fast-forward từ develop). Gate ghi release receipt sau khi cleanup fixture thành công; production preflight kiểm tra `/api/release` và SHA staging trước cả migration/deploy.

Nếu chọn merge commit cho promotion, cần đưa chính merge commit đó qua staging trước. Không tắt kiểm tra SHA để tránh bước này.

```sh
git push origin develop
# Chờ CI và Deploy staging đạt.
git switch main
git merge --ff-only develop
git push origin main
```

`pnpm deploy:staging` và `pnpm deploy:production` chỉ chạy trong GitHub Actions với Environment tương ứng. Không deploy production bằng phiên Wrangler local. Nếu Cloudflare trả lỗi quyền R2/Workflows, sửa token/account service rồi chạy lại; không coi module media đã chạy nếu binding chưa provision.

## 8. Khởi tạo super admin

Tạo Auth user trong Supabase dashboard bằng phương thức quản trị được phép; dùng email của khách, xác nhận email và kích hoạt mật khẩu/link qua kênh riêng. Không có tài khoản hoặc mật khẩu mặc định trong repo.

Trên môi trường server tin cậy, đặt `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` và `ADMIN_USER_ID` của người dùng vừa tạo, rồi chạy:

```sh
pnpm bootstrap:admin
```

Script thêm quyền platform admin và không gửi thư. Người quản trị đăng nhập app, thiết lập/xác thực TOTP MFA, tạo workspace, chọn industry pack và bật membership Owner cho chính mình nếu cần sử dụng CRM. Platform admin không tự động trở thành thành viên mọi workspace.

## 9. Cấu hình người dùng sau khi cài

Theo [CUSTOMER_GUIDE.md](CUSTOMER_GUIDE.md): tạo brand facts, thêm/test OpenAI, tạo API key Muse, nhập nguồn; sau đó cấu hình Page, Sheets và video. Test connection chỉ kiểm tra credential ở phạm vi mô tả; quyền đăng/Insights phải thử riêng trên Page thử nghiệm.

Hướng dẫn API key, chữ ký webhook, MCP/OAuth và các endpoint: [API_INTEGRATION.md](API_INTEGRATION.md). Đặt origin chính xác và dùng domain đó cho OAuth; Workers alias khác origin cấu hình bị từ chối. Tạo consent trong trang app, không đưa user_id hay key AI vào redirect.

## 10. Kiểm thử và bàn giao

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm check:handoff
```

Máy ít RAM nên chạy tuần tự và giới hạn workers của Vitest/Playwright; không tắt assertion. CI Linux chạy bộ chuẩn. Dữ liệu SQL tests là fixture tổng hợp, không thay nghiệm thu Meta/AI/video/SMTP thật.

Sau khi commit và kiểm chứng:

```sh
pnpm package:handoff
```

Gói `artifacts/social-crm-ai-<sha>.zip` đi kèm SHA-256 và `HANDOFF.json`. Archive chỉ chứa file tracked của commit; không có `.git`, local secrets, node_modules hoặc dữ liệu khách. Người nhận đối chiếu hash và làm lại bước cấu hình riêng. Không gửi `.dev.vars`, `.env.*.local`, token, database dump hoặc vault key trong cùng gói source.

Vận hành/rollback/backup: [RUNBOOK.md](RUNBOOK.md). Các gate khách cần xác nhận: [ACCEPTANCE.md](ACCEPTANCE.md).
