# Social CRM AI

CRM đa workspace cho bán hàng, tuyển sinh và tuyển dụng; kèm quy trình marketing từ nguồn đến nội dung, duyệt và đăng Page.

**Cài cho khách:** [INSTALLATION.md](docs/INSTALLATION.md). **Sử dụng:** [CUSTOMER_GUIDE.md](docs/CUSTOMER_GUIDE.md). **Nghiệm thu:** [ACCEPTANCE.md](docs/ACCEPTANCE.md).

**Nối API key / webhook / MCP:** [API_INTEGRATION.md](docs/API_INTEGRATION.md).

## Phân hệ

- CRM: pipeline/list/kanban, danh bạ, notes, follow-up, ba industry packs, import/dedupe, version conflict.
- Quản trị: workspace, thành viên, role, quota, audit, super admin MFA.
- Tích hợp: OpenAI BYOK, vault, CRM key cho Muse/BOT; Page, Sheets, video và signed webhook.
- BOT: MCP per-request, OAuth/PKCE consent theo workspace/scopes, Connected Bots và revoke; client bên ngoài cần nghiệm thu riêng.
- Marketing: nghiên cứu có trích dẫn, duyệt chủ đề, viết draft/version, kiểm tra claim và độ giống trong workspace, duyệt cuối theo checksum/target/expiry.
- Media: ảnh sản phẩm thật trong R2 private, OpenAI image editing, Replicate video có reference; người kiểm tra trước khi đăng.
- Nguồn: Muse/CSV/webhook và Page feed được cấp quyền, lọc từ khóa/cursor; xuất vùng cố định sang Sheets để retry không trùng dòng.
- Chạy nền: Jobs/outbox/Queues, leases, quota, retry/DLQ, lịch và Cloudflare Workflows chờ duyệt.
- Phát hành: hẹn đăng text/ảnh/video lên Page có quyền, theo dõi ID, đối soát kết quả chưa rõ, Insights snapshots/trend trong tập nguồn đo được.
- Nhóm/thủ công: bàn giao caption/nguồn/media đã duyệt, ghi nhận link do người đăng cung cấp; không dùng Groups API đã bị gỡ.

Source không chứa credential hoặc dữ liệu khách. API key, model entitlement, dịch vụ Cloudflare và quyền Meta/Google cần được khách cấu hình và kiểm thử. Contract tests không thay live verification. Không hỗ trợ tìm mọi bài viết Facebook hoặc chứng nhận sự thật/đạo văn toàn Internet. Xem [phạm vi và bằng chứng](docs/IMPLEMENTATION.md).

## Local

Node.js 24, pnpm 9.15.9:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Mở `http://127.0.0.1:5173/demo` để xem demo chỉ đọc. Muốn đăng nhập, cấu hình Supabase staging/vault trong `apps/web/.dev.vars` từ file example. Không đưa service role/vault key vào frontend; không test trên production của khách.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm check:handoff
```

## Cài riêng và bàn giao

```sh
# Copy install/customer.example.json, thay mọi placeholder.
pnpm setup:configure install/customer.json
pnpm setup:vault .env.vault-staging.local
pnpm setup:vault .env.vault-production.local
```

Thiết lập resources, Auth/MFA/SMTP và GitHub Environments theo [INSTALLATION.md](docs/INSTALLATION.md). Preflight kiểm tra đúng repo/account/project/origin; fork chưa cấu hình không được deploy vào bản của đơn vị bàn giao. Không có mật khẩu quản trị mặc định.

GitHub Actions là pipeline duy nhất: CI → staging exact SHA → migrate → consumer/workflow/R2 → producer → security smoke/real queue gate → cùng SHA lên production. Migrations append-only; rollback Worker không rollback database. Xem [RUNBOOK.md](docs/RUNBOOK.md).

Sau khi source được commit và kiểm chứng:

```sh
pnpm package:handoff
```

ZIP và SHA-256 manifest ở `artifacts/`. Archive chỉ chứa file tracked của commit; không chứa Git history, local secrets, node_modules hay test artifacts. Credential/vault backup giao qua kênh riêng.

## Cấu trúc

| Thư mục               | Trách nhiệm                                     |
| --------------------- | ----------------------------------------------- |
| `apps/web`            | React SPA, Hono API, Auth, quản trị/marketing   |
| `apps/jobs`           | Queue consumer, scheduler, Cloudflare Workflows |
| `packages/contracts`  | Zod schemas, types, industry packs              |
| `packages/domain`     | Quyền, repository, vault, checks, timezone      |
| `packages/ai`         | Structured text/editorial/image adapters        |
| `packages/connectors` | CSV, Meta Page, Sheets, video, webhook          |
| `supabase/migrations` | Schema, RLS, transactional RPC append-only      |
| `install`, `scripts`  | Cấu hình customer, CI deploy, checks, đóng gói  |
| `docs`, `examples`    | Cài đặt/vận hành/nghiệm thu, Muse bridge        |

Đặc tả/lịch sử: [SOCIAL_CRM_AI_MASTER_PLAN.md](SOCIAL_CRM_AI_MASTER_PLAN.md). Mục chưa có bằng chứng thật tiếp tục giữ trạng thái chưa kiểm chứng; build thành công không đồng nghĩa toàn bộ V1 đã nghiệm thu.
