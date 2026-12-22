import type { ReactNode } from "react";
import { SetupGate } from "@/components/setup/setup-gate";

export default function Layout({ children }: { children: ReactNode }) {
  return <SetupGate>{children}</SetupGate>;
}
