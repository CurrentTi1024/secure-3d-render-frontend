(async () => {
  const { chromium } = require("playwright-core"),
    assert = require("node:assert/strict"),
    { pathToFileURL } = require("node:url"),
    path = require("node:path");
  const url = pathToFileURL(
    path.join(__dirname, "../../prototypes/prototype-v2.html"),
  ).href;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 980 },
      }),
      errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const nav = (idx) => page.locator(`#appNav [data-nav="${idx}"]`).click();
    await page.goto(url);
    assert.equal(await page.locator("html").getAttribute("lang"), "zh-TW");
    assert.equal(await page.locator(".stepSequence .stepRow").count(), 4);
    const rowSurfaces = await page
      .locator(".stepSequence .stepRow")
      .evaluateAll((rows) =>
        rows.map((row) => {
          const style = getComputedStyle(row);
          return [
            style.backgroundColor,
            style.backgroundImage,
            style.borderColor,
          ];
        }),
      );
    assert.deepEqual(
      rowSurfaces,
      Array.from({ length: 4 }, (_, index) => [
        "rgb(255, 255, 255)",
        "none",
        index === 3 ? "rgb(232, 207, 170)" : "rgb(224, 230, 238)",
      ]),
    );
    assert.equal(await page.locator(".stageNumber + svg.stepGlyph").count(), 4);
    assert.deepEqual(
      await page
        .locator(".sequenceIndex")
        .evaluateAll((xs) => xs.map((e) => e.getBoundingClientRect().width)),
      [62, 62, 62, 62],
    );
    assert.deepEqual(
      await page
        .locator(".stepGlyph")
        .evaluateAll((xs) => xs.map((e) => e.getBoundingClientRect().width)),
      [22, 22, 22, 22],
    );
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: /檢視操作示範/ }).click();
    const demo = await popup;
    await demo.getByRole("button", { name: "結束示範", exact: true }).click();
    await demo.getByRole("heading", { name: "建立你的 3D 工作站" }).waitFor();
    assert.equal(new URL(demo.url()).searchParams.has("demo"), false);
    assert.equal(await demo.locator("body").getAttribute("data-demo"), null);
    await demo.close();
    await button("前往複賽報名").click();
    await page
      .getByRole("heading", { name: "Robotic Workshop 複賽報名" })
      .waitFor();
    await button("開啟 3D 建模工作台").click();
    await page.getByRole("heading", { name: "建立你的 3D 工作站" }).waitFor();
    await nav(1);
    assert.equal(await page.getByText("輸入來源", { exact: true }).count(), 0);
    const spacing = await page.locator(".mediaTarget").evaluate((el) => {
      const [head, label, input, mask] = [
        "h2",
        ".assetNameLabel",
        ".fixedName",
        ".maskLabel",
      ].map((sel) => el.querySelector(sel).getBoundingClientRect());
      return [
        label.top - head.bottom,
        input.top - label.bottom,
        mask.top - input.bottom,
      ];
    });
    assert.ok(
      spacing[0] >= 14 && spacing[1] >= 6 && spacing[2] >= 14,
      spacing.join(","),
    );
    assert.ok(await page.getByLabel("模型名稱").inputValue());
    assert.equal(
      await page.locator(".fixedName > span").textContent(),
      "SINGLE-",
    );
    await nav(2);
    assert.ok(await page.getByLabel("模型名稱").inputValue());
    assert.equal(
      await page.locator(".fixedName > span").textContent(),
      "SINGLE-",
    );
    await page.getByLabel("模型名稱").fill("SINGLE-SINGLE-工程底座");
    await page.getByLabel("描述（尺寸可不填）").fill("底座");
    await page.clock.install();
    await button("送出生成任務").click();
    await page.clock.fastForward(120_000);
    await page.locator(".resultView").first().waitFor();
    assert.equal(
      await page
        .getByRole("heading", { name: "SINGLE-工程底座", exact: true })
        .count(),
      1,
    );
    await button("檢視六視角").click();
    assert.equal(await page.locator(".previewModelView").count(), 6);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "放大背面", exact: true })
      .click();
    await page.getByAltText("背面", { exact: true }).waitFor();
    assert.equal(await page.locator(".viewThumbs button").count(), 5);
    await button("切換到頂部").click();
    await page.getByAltText("頂部", { exact: true }).waitFor();
    const zoomView = await page.locator(".previewHeroImage").boundingBox();
    await page.mouse.move(
      zoomView.x + zoomView.width / 2,
      zoomView.y + zoomView.height / 2,
    );
    await page.mouse.wheel(0, -255);
    await page.waitForFunction(
      () =>
        parseInt(document.querySelector(".viewZoomPct").textContent, 10) > 100,
    );
    await button("還原 100%").click();
    assert.equal(await page.locator(".viewZoomPct").textContent(), "100%");
    await button("關閉預覽").click();
    await button("僅儲存").click();
    await button("開始組裝").waitFor();
    assert.equal(await button("加入本次組裝").count(), 0);
    await button("開啟模型庫").click();
    await button("預覽").click();
    await page.locator(".previewModelView img").first().waitFor();
    assert.equal(await page.locator(".previewModelView").count(), 6);
    assert.equal(
      await page
        .locator("dialog")
        .evaluate((e) => Math.round(e.getBoundingClientRect().width)),
      1152,
    );
    assert.ok(
      await page
        .locator(".previewModelView img")
        .evaluateAll((img) => new Set(img.map((i) => i.src)).size >= 3),
    );
    await button("放大正面").click();
    await page.getByAltText("正面", { exact: true }).waitFor();
    assert.equal(await button("返回六視角").count(), 0);
    assert.equal(await page.locator(".viewThumbs button").count(), 5);
    await button("切換到右側").click();
    await page.getByAltText("右側", { exact: true }).waitFor();
    await button("總覽").click();
    assert.equal(await page.locator(".previewModelView").count(), 6);
    await button("開始組裝").click();
    const studio = page.frameLocator("#studio");
    assert.equal(await studio.locator("html").getAttribute("lang"), "zh-TW");
    assert.equal(
      await studio
        .locator("#left .tree .head")
        .evaluate((el) => el.getBoundingClientRect().top),
      await studio
        .locator("#right > .head")
        .evaluate((el) => el.getBoundingClientRect().top),
    );
    assert.match(
      await studio.locator("#title").textContent(),
      /ASSEMBLY-新組裝/,
    );
    await studio.locator("#send").click();
    assert.equal(
      await studio.locator(".fixedAssemblyName > span").textContent(),
      "ASSEMBLY-",
    );
    await studio.getByLabel("組裝名稱").fill("ASSEMBLY-ASSEMBLY-測試組裝");
    await studio
      .locator("#modal")
      .getByRole("button", { name: "儲存", exact: true })
      .click();
    await studio.locator("#exit").click();
    await nav(5);
    await page.getByRole("button", { name: /組裝模型/ }).click();
    await button("預覽").click();
    await page.locator(".previewModelView").first().waitFor();
    assert.equal(await page.locator(".previewModelView").count(), 6);
    await button("關閉").click();
    await page.evaluate(() => {
      for (const suffix of ["對照 A", "對照 B"])
        db.files.push({ ...clone(db.files[0]), name: "ASSEMBLY-" + suffix });
      listModels();
    });
    const layout = () =>
      page.locator(".modelCard").evaluateAll((cards) =>
        cards.map((card) => {
          const image = card.querySelector(".pic img");
          const { x, y, width, height } = card.getBoundingClientRect();
          return {
            x,
            y,
            width,
            height,
            viewX: image.getBoundingClientRect().width,
            viewY: image.getBoundingClientRect().height,
            fit: getComputedStyle(image).objectFit,
            source: image.src,
          };
        }),
      );
    const baseline = await layout();
    assert.equal(baseline.length, 3);
    assert.ok(
      baseline.every(
        (card) => card.y === baseline[0].y && card.fit === "contain",
      ),
      "three original cards share a fixed row and preserve aspect",
    );
    const pickButton = button("挑選參賽").first();
    const checkPickColors = async (target) => {
      await target.hover();
      await target.evaluate((e) =>
        Promise.all(e.getAnimations().map((a) => a.finished.catch(() => {}))),
      );
      assert.deepEqual(
        await target.evaluate((e) => {
          const { backgroundColor, color, borderColor } = getComputedStyle(e);
          return [backgroundColor, color, borderColor];
        }),
        ["rgb(255, 255, 255)", "rgb(20, 86, 158)", "rgb(63, 121, 189)"],
      );
    };
    await checkPickColors(pickButton);
    await page
      .getByRole("button", { name: "預覽 ASSEMBLY-測試組裝", exact: true })
      .click();
    const gallery = page.getByRole("dialog");
    await gallery
      .getByRole("heading", { name: "六視角預覽", exact: true })
      .waitFor();
    const modalPick = gallery.getByRole("button", {
      name: "挑選參賽",
      exact: true,
    });
    await checkPickColors(modalPick);
    await page.mouse.move(0, 0);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await modalPick.focus();
    assert.equal(
      await modalPick.evaluate((e) => e.matches(":focus-visible")),
      true,
    );
    await modalPick.press("Enter");
    const pick = page.getByRole("region", { name: "確認參賽模型" });
    assert.equal(
      await pick.locator("strong").textContent(),
      "ASSEMBLY-測試組裝",
    );
    assert.equal(await pick.locator("img").count(), 0);
    assert.equal(await page.locator("dialog[open]").count(), 0);
    assert.equal(
      await page
        .getByRole("heading", { name: "Robotic Workshop 複賽報名" })
        .count(),
      0,
    );
    const pickedLayout = await layout();
    assert.deepEqual(
      pickedLayout.map(({ y, ...card }) => card),
      baseline.map(({ y, ...card }) => card),
      "inline selection preserves card shape and preview",
    );
    assert(pickedLayout.every((card) => card.y === pickedLayout[0].y));
    await pick.getByRole("button", { name: "取消", exact: true }).click();
    assert.deepEqual(await layout(), baseline);
    await button("挑選參賽").first().click();
    await pick.getByRole("button", { name: "確認", exact: true }).click();
    await page
      .getByRole("heading", { name: "ASSEMBLY-測試組裝", exact: true })
      .waitFor();
    await button("開啟 3D 建模工作台").click();
    await nav(5);
    await page.getByRole("button", { name: /單體模型/ }).click();
    await button("匯入模型").click();
    assert.equal(
      await page.locator("dialog .fixedName > span").textContent(),
      "SINGLE-",
    );
    await page.getByText("URDF 檔案怎麼選？", { exact: true }).click();
    await page.getByText(/獨立 URDF 可直接匯入/).waitFor();
    assert.match(
      await page.locator(".importHelp p").textContent(),
      /正式網頁也支援未加密的 7z，壓縮檔內須只有一個已展開的 \.urdf 檔/,
    );
    const upload = page.locator('input[name="modelFile"]');
    await upload.setInputFiles({
      name: "ur.7z",
      mimeType: "application/x-7z-compressed",
      buffer: Buffer.from("fake"),
    });
    assert.match(
      await page.locator("#importStatus").textContent(),
      /離線原型無法解壓 7z，請到正式網頁匯入/,
    );
    await upload.setInputFiles({
      name: "ur.urdf",
      mimeType: "text/xml",
      buffer: Buffer.from(
        '<robot name="one"><link name="base"><visual><geometry><box size="1 1 1"/></geometry></visual></link></robot>',
      ),
    });
    assert.equal(await page.getByLabel("模型名稱").inputValue(), "");
    await page.getByLabel("模型名稱").fill("SINGLE-SINGLE-命名驗證.urdf.zip");
    await page.getByRole("button", { name: "匯入", exact: true }).click();
    await page
      .getByRole("heading", { name: "SINGLE-命名驗證", exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("heading", { name: "命名驗證.zip" }).count(),
      0,
    );
    await page
      .getByRole("button", { name: "預覽 SINGLE-命名驗證", exact: true })
      .click();
    await button("開始組裝").click();
    await studio
      .getByText("SINGLE-命名驗證", { exact: true })
      .first()
      .waitFor();
    page.on("dialog", (d) => d.accept());
    await studio.locator("#exit").click();
    await nav(5);
    await button("匯入模型").click();
    const importDialog = page.getByRole("dialog");
    const assemblyType = importDialog.getByRole("radio", {
      name: "組裝模型",
      exact: true,
    });
    const singleType = importDialog.getByRole("radio", {
      name: "單體模型",
      exact: true,
    });
    const assemblyTip = importDialog.locator("#assemblyImportTip");
    await singleType.check();
    assert(await assemblyTip.isHidden());
    await assemblyType.check();
    assert(await assemblyTip.isVisible());
    assert.equal(
      await assemblyTip.textContent(),
      "請上傳包含多個模型的組裝檔，例如已組裝好的機械手臂與夾爪。",
    );
    await singleType.check();
    assert(await assemblyTip.isHidden());
    await assemblyType.check();
    assert.equal(
      await page.locator("dialog .fixedName > span").textContent(),
      "ASSEMBLY-",
    );
    await page
      .getByRole("dialog")
      .getByLabel("模型名稱")
      .fill("assembly-組裝試匯入");
    await page.locator('input[name="modelFile"]').setInputFiles({
      name: "fixture.zip",
      mimeType: "application/zip",
      // A stored ZIP with one valid fixture.urdf and no external references.
      buffer: Buffer.from(
        "UEsDBBQAAAAAAAAAAABXhiH4bAAAAGwAAAAMAAAAZml4dHVyZS51cmRmPHJvYm90IG5hbWU9Im9uZSI+PGxpbmsgbmFtZT0iYmFzZSI+PHZpc3VhbD48Z2VvbWV0cnk+PGJveCBzaXplPSIxIDEgMSIvPjwvZ2VvbWV0cnk+PC92aXN1YWw+PC9saW5rPjwvcm9ib3Q+UEsBAhQAFAAAAAAAAAAAAFeGIfhsAAAAbAAAAAwAAAAAAAAAAAAAAAAAAAAAAGZpeHR1cmUudXJkZlBLBQYAAAAAAQABADoAAACWAAAAAAA=",
        "base64",
      ),
    });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "匯入", exact: true })
      .click();
    const imported = page.getByRole("article").filter({
      has: page.getByRole("heading", {
        name: "ASSEMBLY-組裝試匯入",
        exact: true,
      }),
    });
    await imported.getByText(/1 個物件/).waitFor();
    assert.equal(await imported.getByText(/暫無預覽/).count(), 1);
    await page.evaluate(() => {
      for (let i = 0; i < 26; i++) bots.push(["分頁樣例 " + i, "arm"]);
    });
    await nav(4);
    const pager = page.locator(".paging .pageControls");
    await pager.getByRole("button", { name: "下一頁" }).click();
    assert.equal(await pager.locator("[aria-live]").innerText(), "2 / 4");
    const controls = await pager
      .locator(":scope > *")
      .evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().toJSON()),
      );
    for (let i = 1; i < controls.length; i++)
      assert.ok(controls[i].left - controls[i - 1].right <= 8);
    assert.deepEqual(errors, []);
    console.log(
      "PASS offline registration, fixed prefixes, six-view overview/direct switching, assembly chooser, drop-area guidance, imported filename stripping, and compact pager",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
