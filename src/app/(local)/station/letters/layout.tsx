import type { ReactNode } from "react";
import { ActivationGate } from "@/components/local/ActivationGate";
import { LettersGuard } from "@/components/letters/LettersGuard";

export const metadata = { title: "كتب التخويل — محطة البيع" };

/** «كتب التخويل» inside the sales station: still opened by the code's «كتب التخويل» module, and
 *  switched off from the station's features like any other part of it. */
export default function StationLettersLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ActivationGate module="letters" />
      <LettersGuard>{children}</LettersGuard>
    </>
  );
}
