import type { Part } from "../shared/types";
export function drawFixtureScene(
  rows: Part[],
  view?: string,
  width?: number,
  height?: number,
  only?: string,
  except?: string,
  camera?: { azimuth?: number; elevation?: number },
): HTMLCanvasElement;
