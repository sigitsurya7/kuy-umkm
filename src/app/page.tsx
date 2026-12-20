import { redirect } from "next/navigation";

// The app host has no marketing page; the dashboard decides between
// login, onboarding, and the business picker.
export default function Home() {
  redirect("/dashboard");
}
