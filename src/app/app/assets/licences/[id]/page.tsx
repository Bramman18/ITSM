import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, formatDay } from "@/components/page-shell";
import { Detail, DetailGrid, HistoryList, LOADING } from "@/components/record-view";
import { Alert } from "@/components/ui";
import { employeeOptions } from "@/modules/employees/service";
import { applicationChoices, getLicence } from "@/modules/licences/queries";
import { TYPE_LABELS, seatsText, tooMany } from "@/modules/licences/rules";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { LeftBadge } from "../../asset-ui";
import { GiveForm, GiveToAllForm, LicenceForm, TakeForm } from "../licence-forms";

export const metadata: Metadata = { title: "Software licence" };

const DONE: Record<string, string> = {
  created: "Licence added.",
  saved: "Licence saved.",
  given: "Licence given.",
  taken: "Licence taken back.",
};

const LABELS: Record<string, string> = {
  applicationId: "Application",
  name: "Licence name",
  type: "Type",
  seats: "Seats",
  startDate: "Starts on",
  endDate: "Ends or renews on",
  notes: "Notes",
  supplier: "Supplier",
  orderNumber: "Order number",
  cost: "Cost",
  currency: "Currency",
  people: "People",
};

const SHOWN_NAMES = 20;

export default function LicencePage(props: PageProps<"/app/assets/licences/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Licence {...props} />
    </Suspense>
  );
}

async function Licence({ params, searchParams }: PageProps<"/app/assets/licences/[id]">) {
  const user = await requirePageAccess("/app/assets/licences/[id]");
  if (!hasFeature(user, "assets.licences")) notFound();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const tenantId = user.tenant.id;
  const [licence, { done }] = await Promise.all([getLicence(tenantId, id), searchParams]);
  if (!licence) notFound();

  const canManage = hasPermissions(user, "asset:manage");
  const showCosts = hasFeature(user, "assets.purchases");
  const linkPeople = hasPermissions(user, "employee:read");
  const { values: v, people, missing } = licence;
  const applications = await applicationChoices(tenantId, v.applicationId);
  const over = tooMany(v.seats, people?.length ?? 0);
  const holders = new Set(people?.map((p) => p.employee.id));
  const person = (e: { id: string; name: string }) =>
    linkPeople ? (
      <Link href={`/app/employees/${e.id}`} className="text-link hover:underline">
        {e.name}
      </Link>
    ) : (
      e.name
    );
  const show = (field: string, value: string) => {
    if (field === "type") return TYPE_LABELS[value as keyof typeof TYPE_LABELS] ?? value;
    if (field === "applicationId")
      return applications.find((a) => a.value === value)?.label ?? "another application";
    return value;
  };

  return (
    <PageShell
      title={`${licence.application}: ${v.name}`}
      back={{ href: "/app/assets/licences", label: "Software licences" }}
    >
      {typeof done === "string" && DONE[done] ? <Alert tone="info">{DONE[done]}</Alert> : null}
      {licence.ended ? <Alert>This licence ended on {v.endDate}.</Alert> : null}

      {people ? (
        <section className="bg-surface flex flex-col gap-5 rounded-lg border border-zinc-200 p-5 text-sm dark:border-zinc-800">
          <div className="flex flex-col gap-1">
            <h2 className="font-semibold">Who uses it</h2>
            <p>{seatsText(v.seats, people.length)}.</p>
          </div>
          {over > 0 ? (
            <Alert>
              {over === 1 ? "1 person uses it" : `${over} people use it`} beyond what was bought.
              Take it back from somebody, or buy more seats.
            </Alert>
          ) : null}
          {people.length > 0 ? (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {people.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-4 py-2">
                  <span className="flex flex-wrap items-center gap-2">
                    {person(p.employee)}
                    <span className="text-zinc-500">since {formatDay(p.since)}</span>
                    {p.employee.left ? <LeftBadge /> : null}
                  </span>
                  {canManage ? (
                    <TakeForm licenceId={licence.id} assignmentId={p.id} name={p.employee.name} />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {missing.length > 0 && !licence.ended ? (
            <div className="flex flex-col gap-3 rounded-md bg-amber-50 p-4 dark:bg-amber-950">
              <p>
                {missing.length === 1 ? "1 person has" : `${missing.length} people have`} access to{" "}
                {licence.application} but no licence:{" "}
                {missing
                  .slice(0, SHOWN_NAMES)
                  .map((m) => m.name)
                  .join(", ")}
                {missing.length > SHOWN_NAMES ? ` and ${missing.length - SHOWN_NAMES} more` : ""}.
              </p>
              {canManage ? <GiveToAllForm licenceId={licence.id} count={missing.length} /> : null}
            </div>
          ) : null}
          {canManage && !licence.ended ? (
            <GiveForm
              // Remount after each change so the form starts empty.
              key={people.map((p) => p.id).join()}
              licenceId={licence.id}
              employees={(await employeeOptions(tenantId)).filter((e) => !holders.has(e.value))}
              full={v.seats !== null && people.length >= v.seats}
            />
          ) : null}
        </section>
      ) : null}

      {canManage ? (
        <LicenceForm
          key={JSON.stringify(v)}
          id={licence.id}
          licence={v}
          applications={applications}
          showCosts={showCosts}
        />
      ) : (
        <DetailGrid>
          <Detail label="Type">{TYPE_LABELS[v.type]}</Detail>
          <Detail label="Seats">{v.seats ?? "No limit"}</Detail>
          <Detail label="Starts on">{v.startDate}</Detail>
          <Detail label="Ends or renews on">{v.endDate}</Detail>
          <Detail label="Notes">{v.notes}</Detail>
          {showCosts ? (
            <>
              <Detail label="Supplier">{v.supplier}</Detail>
              <Detail label="Order number">{v.orderNumber}</Detail>
              <Detail label="Cost">{v.cost ? `${v.cost} ${v.currency}` : null}</Detail>
            </>
          ) : null}
        </DetailGrid>
      )}

      <HistoryList entries={licence.history} labels={LABELS} show={show} />
    </PageShell>
  );
}
