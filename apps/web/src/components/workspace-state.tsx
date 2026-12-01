import type { ReactNode } from "react";
import { buttonClass } from "./account-ui";
import styles from "./workspace-state.module.css";

export function WorkspaceState({ title, description, onRetry, action, compact = false }: {
  title: string;
  description: string;
  onRetry?: () => void;
  action?: ReactNode;
  compact?: boolean;
}) {
  const Heading = compact ? "h3" : "h2";

  return (
    <div className={styles.state} data-compact={compact} data-error={Boolean(onRetry)}>
      <span className={styles.icon} aria-hidden="true">{onRetry ? "!" : "–"}</span>
      <div className={styles.content}>
        <div role={onRetry ? "alert" : undefined}>
          <Heading>{title}</Heading>
          <p>{description}</p>
        </div>
        {(onRetry || action) && (
          <div className={styles.actions}>
            {onRetry && <button type="button" className={buttonClass} onClick={onRetry}>Retry</button>}
            {action}
          </div>
        )}
      </div>
    </div>
  );
}
