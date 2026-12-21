import { assetPath } from "../../shared/workshop-flow";
import type { RequestFn } from "../../shared/types";
import {
  libraryTaxonomyFromOfficialRequest,
  type LibraryAdminAdapter,
} from "./library-admin-contract";

/** Use the verified same-origin session; the browser never asserts admin identity. */
export function firstPartyLibraryAdmin(
  request: RequestFn,
): LibraryAdminAdapter {
  return {
    async checkAccess(signal) {
      const permission = await request<{ libraryAdmin?: boolean }>(
        "access",
        undefined,
        { signal },
      );
      return permission.libraryAdmin === true;
    },
    ...libraryTaxonomyFromOfficialRequest((path, options) =>
      request(path.slice("/api/".length), options.body, {
        signal: options.signal,
      }),
    ),
    setReference(id, referenceUrl, expectedRevision, signal) {
      return request(
        "library-admin/assets/" + assetPath(id) + "/reference",
        {
          referenceUrl,
          expectedRevision,
        },
        { signal },
      );
    },
    async upload(input, signal) {
      const current = await request<{ revision: number }>(
        "catalog?scope=library",
        undefined,
        { signal },
      );
      const form = new FormData();
      form.set("file", input.file);
      form.set("name", input.name);
      form.set("vendorId", input.vendorId);
      form.set("category", input.category);
      form.set("revision", String(current.revision));
      form.set("requestId", input.requestId);
      if (input.referenceUrl) form.set("referenceUrl", input.referenceUrl);
      const receipt = await request<{ id: string; revision: number }>(
        "library-admin/assets",
        form,
        { signal },
      );
      if (!receipt.id) throw Error("Invalid upload receipt.");
    },
  };
}
