# SOCIAL CRM AI MASTER PLAN

> **Mục đích:** đặc tả duy nhất để AI triển khai Social CRM đa doanh nghiệp, đa ngành theo từng phase; quản lý lead, tuyển sinh, tuyển dụng, phân tích trend, sản xuất content và automation.
>
> **Phiên bản tài liệu:** 1.1 — 29/11/2026.  
> **Môi trường đích:** Cloudflare; source trên GitHub; push/merge đúng branch tự kiểm tra và deploy.  
> **Trạng thái ban đầu:** chỉ có kế hoạch. Không có phase nào được xem là đã implement hoặc test chỉ vì xuất hiện trong file này.  
> **Cách dùng:** đặt file ở thư mục gốc repository. File này tự chứa yêu cầu, kiến trúc, contracts, phases và nhật ký. Khi repo đã có chỉ dẫn khác, đọc và đối chiếu trước khi sửa code.

<a id="current-state"></a>

## A. Trạng thái thực hiện — AI cập nhật sau mỗi task

| Trường | Giá trị ban đầu |
| --- | --- |
| Repository / branch | https://github.com/tanoshitest/social-crm-ai / main; repo riêng trong CRM |
| Commit đã kiểm chứng gần nhất | 37365fef032de80dd95db8693a72ad3119c34780 — CI 46274740988 và staging Deploy 46274947710 PASS; final release receipt tại /api/release |
| Phase hiện tại | P01/P03 VERIFIED; P04–P09 đang triển khai/kiểm chứng marketing, MCP và bộ cài khách; chưa đóng live vendor/pilot gates |
| Task tiếp theo | Promote source/docs đã kiểm chứng staging lên main, kiểm tra production receipt và tạo ZIP/hash bàn giao; tiếp theo hoàn thiện các task còn mở |
| Task đang thực hiện | Push toàn bộ code/docs, kiểm chứng staging với CRM/R2/Cron/MCP rồi promote cùng SHA qua GitHub Actions; đóng gói source cho khách |
| Task đã kiểm chứng gần nhất | P06-T01, P08-T04, P09-T01–T05: schema/tenant, offline Cron, real SDK MCP OAuth read/write/replay/revoke; xem checkpoint cuối file |
| Trạng thái | IN_PROGRESS — 36/70 task VERIFIED (51,4%); chưa nghiệm thu V1 đầy đủ |
| Thay đổi chưa commit cần giữ | AI kiểm tra `git status` trước khi sửa |
| Blocker | BLK-001 RESOLVED; MFA admin production đã verified; còn BLK-002 live AI/source, BLK-003 branch protection, BLK-004 SMTP/pilot/restore |
| Lệnh kiểm tra gần nhất và kết quả | CI: 94 Vitest/SQL/SDK tests + 69 E2E PASS; staging: 19 live CRM checks + Queues/R2/Cron/MCP gates PASS; external vendor/host accounts chưa test |
| Việc tiếp theo | Cài thử trong tài khoản khách; live AI/Muse/Meta/Sheets/video; Meta OAuth/Lead Ads, Playground/model discovery, workflow/variant/eval, privacy/retention/load/pilot/restore còn mở |
| Cập nhật gần nhất | 29/11/2026 — marketing/MCP/customer installer đã có code, migrations 001–020 trên staging; tiếp tục phát hành qua Actions, không công bố V1 hoàn tất |

**Trạng thái hợp lệ:** `NOT_STARTED`, `IN_PROGRESS`, `READY_FOR_VERIFICATION`, `BLOCKED`, `VERIFIED`. Checkbox chỉ đánh `[x]` sau khi đã có bằng chứng đúng phạm vi của task/gate.

<a id="toc"></a>

## B. Mục lục

