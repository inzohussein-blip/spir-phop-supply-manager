import type { ReactNode } from "react";
import { StaffGate, PermGuard } from "@/components/station/StaffGate";

/** Pages moved here from the sales station: they keep its staff sign-in and permissions. */
export default function MovedFromStationLayout({ children }: { children: ReactNode }) {
  return <StaffGate><PermGuard>{children}</PermGuard></StaffGate>;
}
