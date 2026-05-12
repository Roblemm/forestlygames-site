import { redirect } from "next/navigation";

export default function LegacyFundingRedirect() {
  redirect("/admin/projects");
}
