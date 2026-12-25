import { Badge } from "@/components/badge";
import type { ChecklistStatus } from "@/modules/checklists/rules";

/** The state of a checklist, with how far it is. */
export function ChecklistBadge({
  status,
  ready,
  tasks,
}: {
  status: ChecklistStatus;
  ready: number;
  tasks: number;
}) {
  if (status === "DONE") return <Badge tone="green">Done</Badge>;
  if (status === "CANCELLED") return <Badge tone="grey">Cancelled</Badge>;
  return <Badge tone="amber">{`${ready} of ${tasks} done`}</Badge>;
}
