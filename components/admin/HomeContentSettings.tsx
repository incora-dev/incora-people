"use client";

import { FormEvent, MouseEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, RotateCcw } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { PollBuilder } from "@/components/admin/PollBuilder";
import type {
  AnnouncementDto,
  CompanyEventDto,
  CompanyLinkDto,
} from "@/modules/admin/types";
import type { PollQuestion } from "@/modules/announcements/polls";
import { Button } from "@/components/ui/Button";
import {
  DialogActions,
  DialogBackdrop,
  DialogBody,
  DialogHeader,
} from "@/components/ui/Dialog";
import { Checkbox } from "@/components/ui/Checkbox";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Field } from "@/components/ui/Field";
import { FileField } from "@/components/ui/FileField";
import { announcementImageStyle } from "@/components/home/announcement-image";

export function HomeContentSettings({
  events: initialEvents,
  announcements: initialAnnouncements,
  companyLinks: initialLinks,
  section,
  initialView,
  withPoll = false,
  editId,
  onMessage,
  onSaved,
  onCancel,
}: {
  events: CompanyEventDto[];
  announcements: AnnouncementDto[];
  companyLinks: CompanyLinkDto[];
  section: "announcements" | "events" | "links";
  initialView: "create" | "edit";
  /** The create form is a quick poll: questions only, titled by the first one. */
  withPoll?: boolean;
  /** Opens the edit form of this announcement straight away. */
  editId?: number;
  onMessage: (message: string) => void;
  onSaved?: () => void;
  /** Closes the dialog when an edit opened by editId is cancelled. */
  onCancel?: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [events, setEvents] = useState(initialEvents);
  const [announcements, setAnnouncements] = useState(initialAnnouncements);
  const [links, setLinks] = useState(initialLinks);
  const [busy, setBusy] = useState(false);
  const [announcementDraftKey, setAnnouncementDraftKey] = useState(0);
  const [editingAnnouncement, setEditingAnnouncement] =
    useState<AnnouncementDto | null>(
      () => initialAnnouncements.find((item) => item.id === editId) ?? null,
    );
  // Only a scheduled announcement can still be published now.
  const [editingScheduled, setEditingScheduled] = useState(() =>
    isFuture(editingAnnouncement?.publishedAt),
  );
  // A poll with questions makes the announcement text optional, as on the server.
  const [pollQuestionCount, setPollQuestionCount] = useState(0);
  // Set by the footer button that submits an announcement form.
  const publishModeRef = useRef<PublishMode>("now");
  const [editingEvent, setEditingEvent] = useState<CompanyEventDto | null>(
    null,
  );
  const [editingLink, setEditingLink] = useState<CompanyLinkDto | null>(null);

  async function uploadAnnouncementImage(id: number, image: File) {
    const payload = new FormData();
    payload.set("image", image);
    const response = await fetch(`/api/admin/home/announcements/${id}/image`, {
      method: "POST",
      body: payload,
    });
    const result = (await response.json()) as {
      announcement?: AnnouncementDto;
      error?: string;
    };
    if (!response.ok || !result.announcement) {
      throw new Error(
        result.error ?? t("Could not upload announcement image."),
      );
    }
    return result.announcement;
  }

  async function uploadPollOptionImages(
    announcementId: number,
    uploads: PollOptionUpload[],
    rawQuestions: FormDataEntryValue | undefined,
  ) {
    if (uploads.length === 0) return null;
    const questions = parsePollQuestionsValue(rawQuestions);
    if (questions === null) throw new Error(t("Invalid questionnaire."));
    for (const upload of uploads) {
      const payload = new FormData();
      payload.set("image", upload.file);
      payload.set("questionId", upload.questionId);
      payload.set("optionId", upload.optionId);
      const response = await fetch(
        `/api/admin/home/announcements/${announcementId}/poll-option-image`,
        { method: "POST", body: payload },
      );
      const result = (await response.json()) as {
        imageUrl?: string;
        error?: string;
      };
      if (!response.ok || !result.imageUrl) {
        throw new Error(
          result.error ?? t("Could not upload poll option image."),
        );
      }
      const question = questions.find((item) => item.id === upload.questionId);
      const option = question?.options.find(
        (item) => item.id === upload.optionId,
      );
      if (option) option.imageUrl = result.imageUrl;
    }
    const response = await fetch(
      `/api/admin/home/announcements/${announcementId}/poll`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pollQuestions: questions }),
      },
    );
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      throw new Error(result.error ?? t("Could not save questionnaire."));
    }
    return questions;
  }

  async function create(
    event: FormEvent<HTMLFormElement>,
    kind: "events" | "announcements" | "links",
  ) {
    event.preventDefault();
    setBusy(true);
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (kind === "announcements" && withPoll) {
      const [first] =
        parsePollQuestionsValue(formData.get("pollQuestions") ?? undefined) ??
        [];
      formData.set("title", (first?.title ?? "").trim().slice(0, 160));
    }
    const pollUploads = collectPollOptionUploads(formData);
    pollUploads.forEach((upload) => formData.delete(upload.fieldName));
    const image = formData.get("image");
    const hasAnnouncementImage =
      kind === "announcements" && image instanceof File && image.size > 0;
    if (!hasAnnouncementImage) formData.delete("image");
    const values = Object.fromEntries(formData.entries());
    const payload =
      kind === "announcements"
        ? {
            ...values,
            publishedAt:
              publishModeRef.current === "date"
                ? values.publishedAt
                : new Date().toISOString(),
            pinned: values.pinned === "on",
          }
        : values;
    const requestBody = hasAnnouncementImage
      ? (() => {
          formData.set("publishedAt", String(payload.publishedAt));
          formData.set("pinned", payload.pinned ? "true" : "false");
          return formData;
        })()
      : JSON.stringify(payload);
    const response = await fetch(`/api/admin/home/${kind}`, {
      method: "POST",
      ...(hasAnnouncementImage
        ? {}
        : { headers: { "content-type": "application/json" } }),
      body: requestBody,
    });
    const result = (await response.json()) as {
      event?: CompanyEventDto;
      announcement?: AnnouncementDto;
      link?: CompanyLinkDto;
      error?: string;
    };
    if (response.ok) {
      let announcement = result.announcement;
      let imageError: string | null = null;
      if (
        announcement &&
        image instanceof File &&
        image.size > 0 &&
        !hasAnnouncementImage
      ) {
        try {
          announcement = await uploadAnnouncementImage(announcement.id, image);
        } catch (uploadError) {
          imageError =
            uploadError instanceof Error
              ? uploadError.message
              : t("Could not upload announcement image.");
        }
      }
      if (announcement && pollUploads.length > 0) {
        try {
          const questions = await uploadPollOptionImages(
            announcement.id,
            pollUploads,
            values.pollQuestions,
          );
          if (questions && announcement.poll) {
            announcement = {
              ...announcement,
              poll: { ...announcement.poll, questions },
            };
          }
        } catch (uploadError) {
          imageError =
            uploadError instanceof Error
              ? uploadError.message
              : t("Could not upload poll option image.");
        }
      }
      if (result.event) setEvents((items) => [...items, result.event!]);
      if (announcement) setAnnouncements((items) => [announcement!, ...items]);
      if (announcement) setAnnouncementDraftKey((value) => value + 1);
      if (result.link) setLinks((items) => [...items, result.link!]);
      form.reset();
      onMessage(imageError ?? t("Home content added."));
      router.refresh();
      onSaved?.();
    } else {
      onMessage(result.error ?? t("Could not save home content."));
    }
    setBusy(false);
  }

  async function remove(kind: string, id: number) {
    const response = await fetch(`/api/admin/home/${kind}/${id}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      onMessage(t("Could not remove home content."));
      return;
    }
    if (kind === "events")
      setEvents((items) => items.filter((item) => item.id !== id));
    if (kind === "announcements")
      setAnnouncements((items) => items.filter((item) => item.id !== id));
    if (kind === "links")
      setLinks((items) => items.filter((item) => item.id !== id));
    onMessage(t("Home content removed."));
    router.refresh();
  }

  async function updateAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAnnouncement) return;
    setBusy(true);
    const formData = new FormData(event.currentTarget);
    const pollUploads = collectPollOptionUploads(formData);
    pollUploads.forEach((upload) => formData.delete(upload.fieldName));
    const image = formData.get("image");
    const removeImage = formData.get("removeImage") === "on";
    formData.delete("image");
    formData.delete("removeImage");
    const values = Object.fromEntries(formData.entries());
    const response = await fetch(
      `/api/admin/home/announcements/${editingAnnouncement.id}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...values,
          // Save keeps the stored date as is: a changed date sends the
          // announcement again.
          publishedAt:
            publishModeRef.current === "now"
              ? new Date().toISOString()
              : publishModeRef.current === "date"
                ? values.publishedAt
                : editingAnnouncement.publishedAt,
          pinned: values.pinned === "on",
        }),
      },
    );
    const result = (await response.json()) as {
      announcement?: AnnouncementDto;
      error?: string;
    };
    if (response.ok && result.announcement) {
      let announcement = result.announcement;
      let imageError: string | null = null;
      try {
        if (image instanceof File && image.size > 0) {
          announcement = await uploadAnnouncementImage(announcement.id, image);
        } else if (removeImage && announcement.imageFileId) {
          const imageResponse = await fetch(
            `/api/admin/home/announcements/${announcement.id}/image`,
            { method: "DELETE" },
          );
          if (!imageResponse.ok)
            throw new Error(t("Could not remove announcement image."));
          announcement = { ...announcement, imageFileId: null };
        }
        if (pollUploads.length > 0) {
          const questions = await uploadPollOptionImages(
            announcement.id,
            pollUploads,
            values.pollQuestions,
          );
          if (questions && announcement.poll) {
            announcement = {
              ...announcement,
              poll: { ...announcement.poll, questions },
            };
          }
        }
      } catch (uploadError) {
        imageError =
          uploadError instanceof Error
            ? uploadError.message
            : t("Could not upload announcement image.");
      }
      setAnnouncements((items) =>
        items.map((item) =>
          item.id === announcement.id ? announcement : item,
        ),
      );
      setEditingAnnouncement(null);
      onMessage(imageError ?? t("Announcement updated."));
      router.refresh();
      onSaved?.();
    } else {
      onMessage(result.error ?? t("Could not save home content."));
    }
    setBusy(false);
  }

  async function updateItem(
    event: FormEvent<HTMLFormElement>,
    kind: "events" | "links",
    id: number,
  ) {
    event.preventDefault();
    setBusy(true);
    const response = await fetch(`/api/admin/home/${kind}/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        Object.fromEntries(new FormData(event.currentTarget).entries()),
      ),
    });
    const result = (await response.json()) as {
      event?: CompanyEventDto;
      link?: CompanyLinkDto;
      error?: string;
    };
    if (response.ok && result.event) {
      setEvents((items) =>
        items.map((item) => (item.id === id ? result.event! : item)),
      );
      setEditingEvent(null);
      onMessage(t("Event updated"));
      router.refresh();
      onSaved?.();
    } else if (response.ok && result.link) {
      setLinks((items) =>
        items.map((item) => (item.id === id ? result.link! : item)),
      );
      setEditingLink(null);
      onMessage(t("Company link updated"));
      router.refresh();
      onSaved?.();
    } else onMessage(result.error ?? t("Could not save home content."));
    setBusy(false);
  }

  async function retryAnnouncementDelivery(id: number) {
    setBusy(true);
    const response = await fetch(
      `/api/admin/home/announcements/${id}/deliveries`,
      { method: "POST" },
    );
    const result = (await response.json()) as {
      deliveries?: AnnouncementDto["deliveries"];
      error?: string;
    };
    if (response.ok && result.deliveries) {
      setAnnouncements((items) =>
        items.map((item) =>
          item.id === id ? { ...item, deliveries: result.deliveries } : item,
        ),
      );
      onMessage(t("Announcement delivery retried."));
    } else {
      onMessage(result.error ?? t("Could not retry announcement delivery."));
    }
    setBusy(false);
  }

  return (
    // display: contents keeps the dialog's flex column down to the form.
    <div className={withPoll ? "contents" : "contents home-admin-panel"}>
      {section === "events" && (
        <>
          {(initialView === "create" || editingEvent) && (
            <form
              className="dialog-form"
              onSubmit={(event) =>
                editingEvent
                  ? updateItem(event, "events", editingEvent.id)
                  : create(event, "events")
              }
            >
              <DialogBody className="form-grid auto-rows-max">
                <Field className="span-two" label={t("Event title")}>
                  <input
                    name="title"
                    defaultValue={editingEvent?.title ?? ""}
                    required
                  />
                </Field>
                <Field label={t("Start time")}>
                  <input
                    name="startsAt"
                    type="datetime-local"
                    onClick={openPicker}
                    defaultValue={inputDateTime(editingEvent?.startsAt ?? null)}
                    required
                  />
                </Field>
                <Field label={t("End time")}>
                  <input
                    name="endsAt"
                    type="datetime-local"
                    onClick={openPicker}
                    defaultValue={inputDateTime(editingEvent?.endsAt ?? null)}
                  />
                </Field>
                <Field label={t("Location")}>
                  <input
                    name="location"
                    defaultValue={editingEvent?.location ?? ""}
                  />
                </Field>
                <Field label={t("Link")}>
                  <input
                    name="url"
                    defaultValue={editingEvent?.url ?? ""}
                    placeholder="https://"
                    type="url"
                  />
                </Field>
                <Field className="span-two" label={t("Description")}>
                  <textarea
                    name="description"
                    defaultValue={editingEvent?.description ?? ""}
                  />
                </Field>
              </DialogBody>
              <FormActions
                busy={busy}
                label={editingEvent ? t("Save changes") : t("Add event")}
                onCancel={() =>
                  editingEvent ? setEditingEvent(null) : onCancel?.()
                }
              />
            </form>
          )}
          {initialView === "edit" && !editingEvent && (
            <ContentList
              items={events.map((item) => ({
                id: item.id,
                title: item.title,
                note: new Date(item.startsAt).toLocaleString(),
              }))}
              onEdit={(id) =>
                setEditingEvent(events.find((item) => item.id === id) ?? null)
              }
              onRemove={(id) => remove("events", id)}
            />
          )}
        </>
      )}

      {section === "announcements" && (
        <>
          {editingAnnouncement ? (
            <form className="dialog-form" onSubmit={updateAnnouncement}>
              <DialogBody className="grid auto-rows-max gap-4">
                <Field label={t("Announcement title")}>
                  <input
                    name="title"
                    defaultValue={editingAnnouncement.title}
                    required
                  />
                </Field>
                <RichTextEditor
                  required={pollQuestionCount === 0}
                  label={t("Announcement text")}
                  placeholder=""
                  name="body"
                  initialValue={editingAnnouncement.body}
                />
                <AnnouncementImageField
                  imageFileId={editingAnnouncement.imageFileId}
                  imageAspect={editingAnnouncement.imageAspect}
                  imageHeight={editingAnnouncement.imageHeight}
                  t={t}
                />
                <Field className="md:w-1/4" label={t("Expire at")}>
                  <input
                    name="expiresAt"
                    type="datetime-local"
                    onClick={openPicker}
                    defaultValue={inputDateTime(editingAnnouncement.expiresAt)}
                  />
                </Field>
                <Checkbox
                  defaultChecked={editingAnnouncement.pinned}
                  name="pinned"
                >
                  {t("Pin announcement")}
                </Checkbox>
                <PollBuilder
                  initialQuestions={editingAnnouncement.poll?.questions ?? []}
                  onQuestionCountChange={setPollQuestionCount}
                />
              </DialogBody>
              <PublicationActions
                busy={busy}
                main="keep"
                mainLabel={t("Save announcement")}
                // Only a scheduled announcement can still be published now.
                publishNow={editingScheduled}
                scheduledAt={
                  editingScheduled
                    ? inputDateTime(editingAnnouncement.publishedAt)
                    : ""
                }
                onMode={(mode) => (publishModeRef.current = mode)}
                onCancel={() =>
                  editId && onCancel ? onCancel() : setEditingAnnouncement(null)
                }
              />
            </form>
          ) : initialView === "create" ? (
            <form
              key={announcementDraftKey}
              className="dialog-form"
              onSubmit={(event) => create(event, "announcements")}
            >
              {/* Only the fields scroll; header and buttons stay. */}
              <DialogBody className="grid auto-rows-max gap-4">
                {withPoll ? (
                  <PollBuilder startWithQuestion />
                ) : (
                  <>
                    <Field label={t("Announcement title")}>
                      <input name="title" required />
                    </Field>
                    <RichTextEditor
                      name="body"
                      label={t("Announcement text")}
                      placeholder=""
                      required={pollQuestionCount === 0}
                    />
                    <AnnouncementImageField t={t} />
                  </>
                )}
                <Field className="md:w-1/4" label={t("Expire at")}>
                  <input
                    name="expiresAt"
                    type="datetime-local"
                    onClick={openPicker}
                  />
                </Field>
                <Checkbox name="pinned"> {t("Pin announcement")}</Checkbox>
                {!withPoll && (
                  <PollBuilder onQuestionCountChange={setPollQuestionCount} />
                )}
              </DialogBody>
              <PublicationActions
                busy={busy}
                main="now"
                mainLabel={t("Publish now")}
                onMode={(mode) => (publishModeRef.current = mode)}
                onCancel={() => onCancel?.()}
              />
            </form>
          ) : null}
          {initialView === "edit" && !editingAnnouncement && (
            <ContentList
              items={announcements.map((item) => ({
                id: item.id,
                title: item.title,
                note: announcementStatus(item, t),
                meta: deliveryStatus(item, t),
                retryable: item.deliveries?.some(
                  (delivery) =>
                    delivery.status === "failed" ||
                    delivery.status === "skipped" ||
                    (delivery.status === "pending" && delivery.attempts === 0),
                ),
              }))}
              onEdit={(id) => {
                const item =
                  announcements.find(
                    (announcement) => announcement.id === id,
                  ) ?? null;
                setEditingAnnouncement(item);
                setEditingScheduled(isFuture(item?.publishedAt));
              }}
              onRetry={retryAnnouncementDelivery}
              retryLabel={t("Retry delivery")}
              onRemove={(id) => remove("announcements", id)}
            />
          )}
        </>
      )}

      {section === "links" && (
        <>
          {(initialView === "create" || editingLink) && (
            <form
              className="dialog-form"
              onSubmit={(event) =>
                editingLink
                  ? updateItem(event, "links", editingLink.id)
                  : create(event, "links")
              }
            >
              <DialogBody className="form-grid auto-rows-max">
                <Field label={t("Link label")}>
                  <input
                    name="label"
                    defaultValue={editingLink?.label ?? ""}
                    required
                  />
                </Field>
                <Field label={t("Link URL")}>
                  <input
                    name="url"
                    defaultValue={editingLink?.url ?? ""}
                    placeholder="https://"
                    type="url"
                    required
                  />
                </Field>
                <Field label={t("Short description")}>
                  <input
                    name="description"
                    defaultValue={editingLink?.description ?? ""}
                  />
                </Field>
                <Field label={t("Order")}>
                  <input
                    name="sortOrder"
                    type="number"
                    min="0"
                    defaultValue={editingLink?.sortOrder ?? 0}
                  />
                </Field>
              </DialogBody>
              <FormActions
                busy={busy}
                label={editingLink ? t("Save changes") : t("Add link")}
                onCancel={() =>
                  editingLink ? setEditingLink(null) : onCancel?.()
                }
              />
            </form>
          )}
          {initialView === "edit" && !editingLink && (
            <ContentList
              items={links.map((item) => ({
                id: item.id,
                title: item.label,
                note: item.url,
              }))}
              onEdit={(id) =>
                setEditingLink(links.find((item) => item.id === id) ?? null)
              }
              onRemove={(id) => remove("links", id)}
            />
          )}
        </>
      )}
    </div>
  );
}

type PollOptionUpload = {
  fieldName: string;
  questionId: string;
  optionId: string;
  file: File;
};

function collectPollOptionUploads(formData: FormData) {
  const uploads: PollOptionUpload[] = [];
  for (const [fieldName, value] of formData.entries()) {
    if (
      !fieldName.startsWith("pollOptionImage:") ||
      !(value instanceof File) ||
      value.size === 0
    ) {
      continue;
    }
    const [, questionId, optionId] = fieldName.split(":");
    if (questionId && optionId) {
      uploads.push({ fieldName, questionId, optionId, file: value });
    }
  }
  return uploads;
}

function parsePollQuestionsValue(
  value: FormDataEntryValue | undefined,
): PollQuestion[] | null {
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? (parsed as PollQuestion[]) : null;
  } catch {
    return null;
  }
}

/** Dialog footer of a form: Cancel and the submit button. */
function FormActions({
  busy,
  label,
  onCancel,
}: {
  busy: boolean;
  label: string;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  return (
    <DialogActions>
      <Button type="button" variant="ghost" onClick={onCancel}>
        {t("Cancel")}
      </Button>
      <Button variant="primary" disabled={busy} type="submit">
        {label}
      </Button>
    </DialogActions>
  );
}

/** now: publish at once; date: at the date picked in ScheduleDialog; keep: leave the stored date. */
type PublishMode = "now" | "date" | "keep";

/**
 * Footer of an announcement form. "Schedule publication" checks the form,
 * then asks for the date in a small dialog. The main button is the only
 * submit button, so Enter in a field always triggers it.
 */
function PublicationActions({
  busy,
  main,
  mainLabel,
  publishNow = false,
  scheduledAt = "",
  onMode,
  onCancel,
}: {
  busy: boolean;
  main: "now" | "keep";
  mainLabel: string;
  /** Adds a "Publish now" button next to the main one. */
  publishNow?: boolean;
  /** Date the schedule dialog starts with; the current time without it. */
  scheduledAt?: string;
  onMode: (mode: PublishMode) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const dateRef = useRef<HTMLInputElement>(null);
  // Start value of the open schedule dialog; null while it is closed.
  const [scheduling, setScheduling] = useState<string | null>(null);

  return (
    <DialogActions>
      {/* The dialog is portaled out of the form, so its date lands here. */}
      <input ref={dateRef} type="hidden" name="publishedAt" />
      <Button type="button" variant="ghost" onClick={onCancel}>
        {t("Cancel")}
      </Button>
      <Button
        type="button"
        variant="secondary"
        disabled={busy}
        onClick={(event) => {
          if (event.currentTarget.form?.reportValidity())
            setScheduling(scheduledAt || localDateTime());
        }}
      >
        {t("Schedule publication")}
      </Button>
      {publishNow && (
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={(event) => {
            onMode("now");
            event.currentTarget.form?.requestSubmit();
          }}
        >
          {t("Publish now")}
        </Button>
      )}
      <Button
        variant="primary"
        type="submit"
        disabled={busy}
        onClick={() => onMode(main)}
      >
        {mainLabel}
      </Button>
      {scheduling !== null && (
        <ScheduleDialog
          initialValue={scheduling}
          onClose={() => setScheduling(null)}
          onSchedule={(value) => {
            const input = dateRef.current;
            if (!input) return;
            input.value = value;
            onMode("date");
            setScheduling(null);
            input.form?.requestSubmit();
          }}
        />
      )}
    </DialogActions>
  );
}

/** Small dialog over the form: the date and time to publish at. */
function ScheduleDialog({
  initialValue,
  onSchedule,
  onClose,
}: {
  initialValue: string;
  onSchedule: (value: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);

  function confirm() {
    const input = inputRef.current;
    if (input?.reportValidity()) onSchedule(input.value);
  }

  return (
    <DialogBackdrop onClose={onClose} confirmWhenDirty={false}>
      <div
        className="dialog w-[min(420px,calc(100vw_-_32px))]!"
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-publication-title"
      >
        <DialogHeader
          title={t("Schedule publication")}
          titleId="schedule-publication-title"
          onClose={onClose}
        />
        <DialogBody>
          <Field label={t("Publication date and time")}>
            <input
              ref={inputRef}
              type="datetime-local"
              onClick={openPicker}
              defaultValue={initialValue}
              min={localDateTime()}
              required
              data-dialog-initial-focus
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                confirm();
              }}
            />
          </Field>
        </DialogBody>
        <DialogActions>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="button" variant="primary" onClick={confirm}>
            {t("Schedule publication")}
          </Button>
        </DialogActions>
      </div>
    </DialogBackdrop>
  );
}

function AnnouncementImageField({
  imageFileId,
  imageAspect: initialAspect = "original",
  imageHeight = 280,
  t,
}: {
  imageFileId?: string | null;
  imageAspect?: AnnouncementDto["imageAspect"];
  imageHeight?: number;
  t: (value: string) => string;
}) {
  const [imageAspect, setImageAspect] = useState(initialAspect);
  const imageStyle = announcementImageStyle({ imageAspect, imageHeight });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  return (
    <div className="announcement-image-field">
      {imageFileId && (
        <div className="announcement-image-current">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/files/${imageFileId}?preview=1`}
            alt={t("Current announcement image")}
            style={imageStyle}
          />
          <Checkbox name="removeImage">{t("Remove current image")}</Checkbox>
        </div>
      )}
      {previewUrl && (
        <div className="announcement-image-selected-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt={t("Selected announcement image")}
            style={imageStyle}
          />
        </div>
      )}
      {/* File and proportions share one row; it wraps on narrow screens. */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-60 flex-1">
          <FileField
            name="image"
            label={t("Announcement image")}
            accept=".jpg,.jpeg,.png,.webp"
            hint={t("JPEG, PNG or WebP · maximum 10 MB.")}
            onFilesChange={([file]) =>
              setPreviewUrl((current) => {
                if (current) URL.revokeObjectURL(current);
                return file ? URL.createObjectURL(file) : null;
              })
            }
          />
        </div>
        <div className="field">
          <span className="field-label">{t("Image proportions")}</span>
          <SegmentedControl
            ariaLabel={t("Image proportions")}
            value={imageAspect}
            onChange={setImageAspect}
            options={[
              { value: "original", label: t("Original") },
              { value: "16:9", label: "16:9" },
              { value: "4:3", label: "4:3" },
            ]}
          />
        </div>
      </div>
      <input type="hidden" name="imageAspect" value={imageAspect} />
      {/* Not editable; sent back so an edit keeps the stored height. */}
      <input type="hidden" name="imageHeight" value={imageHeight} />
    </div>
  );
}

