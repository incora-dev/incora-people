import { z } from "zod";

export const additionalCompensationTypes = [
  "one_time",
  "recurring_fixed",
  "recurring_variable",
] as const;

export type AdditionalCompensationType =
  (typeof additionalCompensationTypes)[number];

export const compensationSchema = z
  .object({
    kind: z.enum(["base", "additional"]),
    label: z.string().trim().max(120).default(""),
    additionalType: z.enum(additionalCompensationTypes).optional(),
    effectiveFrom: z.iso.date(),
    amount: z.coerce.number().finite().min(0).max(1_000_000_000),
    currency: z.enum(["USD", "EUR", "UAH"]),
    period: z.enum(["year", "month", "week", "day", "hour"]),
    paymentSchedule: z.enum(["weekly", "monthly", "quarterly"]),
    comment: z.string().trim().max(2000).default(""),
  })
  // Base records never carry a type; additional ones without it are one-time,
  // as on update and for rows from before the type existed.
  .refine((input) => input.kind === "additional" || !input.additionalType, {
    path: ["additionalType"],
    message: "Only additional compensation has a payment type.",
  })
  .transform((input) =>
    input.kind === "additional"
      ? { ...input, additionalType: input.additionalType ?? "one_time" }
      : input,
  );

const amountSchema = z.coerce.number().finite().min(0).max(1_000_000_000);

export const compensationUpdateSchema = z.object({
  kind: z.enum(["base", "additional"]).optional(),
  label: z.string().trim().max(120).optional(),
  additionalType: z.enum(additionalCompensationTypes).optional(),
  effectiveFrom: z.iso.date().optional(),
  amount: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    amountSchema.optional(),
  ),
  currency: z.enum(["USD", "EUR", "UAH"]).optional(),
  period: z.enum(["year", "month", "week", "day", "hour"]).optional(),
  paymentSchedule: z.enum(["weekly", "monthly", "quarterly"]).optional(),
  comment: z.string().trim().max(2000).optional(),
  removeAttachmentIds: z.array(z.string().min(1).max(200)).max(20).default([]),
});

export type CompensationUpdateInput = z.infer<typeof compensationUpdateSchema>;

export type CompensationInput = z.infer<typeof compensationSchema>;

export type CompensationListItem = {
  id: number;
  kind: "base" | "additional";
  label: string | null;
  additionalType: AdditionalCompensationType | null;
  effectiveFrom: string;
  currency: string;
  period: string;
  paymentSchedule: string;
  comment: string;
  isCurrent: boolean;
  attachments: Array<{ id: string; name: string }>;
};