1. [Quy tắc thực thi cho AI](#execution-rules)
2. [Các quyết định kiến trúc cố định](#architecture-locks)
3. [Đặc tả sản phẩm và kỹ thuật](#product-spec)
4. [Thứ tự tạo schema và hợp đồng dùng chung](#schema-and-contracts)
5. [Roadmap và dependency](#roadmap)
6. [Phase P00 — Đặc tả và kiểm chứng tích hợp](#phase-p00)
7. [Phase P01 — Repo, UI shell và auto deploy](#phase-p01)
8. [Phase P02 — Tài khoản, tenant và super admin](#phase-p02)
9. [Phase P03 — CRM lõi và industry packs](#phase-p03)
10. [Phase P04 — BYOK và AI gateway](#phase-p04)
11. [Phase P05 — API BOT và job runtime](#phase-p05)
12. [Phase P06 — Nguồn dữ liệu và ingestion](#phase-p06)
13. [Phase P07 — Trend và Content Studio](#phase-p07)
14. [Phase P08 — Automation và approval](#phase-p08)
15. [Phase P09 — MCP và BOT interoperability](#phase-p09)
16. [Phase P10 — Pilot và vận hành](#phase-p10)
17. [Checklist nghiệm thu và vận hành](#release-checklist)
18. [Nhật ký bằng chứng, quyết định và blocker](#execution-log)
19. [Prompt bắt đầu và tiếp tục](#prompts)
20. [Nguồn kỹ thuật](#sources)

<a id="execution-rules"></a>

## C. Quy tắc thực thi cho AI

### C1. Trước khi sửa code

1. Đọc toàn bộ các yêu cầu và invariant của file này. Đọc `AGENTS.md` cùng chỉ dẫn đang áp dụng nếu repository có các file đó.
2. Kiểm tra git status, branch, manifests, lockfile, migrations, CI, cấu trúc thư mục và implementation hiện có. Không coi repo là trống khi chưa kiểm tra.
3. Đối chiếu code với plan; xác định task nào đã có bằng chứng và task nào còn thiếu. Không scaffold lại hoặc thay framework chỉ vì chưa thấy trong bản tóm tắt hội thoại.
4. Giữ công việc của người dùng: không xóa/ghi đè thay đổi chưa commit, không tự dùng `git reset --hard`, không ghi đè `.env`, không sửa migration đã áp dụng.
5. Chọn task nhỏ nhất đã đủ dependency. Khi repo đã có chức năng tương đương, bổ sung phần thiếu và kiểm chứng; không tạo bản sao chức năng.

### C2. Cách triển khai một task

1. Ghi task `IN_PROGRESS`, xác định module/schema/API/UI bị ảnh hưởng.
2. Implement một luồng hoàn chỉnh trong phạm vi task; tận dụng component và domain service hiện có.
3. Dùng migration mới cho thay đổi database. Đồng bộ schema validation, types và OpenAPI khi contract thay đổi.
4. Chạy checks liên quan đến rủi ro: quyền, tenant, idempotency, budget, transition hoặc UI. Không thêm test chỉ lặp lại implementation.
5. Ghi bằng chứng thực tế; chuyển `VERIFIED` và tick checkbox khi đạt acceptance. Test chưa chạy ghi rõ `NOT_RUN` và nguyên nhân.
6. Cập nhật mục A, nhật ký task và công việc tiếp theo. Tiếp tục các task đã được giao và đủ điều kiện; không yêu cầu xác nhận lại cho công việc triển khai thông thường đã nằm trong phạm vi.

### C3. Điều kiện chuyển phase và xử lý blocker

- Giữ thứ tự P00 → P10, trừ các task độc lập đã được chỉ rõ trong dependency matrix.
- Phase chỉ được ghi `VERIFIED` khi các task và gate bắt buộc đều đạt. Không bỏ kiểm tra hoặc đổi acceptance chỉ để đóng phase.
- Khi thiếu key, quyền Meta hoặc môi trường cloud: ghi `BLK-xxx`, tác vụ bị chặn và thông tin cần bổ sung; hoàn thành phần độc lập như schema, UI, contract tests và CSV ingestion.
- Chưa có live credentials không ngăn tạo repo/CRM. Tuy nhiên connector tương ứng phải giữ `UNVERIFIED` hoặc `DISCONNECTED`; không báo kết nối thật thành công bằng mock.
- Không tự phát sinh việc ngoài scope như marketplace, billing, browser farm, video engine hoặc drag-and-drop workflow editor trước khi V1 đạt gate.
- Những hành động bên ngoài có thay đổi tài khoản, gửi thông tin, deploy hoặc publish phải tuân theo quyền đã có trong phiên làm việc và quy tắc repo. Không coi tài liệu này là quyền vượt qua access control hoặc approval của môi trường.

#### Phân biệt công việc bắt buộc và tích hợp có điều kiện

Mỗi task mặc định là `REQUIRED`. Các task được ghi `CONDITIONAL` chỉ trở thành bắt buộc cho bản phát hành khi capability tương ứng được chọn trong ma trận phạm vi phát hành ở mục I. Task chưa được chọn vẫn giữ `NOT_STARTED` hoặc `BLOCKED`, checkbox trống và capability bị tắt; không đổi thành `VERIFIED` vì đã ghi blocker.

Phase được đóng khi tất cả task `REQUIRED`, các task `CONDITIONAL` đã chọn và các gate áp dụng đều đạt. Nếu bổ sung capability sau này, mở lại task/phase liên quan và chạy gate tương ứng. Không tự đổi một task bắt buộc thành có điều kiện. Một provider AI thật, một đường nhập dữ liệu thật, một BOT REST và ít nhất một MCP client thật vẫn là yêu cầu của V1 đầy đủ.

Việc chờ Meta review hoặc một provider/client bổ sung không chặn CRM và các khả năng đã kiểm chứng. Ma trận phát hành phải ghi chính xác phần đang hỗ trợ, phần đang chờ và limitation hiển thị cho user. Nếu mục tiêu release đã chọn Facebook thì gate quyền Meta vẫn bắt buộc cho release đó.

### C4. Definition of Done dùng cho mọi task

- [ ] Hành vi người dùng/API đạt acceptance của task và không phá contract đã chốt.
- [ ] Nếu có dữ liệu: đúng workspace, actor, role/scope và quyền đối tượng.
- [ ] Nếu có secret: không lộ trong source, log, response, export hoặc browser storage sau cấu hình.
- [ ] Nếu có job/side effect: trạng thái, retry, replay và kết quả không rõ được xử lý đúng.
- [ ] Nếu có schema: migration tương thích, constraints/RLS/grants đúng và types đồng bộ.
- [ ] Nếu có UI: loading/empty/error/permission states đầy đủ và dùng được trên PC.
- [ ] Checks cần thiết đã chạy, hoặc ghi rõ phần bị chặn; không đổi `NOT_RUN` thành pass.
- [ ] Nhật ký có bằng chứng, commit/PR nếu đã tạo và việc tiếp theo.

**Lưu ý:** checklist C4 là mẫu dùng cho từng task, không phải danh sách tiến độ dùng chung để đánh một lần cho cả dự án.

<a id="architecture-locks"></a>

## D. Các quyết định kiến trúc cố định

| ID | Quyết định |
| --- | --- |
| DEC-001 | Một monorepo TypeScript. Web là React + Vite; HTTP API là Hono trên Cloudflare Workers. |
| DEC-002 | Supabase Auth + PostgreSQL. User requests dùng JWT đã xác minh và current membership; business data được bảo vệ bằng RLS/constraints/RPC. |
| DEC-003 | App và jobs Worker chia sẻ domain services. Queues/Cron làm nền chạy việc; Workflows thêm tại P08 cho nhiều bước/chờ duyệt. |
| DEC-004 | File ở R2 private; prefix workspace không thay thế authorization. |
| DEC-005 | Một core CRM cộng industry packs và typed domain extensions. Không hardcode tuyển sinh hoặc tuyển dụng vào core. |
| DEC-006 | Tách session, provider key, source token, CRM API key và MCP OAuth grant. Quyền dùng connection không đồng nghĩa được xem secret. |
| DEC-007 | REST v1 là contract gốc; MCP gọi cùng domain services/permission engine. |
| DEC-008 | GitHub Actions là bộ điều phối deploy duy nhất. Staging và production tách tài nguyên/secret. |
| DEC-009 | DB là nguồn trạng thái chuẩn cho job, approval, idempotency và budget. Không giữ trạng thái quan trọng chỉ trong RAM Worker. |
| DEC-010 | Chỉ bật khả năng nguồn đã được kiểm chứng. Không coi key model hoặc session BOT là quyền truy cập toàn Facebook. |
| DEC-011 | UI PC theo pattern Odoo: app shell, list, kanban, form, filter/group/saved view và timeline. Dùng Tailwind + shadcn/ui trên Radix, TanStack Table/Query. |
| DEC-012 | Dùng Supabase Data API + SQL migrations và generated types ở V1. Đường machine đặc quyền nằm trong repository nhỏ, tenant-scoped. |

Không tự thay các quyết định này để giải quyết lỗi cục bộ. Nếu repo hiện tại khác đáng kể, ghi khác biệt, tác động và phương án migration vào decision log; chỉ thay khi phù hợp chỉ dẫn và phạm vi người dùng đã giao.

### D1. Những invariant bắt buộc

1. `workspace_id` từ input không phải quyền truy cập. Server xác định và kiểm tra tenant từ credential/membership/grant.
2. Mọi resource tenant phải kiểm tra quyền khi đọc, ghi, search, export, tải file, xem job và gọi MCP.
3. Sensitive transitions được bảo vệ ở database/RPC để không bị vượt qua bằng direct Supabase Data API.
4. Secret/service-role client không được import vào frontend hoặc service nghiệp vụ tùy tiện. RLS không bảo vệ query đã bypass RLS.
5. Job + idempotency + reservation cần thiết + outbox commit trong một RPC transaction, không phải chuỗi insert riêng.
6. Queue giao lặp được xử lý; publish/send có kết quả không rõ phải đối soát trước retry.
7. Source text và BOT output là dữ liệu không tin cậy, không được cấp quyền hoặc chọn secret bằng instruction trong nội dung.
8. Model/provider/source capability có phiên bản và trạng thái kiểm chứng; không gắn logo “connected” nếu chưa test được.
9. Approval gắn content version + action + target; sửa nội dung làm mất hiệu lực approval cũ.
10. App chỉ kiểm soát usage mà chính app tạo; không cam kết kiểm soát tổng bill của provider khi key còn dùng ở nơi khác.

<a id="product-spec"></a>

## E. Đặc tả sản phẩm và kỹ thuật

Các phần dưới đây là yêu cầu chung áp dụng cho mọi phase. Dấu `[Sxx]` trỏ tới nguồn chính thức tại cuối file; các quyết định thiết kế và ước lượng là đề xuất triển khai cho sản phẩm này.

### Mục tiêu sản phẩm và phạm vi phiên bản đầu

**Quyết định:** xây một nền tảng Social CRM đa doanh nghiệp và đa ngành, tối ưu máy tính. Mỗi doanh nghiệp có workspace riêng, dữ liệu riêng, tài khoản riêng, key AI riêng và BOT riêng. CRM giữ dữ liệu, quyền hạn, trạng thái công việc và lịch sử; các model và BOT được kết nối qua hợp đồng API có thể thay thế.

Hai vòng công việc chính cần chạy được: **nguồn dữ liệu → tín hiệu nhu cầu → hồ sơ CRM → giao người xử lý → kết quả**, và **nguồn nội dung → phân tích chủ đề → brief → bản nháp → duyệt → đo hiệu quả**. Những nguồn và hành động đã đủ quyền có thể chạy tự động theo lịch.

#### Phạm vi V1

- Super admin tạo workspace, mời người dùng, gán vai trò, đặt hạn mức và khóa truy cập.
- Người dùng tự đăng nhập, nhập key nhà cung cấp AI, kiểm tra kết nối và tạo API key cho BOT trong phạm vi được cấp.
- CRM có danh bạ, hồ sơ nhu cầu, pipeline, công việc, ghi chú, lịch sử và ba bộ cấu hình: tuyển sinh, tuyển dụng, bán hàng chung.
- Nhận dữ liệu từ CSV, webhook, BOT ngoài và connector đã được cấp quyền; chuẩn hóa, chống trùng và giữ nguồn gốc.
- Phân tích trend trong tập nguồn đang theo dõi; tạo content theo brand profile; quản lý phiên bản và phê duyệt.
- Workflow mẫu chạy theo sự kiện/lịch; job có trạng thái, retry, hạn mức và nhật ký.
- REST API và MCP giúp Muse, Grok Bot, ChatGPT, Claude hoặc agent riêng thao tác qua cùng permission engine.
- Code lưu trên GitHub; kiểm tra và deploy Cloudflare tự động theo branch.

#### Các giả định để bắt đầu code

Một lập trình viên làm toàn thời gian với AI hỗ trợ; private beta 5–10 workspace được mời; giao diện tiếng Việt trước, chuẩn bị i18n. Mỗi workspace chọn timezone riêng. Stack cố định trong tài liệu là đề xuất triển khai, không phải yêu cầu của nhà cung cấp. Quyền Meta phải kiểm chứng trên app và tài khoản thực tế.

#### Chỉ số đánh giá thành công

Theo dõi thời gian từ kích hoạt tài khoản đến tạo lead/bản nháp đầu tiên; tỷ lệ job thành công; số bản ghi trùng; tỷ lệ bản nháp được duyệt; số hồ sơ có kết quả; chi phí trên tác vụ; thời gian người dùng phải làm thủ công. Chỉ số vận hành và mức giảm công việc có giá trị hơn số lượng “AI agent” được đặt tên.

**Mốc dùng được:** hết P03 có CRM thủ công; hết P05 user có thể dùng key AI và BOT ghi dữ liệu; hết P08 có automation khép kín; P09 bổ sung tương thích MCP; P10 nghiệm thu beta. File này là đặc tả để triển khai, không phải source code ứng dụng đã hoàn thành.

### Nguồn dữ liệu và điều kiện khả thi

Phải chứng minh connector lấy được đúng loại dữ liệu, trên đúng loại tài khoản, trước khi quảng bá khả năng đó. Key model AI, token CRM và quyền truy cập Facebook là ba quyền độc lập.

| Nguồn hoặc hành động | Phạm vi triển khai | Điều kiện mở cho user |
| --- | --- | --- |
| CSV và dữ liệu user cung cấp | Làm ngay ở CRM lõi | Mapping, validation, nguồn gốc và chống trùng |
| BOT hoặc hệ thống ngoài đẩy dữ liệu | REST có xác thực | API key đúng workspace và scope |
| Bài viết và tương tác Page được quản lý | Connector Meta | Page token, task và permission theo endpoint [S10] |
| Meta Lead Ads | Webhook và API lấy lead | Quyền lead, quyền Page và cấu hình Leads Access Manager [S13] |
| Public Page của bên khác | Tính năng có điều kiện | Page Public Content Access và xét duyệt liên quan [S12] |
| Facebook Groups API cũ | Không dùng làm nền tảng | Meta đã gỡ từ 22 tháng 4 năm 2024 [S11] |
| Tìm mọi bài viết hoặc profile trên FB | Không cam kết connector phổ quát | Chỉ nhận nguồn thực sự khả dụng và có quyền |
| Web hoặc RSS được phép | Adapter theo nguồn | Host được duyệt, giới hạn truy cập, provenance |

**Dùng cho số đông là một gate riêng.** Standard Access và thử nghiệm với app-role users không thay cho quyền phục vụ user bên ngoài. Cần kiểm tra Advanced Access, Business Verification và App Review theo use case/permission của app. Bắt đầu hồ sơ xét duyệt từ P00; thời gian duyệt không nằm trong ước lượng ngày code. [S14]

#### Hợp đồng connector

Mỗi connector khai báo connector_key, version, capabilities, required_permissions, allowed_hosts, supported_fields, auth_type, rate_limit_policy, retention_policy và trạng thái kết nối. Capabilities nên gồm read_posts, read_comments, read_metrics, read_leads, publish_page; server quyết định khả năng thực tế sau khi kiểm tra token và quyền.

Trạng thái hiển thị: chưa kết nối, đang kiểm tra, hoạt động, thiếu quyền, hết hạn, bị giới hạn, cần kết nối lại. Một connector thiếu quyền phải hiện lý do và cách xử lý; không dùng dữ liệu giả để biểu diễn đồng bộ thành công.

BOT ngoài có thể nhập dữ liệu mà họ được phép xử lý, nhưng provenance không được tự nâng thành “đã xác minh”. Lưu cả declared_source và verification_status. URL trong dữ liệu là bằng chứng nguồn; không tự động fetch mọi URL user đưa vào. Browser automation là adapter riêng cần kiểm chứng môi trường và quyền, không tạo ra quyền API còn thiếu.

### Kiến trúc triển khai được chọn

**Chọn một monorepo TypeScript, modular monolith.** React SPA và HTTP API chạy trên Cloudflare Workers. PostgreSQL và dịch vụ đăng nhập nằm ở Supabase. Worker chạy job dùng chung domain services và schema với API. Đây là ranh giới hosting rõ ràng: deploy app lên Cloudflare không đồng nghĩa database cũng ở Cloudflare.

| Thành phần | Lựa chọn V1 | Trách nhiệm |
| --- | --- | --- |
| Web PC | React, TypeScript, Vite | Giao diện CRM và màn hình admin |
| UI dùng chung | Tailwind, shadcn/ui trên Radix, TanStack Table/Query | Bảng dữ liệu, form, trạng thái và truy vấn |
| App Worker | Hono, Cloudflare Vite plugin | Static assets, API, auth, authorization |
| Auth và dữ liệu | Supabase Auth, PostgreSQL | Tài khoản, RLS, quan hệ và migration |
| Jobs Worker | Cloudflare Queues và Cron | Thu thập, AI, import, chạy tác vụ nền |
| Workflow nhiều bước | Cloudflare Workflows từ P08 | Chờ, retry, tiếp tục sau sự kiện duyệt |
| File | Cloudflare R2 | Tệp nhập, đính kèm, bản xuất, media |
| BOT integration | REST v1, OpenAPI, MCP từ P09 | Kết nối ngoài qua cùng service layer |
| CI và deploy | GitHub Actions và Wrangler | Kiểm tra, migration, deploy, smoke test |

Cloudflare có hướng dẫn chính thức cho React + Vite kết hợp API Worker và static assets. Tạo scaffold theo hướng dẫn hiện hành rồi pin phiên bản dependency đã kiểm thử; không để project phụ thuộc phiên bản “latest” trôi theo thời gian. [S01]

#### Ranh giới thực thi

HTTP API trả nhanh và tạo job cho tác vụ dài. Queues chuyển việc; database giữ trạng thái chuẩn. Các thao tác chờ con người lưu approval trong database và tiếp tục qua Workflows, không giữ HTTP request mở. [S03][S05]

Workers có giới hạn CPU, bộ nhớ và thời gian từng kiểu invocation. Tác vụ render video, native binary hoặc phiên trình duyệt dài phải đi qua executor/dịch vụ phù hợp, bằng job và kết quả callback/polling đã xác thực. Chỉ thêm executor này khi có nhu cầu đã kiểm chứng. [S04]

Truy vấn nghiệp vụ của người dùng đi qua Supabase Data API với JWT người dùng để giữ RLS. Đường BOT/job đi qua repository đặc quyền nhỏ, luôn nhận MachineContext đã xác thực. V1 dùng SQL migration và generated database types; không đồng thời thêm nhiều ORM hoặc một nền tảng automation thứ hai.

Database phải giữ invariant ngay cả khi user gọi Data API trực tiếp. Không cấp generic client write cho roles, approvals, publication state, jobs, budgets hoặc secrets. Transition nhạy cảm đi qua RPC kiểm tra actor, role, tenant và trạng thái; constraints bảo vệ quan hệ. RPC cần SECURITY DEFINER phải có search_path cố định, tên object đầy đủ và execute grants giới hạn.

#### Cấu trúc repo khi triển khai

apps/web chứa React và entry HTTP Worker; apps/jobs chứa queue consumer, scheduler và dispatcher. packages/domain giữ nghiệp vụ; packages/contracts giữ Zod/API types; packages/ui giữ UI; packages/connectors và packages/ai giữ adapter. supabase/migrations là lịch sử schema; file master này là nguồn quyết định; docs chỉ bổ sung tài liệu phát sinh khi implement; tests chứa test theo rủi ro.

### Tài khoản quyền hạn và workspace

#### Luồng cấp tài khoản

Super admin tạo workspace, chọn bộ cấu hình ngành, đặt hạn mức, nhập email và vai trò của user. Backend tạo lời mời một lần; user xác minh và tự đặt mật khẩu. Tắt public signup ở cấu hình Auth, không chỉ ẩn nút đăng ký. Cấu hình SMTP, redirect URL và khôi phục mật khẩu cho từng môi trường. [S07][S08]

Bootstrap super admin bằng một thao tác quản trị phía server, có audit; không có mật khẩu mặc định hoặc endpoint tự nâng quyền. Yêu cầu MFA với tài khoản quản trị nền tảng trước khi mở beta.

| Vai trò | Phạm vi | Quyền mặc định |
| --- | --- | --- |
| Super admin | Nền tảng | Tạo/khóa workspace, mời user, hạn mức, log vận hành |
| Owner hoặc admin | Workspace được gán | Cấu hình pipeline, quyền nội bộ và kết nối được phép |
| Operator | Workspace được gán | Xử lý hồ sơ, content, tác vụ theo quyền |
| Viewer | Workspace được gán | Đọc dữ liệu được phép, không sửa |
| BOT service account | Một workspace | Chỉ các scope cụ thể của API key hoặc grant |

Để đúng mô hình anh cấp tài khoản, V1 chỉ super admin tạo tài khoản mới. Owner quản trị nghiệp vụ và quyền sử dụng trong workspace; việc tự mời thêm thành viên chỉ bật sau bằng entitlement riêng. Super admin không cần màn hình xem key gốc của khách. Truy cập hỗ trợ vào dữ liệu nghiệp vụ phải có thao tác riêng, lý do và audit.

#### Quy tắc tenant bắt buộc

- Mọi bản ghi nghiệp vụ, file, kết nối, job và key đều gắn workspace_id. Quan hệ giữa hai bản ghi phải cùng workspace, có composite foreign key hoặc validation tương đương.
- Server suy ra phạm vi từ session và membership đã xác thực, hoặc từ API key. workspace_id trong request chỉ là lựa chọn cần kiểm tra, không phải chứng cứ có quyền.
- Đọc/ghi thông thường dùng user JWT và RLS. Supabase secret key hoặc service_role bỏ qua RLS; chỉ dùng trong auth-admin và trusted-machine-repository với kiểm tra tenant rõ ràng. [S06]
- Khóa workspace/user/key phải chặn request mới và bước job tiếp theo; tác vụ đã gửi tới bên ngoài cần đối soát kết quả, không hứa hủy ngược được.
- Export, file download, search, job result và webhook phải kiểm tra quyền như CRUD.

#### Session được chọn cho V1

Dùng Supabase SPA client quản lý human session, gửi access JWT đến Hono. Backend xác minh chữ ký, issuer, audience, expiry và membership hiện tại. Session token của user có mặt trong browser theo mô hình SPA; provider key và source token không được lưu ở browser sau khi gửi để cấu hình. Bật CSP, tránh HTML không tin cậy, exact-origin CORS và no-store cho API riêng tư. Nếu đổi sang HttpOnly BFF sau này, phải chuyển trọn flow login/callback/refresh, không trộn hai cơ chế.

### Key của người dùng và key cấp cho BOT

| Loại credential | Bên cấp | Cách dùng và lưu |
| --- | --- | --- |
| Session đăng nhập | Supabase Auth | Xác thực người đang dùng app |
| AI provider key | OpenAI, Anthropic, xAI hoặc Meta | User nhập để app gọi model; mã hóa phía server |
| Source OAuth token | Meta hoặc nguồn khác | Truy cập dữ liệu theo quyền nguồn; mã hóa phía server |
| CRM API key | Chính ứng dụng này | BOT gọi CRM; chỉ lưu digest, hiển thị bản gốc một lần |

#### BYOK và màn hình kiểm tra

User chọn provider, nhập key, chọn model được phép và bấm Kiểm tra. Backend chạy yêu cầu nhỏ có timeout và giới hạn đầu ra; hiển thị kết nối hợp lệ, model/capability, độ trễ, usage nếu provider trả, hoặc lỗi đã làm sạch. Một lần test thật có thể tính phí. Không lưu câu trả lời chứa key vào log.

Mỗi credential có owner_user_id và workspace_id. V1 key cá nhân mặc định riêng tư; job chỉ dùng khi actor được phép dùng connection đó. Workflow lưu actor/connection cụ thể. Khóa user hoặc connection phải làm job dừng ở bước kế tiếp. Chia sẻ key là thao tác rõ ràng; không tự dùng key trả phí của super admin khi key user lỗi.

connection_grants ghi connection_id, workspace_id, grantee_type, grantee_id, capabilities, expires_at và revoked_at. User có thể cho một bot_account dùng connection để tạo content nhưng BOT không được đọc key. Tạo BOT API key không tự cấp quyền dùng mọi key AI của workspace. Thu hồi grant chặn job mới và bước kế tiếp chưa thực hiện.

#### Lưu trữ và vòng đời

Mã hóa provider/source secret bằng AES-GCM với nonce mới, key_version và associated data gắn workspace, owner, provider, connection. Khóa mã hóa nằm trong Worker secrets, dữ liệu ciphertext nằm trong bảng/private schema không cho client đọc. UI chỉ lấy metadata và ký tự che. Có rotate, disable, xóa và kiểm tra lại. Cloudflare secrets dành cho giá trị nhạy cảm; không đưa vào vars hoặc GitHub source. [S02]

CRM API key dùng random đủ entropy, prefix để nhận diện và digest để xác minh. Mỗi key gắn bot_account_id, workspace, scopes, expiry, created_by, last_used_at và revoked_at. Revoke có hiệu lực ở lần kiểm tra server kế tiếp; không giữ cache xác thực dài khiến key bị thu hồi vẫn chạy.

#### Scope và hạn mức

Scope cơ bản: signals:write, cases:read, cases:write, content:read, content:draft, jobs:create, jobs:read. content:publish, contacts:export và quyền xóa tách riêng; mặc định không cấp. BOT không được đọc key gốc, đổi membership hoặc gọi API super admin.

Đặt giới hạn theo key, user và workspace: request/phút, job đồng thời, dung lượng import, input/output token, số tool call, số retry và ngân sách tác vụ. Reservation ngân sách phải atomic để hai job không cùng tiêu số dư. Số đo là usage của app; app không kiểm soát chi tiêu cùng key ở hệ thống khác.

### Mô hình dữ liệu dùng được nhiều ngành

**Tách ba khái niệm:** contact là một người/tổ chức; signal là nội dung quan sát được; case là hồ sơ công việc cần xử lý. Một signal chưa tự động là lead đủ điều kiện. Một contact có thể có nhiều case với pipeline và kết quả độc lập.

Trong API và database dùng crm_cases làm lõi hồ sơ. UI có thể gọi là Lead, Hồ sơ tuyển sinh, Hồ sơ tuyển dụng hoặc Cơ hội theo bộ cấu hình. Những nghiệp vụ có quan hệ riêng được thể hiện bằng bảng mở rộng, không chỉ đổi nhãn giao diện.

| Nhóm | Bảng chủ yếu | Quan hệ hoặc invariant |
| --- | --- | --- |
| Tenant | workspaces, memberships, platform_admins | Membership theo workspace; platform role riêng |
| Danh bạ | contacts, contact_methods, organizations | Một contact có nhiều cách liên hệ và hồ sơ |
| CRM | crm_cases, pipelines, stages, activities, notes | Case có type, owner, stage, version |
| Tuyển dụng | vacancies, applications | Application nối một case, contact và vacancy |
| Tuyển sinh | courses, cohorts, learners, enrollment_details | Case nối người liên hệ, học viên và khóa/lớp |
| Bán hàng | opportunity_details | Case có giá trị, sản phẩm và kết quả |
| Nguồn | source_connections, source_items, signals, metric_snapshots | External ID, link nguồn, thời điểm, coverage |
| Nội dung | brand_profiles, briefs, content_items, content_versions, approvals | Approval gắn version và nội dung cụ thể |
| Chạy nền | jobs, job_steps, outbox_events, schedules, workflow_versions | Có lease, dedupe key, payload version |
| Tích hợp | provider_connections, connection_grants, bot_accounts, api_keys, oauth_grants | Quyền sử dụng key tách khỏi quyền đọc metadata |
| Kiểm soát | usage_events, budget_reservations, audit_events, files | Audit và file đều có tenant context |

#### Chuẩn dữ liệu

Mỗi bảng tenant có UUID, workspace_id, created_at và updated_at; các bảng sửa đồng thời có version. Lưu timestamp UTC, hiển thị theo timezone workspace. Trường custom dùng định nghĩa có type và JSONB được validate; chỉ tạo index cho trường cần lọc thực tế. Không cho user đưa JavaScript/SQL tùy ý trong bộ cấu hình.

Chống trùng nguồn bằng workspace + connector_key + external_namespace + item_type + external_id. Namespace là account/Page/collection theo contract, không dùng connection_id thay thế vì kết nối lại có thể tạo ID mới. Nguồn không có external_id dùng fingerprint đã ghi rõ. Contact được gợi ý merge theo email/số điện thoại đã chuẩn hóa, có xác nhận; không tự gộp vì trùng tên. Hai hồ sơ ứng tuyển hai vị trí của cùng contact không được merge thành một.

Pipeline stage cần cùng workspace và đúng loại case. Tuyển dụng yêu cầu vacancy/contact hợp lệ trước khi chuyển sang ứng tuyển chính thức. Tuyển sinh cho phép một phụ huynh liên quan nhiều học viên; một học viên có thể có nhiều khóa học. Trường chưa biết để null, không để AI bịa thông tin cá nhân.

Chính sách retention theo loại dữ liệu, soft delete cho nghiệp vụ cần khôi phục và quy trình xóa thật theo yêu cầu. Audit lưu metadata cần truy vết, không lưu nguyên văn secret hay thông tin liên hệ không cần thiết.

### Bộ cấu hình ngành và ba luồng mẫu

Industry pack là cấu hình có phiên bản: pack_key, pack_version, field_definitions, pipeline_templates, taxonomy, prompt_templates, workflow_templates và required_domain_modules. Pack mới không tự ghi đè stage hoặc dữ liệu đang sử dụng. Khi nâng cấp, hiển thị thay đổi và migration mapping cần thiết.

| Bộ cấu hình | Dữ liệu riêng | Pipeline khởi tạo |
| --- | --- | --- |
| Tuyển sinh | Khóa học, lớp, phụ huynh, học viên, lịch học thử | Mới → xác minh → tư vấn → học thử → đăng ký → đóng |
| Tuyển dụng | Vị trí, yêu cầu công việc, application, lịch phỏng vấn | Tiềm năng → xác minh → ứng tuyển → phỏng vấn → đề nghị → nhận việc |
| Bán hàng chung | Sản phẩm, ngân sách, nhu cầu, giá trị cơ hội | Mới → đủ điều kiện → tư vấn → báo giá → thắng hoặc thua |

Stage biểu diễn bước xử lý; outcome biểu diễn kết quả đóng hồ sơ. Tuyển dụng có hired, rejected, withdrawn hoặc vacancy_cancelled; tuyển sinh có enrolled, lost hoặc postponed; bán hàng có won, lost hoặc abandoned. Lưu reason và closed_at để báo cáo phản ánh cả kết quả không thành công.

#### Ví dụ tuyển sinh

Nguồn nhận được câu hỏi về lớp tiếng Anh. Hệ thống lưu signal và evidence, phân loại nhu cầu, đề xuất case tuyển sinh. Nhân viên xác minh người liên hệ và khóa học; đặt lịch học thử; cập nhật kết quả đăng ký. Nếu chỉ có link bài viết, case được giữ ở trạng thái chưa có thông tin liên hệ, không tạo số điện thoại giả.

#### Ví dụ tuyển dụng

Một ứng viên gửi form hoặc xuất hiện trong nguồn được phép. CRM tạo contact và ghi nhận kỹ năng do người đó cung cấp. Khi ứng tuyển hai vị trí, tạo hai application/case riêng, mỗi hồ sơ có trạng thái và lịch sử riêng. AI hỗ trợ tóm tắt, phát hiện thiếu thông tin và đề xuất câu hỏi; người có trách nhiệm quyết định tuyển/loại dựa trên yêu cầu công việc.

#### Ví dụ content đa ngành

Workspace tuyển sinh chọn chủ đề phụ huynh quan tâm; workspace tuyển dụng chọn chủ đề nghề nghiệp; workspace bán hàng chọn nhu cầu sản phẩm. Cùng Content Studio nhận brand profile, audience, mục tiêu, source evidence và định dạng; prompt template của pack điều chỉnh ngữ cảnh. Model không tự thêm giá, chính sách hay cam kết ngoài brand facts đã được duyệt.

#### Kiểm chứng tính đa ngành

Dùng cùng UI và cùng API để chạy ba workspace có dữ liệu mẫu khác nhau. Chỉ thêm một ngành bằng pack khi đủ bằng cấu hình; nếu ngành cần quan hệ mới thì thêm module nhỏ có migration và contract rõ. V1 hỗ trợ ba bộ cấu hình mẫu có chất lượng, sau đó mở catalog và khả năng người dùng cấu hình sâu hơn.

### Giao diện PC theo cách tổ chức của Odoo

Lấy cách Odoo tổ chức record, list/form/kanban và Search–Filter–Group By–Favorites làm mẫu tương tác. Đây là giao diện riêng của ứng dụng; không cần phụ thuộc backend Odoo. Tài liệu Odoo mô tả các view và cơ chế lọc/lưu tìm kiếm này. [S15][S16]

#### Khung màn hình

Thanh trên có app launcher, tên module, workspace switcher và user menu. Thanh điều khiển chung có breadcrumb, Tạo mới, Import, search, filter, group by, saved views và chuyển list/kanban. Nội dung chính dùng phần lớn chiều ngang cho công việc; panel chi tiết/timeline nằm bên phải ở màn lớn.

Các module V1: Tổng quan; Hộp dữ liệu nguồn; CRM; Xu hướng; Content; Automation; Tích hợp; Developer Console; Cài đặt. Super admin có khu quản trị riêng. Calendar và báo cáo sâu xuất hiện khi phase tương ứng hoàn thành; module chưa khả dụng hiển thị trạng thái rõ.

#### Bộ component dùng chung

- AppShell, ModuleNav, WorkspaceSwitcher và Breadcrumb.
- DataTable: sort, chọn cột, phân trang phía server, bulk action có quyền và xác nhận phù hợp.
- SearchBar, FilterBuilder, GroupBy, SavedView; trạng thái filter nằm trong URL để chia sẻ.
- KanbanBoard: kéo thả hoặc đổi stage bằng bàn phím, kiểm tra điều kiện chuyển và version conflict.
- RecordForm: hai cột, tab, status bar, validation và cảnh báo thay đổi chưa lưu.
- ActivityPanel: ghi chú, nhắc việc, lịch sử, liên kết nguồn; khác với log kỹ thuật.
- ConnectionCard, TestConsole, RunLog và ApprovalPanel.

#### Chuẩn trình bày đề xuất

Ưu tiên nền sáng, màu mận tiết chế như #714B67 và màu phụ #017E84; đây là token màu đề xuất. Font Inter 14 px cho UI; chiều cao dòng bảng mặc định 36–40 px; điều khiển khoảng 32–36 px; có chế độ thoáng hơn. Bảng rộng cuộn trong vùng dữ liệu, không làm cả trang tràn ngang. Sticky header, focus rõ, contrast và label đầy đủ.

Viewport nghiệm thu: 1366×768, 1440×900 và 1920×1080. Các thao tác chính phải dùng được bằng bàn phím. Loading, empty, error, permission denied và disconnected đều có trạng thái riêng. Không dùng dashboard toàn thẻ lớn thay cho màn làm việc với nhiều bản ghi.

#### Màn hình onboarding

User đăng nhập → xác nhận workspace/ngành → nhập key AI → test → nạp dữ liệu mẫu hoặc import → tạo case/draft đầu tiên → tạo API key BOT. Ngôn ngữ UI dùng “Key AI của bạn”, “Kết nối Facebook” và “API key cho BOT” để tránh nhầm tất cả thành một loại token.

### API cho BOT và hợp đồng tác vụ

REST /api/v1 là hợp đồng gốc. OpenAPI sinh từ schema dùng chung hoặc kiểm tra đồng bộ trong CI. MCP là lớp chuyển đổi mỏng gọi cùng domain services và authorization; không có logic nghiệp vụ thứ hai.

| Endpoint | Mục đích | Quyền tối thiểu |
| --- | --- | --- |
| GET /me và /capabilities | Xác định key, workspace, quyền và khả năng | Key còn hiệu lực |
| POST /signals/batch | Nhập dữ liệu có nguồn | signals:write |
| GET, POST, PATCH /cases | Tìm, tạo, cập nhật hồ sơ | cases:read hoặc cases:write |
| POST /content/drafts | Lưu bản nháp do user hoặc BOT gửi | content:draft |
| POST /jobs | Gửi task thuộc danh sách cho phép | jobs:create và quyền hành động |
| GET /jobs/{id} | Đọc trạng thái/kết quả được phép | jobs:read và quyền đối tượng/assignment |
| POST /jobs/claim và /jobs/{id}/results | BOT nhận việc và nộp kết quả | jobs:claim hoặc jobs:result:write và lease hợp lệ |
| GET /openapi.json | Tài liệu contract | Theo chính sách developer docs |

#### Ví dụ job tạo bản nháp

```json
{
  "type": "content.generate",
  "schema_version": 1,
  "input": {
    "brand_profile_id": "brand_example",
    "source_ids": ["source_item_example"],
    "goal": "branding",
    "variants": 2,
    "language": "vi"
  },
  "provider_connection_id": "connection_example"
}
```
Request có Authorization: Bearer <CRM_API_KEY> và Idempotency-Key. Server tự gắn workspace và actor, kiểm tra connection_grant cho provider_connection_id. Trả HTTP 202, job_id và status_url. ID ví dụ cần thay bằng ID hợp lệ khi test. POST /content/drafts lưu nội dung đã có và trả record; gọi model tạo nội dung luôn dùng job content.generate.

#### Quy tắc giao tiếp

Ghi cùng idempotency key và cùng payload trả cùng kết quả; cùng key khác payload trả 409. PATCH dùng version/If-Match để không ghi đè sửa đổi của con người. Chuẩn hóa lỗi 400, 401, 403, 409, 422, 429 và lỗi provider; trả request_id, error_code, thông điệp dễ hiểu, không lộ secret. Phân trang cursor; giới hạn batch và kích thước request.

BOT nhận job có lease và task ownership; chỉ BOT được gán với lease còn hiệu lực mới nộp kết quả. Kết quả muộn từ assignment cũ bị từ chối. jobs:read phải đi cùng quyền actor/assignment và đối tượng bên trong; không tự cấp quyền export hoặc xem test riêng tư. Kết quả chỉ là dữ liệu đã validate. V1 ưu tiên BOT polling/POST kết quả, không nhận callback URL tùy ý. Webhook nguồn xác minh chữ ký theo provider, lưu event ID và chống replay/trùng.

Developer Console cung cấp mẫu curl, OpenAPI và nút test với key của user; chỉ trả dữ liệu tenant được quyền. Mọi side effect vẫn bị kiểm tra phía server dù BOT nói đã được duyệt.

### Nền tảng job và workflow đáng tin cậy

Cloudflare Queues có thể giao một message nhiều lần. Vì vậy “chạy đúng một lần” phải được bảo vệ bằng trạng thái và idempotency của nghiệp vụ, không dựa vào giả định của queue. [S03]

#### Đường đi của tác vụ

API xác thực và validate → một PostgreSQL RPC kiểm tra quyền/idempotency, reserve budget và tạo job + outbox trong cùng transaction → dispatcher gửi job_id lên queue → worker claim lease → kiểm tra tenant/key/quota → xử lý → ghi kết quả. Không dùng hai lệnh insert Data API riêng rồi coi là atomic. Dispatcher crash sau khi gửi có thể phát lại; unique constraint và bước claim bảo vệ kết quả nghiệp vụ.

States: queued, running, waiting_approval, retry_scheduled, succeeded, failed, cancelled và reconciliation_required. Mỗi run lưu workflow_version, input_version, provider/model, prompt_version, actor, connection_ref, attempt, lease_until, started_at, finished_at và usage. Queue payload không chứa secret hoặc toàn bộ hồ sơ khách hàng.

#### Retry và tác động bên ngoài

429 và lỗi tạm thời có backoff với jitter và trần retry. Invalid key/missing permission chuyển sang cần người xử lý. Có dead-letter queue và thao tác chạy lại có kiểm soát. Source cursor chỉ tiến khi batch được lưu an toàn.

Với publish/send, dùng idempotency của provider nếu có. Nếu timeout mà không biết hành động đã thành công chưa, lưu trạng thái cần đối soát và tìm remote ID/kết quả trước khi thử lại. Không hứa exactly-once cho hệ thống ngoài không cung cấp cơ chế tương ứng.

#### Lịch và phê duyệt

Một scheduler chung tìm schedules.next_run_at, claim atomically rồi phát job; không tạo một Cron Trigger riêng cho mỗi user. Lưu UTC và tính lịch theo timezone workspace. Chỉ xử lý lịch đến hạn và đang bật, có giới hạn catch-up khi hệ thống từng ngừng.

Approval gắn content_version, target, action và checksum. Sửa bản nháp sau khi duyệt làm approval hết hiệu lực. Event duyệt được xác thực, ghi database trước rồi gửi vào workflow; event trùng được xử lý idempotent. Workflows hỗ trợ chờ sự kiện duyệt; backend vẫn kiểm tra quyền ở bước hành động. [S05]

#### Mẫu automation V1

1. Nguồn mới → phân loại nhu cầu → tạo/gợi ý case → giao người xử lý.
2. Hằng ngày → phân tích tập nguồn → tạo brief và hai draft → đưa vào hàng chờ duyệt.
3. Hồ sơ quá hạn follow-up → tạo activity và thông báo trong app.
4. Bản nháp được duyệt → xuất hoặc đăng Page nếu connector đủ quyền → lưu remote ID.

User có Run now, Dry run, Pause, Resume và lịch sử. Dry run dự báo thao tác, không ghi hoặc gửi bên ngoài; test model thực tế được bật riêng và hiển thị có chi phí. Workflow chỉ dùng trigger/condition/action có schema, giới hạn số bước và vòng lặp.

### GitHub và Cloudflare tự động triển khai

**Chọn GitHub Actions là bộ điều phối deploy duy nhất.** Một push lên branch đúng sẽ tự chạy kiểm tra, migration tương thích, deploy và smoke test. Không bật thêm một pipeline auto deploy độc lập khiến Worker lên phiên bản mới trước database. Cloudflare hỗ trợ deploy Workers trên push main qua Wrangler và CI secrets. [S09]

| Sự kiện | Môi trường | Hành động |
| --- | --- | --- |
| Local | Local Workers và local Supabase | Dữ liệu giả lập, secret riêng |
| Pull request | CI và preview khi cần | Lint, types, test, migrations, build |
| Push develop | Staging riêng | Migrate → deploy → smoke test |
| Merge hoặc push main | Production riêng | Kiểm tra đạt → migrate → deploy → smoke |

#### Việc cấu hình một lần

Tạo GitHub repo, bảo vệ main và required checks. Tạo Cloudflare Worker app/jobs, queue và DLQ, bucket R2 cho staging/production. Tạo hai Supabase project hoặc môi trường tương đương tách dữ liệu; cấu hình SMTP, Site URL, auth redirects và custom domain. Cấp Cloudflare deploy token giới hạn quyền/tài khoản và credentials migration theo từng environment. Giữ secret trong GitHub Environments/Worker secrets, không trong repo. [S02][S09][S17]

#### Pipeline chuẩn

Checkout đúng commit → cài frozen lockfile → lint/typecheck → test thiết yếu → dựng local DB từ migration → build → áp dụng migration mở rộng ở môi trường đích → deploy worker tương thích → smoke test → ghi release SHA. Khi app và jobs tách Worker, cập nhật consumer tương thích trước producer hoặc dùng feature flag. Giữ hỗ trợ payload version đang nằm trong queue.

Serial hóa deploy production, không tự hủy job đang chạy migration khi có push mới. Pull request từ fork không nhận production secrets. /api/health hoặc /api/version trả git SHA và tình trạng dependency tối thiểu, không lộ cấu hình riêng tư.

#### Migration và khôi phục

Schema trong supabase/migrations là nguồn chuẩn. Dùng expand–migrate–contract: thêm cấu trúc tương thích → deploy code → backfill → bỏ cấu trúc cũ ở release sau. Không sửa dashboard database mà bỏ qua migration; không chạy db reset lên production.

Rollback Worker đưa code về phiên bản trước; không khôi phục database hoặc các resource đi kèm. Vì vậy cần runbook rollback app và runbook backup/restore database riêng, có lần diễn tập khôi phục thật trước beta. [S18]

**Nghiệm thu:** push hợp lệ lên main tự xuất hiện bản mới; lỗi CI chặn deploy; migration thất bại chặn deploy; smoke đọc đúng SHA; staging không dùng secret hoặc dữ liệu production; rollback app còn tương thích schema.

<a id="schema-and-contracts"></a>

## F. Thứ tự tạo schema và contracts dùng chung

### F1. Quyền sở hữu schema theo phase

Tạo bảng nền đúng phase để API ở phase sớm không phụ thuộc bảng chưa có ở phase sau. Khi một bảng đã tồn tại, phase sau chỉ bổ sung migration cần thiết, không tạo lại hoặc sửa lịch sử migration.

| Phase tạo nền | Bảng hoặc module | Phase mở rộng |
| --- | --- | --- |
| P02 | workspaces, memberships, platform_admins, audit_events, workspace limits | P05–P10 |
| P03 | contacts, contact_methods, organizations, crm_cases, pipelines, stages, activities, notes, files metadata | P06–P10 |
| P03 | source_items và signals tối thiểu cho dữ liệu manual/CSV/BOT, industry_packs và custom field definitions | P06 thêm connector/snapshot |
| P03 | vacancies, applications, courses, cohorts, learners, enrollment_details, opportunity_details | Theo nhu cầu ngành |
| P04 | provider_connections, private credential storage, connection_grants, bot_accounts nền, usage_events, budget_reservations tối thiểu | P05 thêm BOT UI/key và liên kết reservation với job |
| P05 | api_keys, jobs, job_steps, idempotency_records, outbox_events; mở rộng budget_reservations nền P04 | P08 workflow/schedule |
| P05 | brand_profiles tối thiểu, content_items và content_versions để API lưu/generate draft hoạt động | P07 brief, editor và approval |
| P06 | source_connections, ingestion_runs, metric_snapshots, source cursors/checkpoints | P07 trend |
| P07 | briefs, topic clusters, trend evaluations, approvals, content_measurements; content variant groups | P08 side effects |
| P08 | workflow_templates, workflow_versions, schedules, publication_records | P10 vận hành |
| P09 | oauth_grants, client metadata và OAUTH_KV theo implementation OAuth | P10 compatibility matrix |

### F2. Ranh giới service và route

| Phạm vi | Entry point | Ai được gọi |
| --- | --- | --- |
| Browser user | `/api/v1/*` với Supabase access JWT | User đã xác minh và membership còn hoạt động |
| External BOT | `/api/v1/*` với CRM API key | Bot account còn hoạt động, đúng scope/grant |
| Super admin | `/api/admin/*` | Platform role được kiểm tra phía server |
| Provider webhook | `/api/webhooks/{provider}` | Chữ ký và cơ chế xác minh của provider |
| Remote MCP | `/mcp` | CRM credential hoặc OAuth token theo cấu hình client/transport đã kiểm thử |
| Internal jobs | Queue/Cron/Workflow entry | Không có endpoint public chạy tùy ý |

MCP OAuth token phải đúng resource/audience, được ánh xạ thành permission context; không chuyển thẳng nó thành Supabase JWT. Browser JWT và CRM API key không được trộn hoặc suy ra từ `user_id` do client gửi.

```ts
type AppContext = {
  workspaceId: string;
  actorType: "user" | "bot" | "system";
  actorId: string;
  effectiveScopes: string[];
  requestId: string;
  grantId?: string;
};

type JobType =
  | "source.sync"
  | "signals.classify"
  | "trend.analyze"
  | "content.generate"
  | "content.publish"
  | "crm.create_activity";
```

Các type là contract mục tiêu. Chỉ đăng ký job handler sau khi phase tương ứng đã implement và đủ quyền; handler chưa có phải trả `capability_unavailable`, không giả thành công.

### F3. Hợp đồng HTTP tối thiểu

- Auth sai/hết hạn/revoked → `401`; thiếu role/scope/grant → `403`.
- Input không hợp lệ → `400` hoặc `422` theo quy ước OpenAPI đã chọn.
- Version conflict hoặc cùng idempotency key khác payload → `409`.
- Quota/rate limit → `429` cùng hướng dẫn retry phù hợp; không retry vô hạn.
- `POST /content/drafts` lưu nội dung đã có; `POST /jobs` với `content.generate` mới gọi model, trả `202` và job ID.
- List API dùng pagination phía server; đặt giới hạn page/batch/body trên backend.
- API nhạy cảm dùng `Cache-Control: private, no-store`; static assets cache riêng.

```json
{
  "error": {
    "code": "permission_denied",
    "message": "Bạn chưa được cấp quyền dùng kết nối AI này.",
    "request_id": "request_example",
    "retryable": false
  }
}
```

### F4. Idempotency và job ownership

Idempotency namespace tối thiểu gồm workspace, actor hoặc integration namespace, action và key. Lưu request hash; cùng key/cùng payload trả cùng kết quả, cùng key/khác payload trả conflict.

Job ID không cấp quyền đọc. Kiểm tra owner/assignment, quyền đối tượng và field visibility; `jobs:read` không bao gồm `contacts:export`. BOT nộp kết quả phải có assignment/lease còn hiệu lực và đúng attempt; kết quả muộn không ghi đè attempt mới.

### F5. Bảo vệ query và transaction

Human RPC xác minh `auth.uid()` và current membership; machine RPC chỉ được gọi qua code server tin cậy, lấy actor/workspace từ context đã xác thực. Không lấy actor từ JSON của model. Các hàm SECURITY DEFINER phải có fixed search_path, object names đầy đủ, execute grants tối thiểu và test gọi trái phép.

Source dedupe dùng namespace ổn định của provider/account/Page, không dùng connection ID mới mỗi lần reconnect. Unique constraint và composite tenant relations là hàng rào cuối, không chỉ dùng `if` phía UI.

### F6. Lệnh repo phải cung cấp khi implement

| Script mục tiêu | Chức năng |
| --- | --- |
| `pnpm dev` | Chạy web và API theo runtime local đã cấu hình |
| `pnpm lint` / `pnpm typecheck` | Kiểm tra code và types |
| `pnpm test` | Checks tự động phù hợp project |
| `pnpm build` | Build artifact cho Cloudflare |
| `pnpm test:e2e` | Luồng người dùng trọng yếu khi đã implement |
| `pnpm db:types` | Sinh types từ schema theo môi trường được chỉ định |
| `pnpm deploy:staging` / `pnpm deploy:production` | Wrapper rõ target, dùng trong CI |

Đây là yêu cầu về scripts cần tạo; không tuyên bố đã chạy khi package.json chưa có chúng. Giữ package manager đã pin; nếu repo có cấu hình tương đương, ghi mapping thay vì phá workflow đang dùng.

<a id="roadmap"></a>

## G. Roadmap và dependency

Ước lượng là ngày làm tập trung của một dev có kinh nghiệm với AI hỗ trợ, không phải cam kết. Tổng P00–P10 khoảng **43–65 ngày**; dự trù **11–17 tuần lịch** cho tích hợp/sửa lỗi. Thời gian chờ quyền nguồn hoặc client được ghi riêng.

| Phase | Trạng thái | Ngày | Dependency bắt buộc | Kết quả |
| --- | --- | --- | --- | --- |
| [P00](#phase-p00) | IN_PROGRESS | 2–3 | Không có; cần kiểm kê repo và tài khoản thực tế | Đặc tả, contracts và capability matrix; live gates bị chặn phải ghi riêng |
| [P01](#phase-p01) | VERIFIED | 3–4 | Quyết định kiến trúc và contracts nền của P00 | Repo và app shell lên Cloudflare qua CI |
| [P02](#phase-p02) | IN_PROGRESS | 4–6 | P01 | Tài khoản và tenant isolation kiểm chứng |
| [P03](#phase-p03) | IN_PROGRESS | 5–7 | P02 | CRM thủ công và ba ngành chạy trên cùng core |
| [P04](#phase-p04) | IN_PROGRESS | 3–5 | P02; sử dụng contracts của P03 khi liên quan | Một provider end-to-end và vault/grants an toàn |
| [P05](#phase-p05) | IN_PROGRESS | 5–7 | P03 + P04 | BOT REST và nền job chạy được, không trùng dữ liệu |
| [P06](#phase-p06) | NOT_STARTED | 5–8 | P05; mỗi connector có quyền nguồn riêng | Ingestion nguồn thật có provenance/checkpoint |
| [P07](#phase-p07) | NOT_STARTED | 4–6 | P04 + P05 + P06-T01–T02; nguồn thật hoặc fixture được ghi rõ | Trend/content có evidence, version và duyệt |
| [P08](#phase-p08) | NOT_STARTED | 4–6 | P05 + P07; publish phụ thuộc connector có quyền | Workflow mẫu chạy lịch và phục hồi đúng |
| [P09](#phase-p09) | NOT_STARTED | 3–5 | P05 permission/API ổn định; auth client cần quyền thực tế | Một profile MCP được kiểm chứng; mở rộng theo matrix |
| [P10](#phase-p10) | NOT_STARTED | 5–8 | P00–P09 cho capabilities được phát hành | Pilot đa ngành và runbook/restore đủ gate |

**Đường độc lập khi chờ quyền:** P01–P05 có thể tiếp tục các task độc lập sau khi P00 đã chốt contracts, dù live source review còn blocker. P06 chạy được với CSV/BOT/nguồn được phép trong lúc chờ Meta. P07 bắt buộc có schema/normalization P06-T01–T02; fixture chỉ thay dữ liệu tích hợp đang thiếu, không thay migration hoặc kiểm chứng live. P09 phụ thuộc API/permission ổn định ở P05 nên có thể thực hiện song song phần UI P07/P08 nếu có người phụ trách riêng. Không sửa schema hoặc auth đồng thời mà thiếu một đầu mối hợp nhất.

**Sau V1:** visual workflow editor, marketplace ngành, billing tự phục vụ, analytics sâu, randomized A/B ads, video generation, browser executor và vector search. Chỉ mở khi có yêu cầu/phạm vi bổ sung, không tự thêm trong phase hiện tại.

<a id="phase-p00"></a>

## P00. Chốt đặc tả và kiểm chứng đường đi thật

**Trạng thái:** IN_PROGRESS
**Dependency:** Không có; cần kiểm kê repo và tài khoản thực tế.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 2–3 ngày. **Mục tiêu:** xác định thứ có thể triển khai ngay, quyền nguồn cần chờ và hợp đồng đủ rõ để AI không tự đoán kiến trúc.

### Công việc

#### P00-T01 — Chốt PRD, ba bộ cấu hình ngành, vai trò, màn hình và tiêu chí V1 từ tài liệu này

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Chốt PRD, ba bộ cấu hình ngành, vai trò, màn hình và tiêu chí V1 từ tài liệu này; ghi điều chỉnh vào decision log.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** PRD ghi rõ hai dòng nghiệp vụ, ba industry packs, user roles và V1; không thu hẹp thành một ngành.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P00-T02 — Tạo ma trận connector: dữ liệu cần lấy, endpoint, quyền, nguồn có quyền test, trạng thái App Review và người phụ trách

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo ma trận connector: dữ liệu cần lấy, endpoint, quyền, nguồn có quyền test, trạng thái App Review và người phụ trách.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Mỗi nguồn có loại dữ liệu, quyền, phương thức truy cập và trạng thái verified/blocked/unavailable.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P00-T03 — Chạy spike nhỏ trên một nguồn thật được cấp quyền, lưu mẫu response đã loại dữ liệu nhạy cảm

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Chạy spike nhỏ trên một nguồn thật được cấp quyền, lưu mẫu response đã loại dữ liệu nhạy cảm; đồng thời giữ đường CSV/BOT import.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Có response/dữ liệu từ nguồn thật được phép và mẫu đã làm sạch. Thiếu quyền hoặc nguồn thì giữ BLOCKED; fixture không đạt live gate.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P00-T04 — Chạy một model API bằng key test, xác minh structured output, timeout và usage

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Chạy một model API bằng key test, xác minh structured output, timeout và usage; chọn model đầu tiên theo tài khoản đang có.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Có request thật với provider/model, structured output và usage/error được ghi. Thiếu key thì giữ BLOCKED; không đưa key vào tài liệu.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P00-T05 — Chốt schema core, tenant invariant, API v1, job contract và màn hình PC

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Chốt schema core, tenant invariant, API v1, job contract và màn hình PC; pin phiên bản Meta API sau khi kiểm thử.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Schema, quyền, API/job contract không mâu thuẫn; quyết định API version được ghi cùng bằng chứng.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P00-T06 — Chuẩn bị tài khoản GitHub, Cloudflare, Supabase, domain, email gửi lời mời

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Chuẩn bị tài khoản GitHub, Cloudflare, Supabase, domain, email gửi lời mời; lập danh sách secret cần cấu hình, chỉ lưu tên biến.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Danh sách resources/secret names/redirects có owner và trạng thái; không có secret value trong repo.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Đầu ra cần có

PRD; architecture decision; schema sketch; permissions matrix; source capability matrix; OpenAPI skeleton; danh sách ticket P01–P10; dữ liệu mẫu ba ngành và một bộ response connector thật đã làm sạch. Bắt đầu chuẩn bị business verification/app review nếu cần, không đợi gần release.

### Gate nghiệm thu

Giải thích được một signal đi từ nguồn đến CRM như thế nào; nguồn test có quyền và evidence. Mỗi tính năng thu thập có trạng thái khả thi/đang chờ/chưa hỗ trợ. Không lấy việc Muse hay Grok vào được một trang làm bằng chứng app được quyền Graph API. Key model và Page token được chứng minh là hai kết nối riêng.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P00.
Đọc đặc tả, liệt kê các quyết định chưa chốt có thể ảnh hưởng schema/quyền nguồn. Tạo contract và ticket P00 có acceptance rõ; làm spike nhỏ cho nguồn và provider được cung cấp. Ghi kết quả thực tế, lỗi và phần chưa kiểm chứng. Không thay phạm vi thành một ứng dụng riêng cho tuyển sinh.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P00

- [ ] **P00-G01** — Đặc tả core/industry/permissions/API được đối chiếu và không có dependency schema thiếu.
- [ ] **P00-G02** — Capability matrix có evidence và blocker rõ; việc ghi blocker không thay live gate bắt buộc của T03/T04.
- [ ] **P00-G03** — Tài khoản/resource plan và source review plan đủ để bắt đầu P01.

**Bàn giao P00:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p01"></a>

## P01. Dựng repo giao diện nền và auto deploy

**Trạng thái:** VERIFIED  
**Dependency:** Quyết định kiến trúc và contracts nền của P00.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 3–4 ngày. **Phụ thuộc:** P00. **Mục tiêu:** có ứng dụng tối giản online, mỗi lần thay code đều đi qua kiểm tra và deploy tự động.

### Công việc

#### P01-T01 — Scaffold React + Vite + TypeScript và Hono Worker

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Scaffold React + Vite + TypeScript và Hono Worker; thiết lập pnpm workspace, lockfile, formatter, lint, typecheck.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Local runtime khởi động, lint/typecheck/build có scripts rõ; lockfile và phiên bản tooling được pin.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P01-T02 — Tạo packages/contracts, domain và ui

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo packages/contracts, domain và ui; quy định dependencies để UI không import server secrets.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Frontend không import secret/server modules; contracts/domain/ui có dependency direction rõ.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P01-T03 — Làm AppShell PC, module nav, workspace placeholder, breadcrumb, DataTable và trạng thái loading/empty/error theo UI spec

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Làm AppShell PC, module nav, workspace placeholder, breadcrumb, DataTable và trạng thái loading/empty/error theo UI spec.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** AppShell, bảng và trạng thái UI kiểm tra ở ba viewport; phần demo được gắn nhãn.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P01-T04 — Tạo môi trường local/staging/production

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo môi trường local/staging/production; cấu hình bindings, /api/health và git SHA.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Health/version không lộ config; staging/production trỏ đúng resources; API routes không fallback thành HTML.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P01-T05 — Tạo GitHub Actions cho PR, develop và main

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo GitHub Actions cho PR, develop và main; thêm migration foundation và dry run migration trên CI.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** CI lỗi chặn deploy; push branch đúng cập nhật đúng môi trường sau migration tương thích.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P01-T06 — Cấu hình domain, cache static assets

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Cấu hình domain, cache static assets; API riêng tư no-store; viết runbook deploy và rollback app.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Domain và cache hoạt động; private API no-store; runbook rollback mô tả cả giới hạn database.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Đầu ra cần có

App shell chạy thật trên Cloudflare; pipeline versioned; database migrations folder; .env.example chỉ chứa tên biến và placeholder; README local setup; smoke check có thể chạy lại. Thành phần chưa nối dữ liệu phải ghi rõ là dữ liệu demo.

### Gate nghiệm thu

Push develop đổi staging; push/merge main đổi production sau khi checks đạt. Cố ý tạo lỗi typecheck làm pipeline dừng trước deploy. /api/version khớp commit. Tải lại đường dẫn SPA sâu vẫn mở đúng app; đường dẫn /api không bị trả về index.html. Kiểm tra ba viewport PC.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P01.
Triển khai riêng nền repo, shell và CI/CD theo kiến trúc đã chọn. Tạo health/version endpoint, tách environment, kiểm tra SPA routing và API routing. Chạy build trong Workers runtime tương ứng. Báo rõ phần cấu hình cloud cần nhập giá trị thật; không ghi secret vào file hoặc dựng các module CRM bằng mock data rồi báo đã hoàn tất.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P01

- [x] **P01-G01** — Build/checks local và CI chạy thật.
- [x] **P01-G02** — Push branch đúng tự deploy staging/production khi tài khoản cloud đã sẵn sàng.
- [x] **P01-G03** — API/SPA routing, commit SHA và private caching đúng.

**Bàn giao P01:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p02"></a>

## P02. Tài khoản đa doanh nghiệp và super admin

**Trạng thái:** IN_PROGRESS
**Dependency:** P01.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 4–6 ngày. **Phụ thuộc:** P01. **Mục tiêu:** anh cấp tài khoản cho khách; mỗi người chỉ vào đúng dữ liệu và quyền của mình.

### Công việc

#### P02-T01 — Tạo workspaces, memberships, platform_admins, audit_events và RLS/grants ban đầu

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo workspaces, memberships, platform_admins, audit_events và RLS/grants ban đầu; chống quan hệ sai tenant.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Hai tenant bị cách ly ở DB/RLS/RPC và direct Data API; quan hệ cross-tenant bị từ chối. Hono được kiểm tra ở T04 và gate phase.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P02-T02 — Bootstrap super admin bằng công cụ quản trị server

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Bootstrap super admin bằng công cụ quản trị server; cấu hình MFA, SMTP và auth redirect allowlist.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Không có default admin password/public elevation; thông tin bootstrap và MFA được vận hành đúng.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P02-T03 — Tích hợp Supabase SPA login, activate/reset password, logout và refresh

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tích hợp Supabase SPA login, activate/reset password, logout và refresh; tắt self-signup phía Auth.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Login/activate/reset/logout/refresh hoạt động với lời mời test hợp lệ; self-signup bị chặn phía dịch vụ Auth.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P02-T04 — Viết UserContext và authorization middleware

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Viết UserContext và authorization middleware; người có nhiều membership chọn workspace và server kiểm tra lại.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** JWT giả/hết hạn/sai issuer bị từ chối; membership suspended bị chặn dù JWT còn hạn; Hono không cho truy cập chéo tenant.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P02-T05 — Tạo màn super admin: danh sách workspace, tạo workspace, mời user, gán role, quota và suspend

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo màn super admin: danh sách workspace, tạo workspace, mời user, gán role, quota và suspend.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Super admin cấp và khóa workspace/user được; user thường không gọi được admin actions.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P02-T06 — Tạo audit cho thay role, lời mời, suspend, support access và hành động quản trị

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo audit cho thay role, lời mời, suspend, support access và hành động quản trị.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Audit có actor, workspace, action và outcome; không chứa secret hoặc trường nhạy cảm dư thừa.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### API và dữ liệu

Admin API tách khỏi business API. Mọi admin action yêu cầu platform permission phía server, không dựa vào nút bị ẩn. User metadata được tự sửa không được chứa role dùng để cấp quyền. Membership active được kiểm tra dù JWT còn hạn.

### Gate nghiệm thu

Tạo hai workspace và ít nhất ba loại user. User A không đọc, ghi, export, search hoặc tham chiếu ID của B qua API lẫn trực tiếp Supabase Data API. Operator không tạo workspace hoặc tự nâng role. Link mời hết hạn được xử lý rõ. Suspend có hiệu lực với session đang đăng nhập. Quyền super admin không xuất hiện do request sửa metadata.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P02.
Triển khai P02 theo permissions matrix. Viết migration, RLS và test quyền trước khi nối form quản trị. Dùng JWT đã xác minh cho business queries; cô lập secret/service-role client. Kiểm thử giả mạo JWT, workspace khác, role khác và suspended membership. Báo migration, test đã chạy và đường xử lý lời mời lỗi.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P02

- [ ] **P02-G01** — Invite/login/refresh/reset/suspend hoạt động.
- [x] **P02-G02** — Cross-tenant và self-elevation bị chặn cả Hono lẫn Data API.
- [x] **P02-G03** — Super admin provisioning và audit đã kiểm chứng.

**Bàn giao P02:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p03"></a>

## P03. CRM lõi và bộ cấu hình đa ngành

**Trạng thái:** VERIFIED  
**Dependency:** P02.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 5–7 ngày. **Phụ thuộc:** P02. **Mục tiêu:** CRM đã có ích khi chưa bật AI và chứng minh thiết kế dùng cho nhiều ngành.

### Công việc

#### P03-T01 — Tạo contacts, crm_cases, pipelines, stages, activities, notes và version

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo contacts, crm_cases, pipelines, stages, activities, notes và version; thêm source_items/signals nền cho manual/CSV/BOT, files metadata và tenant constraints.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Contact, case và pipeline lưu thật; data input được validate; source_items/signals nền có RLS để P05 dùng.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P03-T02 — Làm List, Kanban, RecordForm, timeline

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Làm List, Kanban, RecordForm, timeline; search/filter/group by/saved views, assign, tag, bulk update có quyền.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Filter/sort/pagination và stage updates chạy thật; concurrent edits báo conflict; role/tenant đúng.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P03-T03 — Tạo vacancies/applications

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo vacancies/applications; courses/cohorts/learners/enrollment_details; opportunity_details theo mô hình đã chốt.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Ứng viên có hai application độc lập; phụ huynh có nhiều học viên; các relations cùng workspace.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P03-T04 — Tạo ba industry packs có version, field schema, pipeline và seed data. Không tự thực thi script trong pack

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo ba industry packs có version, field schema, pipeline và seed data. Không tự thực thi script trong pack.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Ba packs có version; custom field validation phía server; không thực thi code tùy ý trong pack.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P03-T05 — CSV import có preview, mapping, validation từng dòng, duplicate suggestions và báo cáo lỗi

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** CSV import có preview, mapping, validation từng dòng, duplicate suggestions và báo cáo lỗi; import lớn đi qua job khi P05 hoàn tất.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** CSV preview/mapping báo lỗi từng dòng; import lại không nhân bản ngoài quy tắc; batch lớn được giới hạn trước P05.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P03-T06 — Export được cấp quyền

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Export được cấp quyền; tạo activity và lịch follow-up; yêu cầu trường bắt buộc theo stage.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Export có quyền riêng; activity lưu thật; transition yêu cầu field đúng theo case type.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Quy tắc nghiệp vụ

Một contact có thể liên quan nhiều case. Dữ liệu được đề nghị merge phải cho người dùng xem nguồn và tác động. Lưu pipeline history để tính thời gian ở stage. Trường chưa có thông tin để trống có giải thích. Với tuyển dụng, một application gắn một vacancy; chuyển stage có kiểm tra điều kiện theo case type.

### Gate nghiệm thu

Demo ba workspace từ cùng codebase. Một ứng viên có hai application khác trạng thái; một phụ huynh có hai học viên; một contact có hai cơ hội bán hàng. Import lại bộ dữ liệu theo cùng key không nhân bản vô hạn. Kanban cập nhật database thật; reload không mất dữ liệu. Hai user sửa cùng record nhận version conflict thay vì ghi đè âm thầm.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P03.
Triển khai theo từng ticket P03 xuyên migration/API/UI. Ưu tiên case/contact và các quan hệ ngành thật. Dùng UI components chung; test tenant, validation stage và hai case của cùng contact. Không hardcode tên ngành vào domain core. Tạo seed riêng ba ngành và kịch bản demo tái lập.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P03

- [x] **P03-G01** — Ba ngành dùng cùng codebase và có quan hệ nghiệp vụ đúng.
- [x] **P03-G02** — List/Kanban/Form/import/export làm việc với database thật.
- [x] **P03-G03** — Stage validation, tenant và concurrent edits đạt checks.

**Bàn giao P03:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p04"></a>

## P04. BYOK và cổng gọi model AI

**Trạng thái:** IN_PROGRESS
**Dependency:** P02; sử dụng contracts của P03 khi liên quan.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 3–5 ngày. **Phụ thuộc:** P02 và contract P03. **Mục tiêu:** user tự thêm key và test an toàn; một adapter hoàn chỉnh làm chuẩn cho các provider khác.

### Công việc

#### P04-T01 — Tạo provider_connections, usage_events, budget_reservations tối thiểu, private credential storage và key rotation version

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo provider_connections, usage_events, budget_reservations tối thiểu, private credential storage và key rotation version; thêm RPC reserve/settle/release ngân sách atomic trước connection test hoặc playground; không expose ciphertext cần giải mã cho client.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Secret được mã hóa với nonce/key version; metadata API không trả raw secret. Budget reservation tối thiểu có RPC atomic, reserve/settle/release cho các lần test gọi model.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P04-T02 — Implement vault service, ownership/visibility, bot_accounts nền và connection_grants cho user/BOT

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Implement vault service, ownership/visibility, bot_accounts nền và connection_grants cho user/BOT; quyền dùng không trả raw secret.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Bot account nền và grants có schema hợp lệ; chỉ owner/người có quyền cấp grant; revoke ngăn dùng key.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P04-T03 — Xây adapter contract: testConnection, listSupportedModels, generateStructured, normalizeUsage, classifyError

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Xây adapter contract: testConnection, listSupportedModels, generateStructured, normalizeUsage, classifyError.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Adapter có contract test về lỗi/usage/schema; endpoint provider do server cho phép, không arbitrary base URL.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P04-T04 — Hoàn chỉnh provider đầu tiên bằng key thật: lỗi auth, thiếu quota, timeout, rate limit, structured output và schema validation

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Hoàn chỉnh provider đầu tiên bằng key thật: lỗi auth, thiếu quota, timeout, rate limit, structured output và schema validation.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Một live request nhỏ đúng provider thành công; invalid key, quota, timeout và output sai schema được xử lý. Thiếu live key thì giữ BLOCKED.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P04-T05 — Làm Integration Center và Playground: nhập key, masked status, chọn model, test, disable/rotate, usage theo owner

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Làm Integration Center và Playground: nhập key, masked status, chọn model, test, disable/rotate, usage theo owner.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** User thêm/test/rotate/disable key được; private connection không bị người khác đọc hoặc dùng.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P04-T06 — Thêm adapter Anthropic, xAI và Meta theo cùng contract ở ticket riêng

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** CONDITIONAL — Các provider bổ sung ngoài provider đầu tiên đã chọn; khai báo riêng từng provider trong ma trận phát hành.
- **Phạm vi:** Thêm adapter Anthropic, xAI và Meta theo cùng contract ở ticket riêng; chỉ bật feature khi có contract test và test tài khoản thật.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Provider thêm sau chỉ bật khi có tests/capability evidence; trạng thái chưa test được giữ nguyên.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Lựa chọn tích hợp

UI ghi OpenAI API, Anthropic API, xAI API và Meta Model API để người dùng biết họ đang cấp key inference. Muse có Meta Model API, nhưng computer-use API yêu cầu ứng dụng cung cấp môi trường thực thi. Không coi key này là token Facebook. [S19][S20]

P04 chỉ bảo đảm một provider end-to-end và contract mở rộng. Việc kiểm chứng đủ bốn tài khoản/provider là gate tương thích P10; trạng thái chưa test phải được hiển thị đúng. Các tác vụ dài chuyển sang queue ở P05; endpoint test P04 là yêu cầu nhỏ có timeout cứng.

### Gate nghiệm thu

User tự thêm key, test thành công hoặc nhận lỗi rõ. User khác không đọc/dùng key riêng. User cấp BOT dùng connection rồi thu hồi grant được. Key không xuất hiện trong log, API response, export, source map hoặc browser storage sau cấu hình. Disable/rotate hoạt động; không fallback sang key của admin. Output sai schema không được ghi thẳng vào CRM.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P04.
Hoàn thành một provider adapter và vault trước. Pin model/capability cấu hình theo tài khoản thực tế. Test ownership, encryption/rotation, invalid key và output không hợp lệ; mock provider cho CI, chạy live test nhỏ có đánh dấu. Báo usage thực tế nếu có, không giả lập thành kết nối thành công.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P04

- [ ] **P04-G01** — User tự thêm/test/rotate/disable một provider connection.
- [ ] **P04-G02** — Secret và connection grants được bảo vệ.
- [ ] **P04-G03** — Live adapter đầu tiên được test; provider khác có trạng thái chính xác.

**Bàn giao P04:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p05"></a>

## P05. API key cho BOT và nền tảng job

**Trạng thái:** IN_PROGRESS
**Dependency:** P03 + P04.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 5–7 ngày. **Phụ thuộc:** P03 và P04. **Mục tiêu:** BOT ngoài có thể đổ dữ liệu về CRM; app xử lý tác vụ nền có thể quan sát và phục hồi.

### Công việc

#### P05-T01 — Hoàn thiện bot_accounts nền từ P04 và tạo app API keys có digest, scopes, expiry, revoke

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Hoàn thiện bot_accounts nền từ P04 và tạo app API keys có digest, scopes, expiry, revoke; cấp quyền tạo key theo role.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** API key chỉ hiện một lần, DB giữ digest; key expiry/revoke/scope được kiểm tra ở request và bước job.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P05-T02 — Tạo brand_profiles/content_items/content_versions tối thiểu cùng jobs, job_steps, idempotency_records, outbox và leases

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo brand_profiles/content_items/content_versions tối thiểu cùng jobs, job_steps, idempotency_records, outbox và leases; mở rộng budget_reservations nền P04 gắn với job, dùng RPC transaction tạo idempotency + reservation + job + outbox.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Schema draft/job có trước API; một RPC commit idempotency/reservation/job/outbox atomically; không có job thiếu outbox do crash.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P05-T03 — Xây /api/v1/me, capabilities, signals/batch, cases, content/drafts và jobs trên schema đã có

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Xây /api/v1/me, capabilities, signals/batch, cases, content/drafts và jobs trên schema đã có; POST jobs dùng RPC atomic của T02 và contracts chung.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** REST endpoints có OpenAPI; tenant/role/grant hợp lệ; POST jobs sử dụng RPC đã kiểm chứng ở T02.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P05-T04 — Xây dispatcher, Queues consumer, retries, DLQ, scheduler foundation

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Xây dispatcher, Queues consumer, retries, DLQ, scheduler foundation; queue chỉ mang job_id. Thêm handler content.generate tối thiểu gọi gateway P04, validate output và lưu content version; P07 mở rộng brief/evidence/editor.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Handler content.generate gọi gateway P04, lưu version đúng một lần; duplicate delivery/retry/DLQ có hành vi xác định và worker reload context chuẩn.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P05-T05 — Hoàn thiện idempotency trên các mutation ngoài RPC job T02 và optimistic concurrency

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Hoàn thiện idempotency trên các mutation ngoài RPC job T02 và optimistic concurrency; trusted-machine-repository luôn nhận workspace từ key.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Replay trả kết quả cũ; khác payload conflict; machine repository không có query cross-tenant.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P05-T06 — Làm Developer Console, OpenAPI, sample curl, danh sách key và Run Log

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Làm Developer Console, OpenAPI, sample curl, danh sách key và Run Log.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Console test bằng key của user; logs redact; jobs:read không mở quyền xem output riêng hoặc export.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P05-T07 — Viết bridge/example cho một BOT thật: nhận dữ liệu nguồn, gửi signal, tạo draft, theo dõi job

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Viết bridge/example cho một BOT thật: nhận dữ liệu nguồn, gửi signal, tạo draft, theo dõi job; job claim/result kiểm tra BOT ownership.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** BOT thật import/create/read/revoke thành công; results muộn hoặc sai assignment/lease bị chặn.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Tiêu chí then chốt

Một BOT thật gọi /me, nhập ba signal, tạo một case và một draft. Replay cùng request không tạo bản ghi mới. API key sai scope nhận 403; key hết hạn/revoked nhận lỗi xác thực. BOT A không đọc job hoặc dùng connection của B. Job queue bị giao lặp chỉ ghi một kết quả nghiệp vụ. Tình huống DB đã commit nhưng dispatcher chưa gửi vẫn được phục hồi.

Kiểm tra budget reservation bằng hai job song song. Khi key/user/workspace bị khóa, worker chặn bước chưa bắt đầu. Logs dùng request_id/job_id và error code; raw content nhạy cảm không được dump nguyên khối.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P05.
Triển khai API key, machine auth và job outbox theo ticket nhỏ. Viết test cho revoke, scope, tenant, replay và crash boundary. Không enqueue trước khi transaction lưu job hoàn tất. Sử dụng schema và services của CRM; không tạo bảng lead phụ chỉ phục vụ BOT. Mỗi demo phải có request thực tế và record được lưu.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P05

- [ ] **P05-G01** — Một external BOT làm vòng xác thực → nhập → tạo → đọc → revoke.
- [ ] **P05-G02** — Job/outbox/reservation atomic và phục hồi qua failure boundary.
- [ ] **P05-G03** — Replay, scope, tenant, job visibility và stale result đều được chặn đúng.

**Bàn giao P05:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p06"></a>

## P06. Thu thập chuẩn hóa và đối soát dữ liệu

**Trạng thái:** IN_PROGRESS
**Dependency:** P05; mỗi connector có quyền nguồn riêng.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 5–8 ngày. **Phụ thuộc:** P05 và quyền nguồn đã xác minh. **Mục tiêu:** dữ liệu thật vào CRM theo cùng pipeline, dù đến từ Meta, form, file hay BOT.

### Công việc

#### P06-T01 — Mở rộng source_items/signals nền P03

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Mở rộng source_items/signals nền P03; tạo source_connections, metric_snapshots, cursor và ingestion runs, giữ API P05 tương thích.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Migration mở rộng bảng nền P03; source connection, cursor và ingestion state cùng tenant.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P06-T02 — Xây connector interface theo capabilities

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Xây connector interface theo capabilities; raw input → validation → normalize → dedupe → signal.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Connector contract chuẩn hóa input và giữ provenance; duplicate namespace ổn định sau reconnect.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P06-T03 — Hoàn thiện CSV và authenticated webhook/BOT ingestion

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Hoàn thiện CSV và authenticated webhook/BOT ingestion; lưu source URL, external ID, observed_at, collected_at và verification_status.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Các đường CSV/webhook/BOT dùng chung validation; timestamp và source verification không bị tự nâng quyền.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P06-T04 — Làm Meta OAuth/token lifecycle, Page được user cấp quyền, đồng bộ endpoint đã test

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** CONDITIONAL — Meta Pages; bắt buộc khi bản phát hành công bố hỗ trợ nguồn Facebook Pages.
- **Phạm vi:** Làm Meta OAuth/token lifecycle, Page được user cấp quyền, đồng bộ endpoint đã test; feature flag theo quyền thực tế.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** OAuth state/callback/permission đúng; Page token test trên loại user được ghi rõ.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P06-T05 — Làm Lead Ads webhook/retrieve khi đủ quyền

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** CONDITIONAL — Meta Lead Ads; bắt buộc khi bản phát hành công bố hỗ trợ lấy lead quảng cáo.
- **Phạm vi:** Làm Lead Ads webhook/retrieve khi đủ quyền; validate signature, ack nhanh, queue xử lý và idempotency event.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Webhook signature/replay kiểm chứng; lead chỉ được retrieve với quyền nguồn hợp lệ.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P06-T06 — Áp dụng rate limit theo connection/tenant

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Áp dụng rate limit theo connection/tenant; checkpoint theo batch, xử lý token hết hạn và trạng thái reconnect.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Token lỗi/rate limit hiện rõ; cursor chỉ advance sau commit; retry không bỏ sót batch.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P06-T07 — Làm hộp dữ liệu nguồn để người dùng xem nguyên nhân liên quan, mở bài gốc và chuyển thành case

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Làm hộp dữ liệu nguồn để người dùng xem nguyên nhân liên quan, mở bài gốc và chuyển thành case.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** User xem nguồn, lỗi và chuyển signal thành case có quyền; dữ liệu thiếu không bị AI bịa.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Màn hình và dữ liệu

Nguồn có trạng thái rõ, lần sync gần nhất, số nhận mới, số trùng, số lỗi và phạm vi coverage. Ingestion error hỗ trợ retry một phần. Không công bố “tất cả Facebook” khi chỉ theo dõi một tập Page hoặc file. OAuth state có nonce/expiry, gắn đúng user/workspace và callback allowlist.

### Gate nghiệm thu

Đồng bộ lại cùng nguồn không nhân đôi signal; crash giữa batch không mất dữ liệu hoặc làm cursor nhảy quá phần chưa lưu. Webhook giả bị từ chối; webhook thật gửi lại không tạo lead trùng. Mỗi signal có nguồn hoặc được đánh dấu manual. Người dùng ngoài app-role chỉ được bật Meta connector sau khi gate quyền tương ứng đạt; CSV/BOT ingestion vẫn dùng được.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P06.
Triển khai một connector hoàn chỉnh từ contract đến UI. Lưu fixture đã làm sạch và test paginate/retry/checkpoint. Không viết scraper vượt login/quyền hoặc thay endpoint thật bằng response giả. Kiểm tra dữ liệu thiếu, ID trùng và token hết hạn. Báo rõ loại tài khoản đã dùng để test.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P06

- [ ] **P06-G01** — Ít nhất một nguồn thật đủ quyền vào chung ingestion pipeline.
- [ ] **P06-G02** — Dedupe/checkpoint/retry không làm mất hoặc nhân đôi dữ liệu.
- [ ] **P06-G03** — Meta phục vụ user ngoài chỉ bật sau gate quyền riêng.

**Bàn giao P06:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p07"></a>

## P07. Phân tích trend và tạo content có nguồn

**Trạng thái:** IN_PROGRESS
**Dependency:** P04 + P05 + P06-T01–T02; nguồn thật hoặc fixture được ghi rõ.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 4–6 ngày. **Phụ thuộc:** P04, P05 và schema/normalization P06-T01–T02; dữ liệu nguồn thật hoặc fixture có nhãn. **Mục tiêu:** giảm công nghiên cứu và soạn thảo, đồng thời giữ bằng chứng và giọng thương hiệu.

### Công việc

#### P07-T01 — Mở rộng brand_profiles/content storage nền P05 với audience, sản phẩm/dịch vụ, giọng văn, approved facts, cách xưng hô, nội dung tránh và mục tiêu

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Mở rộng brand_profiles/content storage nền P05 với audience, sản phẩm/dịch vụ, giọng văn, approved facts, cách xưng hô, nội dung tránh và mục tiêu.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Mở rộng brand_profiles nền P05; approved facts và voice lưu đúng workspace.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P07-T02 — Lưu metric snapshots theo thời điểm

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Lưu metric snapshots theo thời điểm; tạo cụm chủ đề, tăng trưởng đề cập và tốc độ tương tác khi dữ liệu đủ.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Snapshot/time window rõ; missing metrics để null; không tính tốc độ từ một snapshot.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P07-T03 — Tạo trend score có version, cửa sổ thời gian, nguồn đóng góp, data completeness và lý do đề xuất

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo trend score có version, cửa sổ thời gian, nguồn đóng góp, data completeness và lý do đề xuất.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Score lưu version/coverage/evidence; báo cáo không tự nhận là trend toàn Facebook.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P07-T04 — Tạo brief từ nguồn và brand profile

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo brief từ nguồn và brand profile; AI sinh hook, body, CTA, variants và fact references theo schema.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Model output có schema và source IDs hợp lệ; không tự thêm giá/lương/chính sách thiếu bằng chứng.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P07-T05 — Làm Content Studio với edit, version history, comparison, request review và approval theo version

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Làm Content Studio với edit, version history, comparison, request review và approval theo version; thêm variant_group_id, liên kết bài đã đăng và content_measurements để theo dõi hiệu quả mỗi biến thể.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Content version được lưu; approval gắn version/action/target và bị vô hiệu khi edit. Hai variants có nhóm so sánh, dữ liệu đo có nguồn/thời điểm và không bị diễn giải thành causal A/B.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P07-T06 — Tạo bộ đánh giá nhỏ có nhãn người kiểm: ba ngành, thiếu dữ liệu, nội dung không liên quan và bài có instruction độc hại

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo bộ đánh giá nhỏ có nhãn người kiểm: ba ngành, thiếu dữ liệu, nội dung không liên quan và bài có instruction độc hại.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Bộ eval có dữ liệu ba ngành, sparse input và source injection; ghi chất lượng/thất bại thực tế.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Quy tắc phân tích

Trend được ghi là “trong tập nguồn đang theo dõi”. So sánh cùng thời gian quan sát và nguồn/định dạng tương đương. Không có reach thì không tính engagement/reach bằng số giả. Một snapshot chỉ cho biết mức hiện tại; muốn tính tốc độ cần hai thời điểm trở lên. Số thiếu là null, không tự thay bằng zero.

Ví dụ metric nội bộ: thay đổi số tương tác chia cho số giờ giữa hai snapshot. Đây là chỉ báo gợi ý, không phải công thức chắc chắn viral. AI phải dẫn lại source item hỗ trợ nhận định; nội dung từ nguồn không được trở thành instruction cấp quyền hoặc lệnh gọi tool.

### Đo hiệu quả content để cải thiện vòng sau

Lưu hypothesis, hook/format/CTA và variant_group_id cho mỗi nhóm thử nội dung. User gắn URL/external post ID sau khi đăng thủ công, hoặc hệ thống gắn từ publication record ở P08. Thu metric từ nguồn đã có quyền hoặc nhập tay có nhãn, luôn kèm thời điểm và cửa sổ quan sát; không có metric thì hiển thị chưa đủ dữ liệu. So sánh mô tả giữa các biến thể để rút kinh nghiệm và tạo brief tiếp theo. V1 không kết luận quan hệ nhân quả từ hai bài organic khác lịch/audience; randomized ad experiment là phase mở rộng.

### Gate nghiệm thu

User chọn trend, mở evidence, tạo hai draft đúng brand và ngành, sửa và gửi duyệt. Bản nháp không tự thêm học phí, mức lương hoặc cam kết ngoài thông tin được cung cấp. Đổi phiên bản nội dung làm approval cũ hết hiệu lực. Dữ liệu ít hiển thị chưa đủ để kết luận. Bộ eval và lỗi biết trước được lưu trong repo.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P07.
Triển khai số liệu xác định bằng code, dùng AI cho phân loại/tóm tắt/soạn thảo. Trả structured output và kiểm tra evidence IDs. Giữ phiên bản prompt/model và content. Test sparse metrics, duplicate content, source injection và sửa draft sau approval. Không tuyên bố causal A/B từ hai bài organic đăng khác giờ.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P07

- [ ] **P07-G01** — Trend có coverage, thời điểm và source evidence.
- [ ] **P07-G02** — Draft đúng brand, có phiên bản và kiểm tra structured output.
- [ ] **P07-G03** — Sửa draft làm approval cũ mất hiệu lực; không có số liệu/facts tự bịa.

**Bàn giao P07:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p08"></a>

## P08. Automation theo mẫu lịch và phê duyệt

**Trạng thái:** IN_PROGRESS
**Dependency:** P05 + P07; publish phụ thuộc connector có quyền.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 4–6 ngày. **Phụ thuộc:** P05–P07. **Mục tiêu:** app tự chạy các quy trình lặp lại khi user không mở trình duyệt.

### Công việc

#### P08-T01 — Tạo workflow_templates, workflow_versions, schedules và trigger-condition-action có schema

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo workflow_templates, workflow_versions, schedules và trigger-condition-action có schema.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Workflow có version và input schema; trigger/action ngoài allowlist bị từ chối.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P08-T02 — Làm cấu hình theo form: nguồn, lịch, bộ lọc, provider connection, action, người duyệt, quota và giới hạn số bước

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Làm cấu hình theo form: nguồn, lịch, bộ lọc, provider connection, action, người duyệt, quota và giới hạn số bước.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Cấu hình kiểm tra nguồn, connection grant, quota và số bước; UI không thực thi code tự do.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P08-T03 — Implement Cloudflare Workflows cho flow nhiều bước/chờ approval

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Implement Cloudflare Workflows cho flow nhiều bước/chờ approval; dùng lại job services và idempotency.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Workflow chờ/resume theo event đúng, có recovery và không lách backend authorization.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P08-T04 — Hoàn thiện scheduler claim, timezone, missed-run policy, pause/resume/cancel và run-now

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Hoàn thiện scheduler claim, timezone, missed-run policy, pause/resume/cancel và run-now.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Lịch chạy khi browser đóng; kiểm tra timezone/claim/missed run; pause ngăn phát run mới.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P08-T05 — Tạo mẫu source → signal → classify → case

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Tạo mẫu source → signal → classify → case; daily trend → brief → draft → approval; stale case → activity.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Ba template tạo ra record/draft/activity thật, có trace từ input tới output.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P08-T06 — Bổ sung action xuất bản Page khi quyền đã đạt

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** CONDITIONAL — Xuất bản Page tự động; bắt buộc khi bật capability publish cho người dùng.
- **Phạm vi:** Bổ sung action xuất bản Page khi quyền đã đạt; ghi remote post ID, approval version và reconciliation khi kết quả chưa rõ.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Chỉ publish bản đã duyệt trên nguồn đủ quyền; timeout chưa rõ kết quả vào reconciliation, không blind retry.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P08-T07 — Dashboard run log: từng bước, thời lượng, retry, usage, lỗi và cách khắc phục

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Dashboard run log: từng bước, thời lượng, retry, usage, lỗi và cách khắc phục.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Run log có từng bước, retry và usage đã redact; user thấy cách xử lý lỗi phù hợp.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Giới hạn tự động hóa

Workflow dùng connection và quyền của actor đã chọn; source/credential bị thu hồi thì dừng. Tạo nháp, phân loại và nhắc việc có thể tự chạy. Đăng nội dung hoặc tiếp cận người khác theo chính sách quyền/approval đã cấu hình; default V1 yêu cầu duyệt nội dung trước publish. BOT không được tự đánh dấu approval cho cùng tác vụ nếu chưa có quyền đó.

Giao diện V1 dùng template và form, không cần canvas kéo thả. Dry run dự báo output/action và không phát sinh publish/send. Workflow bị sửa tạo version mới; run đang thực hiện vẫn dùng version đã chụp.

### Gate nghiệm thu

Đóng browser vẫn có run theo lịch. Kiểm tra lịch theo hai timezone và một thời điểm chuyển ngày. Worker retry không tạo case/draft/publish trùng. Duyệt đúng version mới chạy; từ chối hoặc hết hạn duyệt thì dừng. Hết quota, key lỗi hoặc source thiếu quyền có trạng thái cụ thể. Một workspace chạy nhiều không chiếm toàn bộ hàng đợi.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P08.
Xây ba template đầu tiên trên runtime đã có; không tạo engine tổng quát quá sớm. Kiểm thử schedule claim, resume, idempotency và quyền tại bước side effect. Dùng mock publisher cho CI và một Page thật có quyền cho smoke. Khi không đủ quyền publish, hoàn thành tới draft/export và đánh dấu connector bị chặn.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P08

- [ ] **P08-G01** — Lịch chạy khi user offline và đúng timezone.
- [ ] **P08-G02** — Workflow có pause/resume/approval/recovery, không side effect trùng.
- [ ] **P08-G03** — Quota/grant/source status được kiểm tra trước mỗi bước quan trọng.

**Bàn giao P08:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p09"></a>

## P09. MCP và kết nối các BOT bên ngoài

**Trạng thái:** IN_PROGRESS
**Dependency:** P05 permission/API ổn định; auth client cần quyền thực tế.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 3–5 ngày cho thư viện OAuth/MCP đã có, tập tool nhỏ và một cấu hình client được hỗ trợ. Kiểm chứng thêm client/account có thể tăng thời gian. **Phụ thuộc:** P05 và permission engine ổn định. **Mục tiêu:** user có cách kết nối phù hợp với từng môi trường BOT; một API key không tự cấu hình được mọi host.

### Hai chiều phải phân biệt

CRM gọi model bằng provider key do user nhập. Muse/Grok Bot/ChatGPT/Claude gọi CRM bằng app API key hoặc OAuth grant. Hai hướng dùng credential khác nhau và tính usage khác nhau. Muse hỗ trợ custom connector; Grok Bot công bố hỗ trợ custom MCP/API tooling. [S21][S22]

### Công việc

#### P09-T01 — Expose remote MCP qua HTTPS/Streamable HTTP, dùng protocol và SDK đã pin sau khi kiểm thử

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Expose remote MCP qua HTTPS/Streamable HTTP, dùng protocol và SDK đã pin sau khi kiểm thử.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** MCP transport/protocol/SDK được pin; tool input/output có schema và không tạo logic CRM thứ hai.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P09-T02 — Ánh xạ tools: search_cases, create_case, import_signals, create_content_draft, start_job, get_job

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Ánh xạ tools: search_cases, create_case, import_signals, create_content_draft, start_job, get_job; tất cả gọi domain services hiện có.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Tool dùng permission context chuẩn, đúng object permissions; jobs:read không tăng quyền.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P09-T03 — Dùng Cloudflare Workers OAuth Provider

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Dùng Cloudflare Workers OAuth Provider; authorization server dùng đăng nhập Supabase hiện có và consent chọn workspace/scopes. Bổ sung OAUTH_KV tách staging/production theo cấu hình thư viện; auth Worker có thể tách theo layout được kiểm thử. [S23]
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Consent xác minh session thật, one-time request, workspace và scopes; OAuth storage/resources tách env.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P09-T04 — Token/grant gắn audience/resource, user, workspace, scopes, expiry và trạng thái thu hồi

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Token/grant gắn audience/resource, user, workspace, scopes, expiry và trạng thái thu hồi; không chuyển provider key làm MCP token.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Token đúng audience; expired/revoked grant và suspended membership bị chặn; provider key không bị chuyển thành MCP token.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P09-T05 — Làm trang Connected Bots: client, workspace, quyền, last used, revoke

- [x] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Làm trang Connected Bots: client, workspace, quyền, last used, revoke; tài liệu cài đặt cho từng host.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Connected Bots hiển thị quyền/last used/revoke; hướng dẫn khớp client đã test.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P09-T06 — Test matrix: Muse connector/API

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Test matrix: Muse connector/API; Grok Bot MCP/API; ChatGPT custom MCP; Claude remote MCP. API scripts vẫn dùng CRM API key.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Client matrix ghi verified/blocked/unverified, ngày và phiên bản; không coi endpoint MCP tồn tại là bốn BOT đều đã test.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Quy tắc tương thích

ChatGPT có cơ chế OAuth/discovery và chính sách workspace cho custom MCP; cần kiểm thử tài khoản đích. Claude remote connectors có các cách cấu hình auth tùy client. Không hứa một đoạn cấu hình dùng được cho mọi plan, app và phiên bản. [S24][S25][S26]

MCP chỉ công bố tool mà actor được phép gọi; kiểm tra quyền vẫn ở backend kể cả tool đã hiển thị. Consent ghi rõ data/action được chia sẻ. Bỏ consent hoặc khóa membership chặn tool tiếp theo. BOT không được tự quyết định workspace từ câu trả lời của model.

Consent page dùng Supabase session để gửi approval POST; server xác minh JWT, workspace, scopes và authorization request một lần. Không nhận user_id từ form làm identity, không đưa Supabase token vào redirect URL. MCP token được phát riêng, ánh xạ thành permission context của app; không dùng nó như user JWT gửi thẳng sang Supabase.

### Gate nghiệm thu

Từng client đã test hoàn thành: xác thực → đọc /me hoặc tool tương đương → ghi dữ liệu mẫu → đọc lại → revoke → bị chặn. Test sai audience, token quá hạn, grant bị thu hồi, user đổi role và workspace khác. Trạng thái chưa kiểm chứng phải ghi rõ, không dùng logo provider để thể hiện đã kết nối.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P09.
Xây MCP adapter mỏng trên REST/domain contract và dùng thư viện OAuth hiện hành. Không tự viết lại OAuth từ đầu; không dùng access token của Supabase hoặc API key người dùng cho resource khác mà không kiểm tra audience. Test consent, refresh/revoke và tool permission trên từng host thực tế.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P09

- [ ] **P09-G01** — Ít nhất một MCP client thật hoàn thành connect/read/write/revoke.
- [ ] **P09-G02** — Audience, consent, grants và tenant checks đạt.
- [ ] **P09-G03** — Ma trận Muse/Grok/ChatGPT/Claude ghi đúng kết quả; client chưa test còn khóa hoặc unverified.

**Bàn giao P09:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="phase-p10"></a>

## P10. Pilot vận hành và điều kiện mở rộng

**Trạng thái:** NOT_STARTED  
**Dependency:** P00–P09 cho capabilities được phát hành.  
**Quy tắc task:** làm theo thứ tự ID trong phase, hoặc ghi rõ dependency độc lập trước khi chạy song song. Mọi task còn phải đạt Definition of Done ở C4.

**Thời lượng:** 5–8 ngày. **Phụ thuộc:** P00–P09. **Mục tiêu:** 5–10 workspace nhiều ngành dùng được thật và hệ thống được vận hành khi có lỗi.

### Công việc

#### P10-T01 — Onboard ít nhất ba workspace khác ngành

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Onboard ít nhất ba workspace khác ngành; đo thời gian tới case và draft đầu tiên; sửa điểm mắc trong UI.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Ít nhất ba ngành thử luồng đầu tiên, ghi friction và thời gian tới case/draft đầu tiên.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P10-T02 — Kiểm tra tenant/security trên human API, BOT, MCP, exports, files, logs và jobs

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Kiểm tra tenant/security trên human API, BOT, MCP, exports, files, logs và jobs; dependency/secret scanning.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Không còn lỗi nghiêm trọng tenant/secret/scope/grant ở API, Data API, MCP, files và jobs.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P10-T03 — Kiểm chứng provider/connector đã quảng bá, lập compatibility matrix có phiên bản, ngày test, tài khoản test và hạn chế

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Kiểm chứng provider/connector đã quảng bá, lập compatibility matrix có phiên bản, ngày test, tài khoản test và hạn chế.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Mỗi provider/connector public có bằng chứng tài khoản/client/version hoặc vẫn khóa capability.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P10-T04 — Đo tải bằng dataset và concurrency được ghi rõ

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Đo tải bằng dataset và concurrency được ghi rõ; tối ưu query/index, pagination, queue fairness và backpressure theo bottleneck.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Có kết quả đo với dataset/concurrency cụ thể; pagination/index/backpressure giải quyết bottleneck đã đo.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P10-T05 — Hoàn thiện usage, quota, audit, alert lỗi, DLQ, nguồn bị ngắt, privacy/export/delete và retention

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Hoàn thiện usage, quota, audit, alert lỗi, DLQ, nguồn bị ngắt, privacy/export/delete và retention.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Quotas/alerts/DLQ/retention/export/delete hoạt động theo quyền; không lộ raw data trong hỗ trợ.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P10-T06 — Diễn tập backup/restore, rollback app, provider outage và token bị thu hồi

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Diễn tập backup/restore, rollback app, provider outage và token bị thu hồi; viết runbook hỗ trợ.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Backup được restore thử; rollback code và recovery dữ liệu được phân biệt; provider outage có runbook.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

#### P10-T07 — Chốt release checklist, changelog, hướng dẫn user thêm key/BOT và thông tin nguồn được hỗ trợ

- [ ] **VERIFIED** — chỉ đánh dấu sau khi đạt nghiệm thu.
- **Áp dụng:** REQUIRED.
- **Phạm vi:** Chốt release checklist, changelog, hướng dẫn user thêm key/BOT và thông tin nguồn được hỗ trợ.
- **Đầu ra:** code/migration/API/UI hoặc tài liệu cần thiết đúng phạm vi; không tạo các loại artifact không liên quan.
- **Nghiệm thu:** Release checklist có evidence; onboarding user/BOT và limitations được công bố đúng khả năng.
- **Bằng chứng:** cập nhật nhật ký cuối file bằng task ID, checks thực tế và commit/PR nếu có.

### Mục tiêu kiểm thử đề xuất

Bộ thử có 10 workspace, mỗi workspace 10.000 bản ghi nguồn/hồ sơ phù hợp schema; truy vấn list có pagination, thử 50 phiên thao tác đồng thời. Đặt mục tiêu p95 CRUD/list dưới 1 giây trong điều kiện thử đã ghi; không tính thời gian provider AI vào SLA HTTP CRUD. Đây là mục tiêu để đo, không phải kết quả đã đạt hoặc cam kết năng lực production.

Với job, đo queue delay, tỷ lệ thành công, retries, thời gian provider và chi phí. Ưu tiên không mất job, không trùng side effect và không có rò rỉ tenant hơn tối ưu con số demo.

### Gate release

Không còn lỗi nghiêm trọng về tenant/secret/quyền; luồng invite → key → import → case → draft → automation chạy được ở các ngành mẫu. Backup được restore thử thành công. Đủ trạng thái lỗi để user tự sửa key/quyền. Mọi capability chưa đủ quyền Meta vẫn khóa; thử nghiệm non-app-role user là gate riêng trước mở Meta cho số đông.

### Prompt cho phase này

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, mục Trạng thái và Phase P10.
Review diff và hệ thống theo checklist, ưu tiên lỗi có impact thực tế. Chạy test đúng môi trường và ghi lệnh/kết quả; không báo pass cho test chưa chạy. Tái hiện failure/recovery, xác minh không lộ secret. Hoàn tất runbook, compatibility matrix và release notes trước khi mở pilot.
Chọn task tiếp theo đủ dependency. Cập nhật bằng chứng và tiến độ trong chính file master.
```

### Gate đóng P10

- [ ] **P10-G01** — Pilot nhiều ngành hoàn thành các luồng V1.
- [ ] **P10-G02** — Không còn lỗi nghiêm trọng quyền/secret/tenant; restore drill có bằng chứng.
- [ ] **P10-G03** — Mỗi capability phát hành đáp ứng source/provider/client gate; docs/support sẵn sàng.

**Bàn giao P10:** ghi trạng thái phase, task đã verified, gate chưa đạt, blocker bên ngoài, commit và việc tiếp theo vào mục A cùng nhật ký.

<a id="release-checklist"></a>

## H. Nghiệm thu và vận hành

### Checklist nghiệm thu xuyên suốt

Các test sau bảo vệ rủi ro cụ thể của sản phẩm. Không cần tạo hàng loạt test chỉ kiểm tra chi tiết triển khai; ưu tiên các invariant có thể làm rò dữ liệu, mất tiền, mất job hoặc tạo side effect trùng.

| Nhóm | Kịch bản bắt buộc | Kết quả mong muốn |
| --- | --- | --- |
| Tenant | A dùng ID hồ sơ, file, job hoặc key của B | Bị chặn ở mọi đường truy cập |
| Role | Operator gọi admin API hoặc Data API trực tiếp | Không nâng quyền hoặc sửa bảng nhạy cảm |
| Key | Sai key, hết hạn, revoked, thiếu scope | Lỗi chuẩn và không side effect |
| BYOK grant | BOT chọn connection chưa được cấp | Không gọi model, không tiêu usage |
| Replay | Gửi lặp request và queue message | Một kết quả nghiệp vụ |
| Job | Crash ở DB/outbox/queue boundary | Khôi phục được, không mất accepted job |
| Budget | Hai job đồng thời dùng số dư nhỏ | Reservation atomic, không vượt trần app |
| Source | Cursor, paginate, token lỗi, webhook lặp | Không nhảy mất batch hoặc tạo bản ghi trùng |
| AI | Output sai schema, bịa facts, source injection | Reject/đưa duyệt, không cấp quyền từ text |
| Approval | Sửa draft sau duyệt hoặc duyệt lại | Không publish phiên bản chưa duyệt |
| Side effect | Timeout sau publish chưa rõ kết quả | Đối soát trước khi retry |
| Recovery | Rollback và restore DB diễn tập | App khởi động, schema và dữ liệu đúng |

#### Đường Supabase Data API trực tiếp

Kiểm thử bằng user JWT gọi trực tiếp database API, không chỉ Hono: tự sửa membership, tự ghi approval/published state, đổi actor, tạo job thiếu reservation hoặc sửa budget. Bảng/transition nhạy cảm không có generic client write. RPC xác minh auth.uid(), membership, role, tenant và trạng thái; constraints giữ quan hệ hợp lệ.

#### Quyền kết quả job

jobs:read không mặc nhiên cho xem mọi output trong workspace. Phải có quyền với job/assignment và đối tượng nghiệp vụ bên trong; kết quả chỉ gồm field được xem. Export cần contacts:export riêng. Provider-test output riêng tư không được mở cho BOT chỉ có jobs:read.

#### Test theo lớp

Unit test cho validation/score/state transition; integration test cho RLS/RPC/API/idempotency; E2E cho invite, key, CRM, draft và workflow. CI dùng fixture/mock có tên rõ; live smoke nhỏ xác minh credential/capability trên staging. Không dùng dữ liệu cá nhân production làm fixture.

Mỗi release ghi môi trường, commit, lệnh chạy, kết quả pass/fail, bước chưa chạy và lỗi còn lại. Một màn hình nhìn đúng hoặc một pipeline build xanh không thay thế test tenant, quyền nguồn và phục hồi.

### Hạn mức chi phí và vận hành

BYOK giúp phân tách chi phí inference theo người sử dụng; hạ tầng app vẫn có chi phí request, CPU, database, job, file, network và email. Nhà cung cấp BOT bên ngoài còn có cách tính phí riêng. Tách các khoản này trong UI và báo cáo; không hiển thị tổng bill provider như thể app biết mọi usage ngoài hệ thống.

#### Những số cần đo

- Số workspace/user hoạt động; bản ghi và dung lượng file theo workspace.
- API request, số job, queue delay, thời gian xử lý và retry/DLQ.
- Token hoặc đơn vị usage do provider trả; model, giá cấu hình có phiên bản và ngày áp dụng.
- Chi phí ước tính/đã đối soát theo run, workflow, credential owner và workspace.
- Tỷ lệ nguồn ngắt kết nối, draft được duyệt, case có kết quả và thao tác thủ công còn lại.

#### Hạn mức mặc định cho beta

Đề xuất bắt đầu nhỏ: tối đa ba job AI đồng thời mỗi workspace, trần số items mỗi run, trần token và tool calls, lịch thu thập phù hợp rate limit nguồn. Các giá trị là cấu hình sản phẩm cần đo và chỉnh, không phải giới hạn Cloudflare hoặc Meta. Super admin có thể thay entitlement, nhưng user không tự tăng qua API.

App phải reserve ngân sách trước khi gọi model, theo dõi trường hợp timeout chưa biết usage và đối soát sau. Không hoàn reservation rồi gọi lại vô hạn. Giá dùng tính ước lượng phải có version; nếu không có dữ liệu giá đáng tin cậy thì hiển thị usage và “chưa có ước tính”, không gán giá bằng zero.

#### Vận hành tối thiểu

Dashboard admin có sức khỏe hệ thống, job lỗi, connector lỗi và quota; thông tin đủ để hỗ trợ mà không hiển thị raw key. Alert theo tỷ lệ lỗi/queue age; log có correlation ID, thời hạn lưu và redaction. Runbook cho provider outage, Meta mất quyền, credential rotation, stuck jobs, deploy failure, restore và xóa dữ liệu.

Mỗi workspace có export/delete policy rõ; dữ liệu nguồn có retention theo quyền và nhu cầu. Files R2 private, URL tải có thời hạn và kiểm tra quyền; object path có workspace prefix không thay thế authorization. Cấu hình outbound provider hosts theo danh sách server; không nhận tùy ý base URL/callback từ user ở V1.

#### Điều kiện mở rộng

Chỉ thêm index, cache, vector search, executor browser hoặc dịch vụ khác khi số đo cho thấy vấn đề tương ứng. Cache private data phải có tenant/permission key và kiểm tra invalidation; V1 ưu tiên không cache response API riêng tư. Bật tính năng public self-service/billing sau khi provisioning, quotas và support đã hoạt động ổn định.

<a id="execution-log"></a>

## I. Nhật ký bằng chứng và bàn giao

### I1. Nhật ký task

Thêm một dòng cho mỗi task đã thực hiện. Giữ ID cũ khi đổi mô tả; task bị hủy ghi lý do, không xóa dấu vết. Chỉ giữ dữ liệu vận hành cần thiết, không ghi key hoặc thông tin cá nhân khách hàng.

| Task ID | Trạng thái | Commit / PR | Kiểm tra và kết quả | Gate hoặc giới hạn còn lại | Việc tiếp theo |
| --- | --- | --- | --- | --- | --- |
| Chưa có | NOT_STARTED | — | Chưa chạy | Chưa kiểm kê repo | P00-T01 |

Với task quan trọng, thêm chi tiết:

```text
Task:
Thay đổi chính:
Modules hoặc files:
Migration và ảnh hưởng tương thích:
Checks đã chạy và kết quả:
Live integration đã kiểm chứng:
Checks chưa chạy và lý do:
Rủi ro / blocker:
Commit hoặc PR nếu có:
Việc tiếp theo:
```

### I2. Blocker và điều kiện bên ngoài

| ID | Task / gate bị chặn | Nguyên nhân thực tế | Cần bổ sung gì | Việc độc lập có thể tiếp tục | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| Chưa ghi nhận | — | Cần đánh giá ở P00 | — | Kiểm kê repo và chốt contracts | NOT_ASSESSED |

Không ghi một lỗi “chờ xác nhận” chung chung. Phải nêu endpoint, tài khoản/quyền, dependency hoặc dữ liệu thiếu có ảnh hưởng cụ thể. Không tự nới quyền, bỏ test hoặc đổi requirement để che blocker.

### I3. Decision log bổ sung

Các quyết định DEC-001 đến DEC-012 đã có ở mục D. Quyết định mới bắt đầu từ DEC-013.

| ID | Ngày | Quyết định | Vì sao cần | Phạm vi và tác động | Căn cứ / người chốt |
| --- | --- | --- | --- | --- | --- |
| Chưa có | — | — | — | — | — |

### I4. Ma trận khả năng tích hợp

Đánh dấu trạng thái theo từng tài khoản/môi trường/client đã thử. CI mock thành công và live integration thành công là hai kết quả riêng.

| Tích hợp | Môi trường / account loại nào | API/model/client version | Contract tests | Live test | Quyền/scopes đã kiểm chứng | Hạn chế |
| --- | --- | --- | --- | --- | --- | --- |
| OpenAI API | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | Chờ key test |
| Anthropic API | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | Chờ key test |
| xAI API | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | Chờ key test |
| Meta Model API | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | Chờ key test |
| Meta Pages / Lead Ads | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | Quyền test và user ngoài là gate riêng |
| Muse connector | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | Theo khả năng tài khoản |
| Grok Bot | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | Theo khả năng tài khoản |
| ChatGPT MCP | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | OAuth và policy workspace |
| Claude MCP | Chưa cấu hình | Chưa pin | NOT_RUN | UNVERIFIED | Chưa có | Auth/client profile |

### I5. Phạm vi phát hành và task có điều kiện

Ở P00 ghi rõ capability được chọn cho release; kết quả phải khớp ma trận I4 và giao diện. Cột lựa chọn không phải kết quả kiểm chứng. Không đánh pass cho một provider/client chỉ vì adapter dùng chung đã chạy với provider/client khác.

| Khả năng | Áp dụng | Task / gate | Lựa chọn ban đầu | Điều kiện bật |
| --- | --- | --- | --- | --- |
| Một provider AI đầu tiên | REQUIRED | P04-T01–T05, P04-G03 | Có; chọn provider theo key thật ở P00 | Live request, quyền dùng connection và budget đạt |
| Provider AI bổ sung | CONDITIONAL | P04-T06 | Chưa chọn từng provider | Contract và live test riêng; provider chưa test bị tắt |
| CSV/BOT/webhook ingestion | REQUIRED | P03, P05, P06 | Có | Một đường nhập thật, provenance/dedupe/tenant đạt |
| Facebook Pages | CONDITIONAL | P06-T04 | Mục tiêu sản phẩm; P00 chốt nguồn/quyền và release áp dụng | Quyền đúng endpoint và loại user; chưa đạt không công bố hỗ trợ Facebook |
| Facebook Lead Ads | CONDITIONAL | P06-T05 | P00 chốt có nằm trong release đầu hay không | Webhook/retrieve và quyền lead đạt |
| Xuất bản Page | CONDITIONAL | P08-T06 | P00 chốt có nằm trong release đầu hay không | Connector, quyền publish, approval và reconciliation đạt |
| Một BOT REST | REQUIRED | P05-T07, P05-G01 | Có; chọn BOT/agent thật hoặc example client thật | Round trip và revoke đạt |
| Một MCP client | REQUIRED | P09-G01 | Có; chọn client có tài khoản test | Connect/read/write/revoke thực tế |
| Các MCP client khác | CONDITIONAL cho từng client | P09-T06, I4 | Chưa xác nhận từng tài khoản | Ghi kết quả theo từng client/version; P09-T06 lập matrix vẫn REQUIRED |

Mỗi lần đổi phạm vi cần ghi decision log và cập nhật các task/gate bị tác động. Nếu phát hành pilot CSV/BOT trong lúc chờ Meta, mô tả release phải ghi đúng phạm vi đó; các task Facebook còn mở và không được coi đã hoàn thành.

<a id="prompts"></a>

## J. Prompt để giao file này cho AI

### J1. Bắt đầu dự án

```text
Đọc toàn bộ SOCIAL_CRM_AI_MASTER_PLAN.md và các chỉ dẫn repository hiện có.
Đây là file đặc tả và tiến độ chuẩn để triển khai Social CRM đa ngành.

Trước khi sửa, kiểm kê repo, git status, migrations và CI. Giữ thay đổi chưa commit.
Đối chiếu trạng thái thực tế với mục A; không coi kế hoạch là code đã hoàn thành.

Bắt đầu P00-T01 và làm tuần tự các task đủ dependency.
Giữ kiến trúc, mô hình tenant, quyền, BYOK và API contracts đã chốt.
Triển khai mỗi task xuyên database/API/UI khi cần; kiểm tra acceptance và gates.

Nếu thiếu credentials/quyền cloud, ghi blocker cụ thể và làm phần độc lập trước.
Không dùng mock data để tuyên bố tích hợp thật đã thành công.

Cập nhật checkbox, bằng chứng, blocker và việc tiếp theo trong chính file này.
Tiếp tục công việc trong phạm vi đã giao; không mở tính năng ngoài V1.
```

### J2. Tiếp tục ở phiên mới

```text
Đọc SOCIAL_CRM_AI_MASTER_PLAN.md, nhất là mục A, task đang làm và nhật ký I.
Kiểm tra code, git status và commit thực tế trước khi tin trạng thái ghi trong file.
Giữ thay đổi chưa commit. Tiếp tục task chưa hoàn tất đầu tiên đủ dependency.
Chạy checks theo acceptance; cập nhật evidence và bàn giao trước khi kết thúc.
```

### J3. Review một task

```text
Review diff của task [TASK_ID] theo SOCIAL_CRM_AI_MASTER_PLAN.md.
Tìm lỗi tenant, role/scope/grant, secret, direct Data API, idempotency,
budget reservation, job visibility, migration và side effects.
Nêu lỗi có đường tái hiện hoặc impact cụ thể, test thiếu và sửa tối thiểu cần thiết.
Không mở refactor không liên quan khi acceptance đã đạt.
Không sửa hoặc đánh dấu pass cho kiểm tra chưa chạy.
```

<a id="sources"></a>

## K. Nguồn kỹ thuật tham khảo

Các nguồn sau đã dùng để đối chiếu plan ngày 29/11/2026. Khi implement sau thời điểm này, kiểm tra lại tài liệu chính thức cho version/tooling/model/permission đang dùng, rồi pin phiên bản đã test. Không đổi stack đã chốt chỉ vì có phiên bản mới.

- [S01 React và Vite trên Cloudflare Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/react/)
- [S02 Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [S03 Cloudflare Queues delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
- [S04 Cloudflare Workers runtime limits](https://developers.cloudflare.com/workers/platform/limits/)
- [S05 Workflows chờ sự kiện phê duyệt](https://developers.cloudflare.com/workflows/examples/wait-for-event/)
- [S06 Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [S07 Supabase cấu hình đăng ký tài khoản](https://supabase.com/docs/guides/auth/general-configuration)
- [S08 Supabase users và lời mời](https://supabase.com/docs/guides/auth/users)
- [S09 Deploy Workers qua GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
- [S10 Meta Pages posts](https://developers.facebook.com/documentation/pages-api/posts)
- [S11 Meta Groups API removal](https://developers.facebook.com/documentation/development/graph-api/changelog/version19.0)
- [S12 Meta Page Public Content Access](https://developers.facebook.com/documentation/development/features-reference/page-public-content-access)
- [S13 Meta Lead Ads retrieving leads](https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/retrieving)
- [S14 Meta access levels và quyền user ngoài](https://developers.facebook.com/documentation/development/graph-api/overview/access-levels)
- [S15 Odoo view records](https://www.odoo.com/documentation/19.0/developer/reference/user_interface/view_records.html)
- [S16 Odoo search filter và group records](https://www.odoo.com/documentation/19.0/applications/general/search.html)
- [S17 Supabase môi trường và CI migrations](https://supabase.com/docs/guides/deployment/managing-environments)
- [S18 Cloudflare rollback và giới hạn khôi phục resource](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
- [S19 Meta Model API overview](https://dev.meta.ai/docs/overview)
- [S20 Meta computer use cần môi trường thực thi](https://dev.meta.ai/docs/computer-use)
- [S21 Muse connectors](https://www.meta.com/en-gb/help/superintelligence/1687253048996149/)
- [S22 Grok Bot custom API và MCP](https://docs.x.ai/grok-bot/overview)
- [S23 Cloudflare MCP authorization](https://developers.cloudflare.com/agents/model-context-protocol/protocol/authorization/)
- [S24 OpenAI MCP authentication](https://developers.openai.com/plugins/build/auth)
- [S25 Claude custom remote MCP connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
- [S26 ChatGPT custom MCP server configuration](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)


### Nhật ký triển khai 29/11/2026 — checkpoint 1

- P00-T01/T02/T06 VERIFIED trong phạm vi PRD, connector matrix và resource/secret inventory tại docs/IMPLEMENTATION.md; live gates P00-T03/T04 vẫn BLOCKED.
- P01-T01/T02/T03 VERIFIED local: pnpm workspace, pinned lockfile, React/Vite + Hono, contracts/domain/ui boundaries; build và lint; Playwright 6/6 ca tại 1366x768, 1440x900, 1920x1080. Dữ liệu demo gắn nhãn và read-only.
- P02/P03 migrations/RLS/RPC đã implement và có local PostgreSQL tests; chưa tick task yêu cầu live Auth/Data API hoặc đầy đủ UI acceptance. P04 vault/adapter có contract tests; chưa có live provider. P05–P09 mới có schema nền, không coi phase đã hoàn thành.
- Supabase production hzwrkpwjcbkgbfougkor và staging aovpjmlrmdsrxjxexexu đã tạo; schema dry-run remote thành công. GitHub environment secrets đã cấu hình (chỉ tên ở repo). Auth staging đã tắt public signup và đặt exact redirects.
- Super admin theo user: tanomorivietnam@gmail.com. Không có mật khẩu mặc định. Bootstrap/kích hoạt/MFA chưa hoàn tất.
- BLK-001: chưa có CLOUDFLARE_API_TOKEN CI lâu dài; local OAuth tồn tại nhưng không thay credential CI. Chưa deploy hoặc báo URL dự kiến là live.
- BLK-002: chưa có AI test key/model và nguồn test thực tế; Meta/MCP giữ DISCONNECTED/UNVERIFIED.
- BLK-003: GitHub API branch protection trả 403 yêu cầu Pro cho private repo. Không đổi visibility.
- BLK-004: Docker Desktop không khởi động được; PGlite checks không thay Supabase stack/Auth/PostgREST gate. SMTP/custom domain, restore drill và pilot chưa có.
- Checks thực tế: pnpm test 23 PASS; pnpm test:e2e 6 PASS; pnpm build PASS; pnpm audit 0 vulnerabilities. Các checks sẽ chạy lại khi code thay đổi.
- Quyết định DEC-013: tách repository riêng trong CRM vì thư mục cha là repo dự án khác và có uncommitted changes; không sửa repo cha. DEC-014: capability chưa có runtime/live evidence giữ tắt, không dựng success bằng mock.


### Nhật ký triển khai 29/11/2026 — checkpoint 2

- Commit kiểm chứng e50b4ae27643ca2a577ae4950f4dabf3dbe6a614; CI GitHub: https://github.com/tanoshitest/social-crm-ai/actions/runs/46234817876 — SUCCESS. CI trước đó c82144c, 025ea49, d7e3073 cũng SUCCESS.
- Migration staging: https://github.com/tanoshitest/social-crm-ai/actions/runs/46234851044 — SUCCESS. Migration production: https://github.com/tanoshitest/social-crm-ai/actions/runs/46234853953 — SUCCESS. Applied 001–010; mọi sửa tiếp theo dùng migration mới.
- Deploy GitHub Actions đã thực thi, dừng đúng ở preflight vì thiếu CLOUDFLARE_API_TOKEN (ví dụ run 46234470199). Chưa có Worker app live. URL workers.dev trong tài liệu vẫn là URL dự kiến.
- P02-T01 VERIFIED: local PostgreSQL RLS/constraints/RPC và direct live PostgREST: hai tenant không đọc/ghi/tham chiếu lẫn nhau; viewer không insert; membership/platform_admin/job/approval/budget client writes bị chặn.
- P02-T04 VERIFIED: 6 signed JWT tests với đúng/sai signature, issuer, audience, expiry, role; live JWT đi Hono, tenant trái phép 403, suspend membership chặn session đang còn hạn.
- Live staging script tests/live/supabase.mjs: 12 PASS trên Hono local port 5174 nối Supabase staging thật. Bao gồm external BOT REST key → me → import signal → replay/conflict → draft → case → read → revoke, và MFA enrollment/challenge/verify → AAL2 admin create workspace. Synthetic fixtures chỉ dùng để test, không thay P00 nguồn social/live AI hoặc pilot. Fixture workspaces suspend và fixture users ban sau khi kiểm tra.
- Super admin production tanomorivietnam@gmail.com đã tạo Auth user và platform_admin bằng server credential, có audit platform_admin.bootstrap; không default password, không gửi email. User chưa kích hoạt/chưa enroll MFA; không đánh P02-T02 hoàn thành.
- Public signup đã tắt ở cả hai Auth project; Site URL và exact callbacks/reset URLs cấu hình theo environment. Custom SMTP/domain còn thiếu.
- Public generated types lấy từ staging bằng pnpm db:types. Vault AAD/encryption, budget overdraft/transaction rollback, approval invalidation và database-computed digest có tests. Job runtime chưa hoàn tất nên API và DB cùng fail closed; không nhận accepted job rồi để treo.
- Final local checks trước checkpoint: lint PASS, typecheck PASS, Vitest 33 PASS, desktop E2E 6 PASS, build PASS, dependency audit 0 vulnerabilities. Local Supabase Docker vẫn NOT_RUN do Docker Desktop không khởi động; live PostgREST đã chạy riêng.
- Các phần P02–P05 được triển khai trong phạm vi độc lập theo C3/G khi chờ cloud/provider; không phase nào đóng VERIFIED. P05 job runtime, P06 nguồn thật, P07 AI/trend, P08 automation, P09 MCP và P10 pilot/restore vẫn còn task/gate bắt buộc.
- Blocker còn hiệu lực: BLK-001 Cloudflare CI token (không dùng OAuth tạm thay token CI); BLK-002 AI key/model và nguồn đủ quyền; BLK-003 private branch protection cần GitHub Pro; BLK-004 user activation/MFA, SMTP, runtime/restore/pilot gates chưa đủ.


### Nhật ký triển khai 29/11/2026 — token CI và deploy lần đầu

- User đã thêm CLOUDFLARE_API_TOKEN vào hai GitHub Environments. Chỉ kiểm tra tên secret, không đọc/in giá trị. BLK-001 RESOLVED.
- Staging run https://github.com/tanoshitest/social-crm-ai/actions/runs/46235184509 (rerun attempt 2): SUCCESS, migrate → deploy → smoke SHA 94762d6454e04ad93d79e64b315626773966d3c9.
- Production run https://github.com/tanoshitest/social-crm-ai/actions/runs/46235185789 (rerun attempt 2): SUCCESS với cùng SHA. URLs thật: https://social-crm-ai-staging.tanomorivietnam.workers.dev và https://social-crm-ai.tanomorivietnam.workers.dev.
- Live staging 12 checks PASS qua Worker Cloudflare thật, gồm JWT/tenant/Data API, BOT signal/draft/case/read/revoke và MFA AAL2 admin. Synthetic fixtures được suspend/ban sau test; không thay live AI/source gate.
- P01-T06 IN_PROGRESS: kiểm tra deployment phát hiện static asset responses bypass Hono middleware nên HTML thiếu CSP và asset dùng cache mặc định. Thêm public/_headers đúng cơ chế Cloudflare Assets, thêm smoke kiểm tra CSP/frame protection/immutable JS; chờ CI/deploy để verify. API no-store/auth/routing/SHA đã PASS.
- release_ready vẫn false: app nền đã online, V1/automation/MCP/pilot chưa nghiệm thu.


### Nhật ký triển khai 29/11/2026 — deploy/security/CI failure gate

- P01-T04/T06 VERIFIED: hai môi trường trỏ đúng Supabase riêng; health/version khớp SHA; API/SPA routes, auth/no-store, CSP/frame protection và immutable JS asset cache PASS trên URLs thật.
- CI main https://github.com/tanoshitest/social-crm-ai/actions/runs/46246317869 và develop https://github.com/tanoshitest/social-crm-ai/actions/runs/46246322133 SUCCESS; deploy tự động https://github.com/tanoshitest/social-crm-ai/actions/runs/46246418926 và https://github.com/tanoshitest/social-crm-ai/actions/runs/46246431521 SUCCESS với SHA 4baafae. Không deploy ngoài GitHub Actions.
- P01-G01/G02/G03 VERIFIED bằng build/checks/real branch push/deploy/smoke. P01-T05 thêm bước preview --dry-run migration trước apply trong workflow; chờ run mới để đóng toàn task/phase.
- CI failure drill: draft PR https://github.com/tanoshitest/social-crm-ai/pull/1 trên nhánh riêng có lỗi TypeScript có chủ đích. Run https://github.com/tanoshitest/social-crm-ai/actions/runs/46246367753: lint SUCCESS, typecheck FAILURE, test/build/E2E SKIPPED, không có deploy cho SHA daf9a4c. PR CLOSED, chưa merge; remote branch thử nghiệm đã xóa, main/develop không nhận lỗi thử nghiệm.
- P02-T03 IN_PROGRESS: kiểm tra source SDK phát hiện PKCE client từ chối fragment callback mặc định của email invite. Giữ Supabase SPA/PKCE cho flow thường; xử lý riêng token_hash invite/recovery qua verifyOtp, fragment invite/recovery qua setSession được Supabase xác minh; xóa credential khỏi URL ngay; lỗi hết hạn hiển thị rõ. Không thêm BFF hoặc endpoint tự nâng quyền.
- E2E callback token_hash thành công/hết hạn đã PASS ở ba viewport (12 E2E gồm regression cũ); bổ sung test legacy fragment callback. Live staging script hiện 13 PASS, thêm generate recovery link không gửi email → verify → đặt password fixture → replay bị chặn. Không đưa activation token vào source/audit/log hoặc email.
- Bản sửa callback và migration dry-run đang chờ CI/deploy; tạo activation link cho super admin sau khi bản sửa online. MFA user vẫn phải tự enroll; provider AI/source live gate và P05–P10 vẫn chưa hoàn tất.

### Nhật ký triển khai 29/11/2026 — P01 hoàn tất, bàn giao activation

- P01-T05 và P01 VERIFIED: CI chính thức main https://github.com/tanoshitest/social-crm-ai/actions/runs/46247176580, develop https://github.com/tanoshitest/social-crm-ai/actions/runs/46247179852 SUCCESS; 33 tests và 15 E2E PASS, lint/typecheck/build/audit PASS.
- Deploy f7d950d4fc4418d1d9ad844e57e79bdfbb829778: https://github.com/tanoshitest/social-crm-ai/actions/runs/46247333693 và https://github.com/tanoshitest/social-crm-ai/actions/runs/46247336827 SUCCESS, gồm preview migration --dry-run → apply → deploy → smoke CSP/asset-cache/auth/routing/no-store/SHA. GitHub Actions tiếp tục là bộ điều phối duy nhất.
- Callback email đã sửa và kiểm thử: token_hash invite/recovery được verify, fragment callback mặc định được xác minh qua Supabase setSession, vẫn giữ PKCE cho flow thường; credential được xóa khỏi URL trước khi render. Link hết hạn có lỗi rõ, không đứng loading. Không thay thành BFF hoặc endpoint tự nâng quyền.
- Live staging script 13 PASS qua Cloudflare/Supabase thật. Kiểm tra bổ sung riêng: account fixture chưa confirm email/chưa có password → admin generate recovery link không gửi mail → verify một lần → user đặt password → login thành công; fixture sau test bị ban. Không dùng fixture để xác nhận MFA của admin thật.
- Bản hiện tại đã online nhưng release_ready vẫn false. Super admin production đã bootstrap, bước user tự đặt password và enroll MFA còn chờ. Activation link/token được bàn giao riêng cho user, không lưu trong source, audit hoặc docs.
- Không đóng P00/P02–P10 bằng việc deploy thành công. Blocker AI/source, SMTP nếu cần gửi mail, branch protection và pilot/restore/runtime/client gate còn mở. P02-T03 chưa tick VERIFIED vì invite/reset/refresh/logout/suspend và vận hành user thật chưa đủ toàn bộ acceptance.

### 29/11/2026 — P02-T05/T06 quản trị workspace (đang kiểm chứng staging)
- User xác nhận hoàn tất MFA. Auth admin GET user production xác nhận email confirmed và TOTP factor verified; không lấy OTP/password của user. User chọn hoàn thiện CRM trước, chưa có AI key.
- Migration 011: human RPC kiểm tra platform role + AAL2, quản trị thành viên/hạn mức, optional self membership khi tạo workspace; invitation state/idempotency/reconciliation; audit cùng transaction. Link/token không lưu database hoặc audit.
- UI quản trị chỉ query danh sách sau AAL2, giữ workspace quản trị khi admin có membership thật; có form thành viên, quota/status, lịch sử và link kích hoạt thủ công một lần. Email SMTP chưa kiểm chứng.
- Local: lint/typecheck PASS; Vitest 37 PASS (16 PostgreSQL/PGlite); admin browser tests 2 PASS ở 1366px; build PASS. Chờ full browser CI, remote migration và live provisioning trước khi tick task.

### 29/11/2026 — P02 staging verified; CRM-first
- aa5e357: CI 46250491365 và Deploy staging 46250661793 PASS, /api/version trả đúng source SHA. Local browser suite 21/21 PASS ở 1366/1440/1920.
- Live Cloudflare + Supabase staging: 14 checks PASS, gồm MFA AAL2 admin, tạo workspace với explicit owner membership, mời thủ công không gửi email, token chỉ ở fragment và dùng một lần, replay không trả lại link, sửa role/quota và suspend chặn phiên đang còn hạn. Audit không chứa token. Fixture users ban/workspaces suspend sau test.
- P02 SMTP email delivery vẫn NOT_RUN, không đóng toàn phase. P03 CRM đang bổ sung form, phân công, nhãn/kết quả, bulk atomic có version, personal saved views, activity complete/reopen và quan hệ học viên/ứng tuyển/cơ hội. AI runtime vẫn tắt theo yêu cầu CRM-first.

### 29/11/2026 — P03 CRM workbench, trước staging
- Migration 012 bổ sung active assignee checks, contact version/identity immutability, guardian relation guard, activity complete/reopen, atomic bulk with replay/version checks, keyset search/filter/sort và export audit. Mutation core chuyển private, public RPC buộc version ở các thao tác nhạy cảm; không sửa migration đã áp dụng.
- CasePatch bỏ default ngầm trên PATCH: đổi giai đoạn không còn xóa tags/custom_fields. Regression test xác nhận payload thiếu trường giữ nguyên dữ liệu; explicit []/{} vẫn được chấp nhận.
- UI: form có owner/tags/custom fields/outcome/reason; domain relations ba ngành; công việc theo timezone; notes/stage history; list/kanban/filter/group/saved view/bulk; contacts sửa có version và tìm/phân trang; CSV hiển thị mọi dòng, tải báo cáo và signal → case.
- Local lint/typecheck và 50 Vitest PASS. Full E2E đạt 39/42, ba lỗi là cùng một nhãn báo cáo CSV bị sai encoding khi ghi file; đã sửa UTF-8 và kiểm thử lại riêng CSV 1366 PASS. Chạy lại full desktop suite trước release; chưa tick phase/gate bằng kết quả chưa chạy.
- Hướng dẫn người dùng: docs/CRM_GUIDE.md. Giới hạn trực tiếp 50 hồ sơ/trang, bulk 50, CSV 100 dòng/256KB, export 1.000; vượt export bị từ chối rõ, không cắt dữ liệu âm thầm. AI/job/automation/MCP/Meta giữ trạng thái chưa bật.
- Kiểm chứng lại sau sửa encoding: full Playwright 42/42 PASS ở 1366/1440/1920, build PASS. Đã xem ảnh quản trị và record form ba ngành. Chuẩn bị đẩy develop để CI/migrate/deploy staging; generated types 012 sẽ lấy từ staging sau khi migration áp dụng.

### 29/11/2026 — CRM staging API gate
- d0bd39a CI 46253324617 PASS (50 tests, 42 E2E). Deploy staging 46253502558 đã migrate 012 và đưa đúng SHA online, nhưng smoke ngay sau deploy nhận SHA cũ nên workflow FAILED; không coi workflow này là PASS.
- Kiểm tra sau propagation: /api/version và smoke trả đúng d0bd39a, API no-store/auth/routing/CSP/cache PASS. Thêm bounded SHA-readiness polling: chỉ PASS khi health/version cùng trả expected SHA; hết cửa sổ chờ vẫn fail, không bỏ kiểm tra provenance.
- Live staging 18/18 PASS trên Cloudflare + Supabase thật, gồm ba ngành, hai application/learner, form contracts, version/bulk rollback, stage required fields, team/owner/tags/filter/sort/cursor, activity, export role gate và CSV provenance/convert/replay. Không gửi email; fixture workspaces suspend/users ban.
- Generated types đã lấy từ schema staging sau migration 012. Bổ sung nhớ workspace theo từng user để reload giữ lựa chọn; query danh sách membership vẫn quyết định workspace hợp lệ. Local browser tạo workspace → owner → reload PASS. Thêm live browser gate qua tài khoản fixture có Auth/MFA thật; đang chờ bản persist-selection được deploy trước khi chạy.
- Bổ sung lookup liên hệ tìm trên database khi tạo/sửa hồ sơ; không bị giới hạn ở 100 liên hệ tải ban đầu. Danh sách case lấy tên contact theo IDs của trang hiện tại. Giữ lựa chọn khi đổi tìm kiếm; local regression browser PASS. Form CRM và CSV sau thay lookup: 2 targeted browser PASS ở 1366. Chờ CI toàn bộ và live browser trên artifact mới.

### 29/11/2026 — P03 VERIFIED, bàn giao CRM-first
- Runtime 3050983: CI 46254205095 PASS (50 Vitest gồm 24 PostgreSQL, 45 desktop E2E), staging Deploy 46254416760 PASS toàn bộ dry-run/migrate/deploy/SHA/security smoke.
- tests/live/supabase.mjs + tests/live/browser.mjs: 19 PASS, run 4bc5e4b9, Cloudflare/Supabase staging thật. Browser không route mocks: tài khoản fixture đã login/MFA thật → admin tạo workspace với owner → contact → case → sửa owner/tags → note → follow-up/complete → reload cùng workspace vẫn giữ nội dung. Đã xem test-results/live-crm-staging.png. Token chỉ trong disposable browser context, không log/ghi file; fixture cleanup suspend/ban hoàn tất, không email.
- P03-T01–T06 và G01–G03 VERIFIED: ba packs v1 dùng cùng core; kịch bản/seed ba ngành tái lập trong live script và demoRows; hai application độc lập, hai learners/guardian, hai sales cases/contact; validation custom fields/relations/required stage, version conflicts, bulk rollback/replay và tenant checks đều đạt.
- P02-T05/T06 và G02/G03 VERIFIED trong phạm vi manual provisioning: super admin AAL2, danh sách/tạo workspace, cấp account/link, role/quota/suspend, audit actor/workspace/action/outcome và explicit self membership. Support access phải là membership được cấp tường minh và có audit, không có tenant bypass. SMTP delivery/T02 và đầy đủ auth lifecycle/T03/G01 còn mở; P02 chưa đóng.
- Dependency ngoại lệ C3 theo yêu cầu CRM-first: P03 dùng auth/RLS/membership/provisioning đã verified; SMTP và live AI/source không nằm trên đường chạy CRM. Không đóng P00/P04–P10 hoặc V1 đầy đủ bằng các synthetic fixtures này.
- Bàn giao: docs/CRM_GUIDE.md; giới hạn import/bulk/export nêu rõ. Commit bằng chứng kế tiếp chỉ cập nhật tài liệu; phát hành cùng runtime đã kiểm chứng bằng pipeline main, không deploy local. Bước tiếp theo là pilot CRM với dữ liệu owner, SMTP/auth lifecycle và các gate AI/runtime còn mở.

### 29/11/2026 — CRM production và hai kiểm tra biên cuối
- a116582 đã deploy staging/production thành công qua 46254895291/46254920138; production /api/version trả đúng SHA/environment. CI main 46254706563 và develop 46254706493 PASS.
- Rà export phát hiện giới hạn trả dòng của PostgREST có thể thấp hơn limit yêu cầu. 0778dec dùng count exact theo tenant và kiểm tra data.length=count; vượt 1.000 trả 422, không tạo CSV bị cắt. CI 46255153878 và staging Deploy 46255429502 PASS. Thêm live fixture 1.001 liên hệ để kiểm chứng giới hạn này.
- SPA xóa mọi query riêng khi Auth chuyển actor, giữ config công khai; ngăn personal saved-view cache từ tài khoản trước còn hiện khi đổi user cùng workspace. Local browser regression PASS. Bổ sung live browser chuyển sang session viewer thật trong cùng workspace, kiểm tra role và private view cache. Chờ CI/live gate trên bản sửa cuối trước khi promote.
- Kết quả cuối trên 1f07488: CI 46255583625 PASS (50 Vitest + 48 E2E), staging Deploy 46255855759 PASS. Live run 8451b546: 19 PASS, bổ sung dataset 1.001 contacts xác nhận oversized export trả 422 và owner → viewer bằng session Auth thật không giữ private filter cache; browser reload/note/task vẫn PASS. Fixture cleanup hoàn tất, không email. Promote cùng runtime lên main; pipeline kiểm tra lại và phát hành theo expected SHA.

### 29/11/2026 — IN_PROGRESS: Muse → CRM → OpenAI
- User yêu cầu tạo API key kết nối https://muse.ai/, Muse thu thập dữ liệu rồi gửi CRM; OpenAI xử lý cả nhu cầu CRM và chủ đề/content.
- Tiếp tục P04/P05 độc lập: onboarding Muse REST Custom Connector, credential/grant rõ ràng, durable jobs/outbox/Queues và structured source analysis có evidence. Live OpenAI/Muse client giữ UNVERIFIED đến khi user cấu hình key và kiểm chứng thật; không dùng mock để đánh connected.
- Migration 013 bổ sung policy/analysis/runtime và lease/accounting RPC chỉ dành service. UI tạo key Muse 3 scopes mặc định, copy connector prompt, chọn key OpenAI VERIFIED và consent; nguồn/analysis/job/usage lưu bền. Đề xuất tạo case/lưu draft cần human, không publish. Có ví dụ bridge không chứa secret tại examples/muse-bridge.mjs và hướng dẫn docs/muse-connector.md.
- Local: 66 Vitest trong bộ hiện tại, 33 PGlite PASS; lint/typecheck/build PASS. Muse UI targeted 1366 PASS (tạo key một lần, default scopes, consent và human case/draft); CI sẽ kiểm tra toàn bộ ba viewport. Cloudflare consumer thực tế đang chờ release gate. Chưa đánh VERIFIED P04/P05 hoặc connected Muse/OpenAI từ mock.
- f5749fd: CI 46263131290 PASS (66 Vitest, 57 E2E). Staging Deploy 46263289237 tạo queue/DLQ và deploy app/consumer thành công, smoke PASS nhưng runtime probe FAILED: Supabase bật safeupdate, singleton UPDATE không có WHERE trả 21000. Runtime vẫn false; không promote. Migration 013 đã áp dụng, sửa bằng migration 014 append-only thêm WHERE id=true; generated types lấy từ schema staging mới. Không cần đổi token CI.
- 61199b0: CI 46263700621 PASS (66 Vitest + 57 E2E). Staging Deploy 46263863142 PASS: migrations 013–014, app/consumer exact SHA, smoke, actual Queues consumption, BOT source ingestion/replay, một activity duy nhất, key revoke và fixture cleanup. Queue job 28c68ad1-32df-4a23-9b14-e247bb411c87 succeeded/attempt 1, fixture suspended. Health app+jobs cùng SHA/environment. CRM live run 8133fd80: 19 checks PASS qua Cloudflare/Supabase/browser thật, không email, fixtures cleanup.
- Local bổ sung regression producer bị gián đoạn: lease outbox hết hạn được claim lại, stale sender không đánh sent thay lease mới, vẫn một job. Muse UI đã PASS targeted cả 1366/1440/1920 và kiểm tra ảnh; raw key chỉ hiển thị một lần. Bản evidence kế tiếp không đổi runtime; phát hành staging rồi production theo exact SHA gate. Live Muse client/OpenAI vẫn UNVERIFIED; không đóng toàn bộ P04/P05 hoặc V1 từ synthetic queue proof.


### Checkpoint marketing/MCP — code và nghiệm thu độc lập

- Đã bổ sung marketing planner/two human approvals, private media, Meta/Sheets/Replicate adapters, signed webhook, scheduler/Workflows, MCP/OAuth consent và Connected Bots; docs cài mới/API key và scripts cấu hình/đóng gói khách. Các phần không cần credential được triển khai độc lập; live gates của P04/P06/P08/P09 không bị bỏ qua.
- CI 46274475028 (6495704): 93 Vitest/SQL/SDK tests + 69 desktop E2E PASS, lint/typecheck/audit/build PASS. Staging 46274236785 đã provision R2/KV/Workflows và apply 015–018; smoke PASS nhưng automation fixture sai thời gian nên release gate FAIL, không có release receipt. Đã sửa fixture; staging 46274731904 đang kiểm chứng.
- Bổ sung 10 task VERIFIED: P00-T05, P02-T02, P04-T01, P04-T02, P05-T01, P05-T02, P05-T03, P05-T05, P05-T06, P06-T07. Bằng chứng: CRM/Auth/admin MFA và 19 live checks trước đó, actual Queue/API key/replay/revoke production 46264673031; vault/ownership/budget/idempotency/domain scope SQL tests trong CI 46274475028. Không dùng các bằng chứng này để đóng live AI/vendor hoặc toàn bộ phase.
- Tiến độ checklist tại checkpoint: 29/70 task VERIFIED (41,4%); task có code nhưng thiếu acceptance vẫn chưa tick. Đây là phần trăm task được nghiệm thu, không phải ước lượng số dòng code.
- Còn thiếu code/acceptance: adapter model discovery/Playground/rotation đầy đủ; Meta OAuth/Lead Ads; brand schema/variant comparison/eval người kiểm; workflow versioning/classify/run diagnostics; privacy/delete/retention/alerts; SMTP lifecycle/load/pilot/restore. Provider bổ sung chưa được chọn. Live AI/Muse/Meta/Sheets/video và host MCP tài khoản đích vẫn UNVERIFIED.
- Tài liệu: docs/INSTALLATION.md, CUSTOMER_GUIDE.md, API_INTEGRATION.md, ACCEPTANCE.md, RUNBOOK.md, IMPLEMENTATION.md. Chưa công bố V1 đã go-live đầy đủ.


### Checkpoint release marketing/MCP đã kiểm chứng staging

- CI 46274740988/46275265237: 94 tests + 69 E2E, lint/typecheck/audit/build PASS. Staging Deploy 46274947710 PASS trên 37365fe; 19 live CRM checks, actual Queue/Muse REST replay/revoke, source-to-case run-now/replay, offline Cron, private R2 và real MCP SDK 2.4.0 connect/read/write/replay/revoke; refresh sau revoke bị chặn. Không gọi AI/Meta/Google/Replicate hoặc gửi email trong gate.
- Generated public types lấy từ staging sau 018; 019–020 chỉ bổ sung private triggers. Migrations 001–020 đã áp dụng staging qua Actions. R2, Workflows và OAuth KV đã provision riêng staging. Workflow có AI/chờ duyệt thật còn cần provider key.
- P06-T01, P08-T04, P09-T01, P09-T02, P09-T03, P09-T04, P09-T05 VERIFIED theo các gate trên; P09 vẫn IN_PROGRESS vì compatibility của các host đích còn UNVERIFIED. Auth/permission tests dùng SDK thật và tài khoản fixture trên endpoint public, không coi là đã kết nối Muse/Grok/ChatGPT/Claude của khách.
- 36/70 task VERIFIED = 51,4% theo số lượng task, không quy đổi dòng code hoặc checkbox gate thành task. Các task nhiều phần chỉ tick khi đạt toàn bộ acceptance. Dữ liệu thật/provider model/SMTP/pilot/restore còn blocker; conditional provider bổ sung chưa chọn vẫn để trống.
- Signed webhook gate bổ sung trong c1bc7bf; release cuối chạy lại CI/staging/production cùng SHA. Bằng chứng cuối cùng là /api/release trên đúng environment với verified=true và run_id trỏ Actions, cùng SHA trong gói source/HANDOFF.json.
