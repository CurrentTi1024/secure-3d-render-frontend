/** Stored category IDs shared by Robot Library assets and official upload. */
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
export type LibraryCategory = (typeof libraryCategories)[number];
export type LibraryFilterCategory = (typeof libraryFilterCategories)[number];

export function libraryFilterCategory(
  category?: string,
): LibraryFilterCategory {
  return libraryCategories.find((type) => type === category) ?? "unclassified";
}
