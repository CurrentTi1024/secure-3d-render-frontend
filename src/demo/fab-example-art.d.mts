export const fabExampleNames: Readonly<{
  machine: string;
  gripper: string;
  arm: string;
  assembly: string;
}>;
export const fabExampleArtwork: Readonly<{
  samplePhoto: string;
  textTool: string;
  imageName: string;
}>;
export const fabEquipmentOutline: string;
export function fabExampleView(
  model: "machine" | "gripper" | "arm",
  view: string,
): string | undefined;
