"use client";

import { Box, ExternalLink, Package } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";

type EmployeeAsset = {
  id: number;
  name: string;
  assetTag: string;
  category: string;
  status: string;
  issuedOn: string | null;
  /** Set for assets the employee has handed back. */
  returnedOn: string | null;
  assignmentId: number | null;
};

/** YYYY-MM-DD… as DD.MM.YYYY, like the asset details window. */
function formatDate(value: string) {
  return value.slice(0, 10).split("-").reverse().join(".");
}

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
    <Card
      className="span-profile-grid"
      id="assets"
      title={t("Assets")}
      icon={<Package />}
      actions={
        showManageLink ? (
          <LinkButton
            variant="icon"
            href={ownProfile ? "/assets?scope=mine" : "/assets"}
            tooltip={t("Manage assets")}
          >
            <ExternalLink size={16} />
          </LinkButton>
        ) : undefined
      }
    >
      {assets.length === 0 ? (
        <EmptyState>
          {t("No equipment is assigned to this employee.")}
        </EmptyState>
      ) : (
        <ul
          className="m-0 grid list-none grid-cols-2 gap-3 p-0 max-[720px]:grid-cols-1"
          aria-label={t("Equipment assigned to this employee")}
        >
          {assets.map((asset) => (
            <li
              key={`${asset.assetTag}-${asset.id}-${asset.assignmentId}`}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-3 p-3"
            >
              <span
                className={`grid size-10 place-items-center rounded-lg ${
                  asset.returnedOn
                    ? "bg-neutral-bg text-muted"
                    : "bg-incora-yellow-light text-incora-yellow-dark"
                }`}
              >
                <Box size={19} aria-hidden="true" />
              </span>
              <div className="grid gap-1 text-(length:--text-xs) text-muted">
                <strong className="text-(length:--text-sm) text-black">
                  {asset.name}
                </strong>
                <span>
                  {asset.assetTag} · {t(asset.category)}
                </span>
                {asset.issuedOn && (
                  <span>
                    {t("Issued")} · {formatDate(asset.issuedOn)}
                  </span>
                )}
                {asset.returnedOn && (
                  <span>
                    {t("Returned")} · {formatDate(asset.returnedOn)}
                  </span>
                )}
              </div>
              {!asset.returnedOn && (
                <Chip status={asset.status}>{t(asset.status)}</Chip>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
