"use client";

import NextLink from "next/link";
import { type ComponentProps } from "react";
import { startNavigationProgress } from "./navigation-progress";

export default function Link({ onClick, onNavigate, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink
      {...props}
      onClick={(event) => {
        onClick?.(event);
        let cancelled = false;
        onNavigate?.({
          preventDefault() {
            cancelled = true;
            event.preventDefault();
          },
        });
        if (!cancelled && !event.defaultPrevented) startNavigationProgress(event.currentTarget.href);
      }}
    />
  );
}