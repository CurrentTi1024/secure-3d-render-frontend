/** Vite's absolute mount point; API traffic intentionally remains same-origin /api. */
export function workshopPath(path: string) {
  return import.meta.env.BASE_URL + path.replace(/^\//u, "");
}

/** Carry explicit language across internal full document links. */
export function workshopHref(path: string) {
  const url = new URL(workshopPath(path), window.location.origin);
  const language = new URLSearchParams(window.location.search).get("lang");
  if (language) url.searchParams.set("lang", language);
  return url.pathname + url.search + url.hash;
}
