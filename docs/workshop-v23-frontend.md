# Workshop V2.3 frontend integration and acceptance

Branch `feat/workshop-production-v23`, based on the previously tested frontend stage and the reviewed Image2CAD API V2.3 + Workshop Platform V2.3 contracts. This branch is a release candidate, **not a PROD sign-off**.

## Integration

- `src/shared/stage-http.ts` is the singleton Axios instance and exact route whitelist. All actual V2.3 browser business calls are POST under `/api/v1/`. Model-provider interactive routes (`image/segment`, `video/*`) never receive the Workshop bearer or workspace selector. Worker-only reconstruction routes cannot be requested by the browser client.
- Official-site integration: before mounting the frontend, provide an in-memory `window.workshopIdentity = { getToken: () => ... }` (or the exported `configureWorkshopIdentity` function, if embedding this module directly). The callback must return the current official bearer; no token in URLs, localStorage, demo defaults or hard-coded production credentials. When unavailable, the app rejects authenticated calls before the network. The same-origin gateway is responsible for official access control for the otherwise token-free interactive model endpoints; it must strip its cookie/token from calls to the provider.
- `X-Workspace-Id` is explicitly taken from the authorized workspace selector, not a claim of identity. Team switching scopes queries and cancels previous requests. Admin and write controls depend on verified `access/context` permissions. The server remains authoritative.
- HTTP non-200 is an error toast. HTTP 200 with nonzero `code` is a warning toast displaying the exact English message. Binary preview JSON errors follow the same interceptor. PNG payloads are bounded, signature-checked, decoded for six-view gallery readiness, converted to short-lived object URLs, and revoked on cleanup. No GLB/URDF download endpoint is exposed.
- Image/media generation preserves original file bytes, media SHA-256, frozen mask and selected revision. Video preview uses browser `requestVideoFrameCallback` mediaTime normalized to its first display sample and server PTS table, not requested seek time or assumed FPS. Video propagation is explicitly confirmed and requires sixteen distinct matching masks before job creation; old/session results do not carry across a source change. Stable UUIDs are retained on upload/retry/decision uncertainty. UI task state matches the eight phases; list uses the server summary and filtered paging, details refresh independently, and active polling suspends while hidden.
- Asset list, preview/import/rename/delete, Robot Library facet search, taxonomy creation/query, upload and visibility use canonical routes. Asset writes use revision CAS; the editor submits complete scenes with current asset revisions/pins, frameSeq, native joint presets and dimensions, and reopens saved assembly/model assets. Six preview frames are kept pixel-only. Protected thumbnail reads are lazy. Registration handoff is restricted to authorized real members; local fallback is a preview, not a registration mutation. Initial revision `0` is valid.
- The V2.3 task/catalog/library shell reuses the approved Workshop rail/header style and the editor retains the tested pointer interaction. Standalone demo remains separate, using its deterministic fixture transport and original artwork.

## Actual validation on Windows

| Check | Result | Boundary |
| --- | --- | --- |
| `npm ci --no-audit --no-fund` | 56 packages installed | lockfile |
| `npm run check` | Prettier, TypeScript, 31/31 unit tests passed | Includes old deterministic demo/unit fixtures and V2.3 transport rules |
| `npm run build` | production Vite build passed | standalone and demo artifacts |
| `node tests/e2e/v23-contract.test.mjs` | passed in real Chrome | explicit same-origin mocked contract: original image multipart bytes/SHA, no bearer on A, scoped bearer on C, six PNGs, exact UUID replay after HTTP failure, exact English 200/nonzero warning |
| `node tests/e2e/v23-real-platform.test.mjs` | passed in real Windows Chrome | actual Vite / API / disposable PostgreSQL + MinIO + VTK Render fixture; generated GLB import, protected six-view preview, model open and calibration overwrite, assembly save and reopen; native URDF revolute slider (radian to degree), overwrite, reopen persisted nonzero angle; all requests POST canonical; synthetic identity only |

The actual local integration command requires the explicitly disposable fixture (`WORKSHOP_V23_BROWSER_FIXTURE=1`, `WORKSHOP_V23_BROWSER_TOKEN`, `WORKSHOP_API_PORT`, `WORKSHOP_V23_BROWSER_PORT`); no production token or credential is checked in. The E2E client starts/stops its own Vite server and Chrome. The backend fixture is externally managed and must be destroyed by its owner. Actual browser fixture rerun used final durable creation-fence API, real native GLB/URDF and VTK. It found a render/save overlap (HTTP 503); the editor now prevents Save/Preview while a frame is outstanding, and the rerun passed. Frame requests and writes are distinguished; failed saves are never treated as successes.

## Additional boundary acceptance

