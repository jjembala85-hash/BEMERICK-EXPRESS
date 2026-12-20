import { NextResponse, type NextRequest } from "next/server";
import { MAINTENANCE_HTML, maintenanceOn, passesThrough } from "@/lib/maintenance";

// Runs before every page, cached ones included. Only used for the "back soon" pause (D-063).
export function proxy(request: NextRequest) {
  if (!maintenanceOn(process.env.MAINTENANCE_MODE) || passesThrough(request.nextUrl.pathname)) {
    return NextResponse.next();
  }
  return new NextResponse(MAINTENANCE_HTML, {
    status: 503,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "retry-after": "86400",
      "cache-control": "no-store",
    },
  });
}
