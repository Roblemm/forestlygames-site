"use client";

import dynamic from "next/dynamic";

import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";

export const ProjectWorkspace = dynamic(
  () => import("./ProjectWorkspace").then((m) => ({ default: m.ProjectWorkspace })),
  { loading: () => <AdminSectionSkeleton rows={10} /> },
);

export const CommitmentsPanel = dynamic(
  () => import("./CommitmentsPanel").then((m) => ({ default: m.CommitmentsPanel })),
  { loading: () => <AdminSectionSkeleton rows={8} /> },
);

export const PaymentsPanel = dynamic(
  () => import("./PaymentsPanel").then((m) => ({ default: m.PaymentsPanel })),
  { loading: () => <AdminSectionSkeleton rows={8} /> },
);
