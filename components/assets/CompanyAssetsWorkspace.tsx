"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Filter, Package, Search, UserCog, Wrench, X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { useDismissibleLayer } from "@/components/ui/useDismissibleLayer";
import {
  DataTable,
  type DataTableColumn,
  type DataTableSortOption,
} from "@/components/ui/DataTable";
import { type EmployeeSelectOption } from "@/components/ui/SearchableSelect";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Avatar } from "@/components/ui/Avatar";
import { AssetDetailsDialog } from "@/components/assets/AssetDetailsDialog";
import {
  AccessGrantsDialog,
  type AccessGrantsData,
} from "@/components/AccessGrantsDialog";
import {
  AssetActiveFilters,
  AssetFilterMenu,
} from "@/components/assets/AssetFilterMenu";
import {
  countAssetFilters,
  emptyAssetFilters,
  matchesAssetFilters,
  type AssetFilterOptions,
  type AssetFilters,
} from "@/modules/assets/filter-options";
import type { AssetRegisterItem } from "@/modules/assets/register";

type Asset = AssetRegisterItem;
type Scope = "company" | "mine";
type Lifecycle = "active" | "archived";

// Categories of the inventory groups shown on this page.
const categories = ["laptop", "monitor", "written_off"];

function assigneeName(asset: Asset) {
  return asset.assignee
    ? `${asset.assignee.firstName} ${asset.assignee.lastName}`
    : "";
}

