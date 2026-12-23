# Workshop V2.4 — Text generation frontend

## Contract

`POST /api/v1/job/text-create` via the existing authenticated Axios adapter:

```json
{
  "requestId": "a stable UUIDv4 for the same submitted payload",
  "name": "Wafer edge gripper",
  "prompt": "Describe the intended model",
  "options": {"format": "urdf"}
}
```

The UI defaults to GLB. The model-format segmented control describes the practical difference: GLB for static equipment/parts and sizing, URDF for articulated robots/grippers and joint manipulation. An arm/gripper example selects URDF when the user explicitly fills the example; the selection remains editable. The prefix SINGLE- is fixed visually and the suffix follows the existing name validation. The request ID signature includes the selected format as well as name and prompt.

The prompt is trimmed once at submission without Unicode normalization. Length is 1–32,000 Unicode code points, not JavaScript UTF-16 code units. Tab, CR and LF are accepted; malformed surrogate code units and other C0/DEL controls are rejected before trim. The UI validates pasted text without silently truncating characters. The API remains authoritative.

After submission the browser observes only the existing task states, not provider dispatch/claim internals. A result can be reviewed only when the backend reports `pending_review` and all advertised protected previews decode; the existing Stage 1 gallery supports six legacy and seven V2.4 PNGs. Business errors show the original English backend message as warnings and HTTP failures remain errors through the common Axios interceptor.

## Acceptance

- 46/46 frontend unit tests, TypeScript check and production Vite build pass.
- `tests/e2e/v24-text-contract.test.mjs`, isolated actual Chrome with mocked server: exact GLB/URDF options, preserved Unicode prompt, NFC name, 32,000/32,001 emoji boundary, stable request UUID across HTTP error and API warning retry, queued/running/pending_review detail polling and seven protected PNG requests.
- `tests/e2e/v23-locales.test.mjs`: 18 real browser languages, including every new text-format and validation message, default Taiwanese Traditional Chinese and Arabic RTL.
- `tests/e2e/workshop-live-demo.test.mjs`: all 18 real UI checkpoints including URDF tool example and seven views, isolated playback and no raw model download.
- These are frontend and mock-contract outcomes, not actual provider/PG/MinIO acceptance. Cross-service real I/O remains the integrated QA gate.
