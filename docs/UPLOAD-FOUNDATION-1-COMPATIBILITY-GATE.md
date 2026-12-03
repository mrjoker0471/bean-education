# UPLOAD-FOUNDATION-1 — Compatibility Gate and Design Record

Status: implemented on `feat/upload-foundation-1` (base: `main` @ `4da3296a7352be5647ad25461087efcf38707fea`)
Mandate: `docs/PRODUCT-CONSOLIDATION-AUDIT.md` §2.3 row P2 —

> Three divergent upload implementations (materials XHR-progress, PYQ JSON-parse, expert evidence FormData) | Different transports (multipart + progress / client-parsed JSON / raw FormData). A shared uploader is a refactor with real regression surface across three flows — follow-up

This milestone is that follow-up, executed as a **contract-preserving consolidation of low-level mechanics only**.

---

## 1. Compatibility gate — full inventory (as inspected on main `4da3296`)

### 1.1 Materials upload — multipart/XHR-progress

| Contract element | Value (exact) |
|---|---|
| Endpoint / method | `POST /api/materials` |
| Request body | `multipart/form-data`, fields `guestId` (8–64 chars), `file`, optional `title`, `examLabel`, `subjectLabel`, `topicLabel` |
| Transport | XHR with `upload.onprogress` → integer 0–100, only when `lengthComputable` |
| Authentication | **None (by design)** — identity is the `guestId` form field; ownership = `StudyDocument.guestId` match |
| CSRF | None on this route (guest flow, no session) |
| Size validation | Header guard `content-length > MAX_UPLOAD_BYTES + 512 KiB` → 413; `file.size` → 413; buffered re-check → 413; `MAX_UPLOAD_MB` = env `RIISHE_MAX_UPLOAD_MB` ?? 15 |
| Type validation | Magic bytes `%PDF-` plus the historical ≥8-byte minimum → else 415 verbatim `"This is not a valid PDF file. Riishe currently supports PDF uploads."`; empty file → 400 |
| Duplicate semantics | sha256 `contentHash` + per-guest lookup → `200 {documentId, duplicate:true}` (fires **before** quota reservation) |
| Quota | `reserveQuota(guestId,'analyse')` — durable 30/hour window → 429 verbatim `"Hourly analysis limit reached (30/hour) — please try again later."` |
| Storage | `db/uploads/{uuid}.pdf`, mode 0600, file written before row, compensating unlink, orphan sweep on GET |
| Response | `200 {documentId}` / `{error}` envelope on 400/413/415/429/500 |
| Progress / cancel / retry | Progress yes; **no cancel UI**; retry via `POST /api/materials/{id}/retry` (409 honesty messages, 429 quota); 4 s list polling while processing |
| Tests | NEW: `tests/unit/materials-upload-route.test.ts` (11 route-level contract tests); indirect via `tests/unit/ops2-*.test.ts` |

### 1.2 PYQ import — client-parsed JSON

| Contract element | Value (exact) |
|---|---|
| Endpoint / method | `POST /api/pyq/import` |
| Request body | `application/json`: `paperTitle(3..200)`, `fileName(1..200, provenance string — file bytes never transmitted)`, `examSlug(1..120)`, `examLabel/stageLabel/subjectLabel ≤200`, `year(1990..2035)`, `session ≤100`, `sourceCitation ≤500`, `items(1..500)` |
| Transport | `fetch` via `jsonFetch` — no multipart part, no progress |
| Authentication | Session cookie `bean_session` + `requirePyqCurator()` → 401/403 |
| CSRF | `sameOrigin(req)` → 403 `'Invalid origin'` (the only flow with an explicit origin check) |
| Validation | Zod schema; per-row validators (text 10..2000, options 2..6 × ≤500 chars, correctIndex, difficulty enum); unknown exam → 400; per-row FK failures fail the row, not the batch |
| Storage | No file storage — `Question` rows (`PYQ_UNVERIFIED`/`UNVERIFIED`) + `PyqImportBatch` audit-first |
| Response | `200 {batchId, totalRows, createdCount, duplicateCount, failedCount, errors[{row,error}]}`, errors capped at first 20 |
| Progress / cancel / retry | None by design; re-import is idempotent via normalized-text hashing |
| Tests | `tests/unit/pyq-import-route.test.ts`, `tests/unit/pyq-helpers.test.ts`, `tests/unit/pyq-review-route.test.ts`, `tests/unit/pyq-candidates-route.test.ts` |

### 1.3 Expert credential-evidence upload — FormData via fetch

