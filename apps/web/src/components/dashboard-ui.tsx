import type { ReactNode } from "react";
import { WorkspaceHeading, type WorkspaceIntro } from "./workspace-heading";
import styles from "./workspace.module.css";

export const dashboardPanel = "site-card min-w-0 rounded-2xl border border-brand-200 bg-white p-5 shadow-xs sm:p-6";

export function DashboardShell({ title, navigation, children, intro, compactHeading }: {
  title: string; navigation?: ReactNode; children: ReactNode; intro?: WorkspaceIntro; compactHeading?: boolean;
}) {
  return (
    <main className={styles.workspace} id="main-content" tabIndex={-1}>
      <div className={styles.frame + " space-y-5"}>
        <WorkspaceHeading title={title} intro={intro} compact={compactHeading} />
        {navigation && <nav aria-label="Dashboard navigation" className={styles.navigation + " text-sm"}>{navigation}</nav>}
        <div className={styles.body + " space-y-6"}>{children}</div>
      </div>
    </main>
  );
}
