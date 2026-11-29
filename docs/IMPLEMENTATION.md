# Phạm vi triển khai và bằng chứng

Nguồn yêu cầu chuẩn: [SOCIAL_CRM_AI_MASTER_PLAN.md](../SOCIAL_CRM_AI_MASTER_PLAN.md). Ngày thực hiện: 29/11/2026 (Asia/Tokyo). App nền đã deploy staging/production qua GitHub Actions, CI/CD và smoke đã đạt; chưa nghiệm thu V1 đầy đủ. Blocker token Cloudflare đã được giải quyết. Automation/MCP/Meta và các gate tiếp theo vẫn chưa hoàn tất.

## PRD đã chốt (P00-T01)

Hai dòng nghiệp vụ: nguồn → signal → contact/case → giao xử lý → kết quả; nguồn nội dung → trend/brief → draft → duyệt theo version → đo hiệu quả. Một core CRM, ba packs có version: education, recruitment và sales. Application gắn một case/contact/vacancy; enrollment gắn case/learner/course/cohort; opportunity có giá trị và sản phẩm. Một contact có nhiều case; không gộp theo tên.

Vai trò: platform admin riêng (MFA bắt buộc), owner/admin workspace, operator, viewer và BOT có scopes. Chỉ platform admin cấp tài khoản mới. Giao diện tiếng Việt, desktop: app shell, list, kanban, form/timeline, nguồn, content, tích hợp, developer và quản trị. Module chưa có runtime ghi rõ chưa khả dụng.

Giữ nguyên DEC-001–012: pnpm TypeScript monorepo; React/Vite + Hono trên Workers; Supabase Auth/Postgres; private R2; Queues/Cron/Workflows; domain/contracts chung; REST v1 làm contract gốc; GitHub Actions là bộ điều phối deploy duy nhất. Không thay Supabase bằng D1 hoặc đăng nhập ChatGPT.

## Ma trận quyền

| Thao tác | Owner/admin | Operator | Viewer | BOT |
|---|---|---|---|---|
| Đọc CRM/content | Có | Có | Có | Scope riêng |
| Ghi CRM/draft | Có | Có | Không | Scope riêng |
| Duyệt content | Có | Không | Không | Không |
| Export contacts | Có | Không | Không | Chưa hỗ trợ |
| Key cá nhân | Chỉ của mình/grant | Chỉ của mình/grant | Không | Grant riêng, không thấy secret |
| Cấp key BOT | Có | Không | Không | Không |
| Tạo workspace/mời user | Platform role + AAL2 | Không | Không | Không |

Human JWT được xác minh bằng JWKS, issuer, audience, expiry và current membership; DB RPC kiểm tra lại auth.uid(). BOT lấy tenant từ digest key, không từ request. RLS đọc dữ liệu; bảng nhạy cảm không cho client ghi trực tiếp. Quan hệ tenant dùng composite foreign keys. Idempotency và version conflict ở RPC transaction.

## Connector matrix (P00-T02)

| Nguồn | Dữ liệu/endpoint | Quyền | Owner | Trạng thái / evidence |
|---|---|---|---|---|
| CSV | `/api/v1/signals/batch` | User + signals:write | Workspace owner | Contract/local test; chưa nhập nguồn thật |
| BOT | REST v1 | Digest API key, scope, active creator | Workspace owner | Live staging import/create/read/replay/revoke PASS; job runtime chưa bật |
| Webhook | Chưa đăng ký public endpoint | Signature provider + replay protection | Chủ nguồn | DISCONNECTED, không giả webhook đã chạy |
| Meta Pages | Graph Page feed/comments/insights theo endpoint được duyệt | Page token + pages_read_engagement và quyền endpoint | Chủ app Meta chưa chỉ định | DISCONNECTED; không pin Graph version khi chưa test |
| Meta Lead Ads | Webhook leadgen + retrieve lead | leads_retrieval, Page tasks, Leads Access Manager | Chủ app Meta chưa chỉ định | DISCONNECTED; App Review chưa bắt đầu |
| Meta publish | Page feed | pages_manage_posts + approval version | Chủ app Meta chưa chỉ định | DISABLED; không xuất bản |
| RSS/web | Chưa chọn host/adapter | Nguồn được phép, allowlist | Chưa chỉ định | NOT_STARTED, URL bằng chứng không tự fetch |

