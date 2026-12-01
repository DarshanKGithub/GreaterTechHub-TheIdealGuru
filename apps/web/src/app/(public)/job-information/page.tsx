import { Suspense } from "react";
import { JobInformationCatalog } from "@/features/job-information/customer";

export default function Page() {
  return <Suspense fallback={<p role="status">Loading vacancies…</p>}><JobInformationCatalog /></Suspense>;
}