| Contract element | Value (exact) |
|---|---|
| Endpoint / method | `POST /api/ci5/reviewers/me/evidence` (plus `GET` metadata list, `GET/DELETE /{evidenceId}`) |
| Request body | `multipart/form-data` (browser-set boundary, no explicit content-type), fields `kind` ∈ `CV|CERTIFICATE|LICENCE|EMPLOYMENT_RECORD|PUBLICATION|REFERENCE|OTHER`, `file` |
| Transport | plain `fetch` with FormData body |
| Authentication | Session cookie + `requireStudent()` → 401 `'Sign in required'`; ownership resolved server-side (`uploadedByStudentId`) |
| CSRF | **No `sameOrigin` call on this route today** — preserved as-is; adding one would be a security-contract change requiring separate owner approval, not part of this consolidation |
| Rate limit | `rateLimited(clientKey(req,'ci6-evidence:{student.id}'), 12, 60×60_000)` → 429 verbatim, evaluated before any parse/write |
| Size validation | Header guard `EVIDENCE_MAX_BYTES + 64 KiB` → 413; `file.size` → 413; `EVIDENCE_MAX_BYTES` = 10 MiB |
| Type validation | `kind` whitelist → 400; magic-byte sniff (PDF/PNG/JPEG) → 415 verbatim `"unsupported evidence content — only PDF, PNG and JPEG are accepted (validated from file content, not the declared type)"` |
| Storage | `db/evidence/ev_<uuid><ext>`, write 0600 + chmod 0600, path-escape guard, sha256 retained after purge |
| Response | **201** `{evidence:{id,kind,fileName,byteSize,sha256,mimeType,retentionState,createdAt}}` / `{error}` envelope |
| Progress / cancel / retry | None by design (spinner only); delete/purge instead of retry |
| Tests | `tests/unit/ci6-expert-applications.test.ts` (route-level, real DB: 0600 + sha256 + metadata-only audit, 415/413/401, path privacy, cross-account, rate limit, withdrawal purge) |

### 1.4 Adjacent flows (inventoried, deliberately out of scope)

- `POST /api/academic/import` — sibling of PYQ (JSON, sameOrigin, curator role); no file bytes; untouched.
- Organization resources — URL-only, no file bytes; untouched.
- `GET /api/materials/{id}/file` (Range-capable owner streaming) and the admin evidence read path — download plumbing, untouched.
- CLI/e2e consumers (`scripts/e2e-riishe-upload.ts`, `scripts/pyq-import.ts`, `scripts/ci6-walkthrough-browser.sh`) — keep hitting the same unchanged endpoints.

---

## 2. Design decision — what was shared, what was deliberately NOT merged

**Verdict: safe consolidation IS demonstrable, but only at the primitive level.** The divergent parts (auth wiring, response envelopes/status codes, quota vs rate-limit models, storage naming, the PYQ "no bytes on the wire" design) live at the route/view layer and were not moved.

### 2.1 New shared modules

**Client — `src/lib/upload/client.ts`**
- `buildUploadForm(fields, file, fileField='file')` — FormData assembly; `undefined` fields skipped; name-addressed parts.
- `uploadProgressPercent(e)` — integer 0–100, null when not lengthComputable (the historical guard).
- `uploadErrorMessage(body, status, fallback?)` — verbatim `body.error` surfacing with per-transport fallbacks.
- `parseResponseJson(res)` — tolerant `res.json().catch(() => ({}))`.
- `xhrUpload({url, form, onProgress, isSuccess, xhrFactory})` — XHR transport adapter: historical messages verbatim (`Upload failed (status)`, `Network error during upload`, `Upload cancelled`); `isSuccess` expresses the materials flow's strict `documentId` predicate at the flow layer.
- `fetchFormUpload(url, form)` — fetch-FormData adapter with the evidence flow's lowercase `upload failed (status)` fallback.
- `formatBytes(n)` — the B/KB/MB formatter previously duplicated in `materials-view`.

**Server — `src/lib/upload/server.ts`** (pure; no db/auth/env imports — safe under bun `mock.module`)
- `sniffUploadMime(bytes)` — PDF/PNG/JPEG magic-byte sniffing (client MIME never trusted).
- `contentLengthExceeded(req, maxBytes, overheadBytes)` — pre-buffer header guard.
- `sha256Hex(bytes)` — the persisted content identity.
- `writeRestrictedFile(absPath, bytes)` — 0600 write + explicit chmod 0600.

### 2.2 Call-site migrations (behavior-identical)

