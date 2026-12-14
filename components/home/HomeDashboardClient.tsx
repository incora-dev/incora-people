"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  ImageUp,
  Link2,
  Megaphone,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
  Umbrella,
  Users,
  X,
} from "lucide-react";
import { GlobalLeaveRequestDialog } from "@/components/LeaveRequestDialog";
import { HomeContentSettings } from "@/components/admin/HomeContentSettings";
import { useI18n } from "@/components/LocaleProvider";
import { DialogBackdrop, DialogHeader } from "@/components/ui/Dialog";
import { Button, buttonClassName } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { LinkButton } from "@/components/ui/LinkButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { ActionMenu } from "@/components/ui/ActionMenu";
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
  /** "link" renders a yellow text link instead of a button. */
  variant?: "primary" | "secondary" | "ghost" | "link";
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
  const toast = message && (
    <p className="settings-toast inline-toast">{message}</p>
  );
  if (withPoll) {
    return (
      <DialogBackdrop onClose={onClose}>
        <div
          // Wider than .dialog: an option row holds four fields.
          className="dialog w-[min(960px,calc(100vw_-_32px))]!"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-poll-title"
        >
          <DialogHeader
            title={t("Quick poll")}
            titleId="quick-poll-title"
            onClose={onClose}
          />
          {message && (
            // .dialog has no padding: keep the message off its edges.
            <p className="settings-toast mx-5! mt-3! mb-0!">{message}</p>
          )}
          {settings}
        </div>
      </DialogBackdrop>
    );
  }
  return (
    <DialogBackdrop className="home-manager-backdrop" onClose={onClose}>
      <section
        className="home-manager-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="home-manager-title"
      >
        <header>
          <div>
            <span className="eyebrow">{t("Home administration")}</span>
            <h2 id="home-manager-title">
              {section === "announcements"
                ? t("Announcements")
                : section === "events"
                  ? t("Planned events")
                  : t("Company links")}
            </h2>
          </div>
          <Button
            variant="icon"
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <X size={18} />
          </Button>
        </header>
        {toast}
        {settings}
      </section>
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
    <DialogBackdrop
      className="announcement-popup-backdrop"
      onClose={() => void dismiss()}
      confirmWhenDirty={false}
    >
      <article
        className="announcement-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-popup-title"
      >
        <Button
          variant="icon"
          className="announcement-popup-close"
          type="button"
          onClick={dismiss}
          aria-label={t("Dismiss announcement")}
        >
          <X size={18} />
        </Button>
        <span className="announcement-popup-icon">
          <Megaphone size={24} />
        </span>
        <span className="eyebrow">{t("Latest announcement")}</span>
        <h2 id="announcement-popup-title">{announcement.title}</h2>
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
        <div className="announcement-popup-actions">
          <LinkButton
            variant="primary"
            href={`/announcements/${announcement.id}`}
            onClick={dismiss}
          >
            {t("Read announcement")}
          </LinkButton>
          <Button variant="ghost" type="button" onClick={dismiss}>
            {t("Close")}
          </Button>
        </div>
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
    <article className="panel home-side-card">
      <div className="panel-heading">
        <div>
          <h2 className="eyebrow">{t("Who’s out")}</h2>
        </div>
        <Users size={18} />
      </div>
      <div className="people-stack compact-stack">
        {visible.map((person) => (
          <AbsentPersonRow person={person} key={person.id} />
        ))}
        {people.length === 0 && (
          <EmptyState>{t("Everyone is available today.")}</EmptyState>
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
        <DialogBackdrop
          className="home-manager-backdrop"
          onClose={() => setOpen(false)}
          confirmWhenDirty={false}
        >
          <section
            className="absence-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="absence-dialog-title"
          >
            <header>
              <h2 id="absence-dialog-title">{t("Absent today")}</h2>
              <Button
                variant="icon"
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("Close")}
              >
                <X size={18} />
              </Button>
            </header>
            <div className="people-stack">
              {people.map((person) => (
                <AbsentPersonRow person={person} key={person.id} />
              ))}
            </div>
          </section>
        </DialogBackdrop>
      )}
    </article>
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
