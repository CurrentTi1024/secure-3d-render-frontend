import { readFileSync, writeFileSync } from "node:fs";
import {
  imageRoutes,
  platformRoutes,
} from "../src/shared/public-api-routes.ts";

const source = new URL("../deploy/workshop.conf.template", import.meta.url);
const target = new URL("../deploy/generated-workshop.conf", import.meta.url);
const all = [...imageRoutes, ...platformRoutes];
if (
  new Set(all).size !== all.length ||
  all.some((route) => !/^[a-z-]+\/[a-z-]+$/.test(route))
)
  throw new Error("Invalid or duplicate canonical public routes");
const template = readFileSync(source, "utf8");
writeFileSync(
  target,
  template
    .replace("@IMAGE_ROUTES@", imageRoutes.join("|"))
    .replace("@PLATFORM_ROUTES@", platformRoutes.join("|")),
);
