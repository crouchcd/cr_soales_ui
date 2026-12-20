import { redirect } from "next/navigation";

// Cloudflare Access now handles login; keep old links working.
export default function LoginPage() {
  redirect("/admin");
}
