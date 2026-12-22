import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminLoginView } from "@/components/admin/admin-login-view";
import { getAppSurface, getCustomerAppUrl } from "@/lib/surface";
import { getAuthContext } from "@/modules/auth/session";

export const metadata: Metadata = {
  title: "Staff Sign In — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  if (getAppSurface() !== "admin") {
    notFound();
  }

  const hdrs = await headers();
  const authCtx = await getAuthContext(hdrs);
  if (authCtx.user && authCtx.staffMember?.isActive) {
    redirect("/");
  }

  const reasonError =
    authCtx.user && !authCtx.staffMember?.isActive
      ? "This signed-in account does not have active restaurant staff permissions."
      : null;

  return (
    <AdminLoginView
      customerUrl={getCustomerAppUrl()}
      reasonError={reasonError}
    />
  );
}
