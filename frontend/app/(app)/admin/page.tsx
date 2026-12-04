import type { Metadata } from "next";
import { CentralAdmin } from "@/components/admin/CentralAdmin";

export const metadata: Metadata = { title: "Central administrativa | TRAÇO" };

export default function Admin() {
  return <CentralAdmin />;
}
