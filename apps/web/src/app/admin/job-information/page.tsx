import { Suspense } from "react";
import { ManageVacancies } from "@/features/job-information/admin";

export default function Page() {
  return <Suspense fallback={<p role="status">Loading job listings…</p>}><ManageVacancies /></Suspense>;
}
