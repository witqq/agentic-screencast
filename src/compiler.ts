/** Programmatic source contracts and projections for editor integrations. */
export { sceneSchema, pronunciationSchema } from "./schema.js";
export { eventSchema, type SceneEvent } from "./events.js";
export { cinematicJsonSchema as motionSchema } from "./cinematic-schema.js";
export { parseSource, toPitch, toScript } from "./source.js";
export { speechPlan, audienceParagraphs } from "./speech-plan.js";
export { visualScript } from "./visual-script.js";
export { generateFrom } from "./generate.js";
export { preparedScenes } from "./preparation.js";
export { verifyDelivery } from "./delivery.js";
export { lint } from "./lint.js";
export { codeFragment } from "./provider/slides/code.js";
export { storyboardPages, type BoardPage } from "./provider/slides/storyboard.js";
export { readFragments } from "./fragments.js";
export { resolveReport } from "./provider/report.js";
export { planTakes, takeSheetSchema, type TakeSheet } from "./cast.js";
export { locateFrame, cueChanges, type FrameStrip, type FrameAddress, type FrameMatch } from "./strip-address.js";
