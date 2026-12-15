import { PersonList, type PersonListItem } from "@/components/ui/PersonList";
import { Card } from "@/components/ui/Card";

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
  return email ? <a href={`mailto:${email}`}>{email}</a> : null;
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
