import type { Metadata } from "next";
import PengadaanView from "@/components/modules/Pengadaan";

export const metadata: Metadata = { title: "Kwitansi" };

export default function PengadaanPage() {
  return <PengadaanView />;
}
