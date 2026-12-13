/**
 * Workflow stage definitions. These describe the process each department runs;
 * the task engine (Phase 3/4) moves real tasks through these stages.
 */
export const CONTENT_PIPELINE = [
  "Source material",
  "Research",
  "Content strategy",
  "Clip identification",
  "Scripting / editing",
  "Quality control",
  "Approval",
  "Scheduling",
  "Publishing",
  "Analytics",
  "Optimization",
] as const;

export const RECRUITING_PIPELINE = [
  "Prospects",
  "New candidates",
  "Qualified",
  "Contacted",
  "Replied",
  "Interview scheduled",
  "Interview completed",
  "Placed",
] as const;

export const TASK_LIFECYCLE = ["Created", "Queued", "Assigned", "Running", "Review", "Approved", "Completed"] as const;
