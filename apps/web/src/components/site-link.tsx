"use client";

import NextLink from "next/link";
import { useRef, type ComponentProps } from "react";
import { startNavigationProgress } from "./navigation-progress";

export default function Link({ onClick, onNavigate, ...props }: ComponentProps<typeof NextLink>) {
  const destination = useRef("");

  return (
    <NextLink
      {...props}
      onClick={(event) => {
        destination.current = event.currentTarget.href;
        onClick?.(event);
      }}
      onNavigate={(event) => {
        let cancelled = false;
        onNavigate?.({
          preventDefault() {
            cancelled = true;
            event.preventDefault();
          },
        });
        if (!cancelled && destination.current) startNavigationProgress(destination.current);
      }}
    />
  );
}
