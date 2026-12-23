# Workshop V2.4 — Preview contract

The V2.4 UI keeps the existing task phases and decision flow. Provider dispatch/claim and callbacks do not surface as new UI states.

## View availability

- New generated assets: six orthographic PNGs plus the isometric (+X,+Y,+Z) PNG, ordered `front, back, left, right, top, bottom, iso` by the reusable gallery.
- Existing assets: show the six actual stored orthographic previews. A missing metadata field is the V2.3 six-view compatibility case; an explicit empty list means unavailable. Unknown/duplicate entries are ignored. The frontend never invents an isometric image from another view.
- `job/detail.availableViews`, `asset/list.items[].availableViews` and library model metadata select valid views. Existing protected POST preview endpoints receive the actual `view` value. No GLB/URDF binary is exposed to a browser.
- The assembly editor obtains seven independent render frames when its Preview command is invoked. On failure it reports an error instead of silently substituting an image.
- All available images are decoded before the job's save/discard actions are enabled. At most two binary fetches run concurrently; closing or switching scope aborts unfinished work, revokes local object URLs, and discards the previous view set.

## Interaction

The gallery opens with all available images, uses the existing 80% desktop dialog width, and switches to the selected image on the left with remaining thumbnails on the right. Wheel gestures switch cyclically through only available views; the same component handles legacy six, new seven, and user assembly previews. The demo uses its synthetic machine and gripper isometric illustrations while retaining the arm's six views (its historical iso alias is not a separate image). New copy is localized in 18 languages.

## Validation

`npm test` (43/43), `npm run typecheck`, and `npm run build` pass on the isolated V2.4 branch. The V2.4 Playwright test covers the two view counts, cyclic wheel navigation, failure/retry and in-flight close, plus portrait and landscape layouts. Browser and actual cross-service results are recorded separately; these unit/build results do not certify production integration.
