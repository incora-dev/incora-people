"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import {
  Settings,
  Bug,
  Activity,
  AlertCircle,
  CalendarRange,
  Clock3,
  Check,
  Database,
  Download,
  KeyRound,
  Lock,
  Pencil,
  Search,
  ShieldCheck,
  Network,
  PackageSearch,
  ReceiptText,
  Save,
  UserCog,
  Users,
} from "lucide-react";
import {
  AccessGrantsDialog,
  type AccessGrantsData,
} from "@/components/AccessGrantsDialog";
import { BugTicketSettings } from "@/components/admin/BugTicketSettings";
import {
  AuditSettings,
  type AuditEventDto,
} from "@/components/admin/AuditSettings";
import { useI18n } from "@/components/LocaleProvider";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Checkbox } from "@/components/ui/Checkbox";
import { Switch } from "@/components/ui/Switch";
import { Button } from "@/components/ui/Button";
import { LinkButton } from "@/components/ui/LinkButton";
import { Chip } from "@/components/ui/Chip";
import { TabLink, TabNav } from "@/components/ui/TabNav";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import {
  BalanceDialog,
  ExpensePolicySettings,
  LeavePolicyDialog,
  OrganizationSettings,
} from "@/components/admin/AdminSettingsEditors";
import { HolidaySettings } from "@/components/admin/HolidaySettings";
import { TimeProjectSettings } from "@/components/admin/TimeProjectSettings";
import { ReferenceDataSettings } from "@/components/admin/ReferenceDataSettings";
import { AnnouncementEmailPreview } from "@/components/admin/AnnouncementEmailPreview";
import { InvitationReadinessPanel } from "@/components/admin/InvitationReadinessPanel";
import type { InvitationReadiness } from "@/modules/invitations/readiness";
import type {
  AccessPolicyDto as Policy,
  AdminPersonDto as Person,
  CompanyHolidayDto as CompanyHoliday,
  ExpensePolicyDto as ExpensePolicy,
  LeaveBalanceDto as Balance,
  LeaveTypeDto as LeaveType,
  OrgUnitDto as OrgUnit,
  ReportingPersonDto as ReportingPerson,
  ReferenceValueDto,
  TimeProjectDto as TimeProject,
} from "@/modules/admin/types";
import type { IntegrityCheck } from "@/modules/admin/integrity";
import { DialogActions } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { PanelHeading } from "@/components/ui/PanelHeading";

const permissionColumns = [
  ["managePeople", "Manage people"],
  ["viewSensitiveData", "Sensitive data"],
  ["approveLeave", "Approve leave"],
  ["approveTime", "Approve time"],
  ["approveExpenses", "Expenses"],
  ["viewAudit", "Audit log"],
  ["manageSettings", "Admin settings"],
  ["manageInventory", "Manage inventory"],
] as const;

function personName(person: Person) {
  return person.firstName && person.lastName
    ? `${person.firstName} ${person.lastName}`
    : person.email;
}

const roleLabels: Record<string, string> = {
  employee: "Employee",
  manager: "Manager",
  hr_admin: "HR administrator",
  super_admin: "Super administrator",
};

