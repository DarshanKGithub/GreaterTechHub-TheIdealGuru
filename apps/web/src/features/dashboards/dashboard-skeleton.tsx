import { dashboardPanel } from "@/components/dashboard-ui";
import { LoadingSkeleton, Skeleton } from "@/components/loading-skeleton";

function MemberPanelSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className={dashboardPanel + " space-y-3"}>
      <Skeleton className="h-5 w-44 max-w-full" />
      <Skeleton className="h-4 w-full max-w-52" />
      <Skeleton className={action ? "mt-4 h-9 w-28" : "mt-4 h-3 w-36"} />
    </div>
  );
}

export function MemberDashboardSkeleton() {
  return (
    <LoadingSkeleton label="Loading your dashboard…">
      <div className="space-y-6">
        <Skeleton className="h-4 w-64 max-w-full" />
        <div className="space-y-3">
          <Skeleton className="h-5 w-44" />
          <div className="grid gap-4 sm:grid-cols-2">
            <MemberPanelSkeleton action />
            <MemberPanelSkeleton action />
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <MemberPanelSkeleton />
          <MemberPanelSkeleton />
        </div>
      </div>
    </LoadingSkeleton>
  );
}

export function AdminReportSkeleton({ showFilters }: { showFilters: boolean }) {
  return (
    <LoadingSkeleton label="Loading dashboard report…">
      <div className="space-y-6">
        {showFilters && (
          <div className="flex flex-wrap gap-4">
            <Skeleton className="h-14 w-40" />
            <Skeleton className="h-14 w-52" />
          </div>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={dashboardPanel + " space-y-4"}>
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-3 w-4/5" />
            {["w-full", "w-3/4", "w-1/2"].map((width) => (
              <div className="space-y-2" key={width}>
                <Skeleton className="h-3 w-28" />
                <Skeleton className={"h-2 " + width} />
              </div>
            ))}
          </div>
          <div className={dashboardPanel + " space-y-4"}>
            <Skeleton className="h-5 w-32" />
            <div className="grid grid-cols-2 gap-4">
              {[0, 1, 2, 3].map((metric) => (
                <div className="space-y-2" key={metric}>
                  <Skeleton className="h-3 w-full max-w-32" />
                  <Skeleton className="h-5 w-16 max-w-full" />
                </div>
              ))}
            </div>
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
        <div className={dashboardPanel + " space-y-4"}>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-3/4" />
        </div>
      </div>
    </LoadingSkeleton>
  );
}
