# Independent GLB surface edit frontend (2026-12-23)

**Feature disabled by default. Not merged into main or deployed.** This is rectangular static GLB surface removal only; it does not generate caps or hollow solids. The optional Manifold3D Boolean research is not exposed here.

## UX and boundaries

- Standalone persisted editable workspace GLB only (AI/upload single model), current revision, exactly one unpinned instance. No assembly, protected library, URDF, unsaved/dirty transforms or judge access.
- Backend `access/context.features.surfaceCut === true` is required before requesting `editor/surface-cut-capability`. Capability must explicitly enable and return finite authored-model AABB bounds. The editor waits for its current frame, does not infer bounds from calibrated dimensions or screen pixels.
- User chooses one of six orthographic cutting directions, drags a normalized **bounds schematic** (clearly not the actual raster) or uses a centered region, and can enter exact X/Y/Z metre min/max manually. Mapping matches Render camera axes; the schematic projects only the returned model bounds. The depth range extends beyond both ends only where possible within the contract limits. Source-equivalent bounds and no-op/invalid cuts are rejected.
- Preview uses a mandatory paired source/result PNG from the exact same camera, authenticated API only, no GLB bytes or object URLs from storage. Review-only ISO is the default viewpoint; six orthographic review views can be requested without changing cutter coordinates. Before/after toggle shows real images and disables apply while showing the source. Both PNGs are checked for IHDR dimensions (1000×700), per-image and combined decoded size caps, then browser decode. Region/review-view changes invalidate the current displayed preview; creating a new preview cancels any known prior intent. Expired/invalid/mismatched receipts cannot apply. Confirm only after valid 1000×700 PNG decodes. Explicit overwrite warning, no undo promise after commit. When apply response is uncertain, require return to the model catalogue/reopen; no hidden retry, no stale editor save.
- Existing Axios interceptor and POST envelope preserve backend English warnings; feature-local UI labels translated into all 18 locales. Keyboard focus, Escape and modal closure are supported except during commit. Browser refresh prompts on apply. The original assembly pins remain server-owned; the client never edits shared assembly assets.

```mermaid
sequenceDiagram
  participant U as Standalone editor (browser)
  participant A as Workshop API
  participant R as Render (private)
  participant S as PG / MinIO
  U->>A: Access context; capability(assetId, revision)
  A->>S: Authorize current editable single GLB
  A->>R: Verify authored bounds
  R-->>A: Exact AABB
  A-->>U: enabled + model bounds
  U->>U: Select schematic / manual AABB
  U->>A: Preview authored AABB and view
  A->>R: Private source bytes + validated recipe
  R-->>A: Same-camera PNG pair + derivative digest
  A-->>U: PNG pair + opaque expiring intent
  U->>A: Confirm (intent, revision, requestId)
  A->>R: Private deterministic derive
  A->>S: Stage + revision CAS / atomic manifest
  A-->>U: Saved asset and new revision
  U->>A: Reopen authoritative asset
```

## Verification evidence

