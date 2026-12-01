import type { ReactNode } from "react";
import { WorkspaceHeading, type WorkspaceIntro } from "./workspace-heading";
import styles from "./workspace.module.css";

export const fieldClass = "site-field mt-1 min-h-11 w-full rounded-lg border border-brand-300 bg-white px-3 py-2.5 text-slate-900 focus:border-brand-600 focus-visible:outline-brand-600";
export const buttonClass = "site-action rounded-lg bg-brand-900 px-4 py-2.5 font-semibold text-white hover:bg-brand-800 disabled:cursor-wait disabled:opacity-60";
export const linkClass = "site-link font-semibold text-brand-700 underline decoration-brand-300 underline-offset-4 hover:decoration-brand-700";
export const servicePanelClass = "site-card min-w-0 space-y-3 rounded-xl border border-brand-200 bg-brand-50 p-4 sm:p-5";

export function AccountShell({ title, children, wide = false, intro }: {
  title: string; children: ReactNode; wide?: boolean; intro?: WorkspaceIntro;
}) {
  return (
    <main className={styles.workspace} id="main-content" tabIndex={-1}>
      <div className={(wide ? styles.frame : styles.narrow) + " space-y-5"}>
        <WorkspaceHeading title={title} intro={intro} />
        <div className={styles.accountBody + " space-y-5"}>{children}</div>
      </div>
    </main>
  );
}

export function Notice({ message, error = false }: { message: string; error?: boolean }) {
  const colors = error ? "border-rose-200 bg-rose-50 text-rose-900" : "border-brand-200 bg-brand-100 text-brand-900";
  return (
    <p role={error ? "alert" : "status"} className={"rounded-lg border px-3 py-2 text-sm " + colors}>
      {message}
    </p>
  );
}
