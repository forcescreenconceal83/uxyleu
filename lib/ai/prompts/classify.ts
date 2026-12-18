// The classifier prompt version the app uses. Older versions stay in this
// folder unchanged so their logged results (docs/prompt-log.md) stay reproducible.
export * from "./classify.v2";

/** One classifier prompt version (classify.v1, classify.v2…): what a call sends. */
export interface ClassifyPrompts {
  CLASSIFY_PROMPT_VERSION: string;
  CLASSIFY_SYSTEM: string;
  ClassificationSchema: typeof import("./classify.v1").ClassificationSchema;
  buildClassifyPrompt: typeof import("./classify.v1").buildClassifyPrompt;
}