- Full npm check (Prettier, TypeScript, **43 unit tests**) and production Vite build passed. All six existing canonical Chromium regression suites passed (contract, editor, workspace, 18 locales, nested assembly, scene history). Windows LF policy for .mts declarations now matches existing TS files; no declaration source changes. Added projection for all six axes, no-op selection, depth padding, finite exact bounds, expiry, PNG/revision receipt identity and all 18 localizations.
- Built Chromium synthetic contract test `tests/e2e/v23-surface-cut.test.mjs`: disabled feature, capability false, judge, URDF/library source, dirty input, actual rectangle pointer selection, centered preset, ISO review and before/after toggle, preview-only, review-angle change/cancel, malformed/stale/expired preview, abort preview, uncertain apply, successful apply, duplicate click, Escape while applying, mobile viewport and wheel, and no private/download route. Fixture-generated PNG is synthetic, not production geometry.
- **Actual built Chromium + API + PostgreSQL + MinIO + private Linux CPU VTK Render**, two fresh synthetic disposable fixtures (initial orthographic study and final paired ISO review): opened current GLB revision 0; capability returned exact authored bounds; preview and apply changed 12→20 triangles; reopened revision 1. 17 authenticated POST requests, zero browser exceptions and zero model download/private Render routes. Final ISO before/after real PNG bytes differ; confirmed toggle, source view disables apply, then confirmed save and reopened. Screenshots in ignored `.local/surface-cut-real-source-preview.png` (original), `.local/surface-cut-real-preview.png` (edited), and `.local/surface-cut-real-before.png` / `.local/surface-cut-real-after.png` (editor). The shallow front-only cut shows a dark edge in ISO preview because the rear face remains intact; the reopened editor ISO raster clearly shows the rectangular opening. This is not a fabricated hollow solid or full-depth cut. Real corpus and arbitrary solid editing not verified.
- Reproduce synthetic: `npm run build && node tests/e2e/v23-surface-cut.test.mjs`. Real: disposable fixture only, `WORKSHOP_CUT_BROWSER_FIXTURE=1`, loopback API port, synthetic bearer/workspace/asset/revision/AABB supplied via environment; `node tests/e2e/v23-surface-cut-real.test.mjs`. Never use company tokens, live DB or production assets in mutation tests.
- Remaining gates: official identity and target environment, more real static GLB model/cut fixtures, deployed load/failover, broader fixture coverage for frontend/Render preview view parity and production feature enablement. No claim of arbitrary watertight solid excavation or million-face edit endpoint.

## Independent cloud browser safety review

- Reproduced an unsafe input race on original feature commit `4b8233f` using production-built UI and Chromium 158. A held mouse gesture was followed by keyboard-triggered Preview; releasing the mouse changed current X minimum from `-0.2` (the requested recipe) to `-0.6` while the original server response remained in flight.
- Abandon captured gestures when the controls lock or the projection/bounds change, guard dialog callbacks against synchronous in-flight mutations, and associate each displayed receipt with the exact numerical cutter and review-view recipe. A stale result is never offered for confirmation under a different recipe. The known opaque receipt remains available only for cleanup if the result is not displayed.
- Regression: hold pointer, keyboard-trigger Preview, release it while the mocked API holds the response, assert coordinates remain unchanged, release the response, then edit a coordinate and verify preview removal and disabled apply. Also switch orthographic direction during a captured gesture and assert the prior coordinates are preserved. This is cloud Chromium with a deterministic synthetic HTTP fixture; the earlier local API/PG/MinIO/Render evidence is not repeated here. No feature enablement or higher-cap claim.
- Cloud baseline and fixed check (43 units), production build and updated built surface-cut browser suite passed. The cloud scratch was subsequently reprovisioned, and the exact fixes were reconstructed in this isolated Windows branch for a fresh verification.

- Windows reconstruction: exact baseline 4b8233f; code commit 8ac3ec1 and separate workspace fixture synchronization commit 067a319. Fresh `npm run check` (43/43), production `npm run build`, and actual local Edge Chromium 159 surface-cut and workspace regression passed. The first local Chrome executable exited before establishing browser transport; no test result was claimed from that attempt. Feature remains disabled. No real backend fixture, official identity, K8s, or desktop performance claim is added by this retest.

## Final reviewed real browser integration

