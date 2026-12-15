import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";

export type PersonListItem = {
  id: number;
  firstName: string;
  lastName: string;
  jobTitle?: string | null;
  photoFileId: string | null;
};

/** People as profile links: round avatar, name, position under it. */
export function PersonList({
  items,
  empty,
}: {
  items: PersonListItem[];
  /** Shown when there is nobody. */
  empty: string;
}) {
  if (!items.length)
    return <p className="m-0 text-(length:--text-nav) text-muted">{empty}</p>;
  return (
    <ul className="m-0 grid list-none gap-1 p-0">
      {items.map((person) => (
        <li key={person.id}>
          <Link
            href={`/employees/${person.id}`}
            className="-mx-2 grid min-w-0 grid-cols-[42px_minmax(0,1fr)] items-center gap-3 rounded-md p-2 transition-colors hover:bg-neutral-bg focus-visible:bg-neutral-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-incora-yellow"
          >
            <Avatar
              shape="circle"
              firstName={person.firstName}
              lastName={person.lastName}
              src={
                person.photoFileId ? `/api/files/${person.photoFileId}` : null
              }
              aria-hidden="true"
            />
            <span className="grid min-w-0 gap-0.5">
              <span className="text-(length:--text-nav) leading-[1.35] font-medium wrap-anywhere text-black">
                {person.firstName} {person.lastName}
              </span>
              {person.jobTitle && (
                <span className="text-(length:--text-xs) leading-[1.4] wrap-anywhere text-muted">
                  {person.jobTitle}
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
