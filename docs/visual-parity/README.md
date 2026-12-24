# Workshop visual/interaction evidence (2026-12-23)

Baseline release candidate: eef9a240b66e035f6ace9186fb7432e3229f7ce1. This is dated evidence from that exact baseline, not a competing design or the current release sign-off. For current behavior see [V2.4 frontend integration](../workshop-v24-frontend.md). The checked-in reference is prototypes/prototype-v2.html. Production React routes were exercised in real Windows Chromium using a deterministic synthetic, authorized same-origin API fixture. Images are demo illustrations, not live generated models. No official identity provider, actual AI service, or real user assets were used.

## Evidence

- [Contact sheet A](page-comparison-01.png): workbench, generation, task center and library reference vs corrected React UI.
- [Contact sheet B](page-comparison-02.png): model library, assemblies, editor empty/selected and result decision. A reference split is blank where no matching frozen state exists.
- [Structured measurements](measurements.json): 16 actual screenshots, 11 reference captures, route title and bounding geometry; plus locale layout results.
- The maintained re-run script tests/e2e/workshop-visual-parity.test.mjs captures 1440×980 PNGs of the checked-out code. These checked-in PNGs are historical captures only. Set WORKSHOP_VISUAL_LOCALES=1 to run the 18×9 locale layout matrix at 1280×980. Screenshots are not used as the actual UI.

## Findings, corrections and remaining differences

| Screen | Measured/observed RC defect | Corrected behavior |
|---|---|---|
| Workbench | Already close to reference: four rows, x/width match; height difference ≤3 px, y difference ≤7 px | Preserve latest Taiwanese flow, Step 01–04, direct tools, multiple models, registration path and demo entry; not a pixel-identical typography claim |
| Image/Video | Empty action and title incorrectly ran inline; instructional copy missing | Restored centered empty state and concise mark/verify guidance; retained explicit real segmentation and disabled submit until valid mask/name |
| Text | Missing example-fill button | Restored example by intent and model name without submitting automatically |
| Tasks | Missing title, phase color/robot/preview; source dropdown differed from approved segmented selector | Page heading, status badges, animated queued/running robot, lazy protected PNGs for completed results, canonical filtered source selector, real job status polling retained |
| Robot Library | Legacy section flex squeezed controls into side column; one stretched card column and misplaced pager | Full-width header, authorized admin upload, segmented category filters, vendor facets, horizontal three-card grid and compact pager; later accepted vendor filtering retained rather than old dropdown |
| Upload admin | Existing layout already closely aligned | Kept verified admin access, remote taxonomy/search/create and reference-link workflow; no default elevated rights |
| My Models | Legacy section flex rendered title vertically and cards stretched to page height | Full-width heading, segmented single/assembly switch, compact cards, separated delete icon, direct assembly and scoped import |
| Assemblies | Missing inline selection before registration | Restored top confirmation/cancel, preserves assembly ID/revision and explicit team scope for local preview; selection clears if same model renamed/deleted |
| Result decision | Global section flex collapsed status/name/actions alongside six-view grid | Vertical gallery, compact decision footer, only Save & Calibrate / Discard actions after six images load. Successful save opens canonical model editor |
| Six-view focus | Existing shared gallery valid; needed regression against new catalog card wiring | Six views loaded securely, select one and wheel to next view; focused screenshot captured, no download |
| Editor | Card wrapper, native fieldsets, no drawer controls, no blank-canvas guidance, no unit selector or direct import; old scene models could not be reused | Full-height 260px/288px drawers, collapse and previews collapse both, selected-instance actions, centered grid/empty guidance, 8 units with canonical mm conversion, native uniform scaling, protected source preview and import/add, status hints |
| Nested assemblies | API explicitly rejects raw assembly_json as geometry and prior frontend hid imported assemblies | editor/open receives immutable authorized original pins, append native components atomically, remap instance/attachment IDs only; preserve source asset ID/revision, original pin instance ID, names, transforms, links and enabled joints. Pinned metadata remains on scene instances, never injected into selectable model library |

No visual equivalence is claimed for every state: the new editor has a simpler toolbar/footer than the older prototype and does not implement a literal cube control; current live demo uses isolated shared/legacy components, not the exact production route components. Editor model search filters already fetched sources; per-scope load more remains, a global remote editor search is not implemented in this follow-up. Real AI provider mask/PTS, official SSO, formal registration, all keyboard/assistive/mobile states and true production load still need release-gate verification.

## Verification

- npm run check: formatting/TypeScript and 31/31 unit tests passed; response envelope now requires exactly code/message/data. Build passed.
- Canonical synthetic Chromium regression suites (current names workshop-contract, workshop-editor, workshop-workspace, workshop-locales, workshop-nested-assembly) passed at that baseline. Contract test now proves save transitions into the calibration editor; nested test repeats linked two-component assembly, asserts remapped IDs and parents, original pin IDs and revisions, names, transforms, save payload. Real nested browser was not run against the backend in this isolated follow-up.
- Live React walkthrough: 18 real-UI checkpoints, manual next/previous, auto play/pause/resume, decision narration and return; zero API/model file network leakage or downloads. It remains a synthetic instructional fixture with actual DOM interaction, not a screenshot sequence.
- Visual matrix: 16 actual states, 11 reference screenshots, no recorded uncaught browser errors or noncanonical API requests; 1440×980 document width stays 1440. Home geometry: reference [172,284,422,534] row y; actual [172,287,426,541]; x=272, width=1111 both, heights reference [100,126,100,100], actual [103,127,103,103].
- 18 supported locales × nine core route layouts = 162 inspected desktop states at 1280×980; zero detected page overflow or structural clipping including RTL. This is geometry verification, not linguistic certification of every translation.

## Local scene history follow-up

The editor at this baseline provided Undo / Redo icons (復原 / 重做) and Control/Command+Z, Shift+Z, and Control+Y. Only local scene instance edits are recorded: add/remove, transform, native joint, dimensions and attachment. Camera/view changes, measurement, selection and model-name typing do not create scene history; server uploads, saves, deletes and registration are never reversed. Native pins and per-instance metadata remain intact; profiles no longer needed by the bounded history are reclaimed. History resets when entering or loading a scene. Every numeric focus gesture, completed pointer slider gesture and completed canvas drag creates one history entry. The reducer is immutable and capped at 40 entries. A new edit discards redo history.

History is disabled while opening, importing, adding, saving, previewing or waiting for a rendering response; keyboard shortcuts never override native input/textarea/select/contenteditable behavior. A restored scene requests its ordinary protected server PNG; no raw geometry is sent to the browser and undo/redo never invokes write/delete APIs.

Verification: 35/35 unit tests, including bounded history, no-op/canceled groups, redo branching, reset, preserved original pins, and existing translations of both accessible labels. Synthetic Chromium tests/e2e/workshop-scene-history.test.mjs exercised actual pointer-driven native joint slider and right-drag (no frame until release), one-step undo and redo, repeated numeric typing, rotation, attachment, add/remove and restoration, Control+Z/Shift+Z, camera exclusion, and no save/import/delete traffic (30 canonical frame requests). This is a synthetic browser contract regression, not a separate production deployment test.