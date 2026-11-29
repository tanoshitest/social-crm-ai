# Phạm vi triển khai và bằng chứng

Nguồn yêu cầu chuẩn: [SOCIAL_CRM_AI_MASTER_PLAN.md](../SOCIAL_CRM_AI_MASTER_PLAN.md). App nền đã deploy staging/production qua GitHub Actions; chưa nghiệm thu V1 đầy đủ. Các mục CRM-first bên dưới là bằng chứng lịch sử; xem cập nhật marketing/MCP/bàn giao cuối tài liệu để biết phạm vi code mới. Không dùng một dòng trạng thái lịch sử để kết luận module mới chưa có code hoặc đã nghiệm thu live vendor.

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
| BOT/Muse | REST v1 Custom Connector | Digest API key, scope, active creator và explicit provider grant | Workspace owner | Staging ingestion/create/read/replay/revoke + actual Queues activity PASS; Muse client/OpenAI thật còn UNVERIFIED |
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

Tài khoản Cloudflare: tanomorivietnam@gmail.com. Repository private: tanoshitest/social-crm-ai. Super admin yêu cầu: tanomorivietnam@gmail.com. Resource ID không phải secret. Queues/DLQ staging đã được provision và actual consumer gate PASS trên 61199b0; production dùng cùng pipeline/gate khi promote. R2/OAuth KV chưa provision. Project cũ IKIGAI HUB không bị sửa.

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

Cập nhật Muse: runtime 61199b0 đã PASS CI 46263700621 (66 Vitest + 57 E2E), Deploy staging 46263863142 và actual Queues/BOT/replay/revoke gate. Migrations 013–014 bổ sung processing policy, source analyses, durable admission/outbox/lease/accounting; migration 014 sửa Supabase safeupdate, giữ nguyên history 013. Generated types lấy lại từ public schema staging. Live CRM run 8133fd80 PASS 19 kiểm tra; không email. Thêm local regression outbox lease recovery. Hướng dẫn: [muse-connector.md](muse-connector.md). Các dòng bằng chứng cũ phía trên là lịch sử CRM-first; job runtime Muse đã được kiểm chứng trong phạm vi này, không thay cho live provider/client hay toàn bộ P05.

Luồng mới: Owner tạo API key Muse → lưu trong credential store của Muse → Muse đẩy nguồn REST → CRM lưu gốc/URL/time và chống trùng → chỉ khi Owner chọn connection VERIFIED và bật consent thì BOT được grant để tự xếp job phân tích. UI nhận đề xuất nhu cầu/score, chủ đề và content; tạo case và lưu draft do người xác nhận. Không tự publish hoặc gọi fallback key. Unknown provider outcome giữ reservation, không tự chạy paid call lần nữa. Chưa có OpenAI key/source client thật để nghiệm thu live AI, nên P04/P05 vẫn IN_PROGRESS; automation tổng quát/MCP/Meta/pilot/restore còn gate.

## Đợt triển khai marketing, MCP và bàn giao khách

Yêu cầu tiếp theo của chủ repo: hoàn thiện các phân hệ còn thiếu trong luồng marketing và cung cấp source/hướng dẫn để khách cài riêng. Phần không cần credential thật được triển khai độc lập; không đóng gate provider/client bằng fixture. Đây là bản beta có thể cài riêng, chưa phải V1 đã nghiệm thu toàn bộ master plan.

