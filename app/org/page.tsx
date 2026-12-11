import type { Metadata } from "next";
import { Network, ShieldAlert, Users } from "lucide-react";
import { OrgChart } from "@/components/OrgChart";
import { getOrgPeople, getOrgUnits } from "@/lib/data";
import { getServerI18n } from "@/lib/i18n-server";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatCount } from "@/lib/i18n";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { canViewNotInvitedEmployees } from "@/modules/people/directory";

export const metadata: Metadata = { title: "Org chart" };

export default async function OrgPage() {
  const { locale, t } = await getServerI18n();
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!access.managePeople)
    return (
      <section className="panel forbidden-panel p-5">
        <PageHeader
          className="mb-0!"
          title={t("HR access required")}
          icon={ShieldAlert}
        />
      </section>
    );
  const [people, units] = await Promise.all([
    getOrgPeople({ includeNotInvited: canViewNotInvitedEmployees(access) }),
    getOrgUnits(),
  ]);
  return (
    <>
      <PageHeader
        className="mb-0!"
        icon={Network}
        title={t("Org chart")}
        actions={
          <span className="org-count">
            <Users size={16} />{" "}
            {formatCount(
              locale,
              people.length,
              { one: "людина", few: "людини", many: "людей" },
              { one: "person", many: "people" },
            )}
          </span>
        }
      />

      <section className="panel org-units-overview">
        <div>
          <p className="eyebrow">{t("Organization units")}</p>
          <h2>{t("Company structure")}</h2>
        </div>
        <div className="org-unit-chips">
          {units
            .filter((unit) => unit.type !== "company")
            .map((unit) => (
              <span className={`org-unit-chip ${unit.type}`} key={unit.id}>
                <small>{t(unit.type)}</small>
                <strong>{unit.name}</strong>
              </span>
            ))}
        </div>
      </section>

      <section className="panel org-panel">
        <div className="org-legend">
          <span>
            <Network size={16} /> {t("Manager relationships")}
          </span>
          <span>{t("Click any person to open their profile")}</span>
        </div>
        <OrgChart people={people} />
      </section>
    </>
  );
}
