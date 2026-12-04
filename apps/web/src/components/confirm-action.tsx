"use client";

import { useId, useRef, type ReactNode } from "react";
import { buttonClass, linkClass } from "./account-ui";

export function ConfirmAction({ label, title, confirmLabel, children, onConfirm, disabled, className = buttonClass }: {
  label: string;
  title: string;
  confirmLabel: string;
  children: ReactNode;
  onConfirm: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  return <>
    <button type="button" className={className} disabled={disabled} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>{label}</button>
    <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-brand-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-brand-900/65 sm:p-6">
      <h2 id={titleId} className="text-xl font-semibold text-brand-900">{title}</h2>
      <div id={descriptionId} className="mt-3 space-y-2 break-words text-sm text-slate-700">{children}</div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-4">
        <button type="button" autoFocus className={linkClass} onClick={() => dialog.current?.close()}>Cancel</button>
        <button type="button" className={buttonClass} disabled={disabled} onClick={() => {
          dialog.current?.close();
          onConfirm();
        }}>{confirmLabel}</button>
      </div>
    </dialog>
  </>;
}
