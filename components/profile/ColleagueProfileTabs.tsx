import {
  BriefcaseBusiness,
  CalendarDays,
  History,
  Mail,
  MapPin,
  Network,
  Phone,
  Users,
} from "lucide-react";
import { ProfileCardHeading } from "@/components/ProfileCardHeading";
import { Detail, RelationshipCard } from "@/components/profile/ProfileDetails";
import type { EmployeeRecord } from "@/modules/people/types";

type Manager = {
  id: number;
  firstName: string;
  lastName: string;
  jobTitle: string;
  photoFileId: string | null;
};

type CommonProps = {
  manager: Manager | null;
  startDate: string;
  tenure: string;
  t: (key: string) => string;
};

/** What the Employee role sees in another person's Personal tab. */
export function ColleaguePersonalTab({
  employee,
  manager,
  startDate,
  tenure,
  t,
}: CommonProps & {
  employee: Pick<
    EmployeeRecord,
    | "firstName"
    | "lastName"
    | "email"
    | "workPhone"
    | "employmentType"
    | "jobTitle"
    | "level"
    | "department"
    | "division"
    | "location"
  >;
}) {
  return (
    <div className="profile-personal-layout">
      <div className="profile-personal-left">
        <article className="panel profile-primary-panel">
          <ProfileCardHeading title={t("Personal information")} />
          <dl className="detail-list">
            <Detail
              icon={<Users />}
              label={t("First name")}
              value={employee.firstName}
            />
            <Detail
              icon={<Users />}
              label={t("Last name")}
              value={employee.lastName}
            />
            <Detail
              icon={<Mail />}
              label={t("Work email")}
              value={employee.email}
            />
          </dl>
        </article>
        <article className="panel profile-primary-panel">
          <ProfileCardHeading title={t("Contacts")} emoji="📞" />
          <dl className="detail-list">
            <Detail
              icon={<Phone />}
              label={t("Work phone")}
              value={employee.workPhone ?? t("Not provided")}
            />
          </dl>
        </article>
      </div>
      <div className="profile-personal-right">
        <article className="panel profile-primary-panel">
          <ProfileCardHeading title={t("Main")} />
          <dl className="detail-list">
            <Detail
              icon={<Mail />}
              label={t("Work email")}
              value={employee.email}
            />
            <Detail
              icon={<CalendarDays />}
              label={t("Start date")}
              value={startDate}
            />
            <Detail
              icon={<BriefcaseBusiness />}
              label={t("Employment type")}
              value={employee.employmentType}
            />
            <Detail
              icon={<BriefcaseBusiness />}
              label={t("Position")}
              value={employee.jobTitle}
            />
            <Detail
              icon={<BriefcaseBusiness />}
              label={t("Level")}
              value={employee.level ?? t("Not specified")}
            />
            <Detail
              icon={<Network />}
              label={t("Department")}
              value={employee.department}
            />
            <Detail
              icon={<Network />}
              label={t("Division")}
              value={employee.division}
            />
            <Detail
              icon={<MapPin />}
              label={t("Location")}
              value={employee.location}
            />
            <Detail
              icon={<CalendarDays />}
              label={t("Time at company")}
              value={tenure}
            />
          </dl>
        </article>
        <RelationshipCard
          title={t("Manager")}
          emoji="👤"
          items={manager ? [{ ...manager, department: undefined }] : []}
          empty={t("No manager assigned.")}
        />
      </div>
    </div>
  );
}

/** What the Employee role sees in another person's Work tab. */
export function ColleagueWorkTab({
  employee,
  manager,
  startDate,
  tenure,
  previousExperience,
  totalExperience,
  t,
}: CommonProps & {
  employee: Pick<
    EmployeeRecord,
    "jobTitle" | "level" | "department" | "location" | "employmentType"
  >;
  previousExperience: string | null;
  totalExperience: string | null;
}) {
  return (
    <div className="profile-work-left">
      <article className="panel profile-primary-panel">
        <ProfileCardHeading title={t("Positions")} emoji="💼" />
        <dl className="detail-list profile-work-facts">
          <Detail
            icon={<BriefcaseBusiness />}
            label={t("Position")}
            value={employee.jobTitle}
          />
          <Detail
            icon={<BriefcaseBusiness />}
            label={t("Level")}
            value={employee.level ?? t("Not specified")}
          />
          <Detail
            icon={<Network />}
            label={t("Department")}
            value={employee.department}
          />
          <Detail
            icon={<MapPin />}
            label={t("Location")}
            value={employee.location}
          />
          <Detail
            icon={<Network />}
            label={t("Manager")}
            value={
              manager
                ? `${manager.firstName} ${manager.lastName}`
                : t("Not assigned")
            }
          />
        </dl>
      </article>
      <article className="panel profile-primary-panel">
        <ProfileCardHeading title={t("Employment status")} emoji="📋" />
        <dl className="detail-list profile-work-facts">
          <Detail
            icon={<BriefcaseBusiness />}
            label={t("Employment type")}
            value={employee.employmentType}
          />
        </dl>
      </article>
      <article className="panel profile-primary-panel">
        <ProfileCardHeading title={t("Employment cycle")} emoji="🔄" />
        <dl className="detail-list profile-work-facts">
          <Detail
            icon={<CalendarDays />}
            label={t("Start date")}
            value={startDate}
          />
          <Detail
            icon={<CalendarDays />}
            label={t("Time at company")}
            value={tenure}
          />
          <Detail
            icon={<History />}
            label={t("Experience before employment")}
            value={previousExperience ?? "—"}
          />
          <Detail
            icon={<History />}
            label={t("Total work experience")}
            value={totalExperience ?? "—"}
          />
        </dl>
      </article>
    </div>
  );
}
