import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderTrackingView } from "@/components/customer/order-tracking-view";
import { getAuthContext } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";
import { getOrderTrackingDetail, type OrderDetailDTO } from "@/modules/orders/service";
import { ForbiddenError, NotFoundError } from "@/server/errors";

export const metadata: Metadata = {
  title: "Order Tracking",
};

export const dynamic = "force-dynamic";

export default async function CustomerOrderTrackingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ token?: string; phone?: string }>;
}) {
  const { orderNumber } = await params;
  const { token, phone } = await searchParams;
  const cleanNum = decodeURIComponent(orderNumber).trim().toUpperCase();

  const hdrs = await headers();
  const cookieStore = await cookies();
  const authCtx = await getAuthContext(hdrs);

  const resolvedToken =
    token || cookieStore.get(`ros_track_${cleanNum}`)?.value || null;

  let order: OrderDetailDTO | null = null;
  let forbidden = false;

  try {
    order = await getOrderTrackingDetail(
      authCtx.tenant.restaurantId,
      cleanNum,
      { userId: authCtx.user?.id ?? null, isStaff: Boolean(authCtx.staffMember?.isActive) },
      { trackingToken: resolvedToken, phone: phone ?? null }
    );
  } catch (err) {
    if (err instanceof NotFoundError) {
      notFound();
    }
    if (err instanceof ForbiddenError) {
      forbidden = true;
    } else {
      throw err;
    }
  }

  if (forbidden || !order) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-xs">
          <h1 className="text-xl font-extrabold text-gray-900">
            Verify Order {cleanNum}
          </h1>
          <p className="mt-2 text-xs text-gray-500">
            Enter the phone number used at checkout to view live order tracking.
          </p>
          <form method="GET" className="mt-5 space-y-3">
            <input
              name="phone"
              required
              placeholder="+91 98765 43210"
              className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none"
            />
            <button
              type="submit"
              className="h-10 w-full rounded-xl bg-[#d92323] text-xs font-bold text-white cursor-pointer"
            >
              Verify &amp; View Order
            </button>
          </form>
          <Link
            href="/orders"
            className="mt-4 inline-block text-xs font-semibold text-gray-500 hover:text-gray-900"
          >
            ← Back to Order Lookup
          </Link>
        </div>
      </div>
    );
  }

  const storefront = await getPublicStorefrontData(hdrs.get("host"), false);

  return (
    <OrderTrackingView
      initialOrder={order}
      trackingToken={resolvedToken}
      phoneParam={phone ?? null}
      currency={authCtx.tenant.currency}
      countryCode={authCtx.tenant.countryCode}
      restaurantName={storefront.restaurant.name}
      onlinePaymentsEnabled={Boolean(
        storefront.settings.onlinePaymentsEnabled && storefront.settings.razorpayKeyId
      )}
    />
  );
}
