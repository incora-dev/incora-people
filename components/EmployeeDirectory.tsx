"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import {
  Building2,
  ChevronRight,
  Download,
  Filter,
  FileSpreadsheet,
  Mail,
  HousePlug,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import {
  DataTable,
  type DataTableColumn,
  type DataTableSort,
} from "@/components/ui/DataTable";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { DateField } from "@/components/ui/DateField";
import { Button } from "@/components/ui/Button";
import { LinkButton } from "@/components/ui/LinkButton";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Avatar } from "@/components/ui/Avatar";
import { Field } from "@/components/ui/Field";
import { FileField } from "@/components/ui/FileField";
import { FormError } from "@/components/ui/FormError";
import type { EmployeeDirectoryItem } from "@/modules/people/types";
import {
  PeopleActiveFilters,
  PeopleFilterMenu,
} from "@/components/PeopleFilterMenu";
import { useDismissibleLayer } from "@/components/ui/useDismissibleLayer";
import {
  matchesPeopleFilters,
  type PeopleFilterGroup,
  type PeopleFilterKey,
  type PeopleFilters,
} from "@/modules/people/filters";
import { formatEmployeeTenure, tenureYears } from "@/modules/people/tenure";
import {
  filterEmployeeDirectoryItems,
  isActiveDirectoryEmployee,
  isInactiveDirectoryEmployee,
  sortEmployeeDirectoryItems,
  type EmployeeDirectorySort,
  type EmployeeDirectoryInvitationFilter,
  type EmployeeDirectoryLifecycleFilter,
} from "@/modules/people/directory";
import type { OrgUnitDto, ReferenceValueDto } from "@/modules/admin/types";
import { OrgPlacementFields } from "@/components/OrgPlacementFields";
import { addCalendarMonths } from "@/modules/people/dates";

/** The only columns the Employee role sees; "open" is the row arrow. */
const employeeRoleColumns = [
  "person",
  "position",
  "department",
  "location",
  "manager",
  "hireDate",
  "open",
];

