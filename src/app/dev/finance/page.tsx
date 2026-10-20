import { notFound } from "next/navigation";
import { FinancePreview } from "./preview";

export default async function FinancePreviewPage({searchParams}:{searchParams:Promise<{scenario?:string}>}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const {scenario}=await searchParams;
  return <FinancePreview scenario={scenario}/>;
}
