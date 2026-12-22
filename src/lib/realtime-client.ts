"use client";

import * as React from "react";
import { io, type Socket } from "socket.io-client";
import { getApiAppUrl } from "@/lib/surface";

export type RealtimeRoomSubscription =
  | { kind: "admin" }
  | { kind: "kitchen" }
  | { kind: "delivery_partner" }
  | { kind: "order"; orderNumber: string; token?: string | null; phone?: string | null }
  | { kind: "table_session"; tableSessionId: string };

export interface UseRealtimeRoomOptions {
  surface: "customer" | "admin";
  room: RealtimeRoomSubscription | null;
  enabled?: boolean;
  events: Partial<Record<string, (payload: Record<string, unknown>) => void>>;
}

/**
 * Connects cleanly to the Socket.IO server on port 4000 when available and
 * degrades silently to existing REST polling if the realtime server is offline.
 */
export function useRealtimeRoom({
  surface,
  room,
  enabled = true,
  events,
}: UseRealtimeRoomOptions) {
  const eventsRef = React.useRef(events);
  React.useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  const roomKey = room ? JSON.stringify(room) : "";

  React.useEffect(() => {
    if (!enabled || !roomKey) return;

    let socket: Socket | null = null;
    let disposed = false;

    try {
      socket = io(getApiAppUrl(), {
        withCredentials: true,
        auth: { surface },
        transports: ["websocket", "polling"],
        reconnectionAttempts: 3,
        reconnectionDelay: 2500,
        timeout: 4000,
      });

      const joinTargetRoom = () => {
        if (!socket || disposed) return;
        const parsed = JSON.parse(roomKey) as RealtimeRoomSubscription;
        if (parsed.kind === "admin") socket.emit("join:admin");
        else if (parsed.kind === "kitchen") socket.emit("join:kitchen");
        else if (parsed.kind === "delivery_partner") socket.emit("join:delivery_partner");
        else if (parsed.kind === "order") {
          socket.emit("join:order", {
            orderNumber: parsed.orderNumber,
            token: parsed.token ?? undefined,
            phone: parsed.phone ?? undefined,
          });
        } else if (parsed.kind === "table_session") {
          socket.emit("join:table_session", { tableSessionId: parsed.tableSessionId });
        }
      };

      socket.on("connect", joinTargetRoom);
      socket.on("connect_error", () => {
        // Silently degrade to polling when API realtime server is unavailable
      });

      const eventNames = [
        "order:created",
        "order:status_changed",
        "table:session_updated",
        "table:bill_requested",
        "table:payment_updated",
        "table:settled_thank_you",
        "delivery:assigned",
        "delivery:location_updated",
        "delivery:status_changed",
      ];

      for (const evt of eventNames) {
        socket.on(evt, (payload: Record<string, unknown>) => {
          eventsRef.current[evt]?.(payload);
        });
      }
    } catch {
      // Non-fatal fallback to polling
    }

    return () => {
      disposed = true;
      socket?.disconnect();
    };
  }, [surface, roomKey, enabled]);
}
