import crypto from "node:crypto";
import type { Server as SocketIOServer } from "socket.io";
import { getApiAppUrl, getAppSurface } from "@/lib/surface";
import { getEnv } from "@/server/env";
import { logger } from "@/server/logger";

export type RealtimeEventName =
  | "order:created"
  | "order:status_changed"
  | "table:session_updated"
  | "table:bill_requested"
  | "table:payment_updated"
  | "table:settled_thank_you"
  | "delivery:assigned"
  | "delivery:location_updated"
  | "delivery:status_changed";

export interface RealtimeDispatchPayload {
  restaurantId: string;
  rooms: string[];
  event: RealtimeEventName;
  data: Record<string, unknown>;
}

const globalForSocket = globalThis as unknown as {
  __rosSocketIo?: SocketIOServer;
};

export function registerSocketServer(io: SocketIOServer): void {
  globalForSocket.__rosSocketIo = io;
}

export function getRegisteredSocketServer(): SocketIOServer | null {
  return globalForSocket.__rosSocketIo ?? null;
}

export function signRealtimePayload(bodyJson: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(bodyJson).digest("hex");
}

export function verifyRealtimeSignature(
  bodyJson: string,
  signature: string | undefined,
  secret: string
): boolean {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature.trim())) return false;
  const expected = Buffer.from(signRealtimePayload(bodyJson, secret), "hex");
  const actual = Buffer.from(signature.trim(), "hex");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Emits a real-time Socket.IO event directly when running in the port 4000 API process,
 * or forwards an HMAC-signed bridge request to port 4000 when triggered inside Next.js (:3000/:3001).
 */
export function emitRealtimeEvent(payload: RealtimeDispatchPayload): void {
  const io = getRegisteredSocketServer();
  if (io) {
    for (const room of payload.rooms) {
      io.to(room).emit(payload.event, payload.data);
    }
    return;
  }

  if (getAppSurface() === "api") {
    return;
  }

  try {
    const env = getEnv();
    if (env.NODE_ENV === "test") return;

    const json = JSON.stringify(payload);
    const sig = signRealtimePayload(json, env.BETTER_AUTH_SECRET);
    const url = `${getApiAppUrl()}/internal/realtime/emit`;

    void fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-ros-realtime-sig": sig,
      },
      body: json,
      signal: AbortSignal.timeout(1200),
    }).catch((err) => {
      logger.debug({ err, event: payload.event }, "Realtime bridge emit skipped (API server unreachable)");
    });
  } catch {
    // Non-fatal: DB state remains source of truth and polling serves as fallback
  }
}
