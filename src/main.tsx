import { createRoot } from "react-dom/client";
import { LegacyEditor } from "./legacy/LegacyEditor";
import { Workshop } from "./Workshop";
import { request } from "./shared/request";

createRoot(document.getElementById("root")!).render(
  location.search === "?legacy" ? (
    <LegacyEditor />
  ) : (
    <Workshop request={request} />
  ),
);
