import type {
  AdditionalCompensationType,
  CompensationUpdateInput,
} from "@/modules/compensation/contracts";

export type CompensationRecordForUpdate = {
  id: number;
  employeeId: number;
  kind: "base" | "additional";
  label: string | null;
  additionalType: AdditionalCompensationType | null;
  effectiveFrom: string;
  amountCents: number;
  currency: string;
  period: string;
  paymentSchedule: string;
  comment: string;
};

export function mergeCompensationUpdate(
  current: CompensationRecordForUpdate,
  input: CompensationUpdateInput,
) {
  const kind = input.kind ?? current.kind;
  return {
    kind,
    // Only additional records have a type; old ones without it count as one-time.
    additionalType:
      kind === "additional"
        ? (input.additionalType ?? current.additionalType ?? "one_time")
        : null,
    label: input.label === undefined ? current.label : input.label || null,
    effectiveFrom: input.effectiveFrom ?? current.effectiveFrom,
    amountCents:
      input.amount === undefined
        ? current.amountCents
        : Math.round(input.amount * 100),
    currency: input.currency ?? current.currency,
    period: input.period ?? current.period,
    paymentSchedule: input.paymentSchedule ?? current.paymentSchedule,
    comment: input.comment ?? current.comment,
  };
}
