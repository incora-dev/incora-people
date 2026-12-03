/** Chip tones and the mapping from domain statuses to them. No JSX, so tests and server code can import it. */
export type ChipTone = "success" | "warning" | "error" | "info";

const STATUS_TONES: Record<string, ChipTone> = {
  // Done, healthy or available.
  active: "success",
  approved: "success",
  available: "success",
  finalized: "success",
  low_risk: "success",
  working: "success",
  // Waiting, in progress or needs attention.
  assigned: "warning",
  awaiting_invitation: "warning",
  locked: "warning",
  medium_risk: "warning",
  nearly: "warning",
  pending: "warning",
  probation: "warning",
  // Failed, rejected or overdue.
  high_risk: "error",
  overdue: "error",
  problem: "error",
  rejected: "error",
  repair: "error",
  revision_required: "error",
  // Informational.
  on_leave: "info",
};

/**
 * Maps a domain status (leave, employee, asset, invitation…) to a chip tone.
 * Unknown and inactive statuses get no tone and render as the neutral chip.
 */
export function chipTone(
  status: string | null | undefined,
): ChipTone | undefined {
  return status ? STATUS_TONES[status] : undefined;
}