export function CompanyAssetsWorkspace({
  assets,
  currentEmployeeId,
  ownAssetsOnly = false,
  initialScope = "company",
  canAssign = false,
  assignablePeople = [],
  filterOptions,
  pageAccess,
  orgUnits = { divisions: [], departments: [] },
  initialAssetId = null,
}: {
  assets: Asset[];
  currentEmployeeId: number | null;
  /** Without company assets access only the viewer's own assets are shown. */
  ownAssetsOnly?: boolean;
  /** Tab selected on load, e.g. Mine when opened from the own profile. */
  initialScope?: Scope;
  canAssign?: boolean;
  assignablePeople?: EmployeeSelectOption[];
  filterOptions: AssetFilterOptions;
  /** HR and super administrators manage who else sees company assets. */
  pageAccess?: AccessGrantsData;
  /** Choices for editing an asset; only for people who can. */
  orgUnits?: { divisions: string[]; departments: string[] };
  /** Asset opened by its QR link. */
  initialAssetId?: number | null;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [scope, setScope] = useState<Scope>(
    ownAssetsOnly ? "mine" : initialScope,
  );
  const [lifecycle, setLifecycle] = useState<Lifecycle>("active");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<AssetFilters>(emptyAssetFilters);
  // Kept by id so the open dialog shows fresh data after an assignment.
  // A new copy is known by its code until the refreshed list brings its id.
  const [viewingKey, setViewingKey] = useState<number | string | null>(
    initialAssetId,
  );
  const viewing =
    assets.find((asset) =>
      typeof viewingKey === "string"
        ? asset.assetTag === viewingKey
        : asset.id === viewingKey,
    ) ?? null;
  const missingAsset =
    initialAssetId !== null && viewingKey === initialAssetId && !viewing;

  // Once the window moves on from the asset of a QR link, reloading the page
  // must not bring that asset back.
  function showAsset(key: string | null) {
    setViewingKey(key);
    const url = new URL(window.location.href);
    if (!url.searchParams.has("asset")) return;
    url.searchParams.delete("asset");
    window.history.replaceState(window.history.state, "", url);
  }
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  // Kept here so reopening the dialog shows the latest grants at once.
  const [accessGrants, setAccessGrants] = useState(pageAccess?.grants ?? []);
  const toolbarRef = useRef<HTMLDivElement>(null);
  useDismissibleLayer(filtersOpen, toolbarRef, () => setFiltersOpen(false));

  const scoped = useMemo(
    () =>
      scope === "mine"
        ? assets.filter(
            (asset) =>
              currentEmployeeId !== null &&
              asset.assignee?.id === currentEmployeeId,
          )
        : assets,
    [assets, scope, currentEmployeeId],
  );
  const archivedCount = scoped.filter(
    (asset) => asset.status === "retired",
  ).length;
  const activeCount = scoped.length - archivedCount;
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return scoped.filter((asset) => {
      if ((asset.status === "retired") !== (lifecycle === "archived"))
        return false;
      if (!matchesAssetFilters(asset, filters)) return false;
      if (!needle) return true;
      return [
        asset.name,
        asset.assetTag,
        asset.serialNumber,
        asset.assignee?.firstName,
        asset.assignee?.lastName,
      ].some((value) => value?.toLowerCase().includes(needle));
    });
  }, [scoped, lifecycle, filters, query]);
  const activeFilters = countAssetFilters(filters);

  const columns = useMemo<DataTableColumn<Asset>[]>(
    () => [
      {
        key: "name",
        header: "Name",
        minWidth: 280,
        sortValue: (asset) => asset.name,
        exportHeader: ["Name", "Asset tag"],
        exportValue: (asset) => [asset.name, asset.assetTag],
        cell: (asset) => (
          <span className="asset-name-cell">
            <span>
              <strong>{asset.name}</strong>
              <small>{asset.assetTag}</small>
            </span>
          </span>
        ),
      },
      {
        key: "serialNumber",
        header: "Serial number",
        sortValue: (asset) => asset.serialNumber,
        // The cell shows "—" when empty; the export leaves it blank.
        exportValue: (asset) => asset.serialNumber,
        cell: (asset) => asset.serialNumber || "—",
      },
      {
        key: "category",
        header: "Category",
        sortValue: (asset) => t(asset.category),
        cell: (asset) => t(asset.category),
      },
      {
        key: "assignee",
        header: "Assigned to",
        minWidth: 200,
        // Nobody assigned sorts last.
        sortValue: assigneeName,
        exportValue: (asset) =>
          asset.assignee
            ? assigneeName(asset)
            : asset.status === "repair"
              ? t("In repair")
              : "",
        cell: (asset) =>
          asset.assignee ? (
            <span className="asset-assignee">
              <Avatar
                size="sm"
                firstName={asset.assignee.firstName}
                lastName={asset.assignee.lastName}
              />
              <span>
                <strong>
                  {asset.assignee.firstName} {asset.assignee.lastName}
                </strong>
                {asset.assignee.jobTitle && (
                  <small>{asset.assignee.jobTitle}</small>
                )}
              </span>
            </span>
          ) : !asset.assignmentTracked ? (
            "—"
          ) : asset.status === "repair" ? (
            <span className="asset-unassigned asset-in-repair">
              {t("In repair")}
            </span>
          ) : (
            <span className="asset-unassigned">{t("To be assigned")}</span>
          ),
      },
    ],
    [t],
  );
  const sortOptions = useMemo<DataTableSortOption<Asset>[]>(
    () => [
      { key: "code", label: "Code", sortValue: (asset) => asset.assetTag },
      { key: "name", label: "Name" },
      { key: "serialNumber", label: "Serial number" },
      { key: "category", label: "Category" },
      { key: "assignee", label: "Assigned to" },
    ],
    [],
  );

  function resetPage<T>(setter: (value: T) => void) {
    return (value: T) => {
      setter(value);
      setPage(1);
    };
  }

  return (
    <>
      <section className="asset-page-heading">
        {/* Same title style as PageHeader. */}
        <h1 className="flex items-center gap-2 text-xl! font-medium!">
          <Package size={20} strokeWidth={2.5} aria-hidden="true" />
          {t("Assets")}
        </h1>
        {!ownAssetsOnly && (
          <SegmentedControl
            className="asset-scope-switch"
            ariaLabel={t("Asset scope")}
            value={scope}
            onChange={resetPage(setScope)}
            options={(
              [
                ["company", "Company"],
                ["mine", "Mine"],
              ] as const
            ).map(([value, label]) => ({ value, label: t(label) }))}
          />
        )}
        {pageAccess && (
          <Button
            type="button"
            variant="ghost"
            className="asset-access-button"
            onClick={() => setAccessOpen(true)}
          >
            <UserCog size={16} /> {t("Access")}
          </Button>
        )}
      </section>

      {missingAsset && (
        <p role="status" className="text-muted">
          {t("This asset does not exist or you have no access to it.")}
        </p>
      )}

      <section className="panel directory-panel asset-panel">
        <DataTable
          rows={visible}
          sizeRows={assets}
          rowKey={(asset) => asset.id}
          columns={columns}
          onRowClick={(asset) => setViewingKey(asset.id)}
          ariaLabel={t("Assets")}
          defaultSort={{ key: "code", direction: "asc" }}
          sortMenu={sortOptions}
          page={page}
          onPageChange={setPage}
          exportFileName="assets"
          empty={{ icon: Wrench, text: t("No assets in this view.") }}
          toolbar={({ viewSettings, exportMenu }) => (
            <div className="asset-toolbar" ref={toolbarRef}>
              <SegmentedControl
                className="directory-quick-status"
                ariaLabel={t("Asset filters")}
                value={lifecycle}
                onChange={resetPage(setLifecycle)}
                options={[
                  {
                    value: "active",
                    label: t("Active assets"),
                    count: activeCount,
                  },
                  {
                    value: "archived",
                    label: t("Archived assets"),
                    count: archivedCount,
                  },
                ]}
              />

              <div className="dropdown-anchor">
                {activeFilters > 0 ? (
                  <div className="asset-filter-trigger">
                    <button
                      type="button"
                      aria-expanded={filtersOpen}
                      onClick={() => setFiltersOpen((open) => !open)}
                    >
                      <Filter size={16} /> {t("Filters")}
                    </button>
                    <button
                      type="button"
                      className="asset-filter-trigger-clear"
                      aria-label={t("Reset filters")}
                      onClick={() => resetPage(setFilters)(emptyAssetFilters)}
                    >
                      <span className="filter-count">{activeFilters}</span>
                      <X size={15} />
                    </button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    className="asset-filter-button"
                    aria-expanded={filtersOpen}
                    onClick={() => setFiltersOpen((open) => !open)}
                  >
                    <Filter size={16} /> {t("Add filter")}
                  </Button>
                )}
                {filtersOpen && (
                  <AssetFilterMenu
                    filters={filters}
                    categories={categories}
                    options={filterOptions}
                    onChange={resetPage(setFilters)}
                  />
                )}
              </div>

              <label className="field-search asset-search">
                <Search size={17} />
                <input
                  value={query}
                  onChange={(event) => resetPage(setQuery)(event.target.value)}
                  placeholder={t("Search")}
                  aria-label={t("Search assets")}
                />
              </label>

              {/* Opening View settings or Export closes the filter menu. */}
              <div
                className="asset-toolbar-actions"
                onPointerDownCapture={() => setFiltersOpen(false)}
              >
                {viewSettings}
                {exportMenu}
              </div>
              <AssetActiveFilters
                filters={filters}
                categories={categories}
                options={filterOptions}
                onChange={resetPage(setFilters)}
                onEdit={() => setFiltersOpen(true)}
              />
            </div>
          )}
        />
      </section>
      {viewing && (
        <AssetDetailsDialog
          key={viewing.id}
          asset={viewing}
          manage={
            canAssign
              ? {
                  people: assignablePeople,
                  orgUnits,
                  onChanged: () => router.refresh(),
                  onCopied: showAsset,
                }
              : undefined
          }
          onClose={() => showAsset(null)}
        />
      )}
      {accessOpen && pageAccess && (
        <AccessGrantsDialog
          endpoint="/api/assets/access"
          title={t("Access to assets")}
          description={t(
            "HR and super administrators always have access. Grant it to anyone else here.",
          )}
          grants={accessGrants}
          people={pageAccess.people}
          onChange={setAccessGrants}
          onClose={() => setAccessOpen(false)}
        />
      )}
    </>
  );
}
