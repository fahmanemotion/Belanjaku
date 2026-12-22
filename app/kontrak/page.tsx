import type { Metadata } from "next";
import KontrakView from "@/components/modules/Kontrak";

export const metadata: Metadata = { title: "Kontrak" };

export default function KontrakPage() {
  return <KontrakView />;
}
