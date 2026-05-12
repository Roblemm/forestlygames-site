import { redirect } from "next/navigation";

/** Legacy URL from older admin nav; open roles feature was removed. */
export default function AdminRolesRedirectPage() {
  redirect("/admin/commitments");
}
