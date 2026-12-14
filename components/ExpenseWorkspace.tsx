"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Check,
  ExternalLink,
  Plus,
  ReceiptText,
  Undo2,
  WalletCards,
  X,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import {
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
} from "@/components/ui/DataTable";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { DateField } from "@/components/ui/DateField";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { formatCount } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { PanelHeading } from "@/components/ui/PanelHeading";

type Policy = {
  id: number;
  name: string;
  currency: string;
  perRequestLimit: number;
  annualLimit: number;
  maxRequestsPerYear: number;
  requiresReceipt: boolean;
  requiresApproval: boolean;
};
type RequestRow = {
  id: number;
  category: string;
  amountCents: number;
  currency: string;
  expenseDate: string;
  description: string;
  receiptUrl: string | null;
  status: string;
};
type PendingRow = RequestRow & {
  employeeId: number;
  employeeFirstName: string;
  employeeLastName: string;
};

export function ExpenseWorkspace({
  policy,
  requests: initialRequests,
  pending: initialPending,
  year,
  canApprove,
  quarterlyStats,
}: {
  policy: Policy | undefined;
  requests: RequestRow[];
  pending: PendingRow[];
  approvedTotal: number;
  requestCount: number;
  year: number;
  canApprove: boolean;
  quarterlyStats: { quarter: number; totalCents: number; rows: PendingRow[] }[];
}) {
  const { locale, t } = useI18n();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [requests, setRequests] = useState(initialRequests);
  const [pending, setPending] = useState(initialPending);
  const [rejecting, setRejecting] = useState<PendingRow | null>(null);
  const [reviewMessage, setReviewMessage] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [quarterRows, setQuarterRows] = useState(() =>
    Array.from(
      new Map(
        quarterlyStats
          .flatMap((quarter) => quarter.rows)
          .map((row) => [row.id, row]),
      ).values(),
    ),
  );
  const [quarterlyOpen, setQuarterlyOpen] = useState(false);
  const canViewQuarterly = quarterlyStats.length > 0;

  useEffect(() => {
    let active = true;
    fetch("/api/reimbursements", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as {
          requests?: RequestRow[];
          pending?: PendingRow[];
          quarterlyStats?: {
            quarter: number;
            totalCents: number;
            rows: PendingRow[];
          }[];
        };
      })
      .then((data) => {
        if (!active || !data) return;
        setRequests(data.requests ?? []);
        setPending(data.pending ?? []);
        const rows = data.quarterlyStats ?? [];
        setQuarterRows(
          Array.from(
            new Map(
              rows
                .flatMap((quarter) => quarter.rows)
                .map((row) => [row.id, row]),
            ).values(),
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [year]);
  const liveApprovedTotal = useMemo(
    () =>
      requests
        .filter(
          (item) =>
            item.status === "approved" &&
            item.expenseDate.startsWith(`${year}-`),
        )
        .reduce((sum, item) => sum + item.amountCents, 0),
    [requests, year],
  );
  const liveRequestCount = useMemo(
    () =>
      requests.filter(
        (item) =>
          item.expenseDate.startsWith(`${year}-`) &&
          item.status !== "rejected" &&
          item.status !== "withdrawn",
      ).length,
    [requests, year],
  );
  const liveQuarterlyStats = useMemo(
    () =>
      [1, 2, 3, 4].map((quarter) => {
        const rows = quarterRows.filter((item) => {
          const month = Number(item.expenseDate.slice(5, 7));
          return (
            item.expenseDate.startsWith(`${year}-`) &&
            Math.ceil(month / 3) === quarter
          );
        });
        const countedRows = rows.filter(
          (item) => item.status !== "rejected" && item.status !== "withdrawn",
        );
        return {
          quarter,
          rows: countedRows,
          requestCount: countedRows.length,
          totalCents: countedRows.reduce(
            (sum, item) => sum + item.amountCents,
            0,
          ),
        };
      }),
    [quarterRows, year],
  );

  async function review(
    id: number,
    action: "approved" | "rejected",
    note = "",
  ) {
    setReviewMessage("");
    setReviewError("");
    const response = await fetch(`/api/reimbursements/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
    if (response.ok) {
      setPending((items) => items.filter((item) => item.id !== id));
      setRequests((items) =>
        items.map((item) =>
          item.id === id ? { ...item, status: action } : item,
        ),
      );
      setQuarterRows((items) =>
        items.map((item) =>
          item.id === id ? { ...item, status: action } : item,
        ),
      );
      setRejecting(null);
      setReviewMessage(
        action === "approved"
          ? t("Reimbursement approved.")
          : t("Reimbursement rejected."),
      );
      return;
    }
    const result = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    setReviewError(result.error ?? t("Could not update reimbursement."));
  }

  async function withdraw(id: number) {
    const response = await fetch(`/api/reimbursements/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "withdrawn" }),
    });
    if (response.ok) {
      setPending((items) => items.filter((item) => item.id !== id));
      setRequests((items) =>
        items.map((item) =>
          item.id === id ? { ...item, status: "withdrawn" } : item,
        ),
      );
      setQuarterRows((items) =>
        items.map((item) =>
          item.id === id ? { ...item, status: "withdrawn" } : item,
        ),
      );
    }
  }

  const requestColumns = useMemo<DataTableColumn<RequestRow>[]>(
    () => [
      {
        key: "expense",
        header: "Expense",
        minWidth: 220,
        // Long descriptions ellipsize instead of widening the table.
        truncate: true,
        sortValue: (item) => t(item.category),
        cell: (item) => (
          <span className="expense-cell">
            <strong>{t(item.category)}</strong>
            <small>{item.description}</small>
          </span>
        ),
      },
      {
        key: "date",
        header: "Date",
        minWidth: 105,
        sortValue: (item) => item.expenseDate,
        cell: (item) => item.expenseDate,
      },
      {
        key: "amount",
        header: "Amount",
        minWidth: 110,
        sortValue: (item) => item.amountCents,
        cell: (item) => (
          <strong>{money(item.amountCents, item.currency)}</strong>
        ),
      },
      {
        key: "status",
        header: "Status",
        minWidth: 110,
        sortValue: (item) => t(item.status),
        cell: (item) => <Chip status={item.status}>{t(item.status)}</Chip>,
      },
    ],
    [t],
  );

  const currency = policy?.currency ?? "UAH";
  return (
    <div className="expense-workspace">
      <PageHeader
        icon={ReceiptText}
        title={t("Reimbursements")}
        actions={
          <div className="page-actions">
            {canViewQuarterly && (
              <Button
                variant="ghost"
                type="button"
                onClick={() => setQuarterlyOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={quarterlyOpen}
              >
                <BarChart3 size={16} /> {t("Statistics")}
              </Button>
            )}
            <Button
              variant="primary"
              onClick={() => setDialogOpen(true)}
              disabled={!policy}
            >
              <Plus size={16} /> {t("New expense")}
            </Button>
          </div>
        }
      />
      <section className="expense-summary-grid">
        <Summary
          icon={<WalletCards />}
          label={`${t("Approved in")} ${year}`}
          value={money(liveApprovedTotal, currency)}
          note={`${t("Annual limit")} ${money(policy?.annualLimit ?? 0, currency)}`}
        />
        <Summary
          icon={<ReceiptText />}
          label={t("Requests used")}
          value={`${liveRequestCount} / ${policy?.maxRequestsPerYear ?? 0}`}
          note={`${t("Per request up to")} ${money(policy?.perRequestLimit ?? 0, currency)}`}
        />
      </section>
      <section className="panel data-panel expense-section">
        <PanelHeading
          title={t("My reimbursements")}
          description={formatCount(
            locale,
            requests.length,
            { one: "запит", few: "запити", many: "запитів" },
            { one: "request", many: "requests" },
          )}
        />
        <DataTable
          rows={requests}
          rowKey={(item) => item.id}
          columns={requestColumns}
          ariaLabel={t("My reimbursements")}
          defaultSort={{ key: "date", direction: "desc" }}
          empty={{
            icon: ReceiptText,
            text: t("No reimbursements submitted yet."),
          }}
          rowActions={(item) => {
            const actions: DataTableRowAction[] = [];
            if (item.receiptUrl)
              actions.push({
                icon: ExternalLink,
                label: t("Open receipt"),
                href: item.receiptUrl,
              });
            if (item.status === "pending")
              actions.push({
                icon: Undo2,
                label: t("Withdraw"),
                danger: true,
                onClick: () => withdraw(item.id),
              });
            return actions;
          }}
        />
      </section>
      {quarterlyOpen && canViewQuarterly && (
        <DialogBackdrop onClose={() => setQuarterlyOpen(false)}>
          <section
            className="dialog quarterly-stats-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quarterly-reimbursement-title"
          >
            <DialogHeader
              eyebrow={t("Reimbursements")}
              title={t("Quarterly reimbursement overview")}
              titleId="quarterly-reimbursement-title"
              onClose={() => setQuarterlyOpen(false)}
              description={year}
            />
            <DialogBody>
              <div className="reimbursement-quarter-grid">
                {liveQuarterlyStats.map((quarter) => (
                  <article key={quarter.quarter}>
                    <span>Q{quarter.quarter}</span>
                    <strong>{money(quarter.totalCents, currency)}</strong>
                    <small>
                      {formatCount(
                        locale,
                        quarter.requestCount,
                        { one: "запит", few: "запити", many: "запитів" },
                        { one: "request", many: "requests" },
                      )}
                    </small>
                    <details>
                      <summary>{t("View employees")}</summary>
                      {quarter.rows.map((row) => (
                        <p key={row.id}>
                          {row.employeeFirstName} {row.employeeLastName} ·{" "}
                          {money(row.amountCents, row.currency)} ·{" "}
                          {t(row.status)}
                        </p>
                      ))}
                    </details>
                  </article>
                ))}
              </div>
            </DialogBody>
          </section>
        </DialogBackdrop>
      )}
      {canApprove && (
        <section className="panel data-panel expense-section">
          <PanelHeading
            title={t("Needs approval")}
            description={
              <>
                {pending.length} {t("pending")}
              </>
            }
          />
          {reviewMessage && (
            <p className="form-message success" role="status">
              {reviewMessage}
            </p>
          )}
          {reviewError && <FormError>{reviewError}</FormError>}
          {pending.map((item) => (
            <div className="expense-approval-row" key={item.id}>
              <span className="employee-person-cell">
                <Avatar
                  size="sm"
                  firstName={item.employeeFirstName}
                  lastName={item.employeeLastName}
                />
                <span>
                  <strong>
                    {item.employeeFirstName} {item.employeeLastName}
                  </strong>
                  <small>
                    {t(item.category)} · {item.description}
                  </small>
                </span>
              </span>
              <strong>{money(item.amountCents, item.currency)}</strong>
              <span className="approval-actions">
                <button
                  type="button"
                  onClick={() => setRejecting(item)}
                  aria-label={`${t("Reject reimbursement")} ${item.employeeFirstName} ${item.employeeLastName}`}
                  title={t("Reject reimbursement")}
                >
                  <X size={15} />
                </button>
                <button
                  type="button"
                  className="approve"
                  onClick={() => review(item.id, "approved")}
                  aria-label={`${t("Approve reimbursement")} ${item.employeeFirstName} ${item.employeeLastName}`}
                  title={t("Approve reimbursement")}
                >
                  <Check size={15} />
                </button>
              </span>
            </div>
          ))}
          {pending.length === 0 && (
            <EmptyState icon={Check}>
              {t("All expense requests are reviewed.")}
            </EmptyState>
          )}
        </section>
      )}
      {rejecting && (
        <RejectReimbursementDialog
          employee={`${rejecting.employeeFirstName} ${rejecting.employeeLastName}`}
          onClose={() => setRejecting(null)}
          onSubmit={(note) => review(rejecting.id, "rejected", note)}
        />
      )}
      {dialogOpen && policy && (
        <ExpenseDialog policy={policy} onClose={() => setDialogOpen(false)} />
      )}
    </div>
  );
}

function Summary({
  icon,
  label,
  value,
  note,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <article className="panel expense-summary-card">
      <span>{icon}</span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        <p>{note}</p>
      </div>
    </article>
  );
}

function ExpenseDialog({
  policy,
  onClose,
}: {
  policy: Policy;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uploadNote, setUploadNote] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setUploadNote(t("Preparing receipt…"));
    try {
      const form = new FormData(event.currentTarget);
      const receipt = form.get("receipt");
      if (receipt instanceof File && receipt.size > 0) {
        if (receipt.size > 10 * 1024 * 1024) {
          throw new Error(t("The maximum file size is 10 MB."));
        }
        form.set("receipt", await optimizeReceiptImage(receipt));
      }
      setUploadNote(t("Uploading securely…"));
      const response = await fetch("/api/reimbursements", {
        method: "POST",
        body: form,
      });
      const result = (await response.json()) as { error?: string };
      if (response.ok) {
        window.location.reload();
        return;
      }
      throw new Error(result.error ?? t("Could not submit the expense."));
    } catch (submissionError) {
      setError(
        submissionError instanceof Error
          ? submissionError.message
          : t("Could not submit the expense."),
      );
      setUploadNote("");
      setBusy(false);
    }
  }
  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog">
        <DialogHeader
          eyebrow={t("Reimbursement")}
          title={t("New expense")}
          onClose={onClose}
        />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <Field label={t("Category")}>
              <select name="category">
                <option value="Sport">{t("Sport")}</option>
                <option value="Health">{t("Health")}</option>
                <option value="Education">{t("Education")}</option>
                <option value="Other">{t("Other")}</option>
              </select>
            </Field>
            <Field label={`${t("Amount")}, ${policy.currency}`}>
              <input
                name="amount"
                type="number"
                min="0.01"
                max={policy.perRequestLimit / 100}
                step="0.01"
                required
              />
            </Field>
            <div className="span-two">
              <DateField
                name="expenseDate"
                label={t("Expense date")}
                required
              />
            </div>
            <Field label={t("Description")} className="span-two">
              <textarea name="description" rows={3} required />
            </Field>
            <Field label={t("Receipt file")} className="span-two">
              <input
                name="receipt"
                type="file"
                accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
                required={policy.requiresReceipt}
              />
              <small>
                {t(
                  "PDF, DOCX, JPEG, PNG or WebP · maximum 10 MB. Stored privately.",
                )}
              </small>
            </Field>
            <p className="muted span-two">
              {t("Policy")}: {money(policy.perRequestLimit, policy.currency)}{" "}
              {t("per request")}, {policy.maxRequestsPerYear}{" "}
              {t("requests per year")}.
            </p>
            {error && <FormError className="span-two">{error}</FormError>}
            {busy && uploadNote && (
              <p className="upload-progress-note span-two">{uploadNote}</p>
            )}
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary" disabled={busy}>
              {busy ? t("Submitting…") : t("Submit expense")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}

function RejectReimbursementDialog({
  employee,
  onClose,
  onSubmit,
}: {
  employee: string;
  onClose: () => void;
  onSubmit: (note: string) => void;
}) {
  const { t } = useI18n();
  const [note, setNote] = useState("");
  return (
    <DialogBackdrop onClose={onClose}>
      <section
        className="dialog small-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reject-reimbursement-title"
      >
        <DialogHeader
          eyebrow={t("Reimbursements")}
          title={t("Reject reimbursement")}
          titleId="reject-reimbursement-title"
          onClose={onClose}
        />
        <form
          className="dialog-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(note.trim());
          }}
        >
          <DialogBody className="form-grid">
            <p className="span-two">{employee}</p>
            <Field label={t("Reason for rejection")} className="span-two">
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                rows={4}
                required
              />
            </Field>
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button type="submit" variant="danger">
              {t("Reject reimbursement")}
            </Button>
          </DialogActions>
        </form>
      </section>
    </DialogBackdrop>
  );
}

async function optimizeReceiptImage(file: File) {
  if (!file.type.startsWith("image/") || file.size < 1_200_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxSide = 2200;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.84),
    );
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], replaceExtension(file.name, ".jpg"), {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  }
}

function replaceExtension(name: string, extension: string) {
  const stem = name.replace(/\.[^.]+$/, "") || "receipt";
  return `${stem}${extension}`;
}

function money(cents: number, currency: string) {
  return new Intl.NumberFormat("uk-UA", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}
