import type { Metadata } from "next";
import ValidasiView from "@/components/modules/Validasi";

export const metadata: Metadata = { title: "Validasi" };

export default function ValidasiPage() {
  return <ValidasiView />;
}