| Phần | Code hiện có | Gate còn lại |
|---|---|---|
| Nghiên cứu/viết | Snapshot nguồn/brand/goal, schema/quote validation, topic approval, draft/version/hook/CTA | OpenAI thật và đánh giá nội dung bởi người |
| Duyệt cuối | Body/media/checksum/target/expiry; sửa sau hẹn đăng bị chặn, trả về chờ kiểm tra | Bài/Page thật và đánh giá quy trình của khách |
| Media | R2 private, upload/reference review, image edits, Replicate prediction/poll, media approval | Model entitlement/bill/chất lượng ảnh sản phẩm/video thật |
| Kiểm tra bài | Claim assessment, số chưa có bằng chứng, avoid words, similarity corpus workspace | Bộ eval ba ngành có nhãn người kiểm; không chứng nhận sự thật/đạo văn toàn Internet |
| Page/Sheets | Manual Page token, feed/keyword/cursor, text/photo/video publishing, snapshots, ghi Sheets RAW theo vùng cố định | App Review/quyền/model/tài khoản thật; Meta OAuth tự động và Lead Ads chưa triển khai |
| Scheduler | Bốn template, pause/resume/run-now, IANA/DST, bỏ lượt lỡ, Cron/Queues; Workflow chờ topic approval | Live Workflow có AI, template/versioning và classify nâng cao còn phải hoàn thiện theo master |
| MCP | SDK per-request 2.4.0, OAuth provider 1.4.0, PKCE/resource, một lần consent, current grant checks, sáu tools dùng domain chung | Client account Muse/Grok/ChatGPT/Claude thực tế; CIMD/EMA chưa bật |
| Bàn giao | Customer resource generator, vault key generator, CI identity guard, cài mới/credential/usage/runbook/acceptance docs, source ZIP/hash | Khách chạy fresh install trong tài khoản riêng và xác nhận checklist |

Không có khả năng tìm mọi bài Facebook hoặc đăng nhóm qua Groups API. Luồng nhóm là bàn giao để người có quyền đăng thủ công. Provider bổ sung Anthropic/xAI/Meta AI chưa được chọn cho release, tiếp tục tắt.

Nguồn code chính: `packages/contracts/src/marketing.ts`, `packages/connectors/src/marketing.ts`, `packages/ai/src/editorial.ts`, `apps/jobs/src/marketing.ts`, `apps/jobs/src/workflow.ts`, `apps/web/worker/{marketing,oauth,mcp}.ts`, `apps/web/src/{marketing,connected-bots}.tsx`; schema mở rộng bằng migrations 015–020, không sửa history đã áp dụng.

Tài liệu bàn giao: [INSTALLATION.md](INSTALLATION.md), [CUSTOMER_GUIDE.md](CUSTOMER_GUIDE.md), [API_INTEGRATION.md](API_INTEGRATION.md), [ACCEPTANCE.md](ACCEPTANCE.md), [RUNBOOK.md](RUNBOOK.md). Generated database types lấy từ public schema staging sau migration 018; migrations 019–020 chỉ thêm private triggers phục hồi trạng thái và hoãn lịch khi runtime tạm ngắt.

Gate phát hành mới gồm CRM live trên staging, consumer/ingestion/replay, source-to-case run-now, Cron khi không có trình duyệt, private R2, và MCP SDK connect/read/write/replay/revoke. Chỉ receipt được ghi sau các gate và cleanup fixture thành công mới cho phép production preflight promote cùng SHA. Kết quả Actions cụ thể được ghi trong master plan sau mỗi release; endpoint `/api/release` báo SHA/run ID đã qua gate của runtime đang chạy.

Checkpoint đã kiểm chứng: CI 46274740988 (94 tests + 69 E2E) và staging 46274947710 (19 live CRM checks + các gate runtime trên) PASS. Checklist master hiện 36/70 task VERIFIED = 51,4%; phần trăm này đo acceptance đã đạt, không đo dòng code. Bản đóng gói chứa source/docs và cấu hình mẫu, chưa thể công bố toàn bộ V1 hoàn tất. Release cuối được xác nhận bằng receipt cùng SHA trên production và `HANDOFF.json`.

Các phần còn thiếu về code/nghiệm thu: đầy đủ adapter contract/model discovery và Playground/rotation; Meta OAuth và Lead Ads; brand schema nâng cao, variant comparison và bộ eval người kiểm; workflow versioning/classify/run diagnostics đầy đủ; privacy/delete/retention/alerts, load/security review, SMTP lifecycle, pilot ba ngành và restore/rollback drill. Nguồn thật, live AI, Page publish/Insights, Sheets và video phải nghiệm thu bằng credential khách. Tài liệu hướng dẫn không thay việc hoàn thành các task này.
