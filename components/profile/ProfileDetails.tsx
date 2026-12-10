import Link from "next/link";
import { ProfileCardHeading } from "@/components/ProfileCardHeading";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";

export function Detail({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div>
      <dt>
        {icon}
        <span>{label}</span>
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

export function RelationshipCard({
  title,
  emoji,
  items,
  empty,
}: {
  title: string;
  emoji: string;
  items: Parameters<typeof RelationshipList>[0]["items"];
  empty: string;
}) {
  return (
    <article className="panel profile-primary-panel profile-relationship-card">
      <ProfileCardHeading title={title} emoji={emoji} />
      <RelationshipList items={items} empty={empty} />
    </article>
  );
}

export function RelationshipList({
  items,
  empty,
}: {
  items: Array<{
    id: number;
    firstName: string;
    lastName: string;
    jobTitle: string;
    department?: string;
    photoFileId: string | null;
  }>;
  empty: string;
}) {
  if (!items.length) return <EmptyState>{empty}</EmptyState>;
  return (
    <div className="profile-relationship-list">
      {items.map((person) => (
        <Link
          href={`/employees/${person.id}`}
          key={person.id}
          className="profile-relationship-person"
        >
          <Avatar
            shape="circle"
            firstName={person.firstName}
            lastName={person.lastName}
            src={person.photoFileId ? `/api/files/${person.photoFileId}` : null}
            aria-hidden="true"
          />
          <span>
            <strong>
              {person.firstName} {person.lastName}
            </strong>
            <small>
              {[person.jobTitle, person.department].filter(Boolean).join(" · ")}
            </small>
          </span>
        </Link>
      ))}
    </div>
  );
}