export function AdminSettings({
  policies: initialPolicies,
  types: initialTypes,
  people: initialPeople,
  balances: initialBalances,
  expensePolicies: initialExpensePolicies,
  units: initialUnits,
  reporting: initialReporting,
  holidays,
  year,
  currentUserRole,
  canViewAudit,
  canManageProjects,
  identity,
  auditEvents,
  projects,
  referenceValues,
  integrity,
  systemSettings,
  invitationReadiness,
  announcementManagers,
}: {
  policies: Policy[];
  types: LeaveType[];
  people: Person[];
  balances: Balance[];
  expensePolicies: ExpensePolicy[];
  units: OrgUnit[];
  reporting: ReportingPerson[];
  holidays: CompanyHoliday[];
  year: number;
  currentUserRole: string;
  canViewAudit: boolean;
  /** Project actions and pages need the project manager flag. */
  canManageProjects: boolean;
  identity: {
    mode: "demo" | "protected";
    provider: string;
    allowedEmailDomain: string;
    configured: boolean;
  };
  auditEvents: AuditEventDto[];
  projects: TimeProject[];
  referenceValues: ReferenceValueDto[];
  integrity: {
    checkedAt: string;
    healthy: boolean;
    checks: IntegrityCheck[];
  };
  systemSettings: Record<string, unknown>;
  invitationReadiness?: {
    readiness: InvitationReadiness;
    enforced: boolean;
    googleSignIn: boolean;
  } | null;
  /** HR and super administrators choose who else manages announcements. */
  announcementManagers?: AccessGrantsData;
}) {
  const { t } = useI18n();
  const [managersOpen, setManagersOpen] = useState(false);
  const [managerGrants, setManagerGrants] = useState(
    announcementManagers?.grants ?? [],
  );
  const [policies, setPolicies] = useState(initialPolicies);
  // What the server has: rows that differ from it have unsaved changes.
  const [savedPolicies, setSavedPolicies] = useState(initialPolicies);
  const [types, setTypes] = useState(initialTypes);
  const [people, setPeople] = useState(initialPeople);
  const [balances, setBalances] = useState(initialBalances);
  const [expensePolicies, setExpensePolicies] = useState(
    initialExpensePolicies,
  );
  const [units, setUnits] = useState(initialUnits);
  const [reporting, setReporting] = useState(initialReporting);
  const [query, setQuery] = useState("");
  const [editingType, setEditingType] = useState<LeaveType | null>(null);
  const [editingBalance, setEditingBalance] = useState<Balance | null>(null);
  const [message, setMessage] = useState("");
  const [messageKind, setMessageKind] = useState<"success" | "error">(
    "success",
  );
  const [activeSection, setActiveSection] = useState("overview");
  const isSuperAdmin = currentUserRole === "super_admin";

  function showMessage(text: string, kind: "success" | "error" = "success") {
    setMessageKind(kind);
    setMessage(text);
  }

  // Children that say what kind of message it is send translated text;
  // older ones send a translation key and the text decides the kind.
  function handleChildMessage(text: string, kind?: "success" | "error") {
    const localized = kind ? text : t(text);
    const isError =
      kind === "error" ||
      (kind === undefined &&
        /^(Could not|Unable|Failed|Не вдалося|Помилка|Потрібен)/i.test(text));
    showMessage(localized, isError ? "error" : "success");
  }
  const defaults = systemSettings.employee_defaults as
    | {
        division: string;
        location: string;
        workMode: "office" | "remote";
        employmentType: string;
        timezone: string;
        workDays: string;
        startTime: string;
        endTime: string;
        breakMinutes: number;
        probationMonths?: number;
      }
    | undefined;

  useEffect(() => {
    const readHash = () => {
      const value = window.location.hash.replace(/^#settings-/, "");
      if (
        [
          "overview",
          "leave",
          "expenses",
          "organization",
          "reference-data",
          "access",
          "defaults",
          "projects",
          "bugs",
          "audit",
        ].includes(value)
      ) {
        setActiveSection(value);
      }
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

  function openSection(section: string) {
    setActiveSection(section);
    window.history.replaceState(null, "", `#settings-${section}`);
  }

  const showSection = (section: string) => activeSection === section;

  // Access matrix: one row per group, one checkbox column per permission.
  // Changes stay local until the row's Save action sends them, so rows
  // with unsaved changes are marked and only they can be saved.
  const unsavedPolicyIds = useMemo(
    () =>
      new Set(
        policies
          .filter((policy) => {
            const saved = savedPolicies.find((item) => item.id === policy.id);
            return (
              saved !== undefined &&
              permissionColumns.some(([key]) => saved[key] !== policy[key])
            );
          })
          .map((policy) => policy.id),
      ),
    [policies, savedPolicies],
  );
  const accessColumns = useMemo<DataTableColumn<Policy>[]>(
    () => [
      {
        key: "group",
        header: "Group",
        minWidth: 170,
        exportValue: (policy) => policy.label,
        cell: (policy) => (
          <span className="access-group-cell">
            <strong>{policy.label}</strong>
            <small>{policy.role}</small>
            {unsavedPolicyIds.has(policy.id) && (
              <em className="access-unsaved-note">{t("Unsaved changes")}</em>
            )}
          </span>
        ),
      },
      ...permissionColumns.map(([key, label]): DataTableColumn<Policy> => ({
        key,
        header: label,
        // Equal columns that share the spare width; long headers wrap
        // instead of widening the table.
        minWidth: 96,
        truncate: true,
        grow: 1,
        align: "center",
        cell: (policy) => (
          <Checkbox
            className="permission-check"
            data-label={t(label)}
            // Super Admin always manages inventory; the stored flag stays 0.
            checked={
              policy[key] ||
              (policy.role === "super_admin" && key === "manageInventory")
            }
            aria-label={`${t(label)} · ${policy.label}`}
            disabled={
              policy.role === "super_admin" ||
              (policy.role === "hr_admin" && key === "manageSettings") ||
              (key === "manageInventory" && policy.role !== "hr_admin")
            }
            onChange={(event) =>
              setPolicies((items) =>
                items.map((item) =>
                  item.id === policy.id
                    ? { ...item, [key]: event.target.checked }
                    : item,
                ),
              )
            }
          />
        ),
      })),
    ],
    [t, unsavedPolicyIds],
  );

  // User access groups: one row per account; role and project access save
  // as soon as they change. Search returns the table to page 1.
  const [userQuery, setUserQuery] = useState("");
  const [userPage, setUserPage] = useState(1);
  const visiblePeople = useMemo(() => {
    const term = userQuery.toLocaleLowerCase().trim();
    return people.filter(
      (person) =>
        !term ||
        `${personName(person)} ${person.email} ${person.jobTitle ?? ""} ${t(roleLabels[person.role] ?? person.role)}`
          .toLocaleLowerCase()
          .includes(term),
    );
  }, [people, userQuery, t]);
  // Built once per role and locale: rebuilding it on every render would
  // make the table sort and measure every account on each keystroke.
  // changeRole only uses state setters, t and the row it is given.
  const userColumns = useMemo<DataTableColumn<Person>[]>(
    () => [
      {
        key: "person",
        header: "Employee",
        minWidth: 220,
        truncate: true,
        grow: 1,
        sortValue: (person) => personName(person),
        exportValue: (person) => personName(person),
        cell: (person) => (
          <span className="employee-person-cell">
            <Avatar
              size="sm"
              firstName={person.firstName}
              lastName={person.lastName}
            />
            <span>
              <strong>{personName(person)}</strong>
              <small>
                {person.firstName
                  ? `${person.email} · ${person.jobTitle}`
                  : t("SSO account · not linked to an employee profile")}
              </small>
            </span>
          </span>
        ),
      },
      {
        key: "role",
        header: "Role",
        minWidth: 200,
        // From the least to the most access.
        sortValue: (person) =>
          ["employee", "manager", "hr_admin", "super_admin"].indexOf(
            person.role,
          ),
        exportValue: (person) => t(roleLabels[person.role] ?? person.role),
        cell: (person) => (
          <span className="user-role-field" data-label={t("Role")}>
            <select
              className="user-role-select"
              value={person.role}
              aria-label={`${t("Role for")} ${personName(person)}`}
              disabled={
                person.role === "super_admin" &&
                currentUserRole !== "super_admin"
              }
              onChange={(event) =>
                changeRole(
                  person.userId,
                  event.target.value,
                  person.manageProjects,
                )
              }
            >
              <option value="employee">{t("Employee")}</option>
              <option value="manager">{t("Manager")}</option>
              <option value="hr_admin">{t("HR administrator")}</option>
              <option value="super_admin">{t("Super administrator")}</option>
            </select>
          </span>
        ),
      },
      {
        key: "projects",
        header: "Project manager access",
        minWidth: 150,
        align: "center",
        sortValue: (person) => (person.manageProjects ? 1 : 0),
        exportValue: (person) => (person.manageProjects ? t("Yes") : t("No")),
        cell: (person) => (
          <Switch
            className="project-access-toggle"
            data-label={t("Project manager access")}
            checked={person.manageProjects}
            disabled={
              person.role === "super_admin" && currentUserRole !== "super_admin"
            }
            aria-label={`${t("Project manager access for")} ${personName(person)}`}
            onChange={(event) =>
              changeRole(person.userId, person.role, event.target.checked)
            }
          />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUserRole, t],
  );

  // Search narrows the rows; it returns the table to page 1.
  const [balancePage, setBalancePage] = useState(1);
  const balanceColumns = useMemo<DataTableColumn<Balance>[]>(
    () => [
      {
        key: "employee",
        header: "Employee",
        minWidth: 170,
        sortValue: (balance) => `${balance.firstName} ${balance.lastName}`,
        cell: (balance) => (
          <span className="admin-balance-employee">
            <strong>
              {balance.firstName} {balance.lastName}
            </strong>
            <small>EMP-{String(balance.employeeId).padStart(3, "0")}</small>
          </span>
        ),
      },
      {
        key: "policy",
        header: "Policy",
        sortValue: (balance) => t(balance.typeName),
        cell: (balance) => (
          <span className="leave-type-cell">
            <i style={{ background: balance.color }} /> {t(balance.typeName)}
          </span>
        ),
      },
      {
        key: "allowance",
        header: "Allowance",
        minWidth: 80,
        sortValue: (balance) => balance.allowance,
        cell: (balance) => balance.allowance,
      },
      {
        key: "adjustment",
        header: "Adjustment",
        minWidth: 85,
        sortValue: (balance) => balance.adjustment,
        cell: (balance) =>
          `${balance.adjustment > 0 ? "+" : ""}${balance.adjustment}`,
      },
      {
        key: "used",
        header: "Used",
        minWidth: 65,
        sortValue: (balance) => balance.used,
        cell: (balance) => balance.used,
      },
      {
        key: "available",
        header: "Available",
        minWidth: 75,
        sortValue: (balance) =>
          balance.allowance + balance.adjustment - balance.used,
        cell: (balance) => (
          <strong>
            {balance.allowance + balance.adjustment - balance.used}
          </strong>
        ),
      },
    ],
    [t],
  );

  const visibleBalances = useMemo(() => {
    const term = query.toLowerCase().trim();
    // The table shows the translated policy name; match it and the stored one.
    return balances.filter(
      (item) =>
        !term ||
        `${item.firstName} ${item.lastName} ${t(item.typeName)} ${item.typeName}`
          .toLowerCase()
          .includes(term),
    );
  }, [balances, query, t]);

  async function savePolicy(policy: Policy) {
    setMessage("");
    setMessageKind("success");
    let response: Response;
    let result: { policy?: Policy; error?: string } = {};
    try {
      response = await fetch(`/api/admin/access-policies/${policy.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(policy),
      });
      // An empty or non-JSON reply becomes the generic error below.
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      showMessage(t("Could not save permissions."), "error");
      return;
    }
    if (response.ok && result.policy) {
      const saved = result.policy;
      setPolicies((items) =>
        items.map((item) => (item.id === policy.id ? saved : item)),
      );
      setSavedPolicies((items) =>
        items.map((item) => (item.id === policy.id ? saved : item)),
      );
      showMessage(`${policy.label}: ${t("permissions saved.")}`);
    } else {
      showMessage(t(result.error ?? "Could not save permissions."), "error");
    }
  }

  async function changeRole(
    userId: number,
    role: string,
    manageProjects: boolean,
  ) {
    let response: Response;
    let result: { error?: string } = {};
    try {
      response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          role,
          manageProjects,
        }),
      });
      // An empty or non-JSON reply becomes the generic error below.
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      showMessage(t("Could not update the user."), "error");
      return;
    }
    if (response.ok) {
      setPeople((items) =>
        items.map((item) =>
          item.userId === userId
            ? {
                ...item,
                role,
                manageProjects,
              }
            : item,
        ),
      );
      showMessage(t("User access group updated."));
    } else {
      showMessage(t(result.error ?? "Could not update the user."), "error");
    }
  }

  return (
    <>
      <PageHeader
        className="settings-heading"
        icon={Settings}
        title={t("Settings")}
        actions={
          message && (
            <span
              className={`settings-toast ${messageKind === "error" ? "settings-toast-error" : ""}`}
              role={messageKind === "error" ? "alert" : "status"}
              aria-live="polite"
            >
              {messageKind === "error" ? (
                <AlertCircle size={14} aria-hidden="true" />
              ) : (
                <Check size={14} aria-hidden="true" />
              )}{" "}
              {message}
            </span>
          )
        }
      />
      <TabNav
        className="settings-section-index"
        aria-label={t("Settings sections")}
      >
        <TabLink
          native
          href="#settings-overview"
          current={activeSection === "overview"}
          onClick={(event) => {
            event.preventDefault();
            openSection("overview");
          }}
        >
          {t("Overview")}
        </TabLink>
        <TabLink
          native
          href="#settings-leave"
          current={activeSection === "leave"}
          onClick={(event) => {
            event.preventDefault();
            openSection("leave");
          }}
        >
          {t("Leave policies")}
        </TabLink>
        <TabLink
          native
          href="#settings-expenses"
          current={activeSection === "expenses"}
          onClick={(event) => {
            event.preventDefault();
            openSection("expenses");
          }}
        >
          {t("Reimbursements")}
        </TabLink>
        <TabLink
          native
          href="#settings-organization"
          current={activeSection === "organization"}
          onClick={(event) => {
            event.preventDefault();
            openSection("organization");
          }}
        >
          {t("Organization")}
        </TabLink>
        <TabLink
          native
          href="#settings-reference-data"
          current={activeSection === "reference-data"}
          onClick={(event) => {
            event.preventDefault();
            openSection("reference-data");
          }}
        >
          {t("Profile dictionaries")}
        </TabLink>
        {(isSuperAdmin || announcementManagers) && (
          <TabLink
            native
            href="#settings-access"
            current={activeSection === "access"}
            onClick={(event) => {
              event.preventDefault();
              openSection("access");
            }}
          >
            {t("Roles & access")}
          </TabLink>
        )}
        {currentUserRole === "super_admin" && (
          <TabLink
            native
            href="#settings-defaults"
            current={activeSection === "defaults"}
            onClick={(event) => {
              event.preventDefault();
              openSection("defaults");
            }}
          >
            {t("Employee defaults")}
          </TabLink>
        )}
        <TabLink
          native
          href="#settings-projects"
          current={activeSection === "projects"}
          onClick={(event) => {
            event.preventDefault();
            openSection("projects");
          }}
        >
          <Clock3 size={14} /> {t("Time projects")}
        </TabLink>
        <TabLink
          native
          href="#settings-bugs"
          current={activeSection === "bugs"}
          onClick={(event) => {
            event.preventDefault();
            openSection("bugs");
          }}
        >
          <Bug size={14} /> {t("Bug tickets")}
        </TabLink>
        {canViewAudit && (
          <TabLink
            native
            href="#settings-audit"
            current={activeSection === "audit"}
            onClick={(event) => {
              event.preventDefault();
              openSection("audit");
            }}
          >
            <Activity size={14} /> {t("Audit log")}
          </TabLink>
        )}
      </TabNav>

      {showSection("overview") && (
        <section className="settings-section" id="settings-overview">
          <SectionTitle title={t("Overview")} />
          <>
            <section className="settings-grid">
              <Summary
                icon={<Database />}
                label={t("Database")}
                value="Cloudflare D1"
                note={t("Connected")}
                href="/api/admin/backup"
              />
              <Summary
                icon={<CalendarRange />}
                label={t("Leave policies")}
                value={`${types.length} ${t("active types")}`}
                note={`${balances.length} ${t("balances")}`}
                onClick={() => openSection("leave")}
              />
              <Summary
                icon={<Users />}
                label={t("User accounts")}
                value={`${people.length} ${t("mapped users")}`}
                note={`${policies.length} ${t("access groups")}`}
                onClick={isSuperAdmin ? () => openSection("access") : undefined}
              />
              <Summary
                icon={<ShieldCheck />}
                label={t("Google SSO")}
                value={
                  identity.mode === "protected"
                    ? identity.configured
                      ? t("Active")
                      : t("Configuration required")
                    : t("Ready to activate")
                }
                note={
                  identity.allowedEmailDomain === "*"
                    ? t("Any verified Google account")
                    : `${t("Only")} @${identity.allowedEmailDomain}`
                }
                onClick={isSuperAdmin ? () => openSection("access") : undefined}
              />
              <Summary
                icon={<ReceiptText />}
                label={t("Reimbursements")}
                value={`${expensePolicies.length} ${t("active policy")}`}
                note={t("Limits are editable")}
                onClick={() => openSection("expenses")}
              />
              <Summary
                icon={<Network />}
                label={t("Organization")}
                value={`${units.length} ${t("units")}`}
                note={`${reporting.length} ${t("reporting lines")}`}
                onClick={() => openSection("organization")}
              />
              <Summary
                icon={<ShieldCheck />}
                label={t("Data integrity")}
                value={
                  integrity.healthy ? t("Healthy") : t("Attention required")
                }
                note={`${integrity.checks.reduce((sum, item) => sum + item.count, 0)} ${t("integrity issues")}`}
                onClick={() =>
                  document
                    .getElementById("settings-integrity")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
              />
              {(isSuperAdmin || currentUserRole === "hr_admin") && (
                <Link
                  className="panel setting-card setting-card-link"
                  href="/inventory"
                >
                  <PackageSearch />
                  <div>
                    <small>{t("Office inventory")}</small>
                    <strong>{t("Equipment and merchandise")}</strong>
                  </div>
                  <Chip tone="success">{t("Open")}</Chip>
                </Link>
              )}
            </section>
            {isSuperAdmin && identity.mode === "protected" && (
              <AnnouncementEmailPreview />
            )}
            <article className="panel admin-help">
              <KeyRound size={19} />
              <div>
                <strong>
                  {t("No access rules are hidden in the UI anymore.")}
                </strong>
                <p>
                  {t(
                    "The role matrix below is enforced by employee editing, private profile fields, Leave approvals, Time approvals, audit access and this admin area.",
                  )}
                </p>
              </div>
              <div className="admin-help-actions">
                <LinkButton variant="ghost" href="/api/admin/backup">
                  <Download size={15} /> {t("Export backup")}
                </LinkButton>
                <LinkButton
                  native
                  variant="primary"
                  href="#settings-access"
                  onClick={(event) => {
                    event.preventDefault();
                    openSection("access");
                  }}
                >
                  {t("Review access")}
                </LinkButton>
              </div>
            </article>
            <article className="panel data-panel" id="settings-integrity">
              <PanelHeading
                title={t("Data integrity")}
                description={t(
                  "Automatic checks across all persistent modules",
                )}
                actions={
                  <Chip tone={integrity.healthy ? "success" : "warning"}>
                    {integrity.healthy ? t("Healthy") : t("Attention required")}
                  </Chip>
                }
              />
              <div className="integrity-check-list">
                {integrity.checks.map((check) => (
                  <div key={check.key}>
                    <span>{t(check.label)}</span>
                    <strong>{check.count}</strong>
                  </div>
                ))}
              </div>
            </article>
            {isSuperAdmin && invitationReadiness && (
              <InvitationReadinessPanel {...invitationReadiness} />
            )}
          </>
        </section>
      )}

      {showSection("defaults") &&
        currentUserRole === "super_admin" &&
        defaults && (
          <section className="settings-section" id="settings-defaults">
            <SectionTitle title={t("Employee defaults")} />
            <SystemDefaultsSettings
              initialValue={{
                ...defaults,
                probationMonths: defaults.probationMonths ?? 3,
              }}
              divisions={units
                .filter((unit) => unit.type === "division" && unit.active)
                .map((unit) => unit.name)}
              employmentTypes={referenceValues
                .filter(
                  (item) => item.kind === "employment_type" && item.active,
                )
                .map((item) => item.label)}
              onMessage={handleChildMessage}
            />
          </section>
        )}

      {showSection("expenses") && (
        <section className="settings-section" id="settings-expenses">
          <SectionTitle title={t("Reimbursements")} />
          <ExpensePolicySettings
            policies={expensePolicies}
            onSaved={(policy) => {
              setExpensePolicies((items) =>
                items.map((item) => (item.id === policy.id ? policy : item)),
              );
              showMessage(t("Reimbursement policy updated."));
            }}
          />
        </section>
      )}

      {showSection("organization") && (
        <section className="settings-section" id="settings-organization">
          <SectionTitle title={t("Organization")} />
          <OrganizationSettings
            units={units}
            people={reporting}
            onUnitsChange={setUnits}
            onPeopleChange={setReporting}
            onMessage={handleChildMessage}
          />
        </section>
      )}

      {showSection("reference-data") && (
        <section className="settings-section" id="settings-reference-data">
          <SectionTitle title={t("Profile dictionaries")} />
          <ReferenceDataSettings
            initialValues={referenceValues}
            onMessage={handleChildMessage}
          />
        </section>
      )}

      {showSection("bugs") && (
        <section className="settings-section" id="settings-bugs">
          <SectionTitle title={t("Bug tickets")} />
          <BugTicketSettings />
        </section>
      )}

      {showSection("projects") && (
        <section className="settings-section" id="settings-projects">
          <SectionTitle title={t("Time projects")} />
          <TimeProjectSettings
            projects={projects}
            canManage={canManageProjects}
            onMessage={handleChildMessage}
          />
        </section>
      )}

      {showSection("audit") && canViewAudit && (
        <section className="settings-section" id="settings-audit">
          <SectionTitle title={t("Audit log")} />
          <AuditSettings events={auditEvents} />
        </section>
      )}

      {showSection("leave") && (
        <section className="settings-section" id="settings-leave">
          <SectionTitle title={t("Leave policies")} />
          <>
            <section className="leave-policy-grid">
              {types.map((type) => (
                <article className="panel leave-policy-card" key={type.id}>
                  <i style={{ background: type.color }} />
                  <div>
                    <span>{type.code}</span>
                    <h2>{t(type.name)}</h2>
                    <p>
                      {type.defaultAllowance} {t("days by default")} ·{" "}
                      {type.requiresApproval
                        ? t("approval required")
                        : t("automatic approval")}
                    </p>
                  </div>
                  <Button
                    variant="icon"
                    onClick={() => setEditingType(type)}
                    aria-label={`${t("Edit")} ${t(type.name)}`}
                  >
                    <Pencil size={15} />
                  </Button>
                </article>
              ))}
            </section>
            <section className="panel data-panel">
              <PanelHeading
                title={
                  <>
                    {t("Employee balances")} · {year}
                  </>
                }
                description={t("Allowance + adjustment − used = available")}
                actions={
                  <label className="admin-table-search">
                    <Search size={14} />
                    <input
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setBalancePage(1);
                      }}
                      placeholder={t("Search employee or policy")}
                    />
                  </label>
                }
              />
              <DataTable
                rows={visibleBalances}
                sizeRows={balances}
                rowKey={(balance) => balance.id}
                columns={balanceColumns}
                ariaLabel={t("Employee balances")}
                page={balancePage}
                onPageChange={setBalancePage}
                empty={
                  query.trim()
                    ? { icon: Search, text: t("No matching balances.") }
                    : { icon: CalendarRange, text: t("No balances yet.") }
                }
                rowActions={(balance) => [
                  {
                    icon: Pencil,
                    label: `${t("Edit")} ${balance.firstName} ${balance.lastName} ${t(balance.typeName)}`,
                    onClick: () => setEditingBalance(balance),
                  },
                ]}
              />
            </section>
            <HolidaySettings
              holidays={holidays}
              onMessage={handleChildMessage}
            />
          </>
        </section>
      )}

      {showSection("access") && (
        <section className="settings-section" id="settings-access">
          <SectionTitle title={t("Roles & access")} />
          {isSuperAdmin ? (
            <>
              <section className="panel access-matrix">
                <PanelHeading
                  title={t("Access matrix")}
                  description={t("Permissions granted to each user group")}
                />
                <DataTable
                  className="access-matrix-table"
                  rows={policies}
                  rowKey={(policy) => policy.id}
                  columns={accessColumns}
                  ariaLabel={t("Access matrix")}
                  pageSize={false}
                  rowClassName={(policy) =>
                    unsavedPolicyIds.has(policy.id)
                      ? "access-row-unsaved"
                      : undefined
                  }
                  rowActions={(policy) =>
                    policy.role === "super_admin"
                      ? [
                          {
                            icon: Lock,
                            label: t("Protected"),
                            disabled: true,
                          },
                        ]
                      : [
                          {
                            icon: Save,
                            label: `${t("Save")} ${policy.label}`,
                            disabled: !unsavedPolicyIds.has(policy.id),
                            onClick: () => savePolicy(policy),
                          },
                        ]
                  }
                />
              </section>
              <section className="panel data-panel">
                <PanelHeading
                  title={t("User access groups")}
                  description={t(
                    "Assign a role to each mapped employee account",
                  )}
                  actions={
                    <label className="admin-table-search">
                      <Search size={14} />
                      <input
                        value={userQuery}
                        onChange={(event) => {
                          setUserQuery(event.target.value);
                          setUserPage(1);
                        }}
                        placeholder={t("Search people or role")}
                        aria-label={t("Search people or role")}
                      />
                    </label>
                  }
                />
                <DataTable
                  className="user-access-table"
                  rows={visiblePeople}
                  sizeRows={people}
                  rowKey={(person) => person.userId}
                  columns={userColumns}
                  ariaLabel={t("User access groups")}
                  page={userPage}
                  onPageChange={setUserPage}
                  empty={{ icon: Search, text: t("No matching users.") }}
                />
              </section>
            </>
          ) : (
            <section className="panel data-panel access-readonly" role="note">
              <h2>{t("Roles & access")}</h2>
              <p>
                {t(
                  "Only super administrators can change roles, permissions or project access.",
                )}
              </p>
            </section>
          )}
          {announcementManagers && (
            <section className="panel data-panel">
              <PanelHeading
                title={t("Who manages announcements")}
                description={t(
                  "HR and super administrators always manage announcements. Grant it to anyone else here.",
                )}
                actions={
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setManagersOpen(true)}
                  >
                    <UserCog size={16} /> {t("Access")}
                  </Button>
                }
              />
              {managerGrants.length === 0 ? (
                <EmptyState className="justify-start! px-[18px]! py-[14px]!">
                  {t("Nobody else has access yet.")}
                </EmptyState>
              ) : (
                <ul className="access-grants-list mt-0! px-[18px]! [&>li]:px-0! [&>li:last-child]:border-b-0!">
                  {managerGrants.map((grant) => (
                    <li key={grant.employeeId}>
                      <Avatar
                        size="sm"
                        firstName={grant.firstName}
                        lastName={grant.lastName}
                      />
                      <span>
                        <strong>
                          {grant.firstName} {grant.lastName}
                        </strong>
                        {grant.jobTitle && <small>{grant.jobTitle}</small>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {managersOpen && announcementManagers && (
            <AccessGrantsDialog
              endpoint="/api/admin/announcement-managers"
              title={t("Who manages announcements")}
              description={t(
                "HR and super administrators always manage announcements. Grant it to anyone else here.",
              )}
              grants={managerGrants}
              people={announcementManagers.people}
              onChange={setManagerGrants}
              onClose={() => setManagersOpen(false)}
            />
          )}
        </section>
      )}

      {editingType && (
        <LeavePolicyDialog
          policy={editingType}
          year={year}
          onClose={() => setEditingType(null)}
          onSaved={(policy) => {
            setTypes((items) =>
              items.map((item) => (item.id === policy.id ? policy : item)),
            );
            setEditingType(null);
            showMessage(t("Leave policy updated."));
          }}
        />
      )}
      {editingBalance && (
        <BalanceDialog
          balance={editingBalance}
          onClose={() => setEditingBalance(null)}
          onSaved={(balance) => {
            setBalances((items) =>
              items.map((item) =>
                item.id === balance.id ? { ...item, ...balance } : item,
              ),
            );
            setEditingBalance(null);
            showMessage(t("Employee balance updated."));
          }}
        />
      )}
    </>
  );
}

function SystemDefaultsSettings({
  initialValue,
  divisions,
  employmentTypes,
  onMessage,
}: {
  initialValue: {
    division: string;
    location: string;
    workMode: "office" | "remote";
    employmentType: string;
    timezone: string;
    workDays: string;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    probationMonths: number;
  };
  divisions: string[];
  employmentTypes: string[];
  onMessage: (message: string) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(initialValue);
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const response = await fetch("/api/admin/system-settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: "employee_defaults", value }),
    });
    const result = (await response.json()) as { error?: string };
    onMessage(
      response.ok
        ? t("Employee defaults saved.")
        : (result.error ?? t("Could not save defaults.")),
    );
    setSaving(false);
  }
  return (
    <form className="panel form-grid policy-form" onSubmit={submit}>
      <Field label={t("Division")}>
        <select
          value={value.division}
          onChange={(event) =>
            setValue({ ...value, division: event.target.value })
          }
        >
          {divisions.map((division) => (
            <option key={division}>{division}</option>
          ))}
        </select>
      </Field>
      <Field label={t("Location")}>
        <input
          value={value.location}
          onChange={(event) =>
            setValue({ ...value, location: event.target.value })
          }
          required
        />
      </Field>
      <Field label={t("Employment type")}>
        <select
          value={value.employmentType}
          onChange={(event) =>
            setValue({ ...value, employmentType: event.target.value })
          }
        >
          {employmentTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </Field>
      <Field label={t("Timezone")}>
        <input
          value={value.timezone}
          onChange={(event) =>
            setValue({ ...value, timezone: event.target.value })
          }
          required
        />
      </Field>
      <Field label={t("Work days")}>
        <input
          value={value.workDays}
          onChange={(event) =>
            setValue({ ...value, workDays: event.target.value })
          }
          required
        />
      </Field>
      <Field label={t("Default work mode")}>
        <select
          value={value.workMode}
          onChange={(event) =>
            setValue({
              ...value,
              workMode: event.target.value as "office" | "remote",
            })
          }
        >
          <option value="office">{t("Office")}</option>
          <option value="remote">{t("Remote")}</option>
        </select>
      </Field>
      <Field label={t("Start time")}>
        <input
          type="time"
          value={value.startTime}
          onChange={(event) =>
            setValue({ ...value, startTime: event.target.value })
          }
          required
        />
      </Field>
      <Field label={t("End time")}>
        <input
          type="time"
          value={value.endTime}
          onChange={(event) =>
            setValue({ ...value, endTime: event.target.value })
          }
          required
        />
      </Field>
      <Field label={t("Break minutes")}>
        <input
          type="number"
          min="0"
          max="240"
          value={value.breakMinutes}
          onChange={(event) =>
            setValue({ ...value, breakMinutes: Number(event.target.value) })
          }
          required
        />
      </Field>
      <Field label={t("Probation period (months)")}>
        <input
          type="number"
          min="0"
          max="24"
          value={value.probationMonths ?? 3}
          onChange={(event) =>
            setValue({ ...value, probationMonths: Number(event.target.value) })
          }
          required
        />
      </Field>
      <DialogActions className="span-two">
        <Button variant="primary" disabled={saving}>
          {saving ? t("Saving…") : t("Save defaults")}
        </Button>
      </DialogActions>
    </form>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <h2 className="settings-section-title">{title}</h2>;
}

function Summary({
  icon,
  label,
  value,
  note,
  href,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  note: string;
  href?: string;
  onClick?: () => void;
}) {
  const contents = (
    <>
      {icon}
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
      <Chip tone="success">{note}</Chip>
    </>
  );
  if (href)
    return (
      <Link className="panel setting-card setting-card-link" href={href}>
        {contents}
      </Link>
    );
  if (onClick)
    return (
      <button
        type="button"
        className="panel setting-card setting-card-link"
        onClick={onClick}
        aria-label={`${label}: ${value}. ${note}`}
      >
        {contents}
      </button>
    );
  return <article className="panel setting-card">{contents}</article>;
}
