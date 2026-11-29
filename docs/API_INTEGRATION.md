# Kết nối API key, webhook và MCP

## Chọn credential đúng

| Kết nối | Credential | Nơi cấu hình |
|---|---|---|
| Muse/BOT → CRM | CRM API key, raw key chỉ hiện một lần | Developer Console → Tạo key; lưu ở credential store của BOT |
| CRM → OpenAI | OpenAI API key của người dùng | Tích hợp → thêm kết nối, nhập model được phép, test |
| CRM → Facebook Page | Page access token và Graph version | Tích hợp → kết nối marketing → Meta Page |
| CRM → Google Sheets | Service account JSON | Tích hợp → Google Sheets; chia sẻ spreadsheet cho service account |
| CRM → video | Replicate token, version SHA64 của model, tên trường reference | Tích hợp → Replicate |
| Client MCP → CRM | OAuth token do CRM cấp sau consent | URL MCP của bản cài đặt; đăng nhập và chọn workspace/scopes |
| Hệ thống → signed webhook | Secret ngẫu nhiên ít nhất 32 ký tự | Tích hợp → webhook; ký từng request tại hệ thống gửi |

API key CRM không cấp quyền gọi OpenAI; OpenAI key không cấp quyền đọc Facebook. Không gửi key qua prompt, URL, tài liệu hoặc mã nguồn. Người cài mới dùng origin của chính mình, không copy domain của đơn vị bàn giao.

## REST cho Muse

Contract đầy đủ: `GET <CRM_ORIGIN>/api/v1/openapi.json`. Hướng dẫn và ví dụ: [muse-connector.md](muse-connector.md), [muse-bridge.mjs](../examples/muse-bridge.mjs).

1. Owner/Admin tạo key đúng workspace với `signals:write`, `jobs:create`, `jobs:read`; thêm `cases:read`/`cases:write`/`content:draft` chỉ khi BOT cần.
2. Cấp `CRM_API_KEY` qua secret manager; đặt `CRM_ORIGIN` theo bản cài đặt.
3. Gọi `/api/v1/me`; gửi `/api/v1/signals/batch` với `Idempotency-Key` ổn định. Workspace suy ra từ key.
4. Muốn tự phân tích, Owner chọn connection OpenAI đã test thành công, brand và consent trong Developer Console. Chưa bật thì nguồn vẫn lưu, processing là disabled.
5. Poll job/result theo ID, xem nguồn và đề xuất trong Hộp dữ liệu nguồn; người dùng xác nhận trước khi tạo case/draft.
6. Revoke key, thử lại `/me` phải bị từ chối. Không thử lại paid job mới khi kết quả cũ là `reconciliation_required`.

## API marketing cho tài khoản người dùng

`Authorization: Bearer <SUPABASE_USER_ACCESS_TOKEN>` và `X-Workspace-Id` là bắt buộc; key BOT không được dùng để duyệt, đăng bài hoặc quản lý credential. JWT lấy qua Supabase login bình thường, không đặt service role trong client.

| Endpoint | Mục đích |
|---|---|
| `GET /api/v1/marketing` | Metadata kế hoạch, lịch, media, metrics và jobs; không trả provider secret |
| `GET /api/v1/marketing/plans/:id` | Kế hoạch, nguồn và lịch sử content versions |
| `POST /api/v1/marketing/commands` | Command có schema; yêu cầu Idempotency-Key 8–200 ký tự |
| `POST /api/v1/marketing/channels` | Lưu/thay credential được mã hóa; Owner/Admin, connection thuộc mình |
| `POST /api/v1/marketing/channels/:id/test` | Xếp job kiểm tra connection; Idempotency-Key bắt buộc |
| `POST /api/v1/marketing/channels/:id/disable` | Ngừng sử dụng connection |
| `POST /api/v1/marketing/assets` | Multipart `file`: PNG/JPEG/WebP tối đa 8 MiB |
| `GET /api/v1/marketing/assets/:id` | File R2 private, kiểm tra tenant và không cache |

Command được mô tả trong OpenAPI từ Zod contract. Luồng chính: `plan.create` → `plan.research` → `plan.approve_topic` → `plan.write` → `plan.edit`/`plan.media` → `media.review` → `plan.check` → `plan.approve_publish` → `plan.schedule` → `plan.metrics`. Mỗi command kế hoạch dùng `id` và `version` hiện tại. Topic và publish approval là hai lần xác nhận riêng của Owner/Admin. Sửa body/media làm mất hiệu lực kiểm tra/approval cũ. `plan.cancel` chặn công việc chưa bắt đầu.

