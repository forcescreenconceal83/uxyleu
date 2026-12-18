// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// The Explain prompt version the app uses. Older versions stay in this folder
// unchanged so their logged results (docs/prompt-log.md) stay reproducible.
export * from "./explain.v3";

/** One Explain prompt version (explain.v2, explain.v3…): what a call sends. */
export interface ExplainPrompts {
  EXPLAIN_PROMPT_VERSION: string;
  EXPLAIN_SYSTEM: string;
  ExplanationSchema: typeof import("./explain.v2").ExplanationSchema;
  buildExplainPrompt: (opts: Parameters<typeof import("./explain.v3").buildExplainPrompt>[0]) => string;
}
