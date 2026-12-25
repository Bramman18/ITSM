import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, primaryLinkClass } from "@/components/page-shell";
import { Detail, DetailGrid, HistoryList, LOADING } from "@/components/record-view";
import { applicationHistory, getApplication } from "@/modules/applications/service";
import { employeeNames, employeeOptions } from "@/modules/employees/service";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { Alert } from "@/components/ui";
import { getAccessPolicy, myOpenRequest } from "@/modules/access-requests/queries";
import { listLicences } from "@/modules/licences/queries";
import { seatsText } from "@/modules/licences/rules";
import { LicenceBadges } from "../../assets/licences/licence-ui";
import { PolicyForm } from "./policy-form";
import { ApplicationForm } from "../application-form";
import {
  ApplicationStatusBadge,
  CATEGORY_LABELS,
  CRITICALITY_LABELS,
  CriticalityBadge,
  STATUS_LABELS,
} from "../application-ui";

export const metadata: Metadata = { title: "Application" };

const LABELS: Record<string, string> = {
  name: "Name",
  description: "Description",
  category: "Category",
  vendor: "Vendor",
  url: "Web address",
  criticality: "Criticality",
  status: "Status",
  ownerId: "Owner",
  backupOwnerId: "Backup owner",
  requestable: "Can be requested",
  managerApproval: "Manager approves",
  ownerApproval: "Owner approves",
};

const YES_NO = { true: "Yes", false: "No" };

/** Stored codes shown as words in the history. */
const CODES: Record<string, Record<string, string>> = {
  category: CATEGORY_LABELS,
  criticality: CRITICALITY_LABELS,
  status: STATUS_LABELS,
  requestable: YES_NO,
  managerApproval: YES_NO,
  ownerApproval: YES_NO,
};

export default function ApplicationPage(props: PageProps<"/app/applications/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Application {...props} />
    </Suspense>
  );
}

async function Application({ params, searchParams }: PageProps<"/app/applications/[id]">) {
  const user = await requirePageAccess("/app/applications/[id]");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [application, query] = await Promise.all([
    getApplication(user.tenant.id, id),
    searchParams,
  ]);
  if (!application) notFound();

  const canManage = hasPermissions(user, "application:manage");
  // Every signed-in employee can open this page; the history is for those who run it.
  const showHistory = canManage || hasPermissions(user, "audit:read");
  const showOwners = hasFeature(user, "applications.owners");
  const canRequest = hasPermissions(user, "access_request:create");
  const policy = hasFeature(user, "access_requests")
    ? await getAccessPolicy(user.tenant.id, id)
    : null;
  const mine = canRequest ? await myOpenRequest(user.tenant.id, user.userId, id) : null;
  const licences =
    hasFeature(user, "assets.licences") && hasPermissions(user, "asset:read")
      ? await listLicences(user.tenant.id, { applicationId: id })
      : null;
  const linkPeople = hasPermissions(user, "employee:read");
  const { owner, backupOwner, id: applicationId, ...values } = application;
  const notice = query.created
    ? "Application added."
    : query.saved
      ? "Application saved."
      : undefined;

  const personLink = (p: { id: string; name: string } | null) =>
    p && linkPeople ? (
      <Link href={`/app/employees/${p.id}`} className="text-blue-600 hover:underline">
        {p.name}
      </Link>
    ) : (
      p?.name
    );

  return (
    <PageShell
      title={application.name}
      back={{ href: "/app/applications", label: "Applications" }}
      actions={
        <div className="flex items-center gap-4">
          <ApplicationStatusBadge status={application.status} />
          {mine ? (
            <Link
              href={`/app/requests/${mine.id}`}
              className="text-sm text-blue-600 hover:underline"
            >
              {mine.provisioning === "PROVIDED" ? "You have access" : "You have requested this"}
            </Link>
          ) : canRequest && policy?.requestable && application.status === "ACTIVE" ? (
            <Link
              href={`/app/requests/new?application=${applicationId}`}
              className={primaryLinkClass}
            >
              Request access
            </Link>
          ) : null}
        </div>
      }
    >
      {canManage ? (
        <ApplicationForm
          // Remount after each save so the form starts from the saved values.
          key={JSON.stringify(values)}
          id={applicationId}
          notice={notice}
          application={values}
          employees={
            showOwners
              ? await employeeOptions(user.tenant.id, [
                  application.ownerId,
                  application.backupOwnerId,
                ])
              : null
          }
        />
      ) : (
        <DetailGrid>
          <Detail label="Description">{application.description}</Detail>
          <Detail label="Category">{CATEGORY_LABELS[application.category]}</Detail>
          {showOwners ? (
            <>
              <Detail label="Owner">{personLink(owner)}</Detail>
              <Detail label="Backup owner">{personLink(backupOwner)}</Detail>
            </>
          ) : null}
          <Detail label="Vendor">{application.vendor}</Detail>
          <Detail label="Web address">
            {application.url ? (
              <a
                href={application.url}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-blue-600 hover:underline"
              >
                {application.url}
              </a>
            ) : null}
          </Detail>
          <Detail label="Criticality">
            <CriticalityBadge level={application.criticality} />
          </Detail>
        </DetailGrid>
      )}

      {policy && canManage ? (
        <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Access policy</h2>
          {query.policy === "saved" ? <Alert tone="info">Access policy saved.</Alert> : null}
          <PolicyForm
            key={JSON.stringify(policy)}
            id={applicationId}
            policy={policy}
            showManager={hasFeature(user, "access_requests.manager_approval")}
            showOwner={hasFeature(user, "access_requests.owner_approval")}
          />
        </section>
      ) : null}

      {licences ? (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Software licences</h2>
          {licences.length === 0 ? (
            <p className="text-zinc-500">None.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {licences.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/app/assets/licences/${l.id}`}
                    className="text-blue-600 hover:underline"
                  >
                    {l.name}
                  </Link>
                  <span className="text-zinc-500">{seatsText(l.seats, l.used)}</span>
                  <LicenceBadges {...l} />
                </li>
              ))}
            </ul>
          )}
          {hasPermissions(user, "asset:manage") ? (
            <p>
              <Link
                href={`/app/assets/licences/new?application=${applicationId}`}
                className="text-blue-600 hover:underline"
              >
                Add licence
              </Link>
            </p>
          ) : null}
        </section>
      ) : null}

      {showHistory ? <History tenantId={user.tenant.id} id={applicationId} /> : null}
    </PageShell>
  );
}

async function History({ tenantId, id }: { tenantId: string; id: string }) {
  const entries = await applicationHistory(tenantId, id);
  const ids = entries.flatMap((h) =>
    [h.metadata.before, h.metadata.after].flatMap((side) => {
      const s = (side ?? {}) as Record<string, unknown>;
      return [s.ownerId, s.backupOwnerId].filter((v): v is string => typeof v === "string");
    }),
  );
  const people = await employeeNames(tenantId, [...new Set(ids)]);
  return (
    <HistoryList
      entries={entries}
      labels={LABELS}
      show={(field, value) =>
        field === "ownerId" || field === "backupOwnerId"
          ? (people.get(value) ?? "a removed employee")
          : (CODES[field]?.[value] ?? value)
      }
    />
  );
}