function ContentList({
  items,
  onEdit,
  onRemove,
  onRetry,
  retryLabel,
}: {
  items: {
    id: number;
    title: string;
    note: string;
    meta?: string;
    retryable?: boolean;
  }[];
  onEdit?: (id: number) => void;
  onRetry?: (id: number) => void;
  retryLabel?: string;
  onRemove: (id: number) => void;
}) {
  return (
    <DialogBody className="home-admin-list">
      {items.map((item) => (
        <div key={item.id}>
          <span>
            <strong>{item.title}</strong>
            {item.note && <small>{item.note}</small>}
            {item.meta && (
              <small className="delivery-status">{item.meta}</small>
            )}
          </span>
          <span className="inline-row-actions">
            {onEdit && (
              <Button
                variant="icon"
                type="button"
                onClick={() => onEdit(item.id)}
                aria-label={`Edit ${item.title}`}
              >
                <Pencil size={15} />
              </Button>
            )}
            {onRetry && item.retryable === true && (
              <Button
                variant="icon"
                type="button"
                onClick={() => onRetry(item.id)}
                aria-label={[retryLabel, item.title].filter(Boolean).join(" ")}
                tooltip={retryLabel}
              >
                <RotateCcw size={15} />
              </Button>
            )}
            <Button
              variant="icon"
              type="button"
              onClick={() => onRemove(item.id)}
              aria-label={`Archive ${item.title}`}
            >
              <Trash2 size={15} />
            </Button>
          </span>
        </div>
      ))}
    </DialogBody>
  );
}

