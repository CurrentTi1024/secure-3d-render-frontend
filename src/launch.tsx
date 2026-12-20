import { createRoot } from "react-dom/client";
import { LegacyEditor } from "./legacy/LegacyEditor";
import { Workshop } from "./Workshop";
import { RegistrationPreview } from "./features/workbench/RegistrationPreview";
import { request } from "./shared/request";
import { localLibraryAdminPreview } from "./features/catalog/local-library-admin-preview";

const search = new URLSearchParams(location.search);

createRoot(document.getElementById("root")!).render(
  location.search === "?legacy" ? (
    <LegacyEditor />
  ) : search.get("view") === "registration" ? (
    <RegistrationPreview request={request} query={search} />
  ) : (
    <Workshop
      request={request}
      libraryAdmin={localLibraryAdminPreview(
        location.hostname,
        import.meta.env.MODE === "local-preview",
      )}
      initialTab={search.get("tab") === "assembly" ? "assembly" : "home"}
    />
  ),
);
