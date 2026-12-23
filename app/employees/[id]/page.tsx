import type { Metadata } from "next";
import type { ReactNode } from "react";
import { buttonClassName } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlignLeft,
  Award,
  BriefcaseBusiness,
  CalendarCheck,
  CalendarDays,
  CalendarX,
  ClipboardList,
  Clock,
  FileText,
  Globe,
  History,
  Hourglass,
  House,
  Layers,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Network,
  Phone,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  TrendingUp,
  UserPlus,
  UserRound,
} from "lucide-react";
import {
  getEmployee,
  getEmployeeHistory,
  getEmployeeTermination,
  isEmployeeInvited,
  getEmployeeManagerOptions,
  getEmployeeProfileRecords,
  getEmployeePrivateDetails,
  getEmployeeProfileRelationships,
  getEffectiveWorkSchedule,
  getEmployeeAccountAccess,
  getOrgUnits,
  getReferenceValues,
} from "@/modules/people/queries";
import {
  getAccessPolicy,
  getCurrentUser,
  hasOrganizationScope,
} from "@/lib/auth";
import {
  EmployeeProfileActions,
  EmployeeProfileEditButton,
} from "@/components/EmployeeProfileActions";
import {
  emailLink,
  ManagerLink,
  phoneLink,
  RelationshipCard,
} from "@/components/profile/ProfileDetails";
import { FieldList, FieldRow } from "@/components/ui/FieldList";
import { Card } from "@/components/ui/Card";
import { FieldCell, FieldGrid } from "@/components/ui/FieldGrid";
import { Timeline } from "@/components/ui/Timeline";
import { HistoryCard } from "@/components/profile/HistoryCard";
import {
  ColleaguePersonalTab,
  ColleagueWorkTab,
} from "@/components/profile/ColleagueProfileTabs";
import { EmployeeDocuments } from "@/components/EmployeeDocuments";
import { EmployeeProfileRecords } from "@/components/EmployeeProfileRecords";
import { isOwnProfile } from "@/modules/people/profile-record-access";
import { TimeTracker } from "@/components/TimeTracker";
import { getActiveTimeProjects, getTimeOverview } from "@/modules/time/queries";
import {
  getProfileTabAccess,
  isDirectManagerOf,
} from "@/modules/people/profile-tabs";
import { EmployeeProfileMedia } from "@/components/EmployeeProfileMedia";
import {
  getHomeBannerFiles,
  shownHomeBanner,
} from "@/modules/dashboard/banner";
import { EmployeeAssets } from "@/components/assets/EmployeeAssets";
import { EmployeeCompensation } from "@/components/EmployeeCompensation";
import { getEmployeeAssets } from "@/modules/assets/queries";
import { hasCompanyAssetsAccess } from "@/modules/assets/company-assets-access";
import { canManageInventory } from "@/modules/inventory/domain";
import {
  getEmployeeDocuments,
  getEmployeeDocumentFolders,
  getEmployeeProfileMedia,
} from "@/modules/files/storage";
import { getEmployeeLeaveProfile } from "@/modules/leave/profile";
import {
  canCreateLeaveRequestFor,
  canManageLeaveRecords,
} from "@/modules/leave/policy";
import { EmployeeLeaveTab } from "@/components/leave/EmployeeLeaveTab";
import { getServerI18n } from "@/lib/i18n-server";
import {
  calculateEmploymentTenureDays,
  calculateTotalExperienceDays,
  formatDayCount,
  formatPeriod,
  formatEmployeeTenure,
  formatEmployeeTenureDetailed,
} from "@/modules/people/tenure";
import {
  canViewNotInvitedEmployees,
  getEmployeeLifecycleStage,
  isColleagueView,
} from "@/modules/people/directory";
import { getTerminationReasonCatalog } from "@/modules/people/lifecycle";
import {
  calculatePreviousExperienceDays,
  buildEmploymentTimeline,
  type EmploymentTimelineItem,
  employmentFieldHistory,
  formatExperienceDays,
  tenurePeriods,
} from "@/modules/people/employment-profile";
import { EmployeeProfileTabs } from "@/components/EmployeeProfileTabs";
import { getCompensationList } from "@/modules/compensation/queries";
import { getEmployeeInvitationSummary } from "@/modules/invitations/queries";
import { getDateContext } from "@/modules/shared/date";
import {
  canPreviewTargetRole,
  isEligiblePreviewActor,
  isEligiblePreviewTarget,
} from "@/modules/view-as/policy";
import {
  canReadEmployeeSensitiveData,
  canReadEmployeePrivateDetails,
  toEmployeeEditDto,
} from "@/modules/people/privacy";

export const metadata: Metadata = { title: "Employee profile" };