- Fresh disposable Windows/Docker fixture with exact reviewed API `bd175c4`, Render `ef79207` at unchanged default 10k-source-face cap, and frontend application `bbd9928` (real-test-only assertion enhancement `53c0e33`). Edge Chromium 159 built production UI, real HTTP, PostgreSQL, MinIO and private VTK Render. Test exit 0.
- Source/result PNGs were 16,729 and 16,967 bytes respectively, distinct and valid (canonical base64, PNG signature, IHDR 1000x700, individual and combined limits). Browser displayed the exact returned source/result images when toggled; source view disabled apply. Confirmed explicit apply saved revision 0 -> 1 and reopened revision 1 with face count 12 -> 20. Seventeen canonical API POSTs, zero browser errors, zero model/archive/octet-stream responses, and HTTP requests only to the local frontend origin. No private Render URL or geometry downloads.
- The result image visibly shows a small edge for the deliberately shallow cut (rear surface remains); this is not an arbitrary solid hollow. Actual screenshot evidence is captured in ignored .local/surface-cut-real-{before,source-preview,preview,after}.png. No production data, credentials, official identity or K8s claims; API fixture owner is responsible for stopping and verifying disposable container cleanup. Vite and Chromium are closed by the test.

## Aligned Admin + surface-cut integration — final independent candidate

The independent surface feature incorporates verified Admin main `e065898bb1d007fea21378bcf6226061ddce458f` without enabling surface editing in main. The admin actor and explicit target workspace remain visible, and a delegated administrator may cut an eligible foreign team's asset only when the authoritative current context permits editing and explicitly advertises the surface capability. Registration is independent: `canSubmitRegistration=false` blocks Step 4 even with cut permission. No impersonation, inferred role, or implicit foreign selection.

- Exact merged frontend application/test `fb6a12a279bf25d5b2da068ae7dc15654750b7a3`: Prettier and TypeScript pass, 45/45 unit tests, production build, eight actual Edge Chromium synthetic regressions (cut/admin coexistence, full admin roles, POST contracts, editor, workspace, all 18 locales, nested assembly, scene history). The cut fixture additionally tests omission of the capability flag (no trigger or capability request), enabled delegated preview and cancel, and blocked foreign registration. Prior stale/malformed/expiry, pointer/keyboard race, uncertain apply and dirty-state tests still pass.
- Real built-browser test-only improvement `5220541a72b7ea8daa1ed75b9998aa9db27e197c`: exact isolated API `d2abd7d` with runtime `b0ebec3`, Render `e8c873eafab6d8408b434f79c6d523ab03415e57` required standard profile, fresh disposable PostgreSQL and MinIO. A synthetic verified official admin explicitly selected another live roster team whose member had imported the GLB; the browser checked actual actor, authoritative edit/cut permission and denied registration. All access/editor requests used that admin bearer and the exact target workspace. One confirmed cut succeeded: source/result ISO PNGs 16,729/16,967 bytes, lossless strict PNG checks (1000×700), exact visible before/after toggle, revision 0 → 1, 12 → 20 faces. The ordinary asset gallery then fetched all six distinct orthographic PNGs at revision 1 using the same bearer/team, with valid PNG signatures and six decoded visible raster images; re-open verified committed revision. 29 POSTs, zero browser errors, zero model or archive downloads, no browser HTTP traffic outside the local frontend origin, and Step 4 still denied. Test exit 0, exactly one apply attempt.
- Actual API gate 171 passed, zero skips (111.24 s), and Render Linux gate 236 passed / 13 optional solid-research package skips, with mandatory standard and dense-profile capability/preview/derive exercised separately by the service owners. The current browser cut used the unchanged standard 10k source-face default. Dense profile remains private opt-in and is not implied to perform acceptably on every model. No solid Boolean/hollow feature, production identity, upstream AI, production infrastructure or release activation is claimed.
- Screenshot evidence is local-only in ignored `.local/surface-cut-real-{before,source-preview,preview,after,six-views}.png`. Test closes Vite and Chromium; API owner independently controls disposable service cleanup and actor/audit ledger verification.

This independent branch does not alter the production/main feature gate. Shipping or enabling surface editing needs explicit final authorization, target environment validation and the previously documented production safeguards.

**Evidence boundary:** the real browser verified actual authenticated actor, selected scope, permission and one successful revisioned commit through HTTP. The fixture's post-stop PostgreSQL ledger/auditor query did not execute successfully in that run, so an independently observed stored `requested_by`/mutation actor row is **not** claimed from this browser evidence. A separate real database check remains required before promotion.