import Image from "next/image";
import Link from "next/link";
import { getServerI18n } from "@/lib/i18n-server";

export const metadata = { title: "Invitation" };

/** Shown instead of Google sign-in when an invitation link cannot be used. */
export default async function InvitationExpiredPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { t } = await getServerI18n();
  const expired = (await searchParams).reason === "expired";
  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-logo-frame">
          <Image
            src="/incora-logo.png"
            alt="INCORA"
            width={170}
            height={48}
            priority
            unoptimized
          />
        </div>
        <p className="eyebrow">INCORA People</p>
        <h1>
          {t(
            expired
              ? "Invitation link expired"
              : "Invitation link is not valid",
          )}
        </h1>
        <p>
          {t(
            expired
              ? "This invitation link has expired. Ask HR to send you a new invitation."
              : "This invitation link can no longer be used. Use the newest invitation email or ask HR to send a new one.",
          )}
        </p>
        <Link className="button secondary-button" href="/login">
          {t("Go to sign-in")}
        </Link>
      </section>
    </main>
  );
}
