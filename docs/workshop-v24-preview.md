# Workshop V2.4 — Preview contract

The V2.4 UI keeps the existing task phases and decision flow. Provider dispatch/claim and callbacks do not surface as new UI states.

## View availability

- New generated assets: six orthographic PNGs plus the isometric (+X,+Y,+Z) PNG, ordered `front, back, left, right, top, bottom, iso` by the reusable gallery.
- Existing assets: show the six actual stored orthographic previews. A missing metadata field is the V2.3 six-view compatibility case; an explicit empty list means unavailable. Unknown/duplicate entries are ignored. The frontend never invents an isometric image from another view.
- `job/list.items[].availableViews`, `job/detail.availableViews`, `asset/list.items[].availableViews` and library model metadata select valid views. A thumbnail uses the first advertised view and makes no preview request for an explicit empty list. Existing protected POST preview endpoints receive the actual `view` value. No GLB/URDF binary is exposed to a browser.
- The assembly editor obtains seven independent render frames when its Preview command is invoked. On failure it reports an error instead of silently substituting an image.
- All available images are decoded before the job's save/discard actions are enabled. At most two binary fetches run concurrently; closing or switching scope aborts unfinished work, revokes local object URLs, and discards the previous view set.

## Interaction

The gallery opens with all available images, uses the existing 80% desktop dialog width, and switches to the selected image on the left with remaining thumbnails on the right. Wheel gestures switch cyclically through only available views; the same component handles legacy six, new seven, and user assembly previews. The demo uses its synthetic machine and gripper isometric illustrations while retaining the arm's six views (its historical iso alias is not a separate image). New copy is localized in 18 languages.

## Validation

`npm test` (43/43), `npm run typecheck`, and `npm run build` pass on the isolated V2.4 branch. Stage 1 browser acceptance (isolated loopback, synthetic API responses; all passed):

- `v24-preview-views.test.mjs`: Task Center 7/6 and explicit empty, My Models / Assembly Models / Robot Library 7/6 actual protected POST requests, no unadvertised isometric requests, wheel wrap, 80% modal, portrait/landscape bounds, failure/retry, in-flight close.
- `v23-locales.test.mjs`: all 18 languages in a real browser, including new V2.4 preview copy; Traditional Chinese default and Arabic RTL.
- `v23-contract.test.mjs`: existing six PNG job, stable retry identifier and canonical POST, correct warnings for business error.
- `workshop-live-demo.test.mjs`: 18 actual React checkpoints, seven-view result pages, isolated playback/navigation, two narration-only decisions; no network/model downloads.

Actual cross-service integration is a separate gate; these results do not certify production deployment.