export default async function EmployeeProfile({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const { locale, t } = await getServerI18n();
  const { id } = await params;
  const { month } = await searchParams;
  const employeeId = Number(id);
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  const canReadRequestedEmployeePrivateFields = canReadEmployeeSensitiveData(
    employeeId,
    user.employeeId,
    access.viewSensitiveData,
  );
  const employee = await getEmployee(
    employeeId,
    canReadRequestedEmployeePrivateFields,
  );
  if (!employee) notFound();
  const isPreview = user.isPreview === true;
  const canEditEmployee = access.managePeople;
  const isSelf = user.employeeId === employee.id;
  // Skills, education and certificates: HR, or the employee on their own
  // profile (the API checks the same rule).
  const canEditOwnRecords =
    canEditEmployee || isOwnProfile(user.employeeId, employee.id);
  // The Employee role gets a short version of other people's profiles.
  const colleagueView = isColleagueView(user, employee.id);
  // Same as the People list and the client API: no former colleagues.
  if (colleagueView && employee.status === "inactive") notFound();
  const isDirectManager = isDirectManagerOf(
    user.employeeId,
    employee.managerId,
  );
  if (
    !isSelf &&
    !canViewNotInvitedEmployees(access) &&
    !(await isEmployeeInvited(employee.id))
  ) {
    notFound();
  }
  const canViewSensitive = canReadEmployeeSensitiveData(
    employee.id,
    user.employeeId,
    access.viewSensitiveData,
  );
  const canViewPrivateDetails = canReadEmployeePrivateDetails(
    employee.id,
    user,
    access.viewSensitiveData,
  );
  const employeeEditDto = toEmployeeEditDto(employee, access.viewSensitiveData);
  const tabAccess = getProfileTabAccess({
    isSelf,
    isDirectManager,
    organizationScope: hasOrganizationScope(user),
    canViewSensitive,
    approveTime: access.approveTime,
  });
  const canViewLeave =
    tabAccess.leave &&
    (canViewSensitive || (isDirectManager && access.approveLeave));
  // Matches the /api/inventory guard.
  const canManageAssets =
    !colleagueView && canManageInventory(user.role, access.manageInventory);
  const [
    history,
    leave,
    managerOptions,
    documents,
    documentFolders,
    profileRecords,
    profileMedia,
    assets,
    orgUnits,
    referenceValues,
    terminationReasons,
    privateDetails,
    relationships,
    schedule,
    terminationRows,
    compensationItems,
    accountAccess,
    invitationSummary,
    viewerHasCompanyAssets,
    timeOverview,
    timeProjects,
  ] = await Promise.all([
    canViewSensitive ? getEmployeeHistory(employee.id) : Promise.resolve([]),
    canViewLeave
      ? getEmployeeLeaveProfile(employee.id, getDateContext().today)
      : Promise.resolve(null),
    access.managePeople ? getEmployeeManagerOptions() : Promise.resolve([]),
    tabAccess.documents
      ? getEmployeeDocuments(employee.id, access.viewSensitiveData)
      : Promise.resolve([]),
    tabAccess.documents
      ? getEmployeeDocumentFolders(employee.id, access.viewSensitiveData)
      : Promise.resolve([]),
    getEmployeeProfileRecords(employee.id, canViewSensitive).then((records) =>
      // Experience is only summed up on the server for colleagues. The edit
      // form needs the skills: saving replaces them all.
      colleagueView
        ? records.filter(
            (record) =>
              record.kind === "experience" ||
              (canEditEmployee && record.kind === "skill"),
          )
        : records,
    ),
    Promise.all([
      getEmployeeProfileMedia(employee.id),
      // A failed banner query falls back to the default image, not a 500.
      getHomeBannerFiles().catch(() => []),
    ]).then(([media, banners]) => ({
      ...media,
      banner: shownHomeBanner(banners),
    })),
    // Held and returned assets, without serial numbers or notes.
    colleagueView ? Promise.resolve([]) : getEmployeeAssets(employee.id),
    access.managePeople ? getOrgUnits() : Promise.resolve([]),
    access.managePeople
      ? getReferenceValues()
      : isSelf
        ? getReferenceValues("technology")
        : Promise.resolve([]),
    access.managePeople ? getTerminationReasonCatalog() : Promise.resolve([]),
    canViewPrivateDetails
      ? getEmployeePrivateDetails(employee.id)
      : Promise.resolve(null),
    getEmployeeProfileRelationships(employee.id),
    getEffectiveWorkSchedule(employee.id),
    canViewSensitive
      ? getEmployeeTermination(employee.id)
      : Promise.resolve([]),
    tabAccess.compensation
      ? getCompensationList(employee.id)
      : Promise.resolve([]),
    isEligiblePreviewActor(user)
      ? getEmployeeAccountAccess(employee.id)
      : Promise.resolve(null),
    access.managePeople
      ? getEmployeeInvitationSummary(employee.id)
      : Promise.resolve(null),
    hasCompanyAssetsAccess(user),
    tabAccess.time
      ? // A repeated ?month arrives as an array: show the current month then.
        getTimeOverview(
          employee.id,
          typeof month === "string" ? month : undefined,
        )
      : Promise.resolve(null),
    isSelf ? getActiveTimeProjects(employee.id) : Promise.resolve([]),
  ]);
  const canViewAsEmployee = Boolean(
    !isPreview &&
    isEligiblePreviewActor(user) &&
    accountAccess &&
    accountAccess.userId !== user.userId &&
    canPreviewTargetRole(user.role, accountAccess.role) &&
    accountAccess.linkedAccountCount === 1 &&
    isEligiblePreviewTarget({
      userId: accountAccess.userId,
      employeeId: employee.id,
      email: accountAccess.email,
      employeeEmail: employee.email,
      role: accountAccess.role,
      enabled: accountAccess.enabled,
      protectedAdmin: accountAccess.protectedAdmin === 1,
      employeeStatus: employee.status,
    }),
  );
  const termination = terminationRows.at(0) ?? null;
  const { today } = getDateContext();
  const fullStage = getEmployeeLifecycleStage(
    employee.status,
    employee.probationEnd,
    today,
  );
  // Colleagues on the Employee role do not see probation, as on People.
  const lifecycleStage =
    colleagueView && fullStage === "probation" ? "working" : fullStage;
  const experienceRecords = profileRecords.filter(
    (record) => record.kind === "experience",
  );
  // Dependants have no tab any more: keep them on the server.
  const clientProfileRecords = profileRecords.filter(
    (record) => record.kind !== "dependent",
  );
  const previousExperienceDays =
    canViewSensitive || colleagueView
      ? calculatePreviousExperienceDays(experienceRecords, employee.startDate)
      : null;
  const tenureEmployee = {
    startDate: employee.startDate,
    status: employee.status,
    lastWorkingDay: termination?.lastWorkingDay,
  };
  const totalExperience = calculateTotalExperienceDays(
    previousExperienceDays,
    tenureEmployee,
    today,
  );
  const tenureDays = calculateEmploymentTenureDays(tenureEmployee, today);
  // Newest first: the first row is in force unless employment has ended.
  const isCurrentRow = (index: number) =>
    index === 0 && employee.status !== "inactive";
  // No history rows (older records, or history not shown to this viewer):
  // the current state is the only row, in force since the start date.
  const historyRows = history.length
    ? history
    : [
        {
          id: 0,
          effectiveDate: employee.startDate,
          jobTitle: employee.jobTitle,
          level: employee.level,
          managerId: employee.managerId,
          managerName: relationships.manager
            ? `${relationships.manager.firstName} ${relationships.manager.lastName}`
            : null,
          location: employee.location,
          division: employee.division,
          department: employee.department,
          team: employee.team,
          employmentType: employee.employmentType,
          // Stands for the employed state, so it is kept even after leaving.
          status: "active",
          changeReason: "",
        },
      ];
  const positionRows = employmentFieldHistory(historyRows, [
    "jobTitle",
    "level",
    "managerId",
    "location",
    "division",
    "department",
  ]);
  const positionHistory = positionRows.map((row, index) => ({
    key: String(row.id),
    current: isCurrentRow(index),
    cells: {
      effectiveDate: formatShortDate(row.effectiveDate, locale),
      jobTitle: row.jobTitle,
      level: row.level ?? "",
      department: row.department,
      division: row.division,
      location: row.location,
      manager: row.managerName ?? "",
    },
  }));
  const employmentTypeRows = employmentFieldHistory(historyRows, [
    "employmentType",
  ]);
  // Probation is not in the history: show it on the row in force when it ended.
  const probationRowId = employee.probationEnd
    ? employmentTypeRows.find(
        (row) => row.effectiveDate <= employee.probationEnd!,
      )?.id
    : undefined;
  const probationPeriod =
    employee.probationEnd &&
    formatPeriod(employee.startDate, employee.probationEnd, locale);
  const employmentTypeHistory = employmentTypeRows.map((row, index) => ({
    key: String(row.id),
    current: isCurrentRow(index),
    cells: {
      effectiveDate: formatShortDate(row.effectiveDate, locale),
      employmentType: row.employmentType,
      probation: row.id === probationRowId ? (probationPeriod ?? "") : "",
      probationEnd:
        row.id === probationRowId && employee.probationEnd
          ? formatShortDate(employee.probationEnd, locale)
          : "",
    },
  }));
  const employmentTimeline = buildEmploymentTimeline({
    startDate: employee.startDate,
    probationEnd: employee.probationEnd,
    currentState: {
      jobTitle: employee.jobTitle,
      level: employee.level,
      managerId: employee.managerId,
      location: employee.location,
      division: employee.division,
      department: employee.department,
      team: employee.team,
      employmentType: employee.employmentType,
      status: employee.status,
    },
    snapshots: history,
    terminations: terminationRows,
  });
  const dayCount = new Intl.NumberFormat(locale === "uk" ? "uk-UA" : "en-GB");
  const periodRows = tenurePeriods(
    employmentTimeline,
    today,
    employee.status !== "inactive",
  ).map((period) => ({
    key: period.start,
    current: period.end === null && employee.status !== "inactive",
    cells: {
      start: formatShortDate(period.start, locale),
      days: period.days === null ? "" : dayCount.format(period.days),
    },
  }));
  const reasonLabels = new Map(
    terminationReasons.map((item) => [item.code, item.label]),
  );
  let terminationReasonsText = "";
  if (termination) {
    try {
      const codes: unknown = JSON.parse(termination.reasonCodesJson || "[]");
      terminationReasonsText = Array.isArray(codes)
        ? codes
            .filter((code): code is string => typeof code === "string")
            .map((code) => reasonLabels.get(code) ?? code)
            .join(", ")
        : "";
    } catch {
      terminationReasonsText = t("Unavailable");
    }
  }

  const technologies = profileRecords
    .filter((record) => record.kind === "skill")
    .map((record) => record.title);
  const canAddEmploymentChange =
    canEditEmployee && employee.status !== "inactive";
  const employmentEditProps = {
    employee: employeeEditDto,
    privateDetails: access.viewSensitiveData ? privateDetails : undefined,
    canEditSensitive: access.viewSensitiveData,
    managerOptions,
    orgUnits,
    referenceValues,
    technologies,
  };
  const restricted = t("Restricted");

  return (
    <>
      <EmployeeProfileMedia
        employeeId={employee.id}
        firstName={employee.firstName}
        lastName={employee.lastName}
        photo={profileMedia.photo}
        cover={profileMedia.cover}
        bannerFileId={profileMedia.banner?.id ?? null}
        canEdit={access.managePeople || isSelf}
      >
        <div className="profile-title">
          <Chip status={lifecycleStage}>
            {lifecycleStage === "terminated"
              ? t("Terminated")
              : lifecycleStage === "probation"
                ? t("Probation")
                : lifecycleStage === "on_leave"
                  ? t("On leave")
                  : t("Working")}
          </Chip>
          <h1>
            {employee.firstName} {employee.lastName}
          </h1>
          <p>
            {employee.jobTitle} · {employee.department}
          </p>
        </div>
        <div className="profile-hero-actions-column">
          <EmployeeProfileActions
            key={employee.id}
            employee={{
              id: employee.id,
              email: employee.email,
              firstName: employee.firstName,
              lastName: employee.lastName,
            }}
            editableEmployee={canEditEmployee ? employeeEditDto : undefined}
            privateDetails={
              access.viewSensitiveData ? privateDetails : undefined
            }
            canEditSensitive={access.viewSensitiveData}
            managerOptions={managerOptions}
            orgUnits={orgUnits}
            referenceValues={referenceValues}
            technologies={technologies}
            canTerminate={
              user.role === "super_admin" && employee.status !== "inactive"
            }
            terminationReasons={terminationReasons}
            accountAccess={
              accountAccess
                ? {
                    userId: accountAccess.userId,
                    enabled: accountAccess.enabled,
                  }
                : null
            }
            canManageAccountAccess={
              user.role === "super_admin" && access.manageSettings
            }
            canManageInvitations={access.managePeople}
            invitationSummary={invitationSummary}
            canExportCsv={hasOrganizationScope(user)}
            canViewAsEmployee={canViewAsEmployee}
            canDeleteEmployee={user.role === "super_admin"}
          />
        </div>
      </EmployeeProfileMedia>

      <EmployeeProfileTabs
        ariaLabel={t("Profile sections")}
        // Month links of the Time tab reload the page: reopen that tab.
        initialTabId={month ? "time" : undefined}
        tabs={[
          {
            id: "personal",
            label: t("Personal"),
            content: colleagueView ? (
              <ColleaguePersonalTab
                employee={employee}
                manager={relationships.manager}
                startDate={formatDate(employee.startDate, locale)}
                tenure={formatEmployeeTenure(tenureEmployee, locale, today)}
                t={t}
              />
            ) : (
              <div className="profile-personal-layout">
                <div className="profile-personal-left">
                  <Card
                    icon={<UserRound />}
                    title={t("Personal")}
                    actions={
                      canEditEmployee ? (
                        <EmployeeProfileEditButton
                          employee={employeeEditDto}
                          privateDetails={
                            access.viewSensitiveData
                              ? privateDetails
                              : undefined
                          }
                          canEditSensitive={access.viewSensitiveData}
                          managerOptions={managerOptions}
                          orgUnits={orgUnits}
                          referenceValues={referenceValues}
                          technologies={technologies}
                          buttonLabel="Edit profile"
                          buttonClassName={buttonClassName({
                            variant: "icon",
                          })}
                          ariaLabel="Edit profile"
                          icon={<Pencil size={16} />}
                          iconOnly
                        />
                      ) : undefined
                    }
                  >
                    <FieldList>
                      <FieldRow
                        label={t("Employee ID")}
                        value={
                          employee.employeeCode ??
                          `INC-${String(employee.id).padStart(3, "0")}`
                        }
                      />
                      <FieldRow
                        label={t("First name")}
                        value={employee.firstName}
                      />
                      <FieldRow
                        label={t("Last name")}
                        value={employee.lastName}
                      />
                      <FieldRow
                        label={t("Full name in Ukrainian")}
                        value={employee.ukrainianName}
                      />
                      <FieldRow
                        label={t("Work email")}
                        value={emailLink(employee.email)}
                      />
                      <FieldRow
                        label={t("Personal email")}
                        value={
                          canViewSensitive
                            ? emailLink(employee.personalEmail)
                            : restricted
                        }
                      />
                      <FieldRow
                        label={t("Birth date")}
                        value={
                          canViewSensitive
                            ? employee.birthDate &&
                              formatDate(employee.birthDate, locale)
                            : restricted
                        }
                      />
                      <FieldRow
                        label={t("Gender")}
                        value={
                          canViewSensitive
                            ? employee.gender && t(employee.gender)
                            : restricted
                        }
                      />
                      <FieldRow
                        label={t("Tax Code")}
                        value={
                          canViewPrivateDetails
                            ? privateDetails?.taxCode
                            : restricted
                        }
                      />
                      <FieldRow
                        label={t("Contract End Date")}
                        value={
                          canViewPrivateDetails
                            ? privateDetails?.contractEndDate &&
                              formatDate(privateDetails.contractEndDate, locale)
                            : restricted
                        }
                      />
                      <FieldRow
                        label={t("Passport Number")}
                        value={
                          canViewPrivateDetails
                            ? privateDetails?.passportNumber
                            : restricted
                        }
                      />
                      <FieldRow
                        label={t("Passport Date")}
                        value={
                          canViewPrivateDetails
                            ? privateDetails?.passportDate &&
                              formatDate(privateDetails.passportDate, locale)
                            : restricted
                        }
                      />
                      <FieldRow
                        label={t("Passport Authority")}
                        value={
                          canViewPrivateDetails
                            ? privateDetails?.passportAuthority
                            : restricted
                        }
                      />
                      <FieldRow
                        label={t("Legal Entity")}
                        value={
                          canViewPrivateDetails
                            ? privateDetails?.legalEntity && (
                                <Chip>{privateDetails.legalEntity}</Chip>
                              )
                            : restricted
                        }
                      />
                    </FieldList>
                  </Card>
                  <EmployeeProfileRecords
                    employeeId={employee.id}
                    initialRecords={clientProfileRecords}
                    canEdit={canEditEmployee}
                    technologyOptions={referenceValues}
                    personalLayout
                    visibleKinds={["emergency_contact"]}
                    cardTitle="Contacts"
                    actions={
                      canEditEmployee ? (
                        <EmployeeProfileEditButton
                          employee={employeeEditDto}
                          canEditSensitive={access.viewSensitiveData}
                          managerOptions={managerOptions}
                          orgUnits={orgUnits}
                          referenceValues={referenceValues}
                          technologies={technologies}
                          buttonLabel="Edit contacts"
                          buttonClassName={buttonClassName({
                            variant: "icon",
                          })}
                          ariaLabel="Edit contacts"
                          icon={<Pencil size={16} />}
                          iconOnly
                          mode="contacts"
                        />
                      ) : undefined
                    }
                    intro={
                      <FieldList>
                        <FieldRow
                          label={t("Mobile phone")}
                          value={
                            canViewSensitive
                              ? phoneLink(employee.phone)
                              : restricted
                          }
                        />
                        <FieldRow
                          label={t("Work phone")}
                          value={phoneLink(employee.workPhone)}
                        />
                        <FieldRow
                          label={t("Address")}
                          value={
                            canViewSensitive ? employee.address : restricted
                          }
                        />
                      </FieldList>
                    }
                  />
                  <EmployeeProfileRecords
                    employeeId={employee.id}
                    initialRecords={clientProfileRecords}
                    canEdit={canEditOwnRecords}
                    ownRecordsOnly={!canEditEmployee}
                    technologyOptions={referenceValues}
                    personalLayout
                    visibleKinds={["skill"]}
                  />
                  <EmployeeProfileRecords
                    employeeId={employee.id}
                    initialRecords={clientProfileRecords}
                    canEdit={canEditOwnRecords}
                    ownRecordsOnly={!canEditEmployee}
                    technologyOptions={referenceValues}
                    personalLayout
                    visibleKinds={["education"]}
                  />
                  <EmployeeProfileRecords
                    employeeId={employee.id}
                    initialRecords={clientProfileRecords}
                    canEdit={canEditOwnRecords}
                    ownRecordsOnly={!canEditEmployee}
                    technologyOptions={referenceValues}
                    personalLayout
                    visibleKinds={["certification"]}
                  />
                </div>
                <div className="profile-personal-right">
                  <Card icon={<House />} title={t("Main")}>
                    <FieldList>
                      <FieldRow
                        icon={<Mail />}
                        label={t("Work email")}
                        value={emailLink(employee.email)}
                      />
                      <FieldRow
                        icon={<Phone />}
                        label={t("Mobile phone")}
                        value={
                          canViewSensitive
                            ? phoneLink(employee.phone)
                            : restricted
                        }
                      />
                      <FieldRow
                        icon={<CalendarDays />}
                        label={t("Start date")}
                        value={formatDate(employee.startDate, locale)}
                      />
                      <FieldRow
                        icon={<BriefcaseBusiness />}
                        label={t("Employment type")}
                        value={employee.employmentType}
                      />
                      <FieldRow
                        icon={<Layers />}
                        label={t("Position")}
                        value={employee.jobTitle}
                      />
                      <FieldRow
                        icon={<TrendingUp />}
                        label={t("Level")}
                        value={employee.level}
                      />
                      <FieldRow
                        icon={<Network />}
                        label={t("Department")}
                        value={employee.department}
                        extra={
                          access.managePeople ? (
                            <Link href="/org">{t("View full structure")}</Link>
                          ) : undefined
                        }
                      />
                      <FieldRow
                        icon={<Globe />}
                        label={t("Division")}
                        value={employee.division}
                      />
                      <FieldRow
                        icon={<MapPin />}
                        label={t("Location")}
                        value={employee.location}
                      />
                      <FieldRow
                        icon={<RefreshCw />}
                        label={t("Time at company")}
                        value={formatEmployeeTenure(
                          tenureEmployee,
                          locale,
                          today,
                        )}
                      />
                    </FieldList>
                  </Card>
                  <RelationshipCard
                    title={t("Manager")}
                    icon={<UserRound />}
                    items={relationships.manager ? [relationships.manager] : []}
                    empty={t("No manager assigned.")}
                  />
                  <RelationshipCard
                    title={t("Direct reports")}
                    icon={<Network />}
                    items={relationships.directReports}
                    empty={t("No direct reports.")}
                  />
                </div>
              </div>
            ),
          },
          {
            id: "work",
            label: t("Work"),
            content: colleagueView ? (
              <ColleagueWorkTab
                employee={employee}
                manager={relationships.manager}
                startDate={formatDate(employee.startDate, locale)}
                tenure={formatEmployeeTenureDetailed(
                  tenureEmployee,
                  locale,
                  today,
                )}
                previousExperience={
                  previousExperienceDays === null
                    ? null
                    : formatExperienceDays(previousExperienceDays, locale)
                }
                totalExperience={
                  totalExperience === null
                    ? null
                    : formatExperienceDays(totalExperience, locale)
                }
                t={t}
              />
            ) : (
              <div className="grid grid-cols-[minmax(0,65fr)_minmax(0,35fr)] items-start gap-4 max-[1100px]:grid-cols-1">
                <div className="grid min-w-0 content-start gap-4">
                  <HistoryCard
                    icon={<BriefcaseBusiness />}
                    title={t("Positions")}
                    historyLabel="Position history"
                    columns={[
                      { key: "effectiveDate", header: "Effective since" },
                      { key: "jobTitle", header: "Position" },
                      { key: "level", header: "Level" },
                      { key: "department", header: "Department" },
                      { key: "division", header: "Division" },
                      { key: "location", header: "Location" },
                      { key: "manager", header: "Manager" },
                    ]}
                    rows={positionHistory}
                    actions={
                      <>
                        {canAddEmploymentChange && (
                          <>
                            <EmployeeProfileEditButton
                              {...employmentEditProps}
                              buttonLabel="Add position"
                              ariaLabel="Add position"
                              buttonClassName={buttonClassName({
                                variant: "icon",
                              })}
                              icon={<Plus size={16} />}
                              iconOnly
                              mode="employment-change"
                            />
                            <EmployeeProfileEditButton
                              {...employmentEditProps}
                              buttonLabel="Edit"
                              ariaLabel="Edit position"
                              buttonClassName={buttonClassName({
                                variant: "icon",
                              })}
                              icon={<Pencil size={16} />}
                              iconOnly
                              mode="employment-edit"
                            />
                          </>
                        )}
                      </>
                    }
                  >
                    <EffectiveSince>
                      {t("Effective since")}{" "}
                      {formatShortDate(
                        positionRows.at(0)?.effectiveDate ?? employee.startDate,
                        locale,
                      )}
                    </EffectiveSince>
                    <FieldGrid>
                      <FieldCell
                        icon={<Layers />}
                        label={t("Position")}
                        value={employee.jobTitle}
                      />
                      <FieldCell
                        icon={<MapPin />}
                        label={t("Location")}
                        value={employee.location}
                      />
                      <FieldCell
                        icon={<TrendingUp />}
                        label={t("Level")}
                        value={employee.level}
                      />
                      <FieldCell
                        icon={<Globe />}
                        label={t("Division")}
                        value={employee.division}
                      />
                      <FieldCell
                        icon={<UserRound />}
                        label={t("Manager")}
                        value={
                          relationships.manager && (
                            <ManagerLink manager={relationships.manager} />
                          )
                        }
                      />
                      <FieldCell
                        icon={<Network />}
                        label={t("Department")}
                        value={employee.department}
                      />
                    </FieldGrid>
                  </HistoryCard>
                  <HistoryCard
                    icon={<ClipboardList />}
                    title={t("Employment status")}
                    historyLabel="Employment status history"
                    columns={[
                      { key: "effectiveDate", header: "Effective since" },
                      { key: "employmentType", header: "Employment type" },
                      { key: "probation", header: "Probation period" },
                      { key: "probationEnd", header: "Probation end" },
                    ]}
                    rows={employmentTypeHistory}
                    actions={
                      <>
                        {canAddEmploymentChange && (
                          <EmployeeProfileEditButton
                            {...employmentEditProps}
                            buttonLabel="Add employment change"
                            ariaLabel="Add employment change"
                            dialogTitle="Add employment change"
                            buttonClassName={buttonClassName({
                              variant: "icon",
                            })}
                            icon={<Plus size={16} />}
                            iconOnly
                            mode="employment-change"
                          />
                        )}
                      </>
                    }
                  >
                    <EffectiveSince>
                      {t("Effective since")}{" "}
                      {formatShortDate(
                        employmentTypeRows.at(0)?.effectiveDate ??
                          employee.startDate,
                        locale,
                      )}
                    </EffectiveSince>
                    <FieldGrid>
                      <FieldCell
                        icon={<BriefcaseBusiness />}
                        label={t("Employment type")}
                        value={employee.employmentType}
                      />
                      <FieldCell
                        icon={<Hourglass />}
                        label={t("Probation period")}
                        value={probationPeriod}
                      />
                      <FieldCell
                        icon={<CalendarCheck />}
                        label={t("Probation end")}
                        value={
                          employee.probationEnd &&
                          formatDate(employee.probationEnd, locale)
                        }
                      />
                      <FieldCell
                        icon={<Clock />}
                        label={t("Work schedule")}
                        value={
                          schedule.source === "default"
                            ? t("By default")
                            : formatSchedule(schedule, locale, t)
                        }
                      />
                    </FieldGrid>
                  </HistoryCard>
                  <HistoryCard
                    icon={<RefreshCw />}
                    title={t("Employment cycle")}
                    historyLabel="Employment cycle history"
                    columns={[
                      { key: "start", header: "Start date" },
                      { key: "days", header: "Tenure (days)", align: "end" },
                    ]}
                    rows={periodRows}
                  >
                    <FieldGrid>
                      <FieldCell
                        icon={<CalendarDays />}
                        label={t("Start date")}
                        value={formatDate(employee.startDate, locale)}
                      />
                      <FieldCell
                        icon={<History />}
                        label={t("Experience before employment")}
                        value={
                          previousExperienceDays !== null &&
                          formatExperienceDays(previousExperienceDays, locale)
                        }
                      />
                      <FieldCell
                        icon={<RefreshCw />}
                        label={t("Time at company")}
                        value={formatEmployeeTenureDetailed(
                          tenureEmployee,
                          locale,
                          today,
                        )}
                        extra={
                          tenureDays !== null &&
                          formatDayCount(tenureDays, locale)
                        }
                      />
                      <FieldCell
                        icon={<Award />}
                        label={t("Total work experience")}
                        value={
                          totalExperience !== null &&
                          formatExperienceDays(totalExperience, locale)
                        }
                      />
                    </FieldGrid>
                  </HistoryCard>
                  {termination && (
                    <Card icon={<LogOut />} title={t("End of employment")}>
                      <FieldGrid>
                        <FieldCell
                          icon={<CalendarX />}
                          label={t("Termination date")}
                          value={formatDate(termination.lastWorkingDay, locale)}
                        />
                        <FieldCell
                          icon={<FileText />}
                          label={t("Termination type")}
                          value={
                            termination.terminationType
                              ? t(termination.terminationType)
                              : ""
                          }
                        />
                        <FieldCell
                          icon={<MessageSquare />}
                          label={t("Termination reasons")}
                          value={terminationReasonsText}
                        />
                        <FieldCell
                          icon={<RotateCcw />}
                          label={t("Eligible for rehire")}
                          value={
                            termination.rehireEligible ? t("Yes") : t("No")
                          }
                        />
                        <FieldCell
                          icon={<AlignLeft />}
                          label={t("Description")}
                          value={termination.description}
                        />
                      </FieldGrid>
                    </Card>
                  )}
                </div>
                <Card icon={<History />} title={t("Timeline")}>
                  <Timeline
                    items={employmentTimeline.map((item, index) => ({
                      key: `${item.kind}-${item.date}-${index}`,
                      date: formatDate(item.date, locale),
                      ...timelineEntry(item, t, today, probationPeriod),
                    }))}
                  />
                </Card>
              </div>
            ),
          },
          ...(tabAccess.compensation
            ? [
                {
                  id: "compensation",
                  label: t("Compensation"),
                  content: (
                    <EmployeeCompensation
                      employeeId={employee.id}
                      initialItems={compensationItems}
                      canEdit={canEditEmployee && access.viewSensitiveData}
                    />
                  ),
                },
              ]
            : []),
          ...(tabAccess.leave
            ? [
                {
                  id: "leave",
                  label: t("Leave"),
                  content: leave ? (
                    <EmployeeLeaveTab
                      profile={leave}
                      canRequest={canCreateLeaveRequestFor(
                        user,
                        access,
                        employee,
                      )}
                      employeeId={employee.id}
                      employeeName={`${employee.firstName} ${employee.lastName}`.trim()}
                      isSelf={isSelf}
                      canWithdraw={canCreateLeaveRequestFor(
                        user,
                        access,
                        employee,
                      )}
                      canDelete={canManageLeaveRecords(user, access)}
                      canAdjust={canManageLeaveRecords(user, access)}
                      canReview={
                        !isSelf &&
                        access.approveLeave &&
                        // Mirrors the review API: managers act on direct reports only.
                        (user.role !== "manager" || isDirectManager)
                      }
                    />
                  ) : (
                    <article className="panel profile-primary-panel">
                      <EmptyState>
                        {t("Leave details are restricted.")}
                      </EmptyState>
                    </article>
                  ),
                },
              ]
            : []),
          ...(timeOverview
            ? [
                {
                  id: "time",
                  label: t("Time"),
                  content: (
                    <TimeTracker
                      // Initial state per month: remount on another month.
                      key={timeOverview.date.monthKey}
                      openEntry={timeOverview.openEntry}
                      initialHistory={timeOverview.history}
                      initialBreaks={timeOverview.breakHistory}
                      absenceDays={timeOverview.absenceDays}
                      absenceAllocations={timeOverview.absenceAllocations}
                      leaveCodes={canViewLeave ? timeOverview.leaveCodes : {}}
                      initialSchedule={timeOverview.schedule}
                      initialDate={timeOverview.date}
                      initialTimeZone={timeOverview.timeZone}
                      periodLocked={timeOverview.periodLocked}
                      holidayDates={timeOverview.holidayDates}
                      projects={timeProjects}
                      projectNames={timeOverview.projectNames}
                      readOnly={!isSelf}
                    />
                  ),
                },
              ]
            : []),
          ...(tabAccess.documents
            ? [
                {
                  id: "documents",
                  label: t("Documents"),
                  content: (
                    <EmployeeDocuments
                      employeeId={employee.id}
                      initialDocuments={documents}
                      initialFolders={documentFolders}
                      canUpload={access.managePeople}
                      canDelete={access.managePeople}
                      canManageFolders={access.managePeople}
                    />
                  ),
                },
              ]
            : []),
          ...(colleagueView
            ? []
            : [
                {
                  id: "assets",
                  label: t("Assets"),
                  content: (
                    <EmployeeAssets
                      assets={assets}
                      canManage={canManageAssets}
                      employeeId={employee.id}
                      // Own profile: the only way to the own-assets page.
                      showManageLink={isSelf || viewerHasCompanyAssets}
                      ownProfile={isSelf}
                    />
                  ),
                },
              ]),
        ]}
      />
    </>
  );
}

/** Muted "Effective since …" line at the top of a card. */
function EffectiveSince({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 text-(length:--text-xs) leading-[1.4] text-muted">
      {children}
    </p>
  );
}

function formatSchedule(
  schedule: {
    workDays: string;
    startTime: string;
    endTime: string;
    breakMinutes: number;
  },
  locale: "uk" | "en",
  t: (key: string) => string,
) {
  const labels =
    locale === "uk"
      ? ["", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"]
      : ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const days = schedule.workDays
    .split(",")
    .map(Number)
    .filter((day) => day >= 1 && day <= 7)
    .map((day) => labels[day]);
  const dayText =
    days.length === 5 && days.join(",") === labels.slice(1, 6).join(",")
      ? `${labels[1]}–${labels[5]}`
      : days.join(", ") || t("No work days configured");
  return `${dayText}, ${schedule.startTime}–${schedule.endTime}, ${schedule.breakMinutes} ${t("min break")}`;
}

function formatDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

/** Icon, title and detail of one timeline event. */
function timelineEntry(
  item: EmploymentTimelineItem,
  t: (key: string) => string,
  today: string,
  probationPeriod: string | null,
) {
  switch (item.kind) {
    case "hired":
      return {
        icon: <UserPlus />,
        title: t("Hired"),
        detail: stateSummary(item.state),
      };
    case "probation_start":
      return {
        icon: <Hourglass />,
        title: t("Probation started"),
        detail: probationPeriod ?? "",
      };
    case "probation":
      return {
        icon: <CalendarCheck />,
        title: t(item.date <= today ? "Probation completed" : "Probation ends"),
        detail: t("Probation period"),
      };
    case "termination":
      return {
        icon: <LogOut />,
        title: t("Employment ended"),
        detail: item.terminationType ? t(item.terminationType) : "",
      };
    case "change": {
      // The biggest change names the event; others keep the stored reason.
      const kind = item.changed.includes("jobTitle")
        ? "Position changed"
        : item.changed.includes("level")
          ? "Level changed"
          : item.changed.includes("employmentType")
            ? "Employment terms changed"
            : null;
      const reason = formatEmploymentReason(item.state.changeReason, t);
      const ownReason = !SYSTEM_CHANGE_REASONS.has(item.state.changeReason);
      return {
        icon: kind === "Level changed" ? <TrendingUp /> : <BriefcaseBusiness />,
        title: kind ? t(kind) : reason || t("Employment changed"),
        detail: [
          kind && ownReason ? reason : "",
          kind === "Employment terms changed"
            ? item.state.employmentType
            : stateSummary(item.state),
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }
  }
}

function stateSummary(state: {
  jobTitle: string;
  department: string;
  level: string | null;
}) {
  return [state.jobTitle, state.department, state.level]
    .filter(Boolean)
    .join(" · ");
}

/** Reasons the system writes itself, not typed by HR. */
const SYSTEM_CHANGE_REASONS = new Set([
  "",
  "Profile update",
  "Profile updated",
  "Employment details changed",
  "Employee created",
  "Employee rehired",
  "Employment change recorded",
  "Current employment details corrected",
]);

function formatEmploymentReason(reason: string, t: (key: string) => string) {
  if (reason === "Profile updated") return t("Employment details changed");
  if (reason === "Employment details changed")
    return t("Employment details changed");
  if (reason === "Employee created") return t("Employee created");
  if (reason === "Employee rehired") return t("Employee rehired");
  if (reason === "Employment change recorded") return t("Employment changed");
  if (reason === "Current employment details corrected")
    return t("Employment details corrected");
  return reason;
}

function formatShortDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}
