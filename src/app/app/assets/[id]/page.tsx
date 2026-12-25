import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, formatDay } from "@/components/page-shell";
import { Detail, DetailGrid, HistoryList, LOADING } from "@/components/record-view";
import { Alert } from "@/components/ui";
import { getAsset } from "@/modules/assets/queries";
import { CATEGORY_LABELS, STATUS_LABELS, canHandOver } from "@/modules/assets/rules";
import { employeeNames, employeeOptions } from "@/modules/employees/service";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { toDay } from "@/modules/platform/dates";
import { listDepartments, listLocations } from "@/modules/platform/organisation/service";
import { parentOptions } from "../../organisation/departments/tree";
import { AssetForm, HandOverForm, StatusForm } from "../asset-forms";
import { AssetStatusBadge, LeftBadge } from "../asset-ui";

export const metadata: Metadata = { title: "Equipment" };

const DONE: Record<string, string> = {
  created: "Asset added.",
  saved: "Asset saved.",
  handed_over: "Hand-over recorded.",
  status: "Status changed.",
};

const LABELS: Record<string, string> = {
  tag: "Asset tag",
  category: "Category",
  manufacturer: "Manufacturer",
  model: "Model",
  serialNumber: "Serial number",
  departmentId: "Department",
  locationId: "Location",
  notes: "Notes",
  supplier: "Supplier",
  orderNumber: "Order number",
  purchaseDate: "Purchase date",
  purchaseCost: "Cost",
  currency: "Currency",
  warrantyEnd: "Warranty ends",
  status: "Status",
  holderId: "Employee",
};

export default function AssetPage(props: PageProps<"/app/assets/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Asset {...props} />
    </Suspense>
  );
}

async function Asset({ params, searchParams }: PageProps<"/app/assets/[id]">) {
  const user = await requirePageAccess("/app/assets/[id]");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const tenantId = user.tenant.id;
  const [asset, departments, locations, { done }] = await Promise.all([
    getAsset(tenantId, id),
    listDepartments(tenantId),
    listLocations(tenantId),
    searchParams,
  ]);
  if (!asset) notFound();

  const canManage = hasPermissions(user, "asset:manage");
  const showPeople = hasFeature(user, "assets.assignments");
  const showPurchase = hasFeature(user, "assets.purchases");
  const linkPeople = hasPermissions(user, "employee:read");
  const { values: v, holder } = asset;
  const now = toDay(new Date());
  const warranty = v.warrantyEnd && `${v.warrantyEnd}${v.warrantyEnd < now ? " (ended)" : ""}`;

  const person = (e: { id: string; name: string }) =>
    linkPeople ? (
      <Link href={`/app/employees/${e.id}`} className="text-link hover:underline">
        {e.name}
      </Link>
    ) : (
      e.name
    );

  // Names for ids in the history: employees, departments and locations.
  const holderIds = asset.history.flatMap((h) =>
    [h.metadata.before, h.metadata.after].map(
      (side) => (side as Record<string, unknown> | undefined)?.holderId,
    ),
  );
  const people = await employeeNames(
    tenantId,
    holderIds.filter((x): x is string => typeof x === "string"),
  );
  const places = new Map([...departments, ...locations].map((r) => [r.id, r.name]));
  const show = (field: string, value: string) => {
    if (field === "holderId") return people.get(value) ?? "a removed employee";
    if (field === "departmentId" || field === "locationId") return places.get(value) ?? "removed";
    if (field === "status") return STATUS_LABELS[value as keyof typeof STATUS_LABELS] ?? value;
    if (field === "category")
      return CATEGORY_LABELS[value as keyof typeof CATEGORY_LABELS] ?? value;
    return value;
  };

  return (
    <PageShell
      title={`${v.tag}: ${asset.title}`}
      back={{ href: "/app/assets", label: "Equipment" }}
      actions={<AssetStatusBadge status={asset.status} />}
    >
      {typeof done === "string" && DONE[done] ? <Alert tone="info">{DONE[done]}</Alert> : null}

      <section className="bg-surface flex flex-col gap-5 rounded-lg border border-zinc-200 p-5 text-sm dark:border-zinc-800">
        <h2 className="font-semibold">{showPeople ? "Who has it" : "Status"}</h2>
        {showPeople ? (
          <p className="flex flex-wrap items-center gap-2">
            {holder ? (
              <>
                <span>
                  {person(holder.employee)}, since {formatDay(holder.from)}
                  {holder.note ? `: “${holder.note}”` : ""}
                </span>
                {holder.employee.left ? <LeftBadge /> : null}
              </>
            ) : asset.status === "IN_USE" ? (
              "Shared: not handed to one employee."
            ) : (
              "Nobody."
            )}
          </p>
        ) : null}
        {canManage ? (
          <div className="grid gap-8 sm:grid-cols-2">
            {showPeople && canHandOver(asset.status) ? (
              <HandOverForm
                // Remount after each change so the form starts empty.
                key={`hand-over-${asset.state}`}
                assetId={asset.id}
                seen={asset.state}
                employees={(await employeeOptions(tenantId)).filter(
                  (e) => e.value !== holder?.employee.id,
                )}
                today={now}
                hasHolder={holder !== null}
              />
            ) : null}
            <StatusForm
              key={`status-${asset.state}`}
              assetId={asset.id}
              seen={asset.state}
              status={asset.status}
              holder={holder?.employee.name ?? null}
            />
          </div>
        ) : null}
      </section>

      {canManage ? (
        <AssetForm
          key={JSON.stringify(v)}
          id={asset.id}
          asset={v}
          departments={parentOptions(departments)}
          locations={locations.map((l) => ({ value: l.id, label: l.name }))}
          showPurchase={showPurchase}
        />
      ) : (
        <DetailGrid>
          <Detail label="Category">{CATEGORY_LABELS[v.category]}</Detail>
          <Detail label="Manufacturer">{v.manufacturer}</Detail>
          <Detail label="Model">{v.model}</Detail>
          <Detail label="Serial number">{v.serialNumber}</Detail>
          <Detail label="Department">{asset.department}</Detail>
          <Detail label="Location">{asset.location}</Detail>
          <Detail label="Notes">{v.notes}</Detail>
          {showPurchase ? (
            <>
              <Detail label="Supplier">{v.supplier}</Detail>
              <Detail label="Order number">{v.orderNumber}</Detail>
              <Detail label="Purchase date">{v.purchaseDate}</Detail>
              <Detail label="Cost">
                {v.purchaseCost ? `${v.purchaseCost} ${v.currency}` : null}
              </Detail>
              <Detail label="Warranty ends">{warranty}</Detail>
            </>
          ) : null}
        </DetailGrid>
      )}

      {asset.periods.some((p) => p.until) ? (
        <section className="flex flex-col gap-3 text-sm">
          <h2 className="font-semibold">Who had it before</h2>
          <ul className="flex flex-col gap-2">
            {asset.periods.map((p) =>
              p.until ? (
                <li key={p.id}>
                  {person(p.employee)}, {formatDay(p.from)} to {formatDay(p.until)}
                  {p.endNote ? (
                    <span className="text-zinc-600 dark:text-zinc-400">: “{p.endNote}”</span>
                  ) : null}
                </li>
              ) : null,
            )}
          </ul>
        </section>
      ) : null}

      <HistoryList entries={asset.history} labels={LABELS} show={show} />
    </PageShell>
  );
}
