"use client";

import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";

export interface TelemetryEvent {
  deliveryId?: string;
  trackingCode?: string;
  courierId: string;
  courierName?: string;
  vehicleType?: string;
  lat: number;
  lng: number;
  heading: number;
  speedKmh: number;
  progress?: number;
  remainingKm?: number;
  etaMins?: number;
  status?: string;
  isDemo?: boolean;
  timestamp: string;
}

export interface SimStatus {
  running: boolean;
  speedMultiplier: number;
  tickCount: number;
  lastTickAt?: string | null;
}

let sharedSocket: Socket | null = null;

export function getRealtimeSocket(): Socket {
  if (!sharedSocket) {
    sharedSocket = io({
      path: "/api/socket",
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1500,
    });
  }
  return sharedSocket;
}

export function useSocketStatus() {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = getRealtimeSocket();
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    queueMicrotask(() => setConnected(socket.connected));
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, []);

  return connected;
}
