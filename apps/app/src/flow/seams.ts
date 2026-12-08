/**
 * The one place the flow meets the other sprint tracks. Each export below is a clearly marked
 * STAND-IN until that track lands on main; wiring the real module is a change to this file only.
 *
 * - T1 input and extraction (apps/app/src/extract/**): threadFromText, extractFile
 * - T2 thread and playbook (@molbhav/thread): threadState, understand, buildPlaybook
 * - T3 explainability (engine/analyser/planner explain.ts, components/Why*): explanation builders
 * - T4 Worker client (@molbhav/worker/client, wired): improveWording, briefJson
 */
export {
  threadFromText,
  extractFile,
  isImage,
  type ExtractResult,
  type ExtractStage,
} from './standin-extract.ts';
export {
  threadState,
  understand,
  buildPlaybook,
  latestClientMessage,
  type BuiltPlaybook,
  type PlaybookContext,
  type ReadOverrides,
} from './standin-thread.ts';
export { understandingExplanations, ID as EXPLAIN_ID } from './standin-explain.ts';
export { improveWording, briefJson, DRAFT_PATH, type WordingResult } from './draft-client.ts';
