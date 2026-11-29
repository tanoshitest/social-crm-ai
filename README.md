# Social CRM AI

Social CRM đa doanh nghiệp cho tuyển sinh, tuyển dụng và bán hàng. Đặc tả và tiến độ chuẩn ở [SOCIAL_CRM_AI_MASTER_PLAN.md](SOCIAL_CRM_AI_MASTER_PLAN.md); phạm vi đã triển khai và giới hạn ở [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md).

**Đang phát triển; chưa nghiệm thu V1.** Automation, MCP và Meta chưa bật. Bản minh họa `/demo` chỉ dùng dữ liệu mẫu, không ghi dữ liệu và không thực hiện kết nối thật.

CRM private beta đã online: https://social-crm-ai.tanomorivietnam.workers.dev. Staging: https://social-crm-ai-staging.tanomorivietnam.workers.dev. P01 và P03 CRM đã kiểm chứng; P02 SMTP/auth lifecycle và P04–P10 còn các gate chưa hoàn tất. Link kích hoạt tài khoản dùng một lần được bàn giao riêng, không lưu vào repository.

Hướng dẫn tạo workspace, cấp tài khoản và vận hành ba ngành: [CRM_GUIDE.md](docs/CRM_GUIDE.md). Theo yêu cầu hiện tại, ưu tiên CRM trước khi có AI key.

## Chạy local

Node 24, pnpm 9.15.9. Không dùng repo Git ở thư mục cha.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Mở http://127.0.0.1:5173. Không có cấu hình Supabase thì đăng nhập bị khóa, vẫn xem được `/demo`. Muốn nối local/staging, copy `apps/web/.dev.vars.example` thành `apps/web/.dev.vars` và nhập cấu hình riêng; không dùng production cho test. File secret bị gitignore.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

`pnpm test:db` chạy PostgreSQL/RLS/RPC bằng PGlite. Bộ live staging riêng đã kiểm chứng Supabase Auth/PostgREST và Hono với synthetic fixtures, ghi kết quả trong master plan. Docker Desktop trên máy hiện không khởi động được, nên local Supabase stack chưa được nghiệm thu.

## Source layout

- `apps/web`: React SPA và Hono Worker; Supabase SPA session, xác minh JWT ở backend.
- `apps/jobs`: entry queue bị khóa cho tới khi runtime đạt gate; chưa deploy consumer.
- `packages/contracts`: Zod schemas, types và industry packs.
- `packages/domain`: permission, validation, scoped repository, vault.
- `packages/ui`: Radix/shadcn-style UI primitives và TanStack Table.
- `packages/ai`, `packages/connectors`: adapters, structured output và CSV normalization.
- `supabase/migrations`: schema và RLS/RPC append-only; chưa được tự ý sửa sau khi áp dụng.

## Git → Cloudflare

PR/push chạy `.github/workflows/ci.yml`: frozen install → lint → typecheck → unit/integration checks → dependency audit → build → desktop E2E. CI thành công trên push develop/main mới kích hoạt deploy workflow. Deploy checkout **đúng SHA đã qua CI**, kiểm tra target/secrets, migrate schema rồi deploy app và smoke SHA. Production deploy được serialize, không tự hủy migration.

Configure secrets theo `.env.example` trong GitHub Environments `staging` và `production`. `deploy/resources.json` chốt project đích. `scripts/preflight.mjs` chặn thiếu secrets, sai project hoặc deploy ngoài GitHub Actions. Không có pipeline auto deploy thứ hai.

`pnpm deploy:staging` / `pnpm deploy:production` chỉ dùng trong CI. Cloudflare OAuth login local không thay token CI lâu dài. Cloudflare token cần scope giới hạn tài khoản/Workers đã chọn. Không commit secret hoặc đưa vào frontend.

`DB_TYPES_PROJECT=<project_ref> pnpm db:types` sinh types từ public schema sau khi migration đã áp dụng; không ghi nhận file tự viết là generated types.

## Quản trị và vận hành

Super admin không có password mặc định. Tạo Auth user bằng thao tác quản trị tin cậy, đặt `ADMIN_USER_ID`, rồi chạy `pnpm bootstrap:admin` với server secrets. Tool không gửi email. User phải kích hoạt tài khoản, đặt mật khẩu và enroll MFA; admin API yêu cầu AAL2. Chỉ super admin được mời thêm user.

Deployment/rollback và release blockers: [docs/RUNBOOK.md](docs/RUNBOOK.md). Không coi một build xanh là đủ điều kiện go-live.
