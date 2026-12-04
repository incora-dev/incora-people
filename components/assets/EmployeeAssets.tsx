"use client";

import { Box, ExternalLink } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { ProfileCardHeading } from "@/components/ProfileCardHeading";
import { LinkButton } from "@/components/ui/LinkButton/LinkButton";
import { Chip } from "@/components/ui/Chip/Chip";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";

type EmployeeAsset = {
  id: number;
  name: string;
  assetTag: string;
  category: string;
  status: string;
  serialNumber: string;
  note: string;
  updatedAt: string;
  latestEvent: { eventType: string; createdAt: string } | null;
};

export function EmployeeAssets({
  assets,
  showManageLink,
  ownProfile,
}: {
  assets: EmployeeAsset[];
  /** Links to /assets: own assets, or company assets with access. */
  showManageLink: boolean;
  /** On the viewer's own profile the link opens the Mine tab. */
  ownProfile: boolean;
}) {
  const { t } = useI18n();
  return (
    <article className="panel span-profile-grid employee-assets" id="assets">
      <ProfileCardHeading
        title={t("Assets")}
        emoji="📦"
        actions={
          showManageLink ? (
            <LinkButton
              variant="ghost"
              href={ownProfile ? "/assets?scope=mine" : "/assets"}
            >
              {t("Manage assets")} <ExternalLink size={14} />
            </LinkButton>
          ) : undefined
        }
      />
      <p className="employee-assets-description">
        {t("Equipment assigned to this employee")}
      </p>
      <div className="employee-asset-grid">
        {assets.map((asset) => (
          <section key={asset.id}>
            <span className={`asset-icon ${asset.status}`}>
              <Box size={19} />
            </span>
            <div>
              <strong>{asset.name}</strong>
              <span>
                {asset.assetTag} · {t(asset.category)}
              </span>
              {asset.serialNumber && (
                <small>
                  {t("Serial number")} · {asset.serialNumber}
                </small>
              )}
              {asset.note && <small>{asset.note}</small>}
            </div>
            <Chip status={asset.status}>{t(asset.status)}</Chip>
          </section>
        ))}
        {assets.length === 0 && (
          <EmptyState>
            {t("No equipment is assigned to this employee.")}
          </EmptyState>
        )}
      </div>
    </article>
  );
}
