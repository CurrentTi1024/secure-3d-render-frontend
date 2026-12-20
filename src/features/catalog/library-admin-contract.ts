import type { LibraryCategory } from "../../shared/library-taxonomy";

export type LibraryUpload = {
  name: string;
  manufacturer: string;
  category: LibraryCategory;
  file: File;
};

/** The official host must provide real authorization and any upload callback.
 * A local display-only preview may provide checkAccess, never an upload callback.
 */
export interface LibraryAdminAdapter {
  checkAccess(signal: AbortSignal): Promise<boolean>;
  upload?(input: LibraryUpload, signal: AbortSignal): Promise<void>;
}
