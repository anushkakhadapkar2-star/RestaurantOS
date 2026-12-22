import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CustomerLoginForm } from "@/components/customer/customer-auth-views";
import { getAuthContext } from "@/modules/auth/session";

export const metadata: Metadata = {
  title: "Create Account",
};

export const dynamic = "force-dynamic";

export default async function CustomerRegisterPage() {
  const hdrs = await headers();
  const ctx = await getAuthContext(hdrs);
  if (ctx.user) {
    redirect("/account");
  }
  return <CustomerLoginForm mode="register" />;
}