| Site | Change |
|---|---|
| `src/lib/api.ts` `uploadMaterial` | inline XHR promise → `buildUploadForm` + `xhrUpload` with `isSuccess: body => Boolean(body.documentId)`; truthy-field semantics preserved (`meta.title || undefined`); endpoint, field names, progress, messages unchanged |
| `src/app/api/materials/route.ts` POST | header guard / magic check / hash / file write → shared primitives; the **historical ≥8-byte minimum is kept verbatim** (a short `%PDF-` prefix is still refused 415); all status codes and messages byte-identical |
| `src/lib/ci/fleet/applications.ts` | `sniffEvidenceMime` now delegates to the shared sniffer (byte-identical signatures, export retained); `recordEvidenceUpload` uses `sha256Hex` + `writeRestrictedFile`; error copy, statuses, `storagePath` conventions untouched |
| `src/components/bean/views/expert-apply-view.tsx` | inline FormData+fetch → `buildUploadForm` + `fetchFormUpload`; toasts and verbatim error surfacing unchanged |
| `src/components/bean/views/materials-view.tsx` | local `formatBytes` → foundation import (identical semantics, locked by tests) |

### 2.3 Deliberately NOT consolidated (and why)

| Dimension | Reason |
|---|---|
| Auth/session wiring (materials guestId-only vs evidence session vs PYQ session+origin+role) | Security contracts, not mechanics; changes require separate owner approval |
| Response envelopes and status codes (200 vs 201; `{documentId}` vs `{batchId,…}` vs `{evidence:{…}}`) | Asserted by existing suites and shown verbatim in UI |
| Quota (durable JobQuota 30/h, reserve-before-write) vs rate limit (in-memory 12/h evidence limiter) | Different reservation models with different durability semantics |
| Storage naming/layouts (`db/uploads/{uuid}.pdf` vs `db/evidence/ev_*.ext`) | `ops2` backup/restore + path-portability drills hard-reference them |
| PYQ transport (JSON only, `fileName` as metadata string) | By design — no file bytes on the wire; a multipart path must not be invented here |
| Materials cancel UI (none today; `onabort` reject remains unreachable) | Adding cancellation would be a UX change, out of scope ("no silent progress/cancellation behavior changes") |
| Evidence view's inline `KiB` size label (`expert-apply-view.tsx`) | User-visible text; left untouched to avoid any UI change |

### 2.4 Documented non-contract notes (transparent)

1. **Multipart part order**: `uploadMaterial` previously appended `guestId, file, then optional labels`; via `buildUploadForm` the order is now `guestId, labels, file`. Every route reads parts **by name** (`form.get(...)`), so this is not an observable contract change; recorded here for completeness. The evidence flow's part order (`kind`, `file`) is unchanged.
2. **Materials file write now also `chmod`s 0600** (`writeRestrictedFile`), where before only `writeFile({mode: 0o600})` was used. The effective permission is the same intended 0600 ("owner rw only") — chmod removes dependence on the process umask. No route, response, or test-visible behavior changes.

---

## 3. Verification evidence

| Check | Result |
|---|---|
| New foundation unit tests (`tests/unit/upload-foundation.test.ts`) | 28 pass — primitives + verbatim historical messages locked |
| New materials route contract suite (`tests/unit/materials-upload-route.test.ts`) | 11 pass — stable across repeated runs |
| Full regression (`bun test --isolate`) | final branch state: **2227 pass / 0 fail / 1 pre-existing environment skip** across 159 files (2216 pre-CP-3 + the 11 new materials route contract tests; baseline before this branch: same suite green at 2216) |
| Affected suites re-run (`ci6-expert-applications`, `ops2-path-portability`, `ci6-credential-verification`, `roles`) | 90 pass / 0 fail |
| TypeScript (`bun x tsc --noEmit`) | clean |
| ESLint (`bun run lint`) | clean |
| Production build (`bun run build`) | **Could not execute locally**: this sandbox has 4 GB RAM and the Turbopack build is OOM-killed (exit 137), reproducibly, also with a constrained heap. The authoritative build gate is the CI `quality` job (`bun run build` on the PR head) and is verified remotely on the exact head before review. The local build attempt is recorded, not claimed as passing. |
| Browser journeys | The three flows keep their exact endpoints, payloads and UI mechanics; no view redesign. `scripts/ci6-walkthrough-browser.sh` and `scripts/e2e-riishe-upload.ts` remain valid unchanged consumers of the same contracts. |

---

## 4. Result

Every contract enumerated in §1 is preserved and now additionally **pinned by tests** (the materials route was previously untested at route level — that gap is closed). If a future change needs to alter any item in §1, it must be treated as a contract change with owner review — not as a refactor.
