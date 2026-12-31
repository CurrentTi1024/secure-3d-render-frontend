import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    assert.equal(route.request().method(), "POST");
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith("access/context")
      ? {
          runtimeLimits: fixtureRuntimeLimits,
          editorLimits: fixtureEditorLimits,
          actorNt: "test",
          mediaLimits: {
            ...fixtureMediaTypes,
            interactiveRetryBaseSeconds: 10,
            imageMaxBytes: 10000000,
            videoMaxBytes: 200000000,
            videoMaxSeconds: 180,
          },
          isAdmin: false,
          workspaces: [
            {
              teamId: "test",
              teamName: "Test Team",
              role: {
                canRead: true,
                canEdit: true,
                canSubmitRegistration: true,
              },
            },
          ],
          activeTeamId: "test",
          permissions: {
            canRead: true,
            canEdit: true,
            canSubmitRegistration: true,
          },
          libraryAdmin: false,
        }
      : path.endsWith("job/list")
        ? {
            items: [],
            total: 0,
            summary: {
              uploading: 0,
              upload_failed: 0,
              queued: 0,
              running: 0,
              pending_review: 0,
              failed: 0,
              saved: 0,
              discarded: 0,
            },
          }
        : { items: [], total: 0 };
    await route.fulfill({ json: { code: 0, message: "OK", data } });
  });
  const codes = [
    "zh-TW",
    "en-US",
    "ja-JP",
    "ko-KR",
    "vi-VN",
    "th-TH",
    "id-ID",
    "hi-IN",
    "ar-SA",
    "fr-FR",
    "de-DE",
    "es-ES",
    "pt-BR",
    "it-IT",
    "nl-NL",
    "pl-PL",
    "tr-TR",
    "ru-RU",
  ];
  for (const code of codes) {
    await page.goto(
      server.resolvedUrls.local[0] + "generate/image?lang=" + code,
    );
    await page.locator(".generation-page").waitFor();
    const copy = await page.evaluate(async () => {
      const { t, prepareLanguage } = await import("/src/i18n/locale.ts");
      await prepareLanguage();
      const { workshopKeys } = await import("/src/i18n/workshop.ts");
      const { previewMessages } = await import("/src/i18n/preview-views.ts");
      const { textPromptMessages } = await import("/src/i18n/text-prompt.ts");
      const { surfaceCutKeys } = await import("/src/i18n/surface-cut.ts");
      const keys = [
        ...workshopKeys,
        ...surfaceCutKeys,
        ...Object.keys(previewMessages["zh-TW"]),
        ...Object.keys(textPromptMessages["zh-TW"]),
        "伺服器暫時忙碌。修改仍保留在此頁，請稍後再按儲存。",
        "已切換至精確顯示，請重新點選。",
        "點選畫布或量測以切換精確顯示；也可從場景清單選取模型。",
      ];
      const { libraryVisibilityMessages } =
        await import("/src/i18n/robot-library-stage.ts");
      const { locale } = await import("/src/i18n/locale.ts");
      const entries = keys.map((k) => [k, t(k, [16])]);
      entries.push(
        ...libraryVisibilityMessages["zh-TW"].map((key, index) => [
          key,
          libraryVisibilityMessages[locale][index],
        ]),
      );
      const { videoTrackingMessages } =
        await import("/src/i18n/video-tracking.ts");
      entries.push(
        ...videoTrackingMessages["zh-TW"].map((key, index) => [
          key,
          videoTrackingMessages[locale][index],
        ]),
      );
      const { promptCheckMessages } = await import("/src/i18n/prompt-check.ts");
      entries.push(
        ...promptCheckMessages["zh-TW"].map((key, index) => [
          key,
          promptCheckMessages[locale][index],
        ]),
      );
      const { schemaCopy } = await import("/src/i18n/workbench-schema.ts");
      const schemaLabels = {
        paused: "暫停",
        dispatching: "派送中",
        verifying: "驗證中",
        deleted: "已刪除",
        registered: "已報名",
        updated: "最後更新",
        includeDeleted: "包含已刪除",
        download: "下載",
        collect: "收集檔案",
      };
      entries.push(
        ...Object.entries(schemaLabels).map(([key, zh]) => [
          zh,
          schemaCopy(key),
        ]),
      );
      return entries;
    });
    assert.equal(await page.locator("html").getAttribute("lang"), code);
    assert.equal(
      await page.locator("html").getAttribute("dir"),
      code === "ar-SA" ? "rtl" : "ltr",
    );
    for (const [k, v] of copy) {
      assert(v && !v.includes("{0}"), code + ":" + k);
      if (code !== "zh-TW") assert.notEqual(v, k, code + ":" + k);
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS: Workshop and GLB surface-cut localized keys resolve in all 18 actual browser locales; default zh-TW and RTL correct; no page errors.",
  );
} finally {
  await browser.close();
  await server.close();
}
