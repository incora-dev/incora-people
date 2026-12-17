"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  ChevronRight,
  ImageUp,
  Link2,
  Megaphone,
  PartyPopper,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
  Umbrella,
  Users,
} from "lucide-react";
import { GlobalLeaveRequestDialog } from "@/components/LeaveRequestDialog";
import { HomeContentSettings } from "@/components/admin/HomeContentSettings";
import { useI18n } from "@/components/LocaleProvider";
import {
  DialogActions,
  DialogBackdrop,
  DialogBody,
  DialogHeader,
} from "@/components/ui/Dialog";
import { Button, buttonClassName } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { LinkButton } from "@/components/ui/LinkButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { formatShortDate } from "@/components/home/ActionItemList";
import { formatCount } from "@/lib/i18n";
import type {
  AnnouncementDto,
  CompanyEventDto,
  CompanyLinkDto,
} from "@/modules/admin/types";

export function HomeContentManager({
  events,
  announcements,
  companyLinks,
  section,
  action = "create",
  label,
  icon,
  variant,
  withPoll = false,
}: {
  events: CompanyEventDto[];
  announcements: AnnouncementDto[];
  companyLinks: CompanyLinkDto[];
  section: "announcements" | "events" | "links";
  action?: "create" | "edit";
  /** Button text in place of Create/Edit. */
  label?: string;
  /** Button icon in place of Plus/Pencil. */
  icon?: ReactNode;
  /** "link" renders a yellow text link, "icon" an icon-only button. */
  variant?: "primary" | "secondary" | "ghost" | "link" | "icon";
  /** The announcement create form is a quick poll (questions only). */
  withPoll?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <>
      {variant === "link" ? (
        <button
          className="text-link inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0"
          type="button"
          onClick={() => setOpen(true)}
        >
          {label} {icon}
        </button>
      ) : variant === "icon" ? (
        <Button
          variant="icon"
          type="button"
          aria-label={label ?? (action === "create" ? t("Create") : t("Edit"))}
          tooltip={label ?? (action === "create" ? t("Create") : t("Edit"))}
          onClick={() => setOpen(true)}
        >
          {icon ??
            (action === "create" ? <Plus size={18} /> : <Pencil size={18} />)}
        </Button>
      ) : (
        <Button
          variant={variant ?? (action === "create" ? "primary" : "ghost")}
          type="button"
          onClick={() => setOpen(true)}
        >
          {icon ??
            (action === "create" ? <Plus size={16} /> : <Pencil size={15} />)}
          {label ?? (action === "create" ? t("Create") : t("Edit"))}
        </Button>
      )}
      {open && (
        <HomeContentDialog
          events={events}
          announcements={announcements}
          companyLinks={companyLinks}
          section={section}
          action={action}
          withPoll={withPoll}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function HomeContentDialog({
  events,
  announcements,
  companyLinks,
  section,
  action,
  withPoll,
  editId,
  onClose,
}: {
  events: CompanyEventDto[];
  announcements: AnnouncementDto[];
  companyLinks: CompanyLinkDto[];
  section: "announcements" | "events" | "links";
  action: "create" | "edit";
  withPoll?: boolean;
  editId?: number;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [message, setMessage] = useState("");
  const settings = (
    <HomeContentSettings
      events={events}
      announcements={announcements}
      companyLinks={companyLinks}
      section={section}
      initialView={action}
      withPoll={withPoll}
      editId={editId}
      onMessage={setMessage}
      onSaved={onClose}
      onCancel={onClose}
    />
  );
  const title = withPoll
    ? t("Quick poll")
    : section === "announcements"
      ? t("Announcements")
      : section === "events"
        ? action === "create"
          ? t("Schedule event")
          : t("Planned events")
        : action === "create"
          ? t("Useful resource")
          : t("Useful resources");
  return (
    <DialogBackdrop onClose={onClose}>
      <div
        // Wider than .dialog: a poll option row holds four fields, the
        // admin panel holds a form and a list.
        className={
          withPoll
            ? "dialog w-[min(960px,calc(100vw_-_32px))]!"
            : "dialog w-[min(1180px,calc(100vw_-_32px))]!"
        }
        role="dialog"
        aria-modal="true"
        aria-labelledby="home-content-title"
      >
        <DialogHeader
          title={title}
          titleId="home-content-title"
          onClose={onClose}
        />
        {message && (
          // .dialog has no padding: keep the message off its edges.
          <p className="settings-toast mx-5! mt-3! mb-0!">{message}</p>
        )}
        {/* Each form brings its own dialog body and footer. */}
        {settings}
      </div>
    </DialogBackdrop>
  );
}

/** Three-dot menu of a home announcement card: edit, pin or unpin, delete. */
export function AnnouncementCardMenu({
  announcement,
  events,
  announcements,
  companyLinks,
}: {
  announcement: AnnouncementDto;
  events: CompanyEventDto[];
  announcements: AnnouncementDto[];
  companyLinks: CompanyLinkDto[];
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(path: string, init: RequestInit) {
    setBusy(true);
    setError("");
    const response = await fetch(
      `/api/admin/home/announcements/${announcement.id}${path}`,
      init,
    ).catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      const result = (await response?.json().catch(() => ({}))) as
        { error?: string } | undefined;
      setError(t(result?.error ?? "Could not update the announcement."));
      return;
    }
    router.refresh();
  }

  return (
    <>
      <ActionMenu
        actions={[
          {
            icon: Pencil,
            label: t("Edit"),
            disabled: busy,
            onClick: () => setEditing(true),
          },
          {
            icon: announcement.pinned ? PinOff : Pin,
            label: announcement.pinned ? t("Unpin") : t("Pin"),
            disabled: busy,
            onClick: () =>
              void send("/pin", {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ pinned: !announcement.pinned }),
              }),
          },
          {
            icon: Trash2,
            label: t("Delete"),
            danger: true,
            confirmTitle: t("Delete announcement?"),
            confirmText: t("The announcement disappears from the home page."),
            disabled: busy,
            onClick: () => void send("", { method: "DELETE" }),
          },
        ]}
      />
      {error && <FormError>{error}</FormError>}
      {editing && (
        <HomeContentDialog
          events={events}
          announcements={announcements}
          companyLinks={companyLinks}
          section="announcements"
          action="edit"
          editId={announcement.id}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

/** Company banner; Super Admin and HR Admin upload, replace or remove it. */
export function HomeBanner({
  fileId,
  canManage,
}: {
  fileId: string | null;
  canManage: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(init: RequestInit) {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/home/banner", init).catch(
      () => null,
    );
    setBusy(false);
    if (!response?.ok) {
      const result = (await response?.json().catch(() => ({}))) as
        { error?: string } | undefined;
      setError(t(result?.error ?? "Could not update the banner."));
      return;
    }
    router.refresh();
  }

  function upload(file: File | undefined) {
    if (!file) return;
    const body = new FormData();
    body.set("image", file);
    void send({ method: "POST", body });
  }

  return (
    <div className="relative mb-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="block aspect-[4242/600] w-full rounded-lg object-cover"
        src={fileId ? `/api/files/${fileId}?preview=1` : "/home-banner.png"}
        alt=""
      />
      {canManage && (
        <div className="absolute top-3 right-3 flex gap-2">
          <label
            className={buttonClassName({ variant: "ghost" })}
            aria-disabled={busy}
          >
            <ImageUp size={16} />
            {fileId ? t("Replace banner") : t("Upload banner")}
            <input
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => {
                upload(event.currentTarget.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
          </label>
          {fileId && (
            <Button
              variant="icon"
              type="button"
              disabled={busy}
              aria-label={t("Remove banner")}
              onClick={() => void send({ method: "DELETE" })}
            >
              <Trash2 size={16} />
            </Button>
          )}
        </div>
      )}
      {error && <FormError className="mt-2">{error}</FormError>}
    </div>
  );
}

/** Home quick action: the leave request form opens on the page. */
export function LeaveRequestButton() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" type="button" onClick={() => setOpen(true)}>
        <Umbrella size={16} /> {t("Request time off")}
      </Button>
      {open && <GlobalLeaveRequestDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export function AnnouncementPopup({
  announcement,
}: {
  announcement: AnnouncementDto | null;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(Boolean(announcement));

  if (!announcement || !open) return null;

  async function dismiss() {
    setOpen(false);
    await fetch(`/api/announcements/${announcement!.id}/dismiss`, {
      method: "POST",
    }).catch(() => undefined);
  }

  return (
    <DialogBackdrop onClose={() => void dismiss()} confirmWhenDirty={false}>
      <article
        className="dialog announcement-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-popup-title"
      >
        <DialogHeader
          icon={
            <span className="dialog-icon">
              <Megaphone size={18} aria-hidden="true" />
            </span>
          }
          title={t("Latest announcement")}
          onClose={() => void dismiss()}
          closeLabel={t("Dismiss announcement")}
        />
        <DialogBody className="announcement-popup-content">
          <h3 id="announcement-popup-title">{announcement.title}</h3>
          {announcement.imageFileId && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="announcement-popup-image"
              src={`/api/files/${announcement.imageFileId}?preview=1`}
              alt=""
            />
          )}
          {announcement.body && (
            <div
              className="announcement-popup-body"
              dangerouslySetInnerHTML={{ __html: announcement.body }}
            />
          )}
        </DialogBody>
        <DialogActions>
          <Button variant="ghost" type="button" onClick={dismiss}>
            {t("Close")}
          </Button>
          <LinkButton
            variant="primary"
            href={`/announcements/${announcement.id}`}
            onClick={dismiss}
          >
            {t("Read announcement")}
          </LinkButton>
        </DialogActions>
      </article>
    </DialogBackdrop>
  );
}

type AbsentPerson = {
  id: number;
  firstName: string;
  lastName: string;
  endDate: string;
  leaveName: string;
};

export function AbsenceWidget({ people }: { people: AbsentPerson[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const visible = people.slice(0, 5);

  return (
    <Card title={t("Who’s out")} icon={<Users />}>
      <div className="people-stack compact-stack">
        {visible.map((person) => (
          <AbsentPersonRow person={person} key={person.id} />
        ))}
        {people.length === 0 && (
          <EmptyState>{t("Everyone is available today")}</EmptyState>
        )}
      </div>
      {people.length > 5 && (
        <Button
          variant="ghost"
          block
          type="button"
          onClick={() => setOpen(true)}
        >
          {t("View everyone absent")} · {people.length}
        </Button>
      )}
      {open && (
        <DialogBackdrop onClose={() => setOpen(false)} confirmWhenDirty={false}>
          <section
            className="dialog w-[min(520px,calc(100vw_-_32px))]!"
            role="dialog"
            aria-modal="true"
            aria-labelledby="absence-dialog-title"
          >
            <DialogHeader
              title={t("Absent today")}
              titleId="absence-dialog-title"
              onClose={() => setOpen(false)}
            />
            <DialogBody className="people-stack">
              {people.map((person) => (
                <AbsentPersonRow person={person} key={person.id} />
              ))}
            </DialogBody>
          </section>
        </DialogBackdrop>
      )}
    </Card>
  );
}

function AbsentPersonRow({ person }: { person: AbsentPerson }) {
  const { t } = useI18n();
  return (
    <Link className="person-row" href={`/employees/${person.id}`}>
      <Avatar
        size="sm"
        firstName={person.firstName}
        lastName={person.lastName}
      />
      <span className="person-copy">
        <strong>
          {person.firstName} {person.lastName}
        </strong>
        <small>
          {t(person.leaveName)} · {t("through")} {person.endDate}
        </small>
      </span>
    </Link>
  );
}

type AnniversaryPerson = {
  id: number;
  firstName: string;
  lastName: string;
  photoFileId: string | null;
  date: string;
  years: number;
};

export function AnniversariesWidget({
  people,
  visible,
}: {
  /** The whole month, shown in the dialog. */
  people: AnniversaryPerson[];
  /** The rows shown in the card. */
  visible: AnniversaryPerson[];
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <Card title={t("Work anniversaries")} icon={<PartyPopper />}>
      <div className="people-stack compact-stack">
        {visible.map((person) => (
          <AnniversaryRow person={person} key={person.id} />
        ))}
        {people.length === 0 && (
          <EmptyState>{t("No anniversaries this month")}</EmptyState>
        )}
      </div>
      {people.length > visible.length && (
        <button
          className="text-link mt-2 inline-flex cursor-pointer items-center gap-1 justify-self-start border-0 bg-transparent p-0"
          type="button"
          onClick={() => setOpen(true)}
        >
          {t("View all anniversaries")} <ChevronRight size={15} />
        </button>
      )}
      {open && (
        <DialogBackdrop onClose={() => setOpen(false)} confirmWhenDirty={false}>
          <section
            className="dialog w-[min(520px,calc(100vw_-_32px))]!"
            role="dialog"
            aria-modal="true"
            aria-labelledby="anniversaries-dialog-title"
          >
            <DialogHeader
              title={t("Work anniversaries")}
              titleId="anniversaries-dialog-title"
              onClose={() => setOpen(false)}
            />
            <DialogBody className="people-stack">
              {people.map((person) => (
                <AnniversaryRow person={person} key={person.id} />
              ))}
            </DialogBody>
          </section>
        </DialogBackdrop>
      )}
    </Card>
  );
}

function AnniversaryRow({ person }: { person: AnniversaryPerson }) {
  const { locale } = useI18n();
  return (
    <Link className="person-row border-t-0!" href={`/employees/${person.id}`}>
      <Avatar
        size="sm"
        firstName={person.firstName}
        lastName={person.lastName}
        src={person.photoFileId ? `/api/files/${person.photoFileId}` : null}
      />
      <span className="person-copy">
        <strong>
          {person.firstName} {person.lastName}
        </strong>
        <small>
          {formatShortDate(person.date, locale)} ·{" "}
          {formatCount(
            locale,
            person.years,
            {
              one: "рік в INCORA",
              few: "роки в INCORA",
              many: "років в INCORA",
            },
            { one: "year with INCORA", many: "years with INCORA" },
          )}
        </small>
      </span>
    </Link>
  );
}

export function CopyAnnouncementLink() {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
      }}
    >
      <Link2 size={16} /> {copied ? t("Link copied") : t("Copy link")}
    </Button>
  );
}