- `v23-editor.test.mjs`: synthetic canonical catalog pagination, nonmodal source preview before explicit Add, native URDF joint preset, angle editing, approximate-frame badge and measurement disabled on proxy, historical assembly save/reopen, no uncaught browser errors. Editor groups own single/imported assembly sources and Robot Library category/vendor, enables load more only for additional pages.
- `v23-workspace.test.mjs`: synthetic official admin context with no default and multiple teams: chooser blocks premature scoped requests, foreign read-only workspace denies editor access, own team enables writes; workbench import CTA reaches the canonical dialog via `/models?import=1`, preserving scope and language.
- `v23-locales.test.mjs`: all 18 actual Chromium locale routes resolve new copy; default Taiwan zh-TW, ar-SA RTL, placeholder invariants, no page errors. Existing translations reused; local frontend notices translated, external business and HTTP messages remain verbatim.
- Approximate frame or stored preview metadata is labeled; exact point measurements are unavailable against an explicitly simplified frame. No authoritative original model geometry is changed. Actual dense proxy acceptance was subsequently verified below against the final single-CPU Render container.

## Dense scene actual browser acceptance (final API + Render)

tests/e2e/v23-dense-real.test.mjs creates two isolated, indexed ripple-grid GLBs with 1,280,000 and 1,008,200 original triangles (each <32 MiB), imports via browser, assembles, saves and reopens. Official identity is synthetic; PostgreSQL/MinIO/Renderer are real disposable services. The final Render container had CPU limit 1, memory limit 1 GiB, inflight=1.

| Operation | Original triangles | Display triangles | Actual browser wall time |
| --- | ---: | ---: | ---: |
| Single dense source interaction | 1,280,000 | 750,000 | 1.524 s |
| Combined dense scene | 2,288,200 | 983,040 | 9.736 s |
| Save dense assembly | 2,288,200 | display proxy | 4.437 s |

Both prior browser uploads returned business code 0 and visible catalog cards; the resumed test reused these exact synthetic assets, avoiding repeated CPU/MinIO work. The first attempt encountered Chromium DevTools response-cache eviction on an upload >20 MiB, and a second attempt timed out waiting for a frame response. The final bounded resume passed with actual in-page XHR receipts and per-stage diagnostics; optional WORKSHOP_DENSE_REUSE=1 only resumes the latest synthetic Dense-* pair in an explicitly disposable fixture.

The over-5s frame displayed localized loading feedback; original model unchanged badge and exact-measurement-disabled guidance were visible. Save and reopen preserved both exact original asset IDs, revisions and assembly pins. The saved card also labeled approximate display. No uncaught page errors; all API requests POST under /api/v1/. This is one browser scenario, not a concurrency/SLO guarantee. Cold dense scenes may take around 10s even with proxy; no instant response claim.

Scene-only leaf removal allows reducing dense assemblies without deleting source assets; attached parents are protected until their children are removed. Synthetic Chromium regression identified overlapping side-panel/canvas hit areas caused by legacy global section/aside layout rules. V2.3 editor now owns its flex-column and grid tracks; the actual browser removal test passes.

## Release gates / remaining work

- Real official SSO/token verifier, gateway upstream segmentation ACL, real Image2CAD/Text2CAD generation and six-view asymmetric model fixtures remain unverified. Synthetic actual-browser media test covered image only, not real video decode/dedup/propagation, nonzero PTS or VFR/edit-list cases. Run those against the deployed provider before release.
- The real local browser E2E includes native self-contained URDF joint changes and GLB. Multi-file vendor URDF/7z import and overwrite are checked by server integration tests and still require exhaustive browser/real provider coverage. Cross-team admin checked with synthetic browser context; official live SSO roster and formal registration remain unverified.
- Targeted canonical browser fixture replacements now cover generation/queue, native editor, workspace, and locales. Historical scripts asserting old endpoints remain historical; do not treat them as V2.3 release gates without fixture migration. Full screenshot-by-screenshot v2 parity, all historical copy, comprehensive accessibility/mobile/Edge checks, and real K8s/prod quota/load remain separate verification. API error English is intentional. Do not claim 1:1 production visual parity from these tests.
- Common config lifecycle/runtime configuration API exists server-side; this frontend exposes taxonomy query/create, library upload/publish and reference at upload. Dedicated arbitrary config CRUD/runtime administration and existing-library reference edit UI are still separate admin integration work.
## 2026-12-23: editor request backpressure regression

The earlier 100ms debounce aborted a superseded browser request, but that could not guarantee the synchronous Render worker had stopped its CPU computation. With editable numeric fields, a 5–8s frame could therefore be followed by redundant overlapping requests. The editor now uses one active frame transport and one replaceable pending frame, keeping the active connection until it settles, skipping obsolete responses by effect cancellation/frame sequence, and sending only the newest pending pose. Browser unmount aborts active transport and drops queued work. No automatic retries or arbitrary delays; single/scene measurement, exact/approximate contract, original pins and history semantics unchanged. This is per editor instance, not a global rate limit (server admission remains necessary).

