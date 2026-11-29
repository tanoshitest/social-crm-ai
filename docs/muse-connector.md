# Muse → Social CRM → OpenAI

In a workspace where you are Owner/Admin, open **Developer Console**, create an API key for Muse, and store it in Muse's Secure Credentials Store. The raw key appears once. Default scopes: `signals:write`, `jobs:create`, `jobs:read`. Revocation takes effect on the next request and is rechecked before queued processing. These keys are unrelated to OpenAI credentials.

Use **Copy hướng dẫn gửi Muse** to ask Muse to create a REST Custom Connector. Muse collects the sources you authorize; CRM receives the records. This release does not claim a verified MCP connection or unrestricted social scraping.

- Production origin: `https://social-crm-ai.tanomorivietnam.workers.dev`
- Base path: `/api/v1`; OpenAPI: `/api/v1/openapi.json` (public, no credential needed).
- Authentication: `Authorization: Bearer <CRM_API_KEY>`; workspace is fixed by the key.
- Test: `GET /api/v1/me`; ingest: `POST /api/v1/signals/batch` with `Idempotency-Key`.

```json
{
  "items": [{
    "connector_key": "bot",
    "external_namespace": "muse-social",
    "external_id": "stable-source-id",
    "item_type": "post",
    "text": "Original source text",
    "source_url": "https://example.com/post/stable-source-id",
    "observed_at": "2026-11-29T00:00:00Z",
    "declared_source": "Muse"
  }]
}
```

Send at most 10 records per connector batch. Keep namespace, external ID and item type stable across reruns. Repeat the same idempotency key and identical body after network errors. CRM saves the original text, URL and observation time; declared sources are not treated as verified provenance. Automatic analysis uses the first 1,500 characters of each source, up to 10 sources per job, plus the chosen brand snapshot.

In **Tích hợp**, add your own OpenAI key, enter an available model supporting structured outputs, then test the connection. A real successful test is required for `VERIFIED`; a test uses provider tokens. In **Developer Console**, select the Muse BOT, your verified connection and optional brand profile, then explicitly enable automatic analysis and save. Without this setting, Muse ingestion still works and processing remains `disabled`. No implicit provider connection is chosen.

Both outputs are available in **Hộp dữ liệu nguồn**: needs/lead suggestions with scores and reasons, and source-based topics/content drafts. Creating a case requires human confirmation. Saving a content suggestion creates a draft for normal review. Nothing is automatically sent to customers or published.

Ingestion responds with `processing.status` and `processing.jobs[]`. For each job, poll `GET /api/v1/jobs/{job_id}`; after success, retrieve `GET /api/v1/analyses/{analysis_id}`. A BOT can read only its own jobs and analyses. `blocked` retains the source data; `reconciliation_required` holds the reservation because provider billing is uncertain. Review usage before manually initiating another analysis. `source_ids`, prompt version, model, brand snapshot, job steps and usage are persisted for traceability.

An optional bridge is [examples/muse-bridge.mjs](../examples/muse-bridge.mjs). Muse may run it in its VM with `CRM_API_KEY` supplied through its credential store and a JSON file of the collected sources. The bridge retries ingestion safely and logs IDs/status only, never credentials or full source content. It does not collect social data itself.

## Release gate

GitHub Actions creates only the mapped staging/production queues and DLQs, deploys the consumer before the producer, and verifies the exact worker SHA. A synthetic fixture proves actual queue consumption, exactly one activity, replay and revocation without calling OpenAI or sending email. Failure disables the runtime; producer outbox entries remain durable. Production requires the exact SHA already deployed to staging. Model calls remain gated by each owner's successfully tested connection and explicit BOT grant. Unknown provider outcomes are held for reconciliation, never retried automatically. Cron recovers undispatched outbox entries; expired leases prevent duplicate paid work. Other workflow scheduling and MCP remain disabled pending their own gates.

Live Muse requests and live OpenAI analysis remain **UNVERIFIED** until a real Muse connector and the owner's provider key are tested. Mock tests and queue probes do not satisfy those gates.

Official Muse guidance: [Connect your apps to Muse](https://www.meta.com/en-gb/help/superintelligence/1687253048996149/).
