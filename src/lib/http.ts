import { NextResponse } from "next/server";
import type { ZodError } from "zod";

export function zodErrorResponse(err: ZodError) {
  return NextResponse.json(
    {
      error: err.issues[0]?.message ?? "Invalid input data",
      issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    },
    { status: 400 }
  );
}

export function emitSocket(room: string, event: string, payload: unknown) {
  const io = (globalThis as unknown as {
    __delivermeIO?: { to: (r: string) => { emit: (e: string, p: unknown) => void } };
  }).__delivermeIO;
  if (io) {
    io.to(room).emit(event, payload);
  }
}
