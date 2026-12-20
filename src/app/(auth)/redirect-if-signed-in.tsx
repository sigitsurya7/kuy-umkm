import { redirect } from "next/navigation";
import { getOptionalPageUser } from "@/server/http/page-auth";

/** Renders nothing; sends an already signed-in visitor to the dashboard. */
export async function RedirectIfSignedIn() {
  if (await getOptionalPageUser()) redirect("/dashboard");
  return null;
}
