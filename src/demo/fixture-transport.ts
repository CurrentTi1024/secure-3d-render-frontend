import type { Part } from "../shared/types";
import { drawFixtureScene } from "./fixture-raster.mjs";
/** PNG-only, intentionally synthetic artwork for the isolated demo document. */
export function sceneImage(
  nodes: Part[],
  view = "iso",
  only?: string,
  except?: string,
  width = 1000,
  height = 700,
  camera?: { azimuth?: number; elevation?: number },
) {
  return drawFixtureScene(
    nodes,
    view,
    width,
    height,
    only,
    except,
    camera,
  ).toDataURL("image/png");
}