function localDateTime() {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  return date.toISOString().slice(0, 16);
}

/** Opens the date picker on a click anywhere in the field, not only on its icon. */
function openPicker(event: MouseEvent<HTMLInputElement>) {
  try {
    event.currentTarget.showPicker();
  } catch {
    // Not allowed here (e.g. a cross-origin frame): the icon still opens it.
  }
}

function isFuture(value: string | undefined) {
  return Boolean(value) && new Date(value!).getTime() > Date.now();
}

function inputDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function announcementStatus(
  item: AnnouncementDto,
  t: (value: string) => string,
) {
  if (!item.active) return t("Archived");
  if (new Date(item.publishedAt).getTime() > Date.now()) {
    return `${t("Scheduled")} · ${new Date(item.publishedAt).toLocaleString()}`;
  }
  return item.pinned ? t("Pinned") : t("Published");
}

function deliveryStatus(item: AnnouncementDto, t: (value: string) => string) {
  if (!item.deliveries?.length) return t("Delivery not queued");
  return item.deliveries
    .map((delivery) => {
      const channel =
        delivery.channel === "google_chat" ? "Google Chat" : t("Email");
      const error = delivery.lastError ? ` · ${delivery.lastError}` : "";
      const status =
        delivery.status === "sent"
          ? t("Accepted by provider")
          : delivery.status === "uncertain" ||
              (delivery.status === "pending" && delivery.attempts > 0)
            ? t("Provider outcome uncertain — verify before retry")
            : delivery.status === "pending"
              ? t("Delivery pending")
              : delivery.status === "failed"
                ? t("Delivery failed")
                : delivery.status === "skipped"
                  ? t("Delivery skipped")
                  : t(delivery.status);
      return `${channel}: ${status} (${delivery.attempts})${error}`;
    })
    .join(" · ");
}
