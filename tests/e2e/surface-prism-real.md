# Real GLB surface-prism browser acceptance

Requires a fresh disposable PG16 / MinIO / native Render stack, API browser fixture
(`tests/browser/README.md` in the matching API feature checkout), installed frontend
dependencies, and Chromium/Edge. This harness does not mock HTTP; it exercises the
production build over loopback Vite proxy with a synthetic ordinary workspace member,
at DPR 1.5. It never sends test credentials to external origins, downloads a GLB, or
contacts private Render directly.

After the API fixture has emitted private JSON, export the following variables in
the frontend checkout. Use the generated values from the private JSON; do not commit
or share that JSON. The worktree path and evidence directory are caller-selected.

```sh
export WORKSHOP_CUT_QA_DISPOSABLE=1
export WORKSHOP_CUT_BROWSER_FIXTURE_JSON="$QA_TEMP/private-fixture.json"
export WORKSHOP_CUT_QA_FE_ROOT="$PWD"
export WORKSHOP_CUT_QA_EVIDENCE_DIR="$QA_TEMP/evidence"
export WORKSHOP_API_ORIGIN="http://127.0.0.1:<fixture apiPort>"
export WORKSHOP_IMAGE_ORIGIN="$WORKSHOP_API_ORIGIN"
export WORKSHOP_FIXTURE_MODE=1
# Optional: override the Chromium executable; otherwise the harness uses Edge.
export WORKSHOP_CHROMIUM="<path-to-chromium>"
npm run build
node tests/e2e/workshop-surface-prism-v2-real.test.mjs
```

The harness verifies actual source PNG and projection ID, exact SVG coordinate mapping,
rectangle with measured depth, ellipse and Shift-circle through cuts, a concave
six-point polygon with undo, invalidation of stale preview, before/after comparison,
actual receipt apply and stored revision, seven-view gallery and no browser/API errors.
Evidence PNG screenshots and sanitized JSON go to the requested evidence directory.
Stop the API fixture and dispose of its unique services after the run.

This is an explicit integration test, not part of the default unit/mock test suite.
It does not validate a real company SSO provider, production IAM or external generation
services.