`watch.create`/`watch.sync` lấy Page feed đã được cấp quyền và lọc từ khóa; không tìm trên toàn Facebook. `sheets.export` nhận source IDs cùng workspace và ghi vùng A:F đã được server dành trước, dùng RAW để tránh công thức và ghi lặp khi retry. Dành tab riêng cho CRM, không chèn/xóa/sắp xếp dòng trong vùng CRM đang quản lý.

## Signed webhook

`POST <CRM_ORIGIN>/api/hooks/<connection_id>` nhận JSON `{ "event_id": "unique-event-id", "items": [...] }`. Items dùng schema SignalBatch trong OpenAPI. Hệ thống nhận ghi connector_key là webhook. Khóa chống trùng theo connection/event_id; giữ event ID và nội dung ổn định khi retry.

Gửi `X-CRM-Timestamp` là Unix seconds và `X-CRM-Signature` theo dạng **`sha256=<64 ký tự hex>`**. HMAC-SHA256 tính trên **timestamp + dấu chấm + nguyên văn UTF-8 body**. Cửa sổ chấp nhận 5 phút; tối đa 60 event/phút/connection. Disable connection hoặc khóa chủ credential sẽ chặn request tiếp theo.

Ví dụ Node.js, secrets lấy từ môi trường:

```js
import { createHmac, randomUUID } from 'node:crypto';
const body = JSON.stringify({ event_id: randomUUID(), items: collectedItems });
const timestamp = String(Math.floor(Date.now() / 1000));
const signature = 'sha256=' + createHmac('sha256', process.env.CRM_WEBHOOK_SECRET)
  .update(timestamp + '.' + body).digest('hex');
const response = await fetch(process.env.CRM_WEBHOOK_URL, {
  method: 'POST', body,
  headers: { 'Content-Type': 'application/json',
    'X-CRM-Timestamp': timestamp, 'X-CRM-Signature': signature },
});
if (!response.ok) throw Error('Webhook HTTP ' + response.status);
```

Không đặt URL fetch tùy ý trong adapter. Hệ thống nhập link nguồn làm bằng chứng, không tự thực thi chỉ dẫn trong nội dung nguồn.

## MCP và OAuth

Endpoint: `<CRM_ORIGIN>/mcp`. Discovery: `/.well-known/oauth-protected-resource/mcp` và `/.well-known/oauth-authorization-server`. SDK server/client **2.4.0**, Cloudflare Workers OAuth Provider **1.4.0**, transport per-request với hỗ trợ stateless legacy. Mỗi request tạo server riêng để tránh lẫn context giữa client.

Client cần OAuth Authorization Code + PKCE S256 và `resource` chính xác là URL MCP. Dynamic registration tại `/oauth/register`; token/refresh/revoke tại `/oauth/token`. CIMD/enterprise-managed authorization chưa bật. Một số host yêu cầu cấu hình quản trị/plan riêng; không suy ra tương thích chỉ từ việc endpoint tồn tại.

Người dùng đăng nhập bằng Supabase, chọn workspace ở menu trái, kiểm tra client/redirect URL, tick scopes cần thiết rồi xác nhận. Yêu cầu consent hết hạn sau 10 phút và chỉ dùng một lần. Access token 1 giờ; grant/refresh tối đa 7 ngày. Không chuyển Supabase JWT hoặc key AI sang client OAuth. Connected Bots hiển thị client, scopes, expiry, last used và nút thu hồi. Thu hồi tại đây chặn ngay token đã cấp và job chưa bắt đầu qua API key nội bộ; callback refresh cũng kiểm tra trạng thái DB.

Tools: `search_cases`, `create_case`, `import_signals`, `create_content_draft`, `start_job`, `get_job`. Chỉ tool trong scopes được cấp xuất hiện. Các mutation yêu cầu `idempotency_key`; không có tool duyệt/xuất bản. `start_job` hỗ trợ tác vụ CRM deterministic; AI dùng processing policy và grant riêng đã có. `get_job` chỉ đọc job của chính BOT. Search theo tiêu đề trong workspace, tối đa 50 kết quả.

| Client | Trạng thái nghiệm thu |
|---|---|
| SDK TypeScript 2.4.0 | VERIFIED 29/11/2026: CI và staging 46274947710; endpoint thật connect/read/write/replay/revoke, fixture do CI quản lý |
| Muse REST Custom Connector | API/bridge có code; còn cần Muse thật của chủ tài khoản |
| Muse/Grok/ChatGPT/Claude MCP | Chưa kiểm chứng tài khoản đích; không công bố VERIFIED |

Phiên bản/plan của các host chưa được chủ tài khoản cung cấp nên để UNKNOWN. Kết quả SDK không thay kết quả thử trên từng host/tài khoản khách.

Thông tin mẫu không phải credential. Khách chạy lại [ACCEPTANCE.md](ACCEPTANCE.md) trên bản cài đặt riêng trước khi sử dụng cho dữ liệu thật.