- 38/38 unit tests and production TypeScript/Vite build passed, including 100 submitted pending edits collapsed to one, stale pending cancel, and failure/unmount recovery.
- Actual Chromium with a deterministic slow HTTP fixture: user typed X=1 (response held), then 10 and 100, waiting beyond the debounce period each time. Only the X=1 HTTP request arrived while the response was held; after release, only X=100 arrived. No overlapping frame requests. Existing slider/pointer/rotation/attachment/undo/redo sequence passed (31 frame requests), no API mutation or unexpected route.
- This test uses synthetic PNG and backend responses, not a formal website/production throughput claim. Actual Render mixed native/GLB capacity is measured separately.

## 2026-12-23 main baseline decision

The user approved publishing the tested V2.3 candidate to main first, then continuing remaining optimizations. This is code publication, not deployment or acceptance of the official website. Live SSO/roster, gateway, upstream AI, registration sandbox, website integration and target capacity/operational checks remain mandatory for PROD. GLB editing study remains an independent Render branch. Main CI uses the V2.3 canonical POST browser fixtures; historical V2 scripts are retained as historical, not falsely accepted against the new protocol.

## Independent surface-edit candidate (not main)

See [surface-cut-frontend-20261223.md](surface-cut-frontend-20261223.md) for protected, explicitly gated static GLB surface-window editing, orthographic authored bounds selection, same-camera original/result PNG pair (ISO review default), and actual disposable end-to-end browser evidence. No production feature enablement or arbitrary solid Boolean release.

## 2026-12-23: delegated administrator team operations and registration boundary

The official backend remains authoritative for identity, active-roster membership and permissions. An administrator who is also a verified member of a team may act and register for that team under the ordinary member rules. For any other active roster team, the administrator must explicitly choose the team; the URL carries its ID and canonical POST uses `X-Workspace-Id` with the actual administrator bearer. Scope selection is not impersonation and does not grant registration authority. The official roster's lack of membership/authority fails closed. Global Robot Library administration is separate.

| Screen | Authorized admin working on another team | Registration |
| --- | --- | --- |
| Workbench and task generation | Actual selected team and acting admin are visible; generation and task operations remain enabled on `canEdit` | Step 4 shows the restriction, not an actionable registration link |
| My models / assembly | Authorized import, rename, edit, delete and assembly operations | No assembly selection/handoff button unless `canSubmitRegistration` |
| Editor | Shows actual target team and actor; native frame/save uses scoped authorization | No implied registration permission |
| Official registration handoff | Own verified member only; explicit team ID and assembly revision retained when selected | Website must independently enforce actual member permission |

Changing scopes remounts scoped workbench and catalog state, cancels previous in-flight queries, clears prior task detail/selection and starts the new team's drafts afresh. The scope selector never picks an arbitrary foreign team. All new copy has 18 locale entries. A 390×844 built-browser check initially found the app's historical mobile header CSS hiding the administrator badge; the badge is now visibly within the viewport alongside the scope selector and locale control.

Validation from isolated Windows worktree (application code at `7391eef170d9b864d5ff4e03019db3e8e94cc4ce`; real test at `4bb9353d334cab3173b42ac22543a64c16a42d29`):

- Prettier, TypeScript, 40/40 unit checks, Vite production build passed.
- Built Edge Chromium synthetic role matrix passed: explicit admin target, unchanged actual bearer, no implicit foreign scope, scope-switch draft and task reset, target generation/name/editor operations, global Robot Library, foreign registration denied, actual own membership allowed, ordinary member default and a server-authorized read-only role. Canonical 18-locale browser gate and mobile viewport check passed.
- Real built Edge Chromium opt-in `tests/e2e/v23-admin-scope-real.test.mjs`: 2.225 s measured after browser launch, 35 canonical POSTs, using actual disposable PostgreSQL/MinIO/Render and API `a685ad68e56a19a0a3954d2b150014b208647d93`. Render local image ID: `sha256:48247a7b1a3cead371de2a82bb6fc1c9c92480925978297af156ee95ea7357cb`. Last run queued a text job for the foreign team with actual admin audit, renamed that team's synthetic fixture asset from revision 2 to 3, opened actual protected 1000×700 PNG, switched teams and rejected foreign registration, allowed own registration link, verified member default and unauthorized non-roster judge (business error HTTP 200 with nonzero code). No private binary response or external browser traffic. The fixture owner directly checked that all three test-run generation rows were scoped to the foreign team with the actual authenticated admin and the original member asset's last mutation actor remained the admin, then removed three containers and volumes, no OOM.
- Real AI workers and upstream generation were intentionally disabled; the test proves job submission and audit, not AI completion. Official website SSO, roster availability, host registration authorization, and production deployment remain separate release checks. The synthetic authorized read-only judge and the real unauthorized non-roster judge are distinct policy scenarios, not contradictory permissions.

The real gate is opt-in, requires an explicitly disposable, loopback-only fixture file, and must never target a real user team or environment.
