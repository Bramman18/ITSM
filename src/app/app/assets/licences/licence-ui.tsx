import { Badge } from "@/components/badge";

/** What needs attention about a licence; nothing when all is well. */
export function LicenceBadges({
  ended,
  endsSoon,
  tooMany,
  leavers,
}: {
  ended: boolean;
  endsSoon: boolean;
  tooMany: number;
  leavers: boolean;
}) {
  return (
    <span className="flex flex-wrap gap-1">
      {ended ? <Badge tone="grey">Ended</Badge> : null}
      {endsSoon ? <Badge tone="amber">Ends soon</Badge> : null}
      {tooMany > 0 ? <Badge tone="red">{`${tooMany} too many`}</Badge> : null}
      {leavers ? <Badge tone="red">With people who left</Badge> : null}
    </span>
  );
}
