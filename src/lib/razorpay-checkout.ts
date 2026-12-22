export type RazorpayCheckoutOutcome =
  | { status: "paid" }
  | { status: "dismissed" }
  | { status: "error"; message: string };

interface RazorpayWindow {
  Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
}

function loadRazorpayScript(): Promise<boolean> {
  const win = window as unknown as RazorpayWindow;
  if (win.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(win.Razorpay)), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(win.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Initiates a real Razorpay Checkout session (Credit/Debit Card, UPI, NetBanking)
 * for an order and verifies the HMAC-SHA256 payment signature on the server.
 */
export async function openRazorpayCheckout(params: {
  orderNumber: string;
  restaurantName: string;
  customerName?: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
}): Promise<RazorpayCheckoutOutcome> {
  const orderRes = await fetch("/api/v1/payments/razorpay/order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderNumber: params.orderNumber }),
  });
  const orderData = await orderRes.json();
  if (!orderRes.ok || !orderData.keyId || !orderData.razorpayOrderId) {
    return {
      status: "error",
      message: orderData.error || "Unable to initiate online payment session",
    };
  }

  const loaded = await loadRazorpayScript();
  const win = window as unknown as RazorpayWindow;
  if (!loaded || !win.Razorpay) {
    return {
      status: "error",
      message: "Could not load Razorpay Checkout script. Check your internet connection.",
    };
  }

  return new Promise<RazorpayCheckoutOutcome>((resolve) => {
    let settled = false;
    const finish = (outcome: RazorpayCheckoutOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    const rzp = new win.Razorpay!({
      key: orderData.keyId,
      amount: orderData.amountMinor,
      currency: orderData.currency,
      name: params.restaurantName,
      description: `Order ${params.orderNumber}`,
      order_id: orderData.razorpayOrderId,
      theme: { color: "#d92323" },
      prefill: {
        name: params.customerName?.trim() || undefined,
        email: params.customerEmail?.trim() || undefined,
        contact: params.customerPhone?.trim() || undefined,
      },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        try {
          const verifyRes = await fetch("/api/v1/payments/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderNumber: params.orderNumber,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            }),
          });
          const verifyData = await verifyRes.json();
          if (!verifyRes.ok) {
            finish({
              status: "error",
              message: verifyData.error || "Payment signature verification failed",
            });
            return;
          }
          finish({ status: "paid" });
        } catch {
          finish({
            status: "error",
            message: "Network error verifying payment signature",
          });
        }
      },
      modal: {
        ondismiss: () => finish({ status: "dismissed" }),
      },
    });

    rzp.open();
  });
}
