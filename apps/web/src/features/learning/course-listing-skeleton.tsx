import { dashboardPanel } from "@/components/dashboard-ui";
import { LoadingSkeleton, Skeleton } from "@/components/loading-skeleton";

function CourseCardSkeleton() {
  return (
    <div className={dashboardPanel + " space-y-3"}>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-5 w-4/5" />
      <div className="space-y-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/5" />
      </div>
      <Skeleton className="mt-4 h-3 w-28" />
    </div>
  );
}

export function CourseListingSkeleton({ enrolled = false }: { enrolled?: boolean }) {
  return (
    <LoadingSkeleton label={enrolled ? "Loading enrollments…" : "Loading courses…"}>
      <div className={enrolled ? "grid gap-4 sm:grid-cols-2" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"}>
        <CourseCardSkeleton />
        <CourseCardSkeleton />
        {!enrolled && <CourseCardSkeleton />}
      </div>
    </LoadingSkeleton>
  );
}

export function CourseManagerSkeleton() {
  return (
    <LoadingSkeleton label="Loading courses…">
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className={dashboardPanel + " space-y-4"}>
          <Skeleton className="h-5 w-48 max-w-full" />
          {[0, 1, 2].map((field) => (
            <div className="space-y-2" key={field}>
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-11 w-full" />
            </div>
          ))}
          <Skeleton className="h-10 w-24" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-5 w-24" />
          <CourseCardSkeleton />
          <CourseCardSkeleton />
        </div>
      </div>
    </LoadingSkeleton>
  );
}
