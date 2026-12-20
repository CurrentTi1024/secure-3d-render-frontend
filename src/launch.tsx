import { createRoot } from "react-dom/client";
import { LegacyEditor } from "./legacy/LegacyEditor";
import { Workshop } from "./Workshop";
import { RegistrationPreview } from "./features/workbench/RegistrationPreview";
import { request } from "./shared/request";
import { libraryCategories } from "./shared/library-taxonomy";
import { libraryCategoryLabel } from "./features/catalog/library-category-labels";
import { firstPartyLibraryAdmin } from "./features/catalog/first-party-library-admin";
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
      libraryAdmin={
        import.meta.env.MODE === "local-preview"
          ? localLibraryAdminPreview(
              location.hostname,
              true,
              libraryCategories.map((id) => ({
                id,
                name: libraryCategoryLabel(id),
              })),
            )
          : firstPartyLibraryAdmin(request)
      }
      initialTab={search.get("tab") === "assembly" ? "assembly" : "home"}
    />
  ),
);
