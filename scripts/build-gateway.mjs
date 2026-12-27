import { readFileSync, writeFileSync } from "node:fs";
import {
  imageRoutes,
  platformRoutes,
} from "../src/shared/public-api-routes.ts";

const source = new URL("../deploy/workshop-fixture.conf.template", import.meta.url);
const target = new URL("../deploy/generated-workshop-fixture.conf", import.meta.url);
const all = [...imageRoutes, ...platformRoutes];
if (
  new Set(all).size !== all.length ||
  all.some((route) => !/^[a-z-]+\/[a-z-]+$/.test(route))
)
  throw new Error("Invalid or duplicate canonical public routes");
// Normalize Windows worktree line endings before matching template markers.
// Docker copies the worktree bytes, not the normalized Git index.
const template = readFileSync(source, "utf8").replace(/\r\n/g, "\n");
const blockPattern =
  /    # @PLATFORM_BLOCK_START@\n([\s\S]*?)    # @PLATFORM_BLOCK_END@/u;
const block = template.match(blockPattern)?.[1];
const textRoute = "job/text-create";
if (!block || !platformRoutes.includes(textRoute))
  throw new Error("Missing platform proxy template or Text route");
const standard = block
  .replace(
    "@PLATFORM_ROUTES@",
    platformRoutes.filter((r) => r !== textRoute).join("|"),
  )
  .replace("@PLATFORM_READ_TIMEOUT@", "180s");
// Only this exact public route gets the longer check budget. All headers,
// origin and method verification are rendered from the same proxy block.
const textCheck = block
  .replace(
    "location ~ ^/api/robotic-3d-workbench/v1/(?:@PLATFORM_ROUTES@)$",
    "location = /api/robotic-3d-workbench/v1/" + textRoute,
  )
  .replace(
    "@PLATFORM_READ_TIMEOUT@",
    "${WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS}s",
  );
writeFileSync(
  target,
  template
    .replace("@IMAGE_ROUTES@", imageRoutes.join("|"))
    .replace(blockPattern, standard + textCheck),
);