App Review/Business Verification/non-app-role test chưa có bằng chứng. Không hỗ trợ Facebook Groups API cũ hoặc tìm mọi profile/bài viết. Không coi AI key là Facebook token.

## Resources và secrets (P00-T06)

| Môi trường | Supabase | Worker | GitHub environment |
|---|---|---|---|
| staging | aovpjmlrmdsrxjxexexu | social-crm-ai-staging | staging |
| production | hzwrkpwjcbkgbfougkor | social-crm-ai | production |

Tài khoản Cloudflare: tanomorivietnam@gmail.com. Repository private: tanoshitest/social-crm-ai. Super admin yêu cầu: tanomorivietnam@gmail.com. Resource ID không phải secret. Queue/R2/OAuth KV chưa được provision; không tuyên bố đang chạy. Project cũ IKIGAI HUB không bị sửa.

Tên secrets: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, VAULT_KEYS, VAULT_ACTIVE_VERSION, APP_ORIGIN. Value chỉ ở secret manager/Windows DPAPI ngoài repository. Staging/production có mật khẩu DB và vault key khác nhau.

Workers URL đã deployed: `https://social-crm-ai.tanomorivietnam.workers.dev` và `https://social-crm-ai-staging.tanomorivietnam.workers.dev`. Redirects tương ứng `/auth/callback` và `/auth/reset`. Custom domain/SMTP chưa được cung cấp. Public signup đã tắt tại Auth; MFA quản trị phải enroll thật trước beta. Static Assets có CSP/frame protection/referrer policy; JS/CSS fingerprinted dùng immutable cache, API riêng tư no-store.

## Bằng chứng local

- PostgreSQL PGlite chạy SQL migrations/RLS/RPC; không thay live Supabase Data API gate.
- Playwright: ba viewport 1366×768, 1440×900, 1920×1080; demo read-only, search/list/kanban, workspace switch, content dialog, deep SPA/API routing.
- Vitest: vault AAD tenant/owner/connection, schema, CSV mapping/dedupe, CSV formula escaping, evidence/facts, provider error redaction, API routing.
- Dependency audit sau cập nhật: không có cảnh báo đã biết tại lần chạy 29/11/2026.

Kiểm chứng mới nhất: 50 Vitest PASS (24 PostgreSQL/PGlite), 48 desktop E2E PASS, 19 live staging checks PASS. Live staging dùng Supabase Auth/PostgREST thật và Hono Worker Cloudflare: tenant/role, admin AAL2, invitation/recovery một lần, bulk/version/stage guards, filter/sort/cursor, CSV/convert/replay, export quyền riêng và ba domain ngành. Browser thật tự tạo workspace/owner/contact/case, sửa owner/nhãn, ghi chú, hoàn tất follow-up và reload giữ dữ liệu/workspace; chuyển sang session viewer thật không giữ private-view cache của owner. Fixture hơn 1.000 contacts xác nhận export trả 422, count exact tránh giới hạn trả dòng của PostgREST. Script không mock network hoặc gửi email. Fixture workspaces suspend và users ban sau test; không coi synthetic fixtures là nguồn social thật hoặc pilot.

Migrations 001–012 đã áp dụng staging và production qua GitHub Actions; production CRM a116582 deploy/smoke PASS ở run 46254920138. Hai bản sửa biên export/account cache đã verified staging trên runtime 1f07488 và được promote bằng pipeline main. Generated types lấy từ public schema staging sau migration 012. Public signup đã tắt, exact redirects đã cấu hình. Super admin production `tanomorivietnam@gmail.com` đã kích hoạt; Auth user detail xác nhận email confirmed và TOTP verified. Không có password mặc định hoặc OTP lưu trong source.

P03 CRM đã VERIFIED theo master plan; P02 provisioning/audit đã verified, SMTP và toàn bộ auth lifecycle gate chưa đóng. User chọn CRM-first vì chưa có AI key. Chưa đạt: source/provider live gate, SMTP delivery, job/queue runtime, MCP client, scheduler offline, restore drill và pilot. BOT REST roundtrip có bằng chứng nhưng chưa đóng toàn bộ P05. Automation/MCP/Meta vẫn tắt.
