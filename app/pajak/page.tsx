import type { Metadata } from "next";
import PajakView from "@/components/modules/Pajak";

export const metadata: Metadata = { title: "Pajak" };

export default function PajakPage() {
  return <PajakView />;
}
