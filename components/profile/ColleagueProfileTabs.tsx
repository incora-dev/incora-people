import {
  BriefcaseBusiness,
  CalendarDays,
  Globe,
  History,
  House,
  Layers,
  Mail,
  MapPin,
  Network,
  Phone,
  RefreshCw,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { ProfileCardHeading } from "@/components/ProfileCardHeading";
import {
  Detail,
  emailLink,
  phoneLink,
  RelationshipCard,
} from "@/components/profile/ProfileDetails";
import { FieldList, FieldRow } from "@/components/ui/FieldList";
import { Card } from "@/components/ui/Card";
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
        <Card icon={<UserRound />} title={t("Personal")}>
          <FieldList>
            <FieldRow label={t("First name")} value={employee.firstName} />
            <FieldRow label={t("Last name")} value={employee.lastName} />
            <FieldRow
              label={t("Work email")}
              value={emailLink(employee.email)}
            />
          </FieldList>
        </Card>
        <Card icon={<Phone />} title={t("Contacts")}>
          <FieldList>
            <FieldRow
              label={t("Work phone")}
              value={phoneLink(employee.workPhone)}
            />
          </FieldList>
        </Card>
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
              icon={<CalendarDays />}
              label={t("Start date")}
              value={startDate}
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
              value={tenure}
            />
          </FieldList>
        </Card>
        <RelationshipCard
          title={t("Manager")}
          icon={<UserRound />}
          items={manager ? [manager] : []}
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
