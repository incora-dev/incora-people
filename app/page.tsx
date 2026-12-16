import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarRange,
  ChartNoAxesColumnIncreasing,
  ChevronRight,
  Clock3,
  ExternalLink,
  Link2,
  ListTodo,
  Megaphone,
} from "lucide-react";
import {
  AbsenceWidget,
  AnniversariesWidget,
  AnnouncementCardMenu,
  AnnouncementPopup,
  HomeBanner,
  HomeContentManager,
  LeaveRequestButton,
} from "@/components/home/HomeDashboardClient";
import { HomeLeaveCard } from "@/components/home/HomeLeaveCard";
import { LinkButton } from "@/components/ui/LinkButton";
import { announcementImageStyle } from "@/components/home/announcement-image";
import { getCurrentUser, getAccessPolicy } from "@/lib/auth";
import {
  canEditAllAnnouncements,
  canManageAnnouncements,
} from "@/modules/announcements/managers";
import { plainAnnouncementText } from "@/modules/announcements/content";
import { getServerI18n } from "@/lib/i18n-server";
import { getHomeContentAdminData } from "@/modules/admin/queries";
import { getDashboardData } from "@/modules/dashboard/queries";
import { nearestAnniversaries } from "@/modules/dashboard/anniversaries";
import { leaveCards } from "@/modules/leave/cards";
import { getEmployeeLeaveProfile } from "@/modules/leave/profile";
import { getActionItems } from "@/modules/dashboard/actions";
import { ActionItemList } from "@/components/home/ActionItemList";
import {
  canManageHomeBanner,
  getHomeBannerFiles,
  shownHomeBanner,
} from "@/modules/dashboard/banner";
import { getDateContext } from "@/modules/shared/date";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function Home() {
  const { locale, t } = await getServerI18n();
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  const date = getDateContext();
  const [stats, actionItems, homeContent, bannerFiles, myLeave] =
    await Promise.all([
      getDashboardData(user, date),
      getActionItems(user, access),
      canManageAnnouncements(user, access).then((allowed) =>
        allowed ? getHomeContentAdminData(access.manageSettings) : null,
      ),
      getHomeBannerFiles(),
      // Only the viewer's own balances, so no extra scope check is needed.
      user.employeeId
        ? getEmployeeLeaveProfile(user.employeeId, date.today)
            .then((profile) =>
              // The request dialog offers only types with a balance this year.
              leaveCards(profile).filter((card) =>
                profile.balances.some(
                  (balance) =>
                    balance.leaveTypeId === card.type.id &&
                    balance.year === profile.currentYear,
                ),
              ),
            )
            .catch((error) => {
              console.error("Home leave card failed", error);
              return null;
            })
        : null,
    ]);
  // Events and links stay with admin settings; an announcement grant alone
  // receives neither, and only the announcements its holder created.
  const adminData = access.manageSettings ? homeContent : null;
  const editsAll = canEditAllAnnouncements(user, access);
  const announcementData = homeContent && {
    ...homeContent,
    announcements: homeContent.announcements.filter(
      (announcement) =>
        editsAll || announcement.createdByEmployeeId === user.employeeId,
    ),
  };
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hour12: false,
      timeZone: "Europe/Kyiv",
    }).format(new Date()),
  );
  const greeting =
    hour < 12
      ? t("Good morning")
      : hour < 18
        ? t("Good afternoon")
        : t("Good evening");
  const employee = stats.person;
  const greetingName = employee?.firstName ?? user.email.split("@")[0];

  return (
    <>
      <AnnouncementPopup announcement={stats.popupAnnouncement} />
      <HomeBanner
        fileId={shownHomeBanner(bannerFiles)?.id ?? null}
        canManage={canManageHomeBanner(user)}
      />
      {/* Container for the header: its narrow layout depends on the header's own width. */}
      <div className="@container">
        <section className="hero-row home-hero-v2 flex-wrap gap-y-3! max-[700px]:flex-row! @max-[48rem]:justify-start! @max-[48rem]:gap-x-2!">
          <div className="@max-[48rem]:basis-full">
            <div className="flex items-center gap-4">
              {employee && (
                <Avatar
                  size="lg"
                  firstName={employee.firstName}
                  lastName={employee.lastName}
                  src={
                    employee.photoFileId
                      ? `/api/files/${employee.photoFileId}`
                      : null
                  }
                />
              )}
              <div>
                <p className="eyebrow">
                  {formatHeadingDate(date.today, locale)}
                </p>
                <h1 className="mb-0! font-light!">
                  {greeting},{" "}
                  {employee ? (
                    <Link
                      className="greeting-profile-link"
                      href={`/employees/${employee.id}`}
                    >
                      {greetingName}
                    </Link>
                  ) : (
                    greetingName
                  )}
                  .
                </h1>
              </div>
            </div>
          </div>
          {user.employeeId && (
            // Narrow: the buttons become header items and wrap one at a time.
            <div className="ml-auto flex flex-wrap gap-2 self-start @max-[48rem]:contents">
              <LeaveRequestButton />
              <LinkButton variant="primary" href="/time">
                <Clock3 size={16} /> {t("Time")}
              </LinkButton>
            </div>
          )}
          {user.employeeId && announcementData && (
            // Narrow: pushes the announcement buttons right, only while all four fit one line.
            // shortcut: 46rem is the measured width (~733px) of the four Ukrainian labels; re-measure if labels change.
            <span
              aria-hidden
              className="-ml-2 hidden grow @min-[46rem]:@max-[48rem]:block"
            />
          )}
          {announcementData && (
            // Own line under the buttons above, or beside the greeting without them; narrow: header items.
            <div
              className={`ml-auto flex flex-wrap justify-end gap-2 @max-[48rem]:contents ${user.employeeId ? "basis-full" : ""}`}
            >
              <HomeContentManager
                {...announcementData}
                section="announcements"
                action="create"
                variant="ghost"
                label={t("Create a quick poll")}
                icon={<ChartNoAxesColumnIncreasing size={16} />}
                withPoll
              />
              <HomeContentManager
                {...announcementData}
                section="announcements"
                action="create"
                label={t("Create announcement")}
                icon={<Megaphone size={16} />}
              />
            </div>
          )}
        </section>
      </div>

      <section className="home-layout-v2">
        <div className="grid gap-3">
          <Card title={t("Needs your action")} icon={<ListTodo />}>
            {actionItems.length > 0 ? (
              <ActionItemList
                items={actionItems.slice(0, 3)}
                locale={locale}
                t={t}
              />
            ) : (
              <EmptyState>{t("You’re all caught up")}</EmptyState>
            )}
            <Link
              className="text-link mt-2 inline-flex items-center gap-1"
              href="/notifications"
            >
              {t("View inbox")} <ChevronRight size={15} />
            </Link>
          </Card>
          {announcementData && (
            <div className="flex justify-end">
              <HomeContentManager
                {...announcementData}
                section="announcements"
                action="edit"
                variant="link"
                label={t("Manage announcements")}
                icon={<ChevronRight size={15} />}
              />
            </div>
          )}
          <div className="home-announcement-feed grid min-w-0 gap-3">
            {stats.announcements.map((announcement) => {
              const editable = announcementData?.announcements.find(
                (item) => item.id === announcement.id,
              );
              const hasAuthor = announcement.authorFirstName !== null;
              return (
                <article
                  className="panel home-announcement-card"
                  key={announcement.id}
                >
                  <header className="flex items-center gap-3">
                    {hasAuthor && (
                      <Avatar
                        size="sm"
                        firstName={announcement.authorFirstName ?? ""}
                        lastName={announcement.authorLastName ?? ""}
                        src={
                          announcement.authorPhotoFileId
                            ? `/api/files/${announcement.authorPhotoFileId}`
                            : null
                        }
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      {hasAuthor && (
                        <span className="block font-medium">
                          {announcement.authorFirstName}{" "}
                          {announcement.authorLastName}
                        </span>
                      )}
                      <div className="announcement-card-meta">
                        {announcement.authorJobTitle && (
                          <span>{announcement.authorJobTitle} ·</span>
                        )}
                        <span>
                          {formatDate(announcement.publishedAt, locale)}
                        </span>
                        {announcement.pinned && <strong>{t("Pinned")}</strong>}
                      </div>
                    </div>
                    {editable && announcementData && (
                      <div className="-mt-2 self-start">
                        <AnnouncementCardMenu
                          {...announcementData}
                          announcement={editable}
                        />
                      </div>
                    )}
                  </header>
                  <Link
                    className="grid gap-2 text-inherit no-underline"
                    href={`/announcements/${announcement.id}`}
                  >
                    {announcement.imageFileId && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className="home-announcement-image"
                        src={`/api/files/${announcement.imageFileId}?preview=1`}
                        style={announcementImageStyle(announcement)}
                        alt=""
                      />
                    )}
                    <h3>{announcement.title}</h3>
                    {announcement.body && (
                      <p>{plainAnnouncementText(announcement.body)}</p>
                    )}
                    <span className="text-link">
                      {t("Read announcement")} <ArrowUpRight size={15} />
                    </span>
                  </Link>
                </article>
              );
            })}
            {stats.announcements.length === 0 && (
              <EmptyState variant="centered" icon={Megaphone}>
                {t("No announcements right now.")}
              </EmptyState>
            )}
          </div>
        </div>

        <aside className="home-sidebar-v2">
          {myLeave && <HomeLeaveCard cards={myLeave} />}
          <AbsenceWidget people={stats.whoIsOut} />

          <Card
            title={t("Planned events")}
            icon={<CalendarRange />}
            actions={
              adminData && (
                <>
                  <HomeContentManager
                    {...adminData}
                    section="events"
                    action="create"
                    variant="icon"
                    label={t("Add event")}
                  />
                  {adminData.events.length > 0 && (
                    <HomeContentManager
                      {...adminData}
                      section="events"
                      action="edit"
                      variant="icon"
                      label={t("Edit events")}
                    />
                  )}
                </>
              )
            }
          >
            {stats.plannedEvents.length > 0 ? (
              <div className="home-content-list">
                {stats.plannedEvents.map((event) => (
                  <div key={event.id}>
                    <span>
                      <strong>{event.title}</strong>
                      <small>
                        {formatEventDate(event.startsAt, locale)}
                        {event.location ? ` · ${event.location}` : ""}
                      </small>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState>{t("No planned events")}</EmptyState>
            )}
          </Card>

          <AnniversariesWidget
            people={stats.anniversaries}
            visible={nearestAnniversaries(stats.anniversaries, date.today, 3)}
          />

          {(stats.companyLinks.length > 0 || Boolean(adminData)) && (
            <Card
              title={t("Useful resources")}
              icon={<Link2 />}
              actions={
                adminData && (
                  <>
                    <HomeContentManager
                      {...adminData}
                      section="links"
                      action="create"
                      variant="icon"
                      label={t("Add link")}
                    />
                    {adminData.companyLinks.length > 0 && (
                      <HomeContentManager
                        {...adminData}
                        section="links"
                        action="edit"
                        variant="icon"
                        label={t("Edit links")}
                      />
                    )}
                  </>
                )
              }
            >
              {stats.companyLinks.length > 0 ? (
                <div className="grid">
                  {stats.companyLinks.map((link) => (
                    <a
                      className="flex min-w-0 items-center justify-between gap-3 py-2 text-inherit no-underline"
                      href={link.url}
                      key={link.id}
                      rel="noreferrer"
                      target="_blank"
                    >
                      <strong className="min-w-0 wrap-anywhere">
                        {link.label}
                      </strong>
                      <ExternalLink className="shrink-0" size={15} />
                    </a>
                  ))}
                </div>
              ) : (
                <EmptyState>{t("No useful resources")}</EmptyState>
              )}
            </Card>
          )}
        </aside>
      </section>
    </>
  );
}

function formatHeadingDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Kyiv",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    dateStyle: "medium",
    timeZone: "Europe/Kyiv",
  }).format(new Date(value));
}

function formatEventDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Kyiv",
  }).format(new Date(value));
}
