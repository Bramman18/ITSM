import { Badge, type Tone } from "@/components/badge";
import { STATUS_LABELS, type AssetStatus } from "@/modules/assets/rules";

const TONES: Record<AssetStatus, Tone> = {
  IN_STOCK: "grey",
  IN_USE: "green",
  IN_REPAIR: "amber",
  LOST: "red",
  RETIRED: "grey",
};

export const AssetStatusBadge = ({ status }: { status: AssetStatus }) => (
  <Badge tone={TONES[status]}>{STATUS_LABELS[status]}</Badge>
);

/** Equipment still with somebody who does not work here any more. */
export const LeftBadge = () => <Badge tone="red">Has left</Badge>;
