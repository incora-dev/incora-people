import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { PersonList, type PersonListItem } from "@/components/ui/PersonList";
import { Card } from "@/components/ui/Card";
import { isImportedPlaceholderEmail } from "@/modules/people/imported-email";

/** The manager's avatar and name, linking to their profile. */
export function ManagerLink({
  manager,
}: {
  manager: {
    id: number;
    firstName: string;
    lastName: string;
    photoFileId: string | null;
  };
}) {
  return (
    <Link
      href={`/employees/${manager.id}`}
      className="inline-flex min-w-0 items-center gap-2"
    >
      <Avatar
        size="sm"
        shape="circle"
        className="size-6! text-[9px]!"
        firstName={manager.firstName}
        lastName={manager.lastName}
        src={manager.photoFileId ? `/api/files/${manager.photoFileId}` : null}
        aria-hidden="true"
      />
      {/* Black, not the blue that FieldCell gives links. */}
      <span className="text-black">
        {manager.firstName} {manager.lastName}
      </span>
    </Link>
  );
}

export function RelationshipCard({
  title,
  icon,
  items,
  empty,
}: {
  title: string;
  icon: React.ReactNode;
  items: PersonListItem[];
  empty: string;
}) {
  return (
    <Card title={title} icon={icon}>
      <PersonList items={items} empty={empty} />
    </Card>
  );
}

/** Clickable e-mail, or null so the row shows a dash. */
export function emailLink(email?: string | null) {
  return email && !isImportedPlaceholderEmail(email) ? (
    <a href={`mailto:${email}`}>{email}</a>
  ) : null;
}

/** tel: target: the number without an extension ("ext. 12", "доб. 3"). */
export function telHref(phone: string) {
  const number = phone.split(/\s*(?:ext|доб|x|#|,|;)/i)[0];
  return `tel:${number.replace(/[^\d+]/g, "")}`;
}

/** Clickable phone number, or null so the row shows a dash. */
export function phoneLink(phone?: string | null) {
  return phone ? <a href={telHref(phone)}>{phone}</a> : null;
}