export function EmployeeDirectory({
  employees,
  canViewInactive,
  showStaffing,
  showInvitationState = false,
  canCreate,
  canExport,
  filterGroups,
  orgUnits,
  referenceValues,
  probationMonths,
  today,
}: {
  employees: EmployeeDirectoryItem[];
  /** The filters this role may use, built on the server. */
  filterGroups: PeopleFilterGroup[];
  canViewInactive: boolean;
  /** All columns; without it, only the Employee role's short list. */
  showStaffing: boolean;
  /** People managers see the invitation state as its own column and filter. */
  showInvitationState?: boolean;
  canCreate: boolean;
  canExport: boolean;
  orgUnits: OrgUnitDto[];
  referenceValues: ReferenceValueDto[];
  probationMonths: number;
  today: string;
}) {
  const { locale, t } = useI18n();
  const [query, setQuery] = useState("");
  const [selectedFilters, setFilters] = useState<PeopleFilters>({});
  // Only filters this role may use apply, even if state outlives a role change.
  const filters = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(selectedFilters).filter(([key]) =>
          filterGroups.some((group) => group.key === key),
        ),
      ) as PeopleFilters,
    [filterGroups, selectedFilters],
  );
  const [lifecycleFilter, setLifecycleFilter] =
    useState<EmployeeDirectoryLifecycleFilter>("active");
  const [invitationFilter, setInvitationFilter] =
    useState<EmployeeDirectoryInvitationFilter>("all");
  // One sort state for the column headers and the phone sort select.
  const [sort, setSort] = useState<DataTableSort>({
    key: "person",
    direction: "asc",
  });
  // Search and filters return to page 1; DataTable does it for sorting.
  const [page, setPage] = useState(1);
  function changeFilters(next: PeopleFilters) {
    setFilters(next);
    setPage(1);
  }
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterMenuKey, setFilterMenuKey] = useState<PeopleFilterKey | null>(
    null,
  );
  const filterMenuRef = useRef<HTMLDivElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  function closeFilters() {
    // Focus inside the closing menu would fall to the page start otherwise.
    const focusInside = filterMenuRef.current?.contains(document.activeElement);
    setFiltersOpen(false);
    if (focusInside) filterButtonRef.current?.focus();
  }
  useDismissibleLayer(filtersOpen, filterMenuRef, closeFilters);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const filteredEmployees = useMemo(
    () =>
      employees.filter((employee) =>
        matchesPeopleFilters(employee, filters, today),
      ),
    [employees, filters, today],
  );
  const matchingEmployees = useMemo(
    () =>
      filterEmployeeDirectoryItems(filteredEmployees, {
        query,
        lifecycle: "all",
        locale,
      }),
    [filteredEmployees, locale, query],
  );
  // The invitation dropdown narrows only the "Inactive" tab.
  const invitationFilterVisible =
    showInvitationState && lifecycleFilter === "inactive";
  const visible = useMemo(
    () =>
      sortEmployeeDirectoryItems(
        filterEmployeeDirectoryItems(matchingEmployees, {
          lifecycle: lifecycleFilter,
          invitation: invitationFilterVisible ? invitationFilter : "all",
          locale,
        }),
        "name-asc",
        locale,
        today,
        tenureYears,
      ),
    [
      invitationFilter,
      invitationFilterVisible,
      lifecycleFilter,
      locale,
      matchingEmployees,
      today,
    ],
  );
  const statusCounts = useMemo(
    () => ({
      active: matchingEmployees.filter(isActiveDirectoryEmployee).length,
      inactive: matchingEmployees.filter(isInactiveDirectoryEmployee).length,
      terminated: matchingEmployees.filter(
        (employee) => employee.lifecycleStatus === "terminated",
      ).length,
    }),
    [matchingEmployees],
  );
  const activeFilters = Object.keys(filters).length;

  // Screens up to 1500px hide only time at company and work mode; phones (up
  // to 760px) show the person, with position and department underneath, and
  // the status. hideBelow N hides a column below N px, so 1501 and 761 match
  // the old max-width 1500px and 760px rules.
  const laptop = 1501;
  const phone = 761;
  // Very small phones (up to 480px) keep only the person: no status badges.
  const smallPhone = 481;
  // 3. Built once per locale/day: sorting and width sizing depend on it.
  const allColumns = useMemo<DataTableColumn<EmployeeDirectoryItem>[]>(
    () => [
      {
        key: "person",
        header: "Person",
        minWidth: 220,
        // On phones the person text wraps instead of widening the table
        // (CSS: .employee-directory-table [data-col="person"]).
        sortValue: (employee) =>
          `${employee.firstName} ${employee.lastName}`.trim(),
        cell: (employee) => (
          <span className="employee-person-cell">
            <Avatar
              firstName={employee.firstName}
              lastName={employee.lastName}
              src={
                employee.photoFileId
                  ? `/api/files/${employee.photoFileId}`
                  : null
              }
            />
            <span>
              <strong className="font-medium">
                {employee.firstName} {employee.lastName}
              </strong>
              <small>
                <Mail size={13} /> {employee.email}
              </small>
              <small className="employee-mobile-context">
                {employee.jobTitle} · {employee.department}
                {employee.team ? ` · ${employee.team}` : ""}
              </small>
            </span>
          </span>
        ),
      },
      {
        key: "position",
        header: "Position",
        minWidth: 150,
        hideBelow: phone,
        sortValue: (employee) => employee.jobTitle,
        cell: (employee) => employee.jobTitle,
      },
      {
        key: "level",
        header: "Level",
        minWidth: 90,
        hideBelow: phone,
        sortValue: (employee) => employee.level,
        cell: (employee) => employee.level || "—",
      },
      {
        key: "department",
        header: "Department",
        minWidth: 115,
        hideBelow: phone,
        sortValue: (employee) => employee.department,
        cell: (employee) => (
          <span className="employee-department-cell">
            {employee.department}
          </span>
        ),
      },
      {
        key: "technologies",
        header: "Technologies",
        minWidth: 110,
        hideBelow: phone,
        sortValue: (employee) => employee.technologies,
        cell: (employee) => (
          <span className="technology-cell">
            {(employee.technologies ?? "")
              .split(",")
              .map((technology) => technology.trim())
              .filter(Boolean)
              .slice(0, 3)
              .map((technology) => (
                <em key={technology}>{technology}</em>
              ))}
            {!employee.technologies && "—"}
          </span>
        ),
      },
      {
        key: "team",
        header: "Team",
        minWidth: 105,
        hideBelow: phone,
        sortValue: (employee) => employee.team,
        cell: (employee) => employee.team || "—",
      },
      {
        key: "location",
        header: "Location",
        minWidth: 105,
        hideBelow: phone,
        sortValue: (employee) => employee.location,
        cell: (employee) => employee.location || "—",
      },
      {
        key: "manager",
        header: "Manager",
        minWidth: 135,
        hideBelow: phone,
        sortValue: (employee) => employee.managerName,
        cell: (employee) => employee.managerName || "—",
      },
      {
        key: "hireDate",
        header: "Hire date",
        minWidth: 100,
        hideBelow: phone,
        sortValue: (employee) => employee.startDate,
        cell: (employee) => formatDate(employee.startDate, locale),
      },
      {
        key: "tenure",
        header: "Time at company",
        minWidth: 105,
        hideBelow: laptop,
        // Unknown tenure sorts last.
        sortValue: (employee) => {
          const years = tenureYears(employee, today);
          return years >= 0 ? years : null;
        },
        cell: (employee) => formatEmployeeTenure(employee, locale, today),
      },
      {
        key: "workMode",
        header: "Work mode",
        minWidth: 105,
        hideBelow: laptop,
        sortValue: (employee) =>
          employee.workMode === "remote" ? t("Remote") : t("In office"),
        cell: (employee) => (
          <span className="employee-work-mode">
            {employee.workMode === "remote" ? (
              <HousePlug size={14} />
            ) : (
              <Building2 size={14} />
            )}{" "}
            {employee.workMode === "remote" ? t("Remote") : t("In office")}
          </span>
        ),
      },
      {
        key: "status",
        header: "Status",
        minWidth: 88,
        hideBelow: smallPhone,
        sortValue: (employee) => formatStatus(employee.lifecycleStatus, t),
        cell: (employee) => (
          <Chip status={employee.lifecycleStatus}>
            {formatStatus(employee.lifecycleStatus, t)}
          </Chip>
        ),
      },
      ...(showInvitationState
        ? [
            {
              key: "invitation",
              header: "Invitation",
              minWidth: 96,
              hideBelow: smallPhone,
              sortValue: (employee: EmployeeDirectoryItem) =>
                formatInvitationState(employee.invitationState, t),
              cell: (employee: EmployeeDirectoryItem) => (
                <Chip status={invitationStateClass(employee.invitationState)}>
                  {formatInvitationState(employee.invitationState, t)}
                </Chip>
              ),
            },
          ]
        : []),
      {
        // The arrow from the old layout: the row opens the profile.
        key: "open",
        header: "",
        minWidth: 0,
        cell: () => (
          <ChevronRight className="employee-open-cue" size={18} aria-hidden />
        ),
      },
    ],
    [locale, showInvitationState, t, today],
  );
  const employeeColumns = useMemo(
    () =>
      showStaffing
        ? allColumns
        : allColumns.filter(({ key }) => employeeRoleColumns.includes(key)),
    [allColumns, showStaffing],
  );
  return (
    <section className="panel directory-panel">
      <div className="directory-toolbar">
        <div className="directory-discovery-controls">
          <label className="field-search">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder={t("Search people…")}
              aria-label={t("Search people")}
            />
          </label>
          <div className="dropdown-anchor" ref={filterMenuRef}>
            <Button
              type="button"
              variant="ghost"
              ref={filterButtonRef}
              aria-expanded={filtersOpen}
              onClick={() => {
                setFilterMenuKey(null);
                setFiltersOpen((open) => !open);
              }}
            >
              <Filter size={16} /> {t("Add filter")}
              {activeFilters > 0 && (
                <span className="filter-count">{activeFilters}</span>
              )}
            </Button>
            {filtersOpen && (
              <PeopleFilterMenu
                groups={filterGroups}
                filters={filters}
                initialKey={filterMenuKey}
                onChange={changeFilters}
                onClose={closeFilters}
              />
            )}
          </div>
          <PeopleActiveFilters
            filters={filters}
            onChange={changeFilters}
            onEdit={(key) => {
              setFilterMenuKey(key);
              setFiltersOpen(true);
            }}
          />
          {/* Employees and managers only see active people: no switch. */}
          {(showInvitationState || canViewInactive) && (
            <SegmentedControl
              className="directory-quick-status"
              ariaLabel={t("Employee status filter")}
              value={lifecycleFilter}
              onChange={(value) => {
                setLifecycleFilter(value);
                setPage(1);
                if (value !== "inactive") setInvitationFilter("all");
              }}
              options={(
                [
                  ["active", "Active employees", statusCounts.active],
                  ...(showInvitationState
                    ? ([
                        [
                          "inactive",
                          "Inactive employees",
                          statusCounts.inactive,
                        ],
                      ] as const)
                    : []),
                  ...(canViewInactive
                    ? ([
                        [
                          "terminated",
                          "Terminated employees",
                          statusCounts.terminated,
                        ],
                      ] as const)
                    : []),
                ] as const
              ).map(([value, label, count]) => ({
                value,
                label: t(label),
                count,
              }))}
            />
          )}
          {invitationFilterVisible && (
            <label className="directory-cycle-select">
              <span>{t("Invitation")}</span>
              <select
                aria-label={t("Invitation status filter")}
                value={invitationFilter}
                // Chrome treats a clicked select as :focus-visible; mark mouse
                // focus so the ring shows only for the keyboard, as on buttons.
                onPointerDown={(event) =>
                  event.currentTarget.parentElement?.setAttribute(
                    "data-pointer",
                    "",
                  )
                }
                onBlur={(event) =>
                  event.currentTarget.parentElement?.removeAttribute(
                    "data-pointer",
                  )
                }
                onChange={(event) => {
                  setInvitationFilter(
                    event.target.value as EmployeeDirectoryInvitationFilter,
                  );
                  setPage(1);
                }}
              >
                <option value="all">{t("All inactive")}</option>
                <option value="not_sent">{t("Not sent")}</option>
                <option value="pending">{t("Invitation sent")}</option>
                <option value="expired">{t("Invitation expired")}</option>
              </select>
            </label>
          )}
          {/* Phones show rows without column headers, so sorting needs a
              control of its own there; wider screens sort by the headers. */}
          <label className="directory-compact-select directory-mobile-sort">
            <span className="sr-only">{t("Sort employees")}</span>
            <select
              value={sortOrderFor(sort) ?? "column"}
              onChange={(event) =>
                setSort(sortFor(event.target.value as EmployeeDirectorySort))
              }
              aria-label={t("Sort employees")}
            >
              {/* Shown while a column header other than these sorts. */}
              {!sortOrderFor(sort) && (
                <option value="column" disabled>
                  {t(
                    employeeColumns.find((column) => column.key === sort.key)
                      ?.header ?? "Sort employees",
                  )}{" "}
                  {sort.direction === "asc" ? "↑" : "↓"}
                </option>
              )}
              <option value="name-asc">{t("Name: A–Z")}</option>
              <option value="name-desc">{t("Name: Z–A")}</option>
              <option value="tenure-desc">{t("Longest tenure")}</option>
              <option value="tenure-asc">{t("Shortest tenure")}</option>
            </select>
          </label>
        </div>
        {/* No empty row (and its divider) for people without these actions. */}
        {(canExport || canCreate) && (
          <div className="directory-toolbar-actions">
            {canExport && (
              <LinkButton variant="ghost" href="/api/employees/export">
                <Download size={16} /> {t("Export CSV")}
              </LinkButton>
            )}
            {canCreate && (
              <>
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => setImportOpen(true)}
                >
                  <Upload size={16} /> {t("Import CSV")}
                </Button>
                <Button
                  variant="primary"
                  type="button"
                  onClick={() => setDialogOpen(true)}
                >
                  <Plus size={16} /> {t("Add employee")}
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      <DataTable
        className="employee-directory-table"
        rows={visible}
        rowKey={(employee) => employee.id}
        columns={employeeColumns}
        ariaLabel={t("Employee directory")}
        sort={sort}
        onSortChange={setSort}
        // No pager above the "No people found" message.
        pageSize={visible.length > 0 ? 20 : false}
        page={page}
        onPageChange={setPage}
        rowHref={(employee) => `/employees/${employee.id}`}
      />

      {visible.length === 0 && (
        <EmptyState
          variant="centered"
          icon={Search}
          title={t("No people found")}
        >
          <span>{t("Try another name or department.")}</span>
        </EmptyState>
      )}

      {dialogOpen && (
        <AddEmployeeDialog
          orgUnits={orgUnits}
          referenceValues={referenceValues}
          probationMonths={probationMonths}
          onClose={() => setDialogOpen(false)}
        />
      )}
      {importOpen && (
        <ImportEmployeesDialog onClose={() => setImportOpen(false)} />
      )}
    </section>
  );
}

function ImportEmployeesDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");
    setError("");
    const response = await fetch("/api/employees/import", {
      method: "POST",
      body: new FormData(event.currentTarget),
    });
    const result = (await response.json()) as {
      error?: string;
      message?: string;
      failed?: Array<{ row: number; error: string }>;
    };
    if (!response.ok) {
      setError(result.error ?? "Could not import the CSV.");
      setSubmitting(false);
      return;
    }
    const warning = result.failed?.length
      ? ` ${result.failed.length} row(s) could not be imported.`
      : "";
    setMessage(`${result.message ?? "Import complete."}${warning}`);
    setSubmitting(false);
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog compact-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-people-title"
      >
        <DialogHeader
          title={t("Import people")}
          titleId="import-people-title"
          onClose={onClose}
        />
        <form onSubmit={submit} className="dialog-form">
          <DialogBody className="form-grid">
            <div className="import-guidance span-two">
              <FileSpreadsheet size={28} />
              <div>
                <strong>{t("Upload up to 250 people in one CSV")}</strong>
                <span>
                  {t(
                    "Validate the column names with the template before importing.",
                  )}
                </span>
              </div>
            </div>
            <div className="span-two">
              <FileField
                name="file"
                label={t("CSV file")}
                accept=".csv,text/csv"
                required
              />
            </div>
            <LinkButton
              variant="ghost"
              className="import-template-link"
              href="/api/employees/import"
            >
              {t("Download CSV template")}
            </LinkButton>
            {error && <FormError className="span-two">{error}</FormError>}
            {message && <p className="form-success span-two">{message}</p>}
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Close")}
            </Button>
            <Button variant="primary" disabled={submitting}>
              {submitting ? t("Importing…") : t("Import people")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}

function formatInvitationState(
  state: EmployeeDirectoryItem["invitationState"],
  t: (key: string) => string,
) {
  if (state === "pending") return t("Invitation sent");
  if (state === "expired") return t("Invitation expired");
  if (state === "accepted") return t("Accepted");
  return t("Not sent");
}

function invitationStateClass(state: EmployeeDirectoryItem["invitationState"]) {
  if (state === "accepted") return "approved";
  if (state === "expired") return "rejected";
  if (state === "pending") return "pending";
  return "awaiting_invitation";
}

function formatStatus(status: string, t: (key: string) => string) {
  if (status === "probation") return t("Probation");
  if (status === "terminated") return t("Terminated");
  if (status === "working") return t("Working");
  if (status === "on_leave") return t("On leave");
  if (status === "inactive") return t("Inactive");
  return t("Active");
}

function formatDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function AddEmployeeDialog({
  onClose,
  orgUnits,
  referenceValues,
  probationMonths,
}: {
  onClose: () => void;
  orgUnits: OrgUnitDto[];
  referenceValues: ReferenceValueDto[];
  probationMonths: number;
}) {
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdEmployee, setCreatedEmployee] = useState<{
    id: number;
    firstName: string;
    lastName: string;
  } | null>(null);
  const [invitationBusy, setInvitationBusy] = useState(false);
  const [invitationError, setInvitationError] = useState("");
  const [invitationStatus, setInvitationStatus] = useState<
    "sent" | "failed" | "sending" | "uncertain" | null
  >(null);
  const [invitationAttemptId, setInvitationAttemptId] = useState<string | null>(
    null,
  );
  const [invitationRetrySafe, setInvitationRetrySafe] = useState(true);
  const [startDate, setStartDate] = useState("");
  const [probationEnd, setProbationEnd] = useState("");
  const [probationManuallySet, setProbationManuallySet] = useState(false);
  const [probationResetToken, setProbationResetToken] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    const response = await fetch("/api/employees", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = (await response.json()) as {
      error?: string;
      employee?: { id: number; firstName: string; lastName: string };
    };
    if (!response.ok) {
      setError(result.error ?? "Could not add this person.");
      setSubmitting(false);
      return;
    }
    if (!result.employee?.id) {
      setError("Employee was created, but its profile could not be opened.");
      setSubmitting(false);
      return;
    }
    setCreatedEmployee(result.employee);
    setSubmitting(false);
  }

  function closeDialog() {
    onClose();
    if (createdEmployee) window.location.reload();
  }

  async function sendCreatedEmployeeInvitation() {
    if (!createdEmployee || invitationBusy || invitationStatus === "sent") {
      return;
    }
    if (invitationStatus === "uncertain" && !invitationRetrySafe) {
      setInvitationError(
        t("Check the email provider before creating another attempt."),
      );
      return;
    }
    if (
      invitationStatus === "uncertain" &&
      !window.confirm(
        t(
          "The provider may have accepted this email. Check the result safely using the same request?",
        ),
      )
    ) {
      return;
    }
    const attemptId = invitationAttemptId ?? crypto.randomUUID();
    setInvitationAttemptId(attemptId);
    setInvitationRetrySafe(true);
    setInvitationBusy(true);
    setInvitationError("");
    setInvitationStatus("sending");
    try {
      const response = await fetch(
        `/api/employees/${createdEmployee.id}/invitation`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ attemptId }),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        result?: {
          status: "sent" | "failed" | "sending" | "uncertain";
          retrySafe: boolean;
        };
      };
      if (result.result?.status) setInvitationStatus(result.result.status);
      if (result.result) setInvitationRetrySafe(result.result.retrySafe);
      else if (!response.ok) setInvitationStatus(null);
      if (result.result?.status === "failed") setInvitationAttemptId(null);
      if (!response.ok) {
        setInvitationError(t(result.error ?? "Could not send the invitation."));
      } else if (
        result.result?.status === "uncertain" &&
        !result.result.retrySafe
      ) {
        setInvitationError(
          t("Check the email provider before creating another attempt."),
        );
      }
    } catch {
      setInvitationStatus("uncertain");
      setInvitationRetrySafe(true);
      setInvitationError(
        t(
          "The connection was interrupted. Check the invitation status before retrying.",
        ),
      );
    } finally {
      setInvitationBusy(false);
    }
  }

  return (
    <DialogBackdrop onClose={closeDialog}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-person-title"
      >
        <DialogHeader
          title={createdEmployee ? t("Employee created") : t("Add employee")}
          titleId="add-person-title"
          onClose={closeDialog}
        />
        {createdEmployee ? (
          <>
            <DialogBody className="employee-invitation-created">
              <p>
                <strong>
                  {createdEmployee.firstName} {createdEmployee.lastName}
                </strong>{" "}
                {t("and the employee account were created successfully.")}
              </p>
              <p>
                {t(
                  "Email invitation is optional; the employee signs in with Google using the registered work email.",
                )}
              </p>
              {invitationStatus === "sent" && (
                <p className="form-success" role="status">
                  {t("The email provider accepted the invitation for sending.")}
                </p>
              )}
              {invitationError && <FormError>{invitationError}</FormError>}
            </DialogBody>
            <DialogActions>
              {invitationStatus !== "sent" && (
                <Button
                  type="button"
                  variant="primary"
                  disabled={
                    invitationBusy ||
                    invitationStatus === "sending" ||
                    (invitationStatus === "uncertain" && !invitationRetrySafe)
                  }
                  onClick={() => void sendCreatedEmployeeInvitation()}
                >
                  {invitationBusy
                    ? t("Sending invitation…")
                    : invitationStatus === "uncertain"
                      ? t("Check invitation status")
                      : invitationStatus === "failed"
                        ? t("Retry invitation")
                        : t("Send invitation by email")}
                </Button>
              )}
              <Button type="button" variant="ghost" onClick={closeDialog}>
                {t(invitationStatus === "sent" ? "Done" : "Skip invitation")}
              </Button>
            </DialogActions>
          </>
        ) : (
          <form onSubmit={submit} className="dialog-form">
            <DialogBody className="form-grid">
              <Field label={t("First name")}>
                <input name="firstName" required autoFocus />
              </Field>
              <Field label={t("Last name")}>
                <input name="lastName" required />
              </Field>
              <Field label={t("Work email")} className="span-two">
                <input name="email" type="email" required />
              </Field>
              <Field label={t("Job title")}>
                <select name="jobTitle" required defaultValue="">
                  <option value="" disabled>
                    {t("Select value")}
                  </option>
                  {referenceValues
                    .filter((item) => item.kind === "position" && item.active)
                    .map((item) => (
                      <option key={item.id}>{item.label}</option>
                    ))}
                </select>
              </Field>
              <OrgPlacementFields units={orgUnits} />
              <Field label={t("Level")}>
                <select name="level" defaultValue="">
                  <option value="">{t("Not specified")}</option>
                  {referenceValues
                    .filter((item) => item.kind === "level" && item.active)
                    .map((item) => (
                      <option key={item.id}>{item.label}</option>
                    ))}
                </select>
              </Field>
              <DateField
                name="startDate"
                label={t("Start date")}
                value={startDate}
                required
                onValueChange={(value) => {
                  setStartDate(value);
                  if (!probationManuallySet) {
                    setProbationEnd(addCalendarMonths(value, probationMonths));
                    setProbationResetToken((token) => token + 1);
                  }
                }}
              />
              <DateField
                name="probationEnd"
                label={t("Probation end")}
                value={probationEnd}
                key={probationResetToken}
                onValueChange={(value) => {
                  setProbationEnd(value);
                  setProbationManuallySet(true);
                }}
              />
              {error && <FormError className="span-two">{error}</FormError>}
            </DialogBody>
            <DialogActions>
              <Button type="button" variant="ghost" onClick={onClose}>
                {t("Cancel")}
              </Button>
              <Button variant="primary" disabled={submitting}>
                {submitting ? t("Adding…") : t("Add employee")}
              </Button>
            </DialogActions>
          </form>
        )}
      </div>
    </DialogBackdrop>
  );
}

/** The phone sort option for a sort, or null for another column. */
function sortOrderFor(sort: DataTableSort): EmployeeDirectorySort | null {
  if (sort.key === "person")
    return sort.direction === "asc" ? "name-asc" : "name-desc";
  if (sort.key === "tenure")
    return sort.direction === "desc" ? "tenure-desc" : "tenure-asc";
  return null;
}

function sortFor(order: EmployeeDirectorySort): DataTableSort {
  if (order === "name-desc") return { key: "person", direction: "desc" };
  if (order === "tenure-desc") return { key: "tenure", direction: "desc" };
  if (order === "tenure-asc") return { key: "tenure", direction: "asc" };
  return { key: "person", direction: "asc" };
}
