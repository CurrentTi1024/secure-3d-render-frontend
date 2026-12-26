export const libraryCategories = [
  "arm",
  "gripper",
  "tool",
  "dexterous_hand",
  "quadruped",
  "part",
] as const;
export const libraryFilterCategories = [
  ...libraryCategories,
  "unclassified",
] as const;
export type BuiltinLibraryCategory = (typeof libraryFilterCategories)[number];
export type CustomLibraryCategory = `custom-${string}`;
export type LibraryCategory =
  | (typeof libraryCategories)[number]
  | CustomLibraryCategory;
export type LibraryFilterCategory =
  | BuiltinLibraryCategory
  | CustomLibraryCategory;
export type TaxonomyOption = { id: string; name: string };
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export function libraryFilterCategory(
  category?: string,
): LibraryFilterCategory {
  if (
    category?.startsWith("custom-") &&
    category.length <= 64 &&
    slug.test(category)
  )
    return category as CustomLibraryCategory;
  return (
    libraryFilterCategories.find((type) => type === category) ?? "unclassified"
  );
}

export function mergeLibraryCategories(custom: readonly TaxonomyOption[] = []) {
  const builtins = libraryFilterCategories.map((id) => ({ id, name: "" }));
  const unique = new Map<LibraryFilterCategory, string>(
    builtins.map(({ id, name }) => [id, name]),
  );
  for (const { id, name } of custom) {
    const category = libraryFilterCategory(id);
    if (category.startsWith("custom-") && name.trim())
      unique.set(category, name.trim());
  }
  return [...unique].map(([id, name]) => ({ id, name }));
}

/** Canonical display text matches the server's NFKC + collapsed whitespace policy. */
export function canonicalTaxonomyName(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}
export function equalTaxonomyName(left: string, right: string) {
  return (
    canonicalTaxonomyName(left).toLowerCase() ===
    canonicalTaxonomyName(right).toLowerCase()
  );
}
