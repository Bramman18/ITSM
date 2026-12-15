import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import {
  countryName,
  countryOptions,
  timeZoneOptions,
} from "@/modules/platform/organisation/reference";
import { getOrganisationProfile } from "@/modules/platform/organisation/service";
import { OrgTabs } from "./org-client";
import { Detail, DetailGrid, HistoryList, LOADING } from "@/components/record-view";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Organisation" };

const PROFILE_LABELS: Record<string, string> = {
  name: "Name",
  legalName: "Legal name",
  industry: "Industry",
  country: "Country",
  timezone: "Time zone",
};

export default function OrganisationPage() {
  return (
    <Suspense fallback={LOADING}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  const user = await requirePageAccess("/app/organisation");
  const profile = await getOrganisationProfile(user.tenant.id);
  if (!profile) notFound();
  const canManage = hasPermissions(user, "organisation:manage");

  return (
    <PageShell title="Organisation">
      <OrgTabs />
      {canManage ? (
        <ProfileForm
          profile={{
            name: profile.name,
            legalName: profile.legalName,
            industry: profile.industry,
            country: profile.country,
            timezone: profile.timezone,
          }}
          countries={countryOptions()}
          timeZones={timeZoneOptions(profile.timezone)}
        />
      ) : (
        <DetailGrid>
          <Detail label="Name">{profile.name}</Detail>
          <Detail label="Legal name">{profile.legalName}</Detail>
          <Detail label="Industry">{profile.industry}</Detail>
          <Detail label="Country">{profile.country ? countryName(profile.country) : null}</Detail>
          <Detail label="Time zone">{profile.timezone}</Detail>
        </DetailGrid>
      )}
      <HistoryList
        entries={profile.history}
        labels={PROFILE_LABELS}
        show={(field, value) => (field === "country" ? countryName(value) : value)}
      />
    </PageShell>
  );
}
