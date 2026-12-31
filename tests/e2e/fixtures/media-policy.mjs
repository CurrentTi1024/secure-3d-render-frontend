export const fixtureMediaTypes = {
  imageFileTypes: [
    { mimeType: "image/jpeg", extensions: [".jpg", ".jpeg"] },
    { mimeType: "image/png", extensions: [".png"] },
  ],
  videoFileTypes: [
    { mimeType: "video/mp4", extensions: [".mp4"] },
    { mimeType: "video/webm", extensions: [".webm"] },
  ],
};
export const fixtureRuntimeLimits = {
  promptCheckTimeoutMs: 390000,
  editorFrameTimeoutMs: 75000,
  editorSaveTimeoutMs: 240000,
};

export const fixtureEditorLimits = { maxSceneInstances: 48 };
