import { redirect } from "next/navigation";

/** The assets page moved to /assets; keep old links working. */
export default function CompanyAssetsRedirect() {
  redirect("/assets");
}
