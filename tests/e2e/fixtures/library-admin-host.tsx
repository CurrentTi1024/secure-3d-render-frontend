import "../../../src/styles/style.css";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Workshop } from "../../../src/Workshop";
import type { LibraryAdminAdapter } from "../../../src/features/catalog/library-admin-contract";
import {
  configureDocumentLanguage,
  prepareLanguage,
} from "../../../src/i18n/locale";
import { request } from "../../../src/shared/request";

const mode = new URLSearchParams(location.search).get("testFixture");
const events: unknown[] = [];
Object.assign(window, { libraryAdminFixtureEvents: events });
let checks = 0;
const adapter: LibraryAdminAdapter = {
  async searchTaxonomy(kind, query) {
    const data =
      kind === "vendor"
        ? [{ id: "example", name: "Example Robotics" }]
        : [
            { id: "part", name: "零件" },
            { id: "arm", name: "機械手臂" },
          ];
    return data.filter(({ name }) =>
      name.toLowerCase().includes(query.trim().toLowerCase()),
    );
  },
  async checkAccess(signal) {
    events.push({ type: "check", signalAborted: signal.aborted });
    checks += 1;
    if (mode === "error") throw Error("Fixture official API unavailable");
    if (mode === "deny" || (mode === "revoke" && checks > 1)) return false;
    if (mode === "stale") {
      await new Promise((done) => setTimeout(done, 350));
      return true;
    }
    return true;
  },
};

if (["wired", "revoke", "upload-failure"].includes(mode ?? "")) {
  adapter.upload = async (input, signal) => {
    events.push({
      type: "upload",
      name: input.name,
      manufacturer: input.manufacturer,
      vendorId: input.vendorId,
      category: input.category,
      fileName: input.file.name,
      content: await input.file.text(),
      signalAborted: signal.aborted,
    });
    if (mode === "upload-failure") throw Error("Fixture write failure");
  };
}

function TestHost() {
  const [enabled, setEnabled] = useState(true);
  return (
    <>
      {mode === "stale" && (
        <button type="button" onClick={() => setEnabled(false)}>
          Fixture sign-out
        </button>
      )}
      <Workshop
        request={request}
        libraryAdmin={enabled ? adapter : undefined}
      />
    </>
  );
}

await prepareLanguage();
configureDocumentLanguage();
createRoot(document.getElementById("root")!).render(<TestHost />);
