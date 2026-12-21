import type { Metadata } from "next";
import PerencanaanView from "@/components/modules/Perencanaan";

export const metadata: Metadata = { title: "Perencanaan" };

export default function PerencanaanPage() {
  return <PerencanaanView />;
}
