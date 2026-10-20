"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export function AdminModalPortal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(<div className="finance-workspace hq-modal-theme">{children}</div>, document.body);
}
