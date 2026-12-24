import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { Detail, DetailGrid, HistoryList, LOADING } from "@/components/record-view";
import { applicationHistory, getApplication } from "@/modules/applications/service";
import { employeeNames, employeeOptions } from "@/modules/employees/service";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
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
};

/** Stored codes shown as words in the history. */
const CODES: Record<string, Record<string, string>> = {
  category: CATEGORY_LABELS,
  criticality: CRITICALITY_LABELS,
  status: STATUS_LABELS,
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
      actions={<ApplicationStatusBadge status={application.status} />}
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
              {" "}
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
