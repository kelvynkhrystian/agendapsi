import { NextResponse, type NextRequest } from "next/server";
import { isPatientPortalEnabled } from "@/lib/patient-portal";
import { AUTH_COOKIE_NAME, verifyToken } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const verified = token ? await verifyToken(token) : null;
  const disabledPatient = verified?.role === "PATIENT" && !(await isPatientPortalEnabled());
  const session = disabledPatient ? null : verified;
  const pathname = request.nextUrl.pathname;
  const requestedRole = pathname === "/admin" || pathname.startsWith("/admin/") ? "ADMIN" : "PATIENT";

  if (session?.role === requestedRole) return NextResponse.next();

  const destination = session?.role === "ADMIN" ? "/admin" : session?.role === "PATIENT" ? "/paciente" : "/login";
  const response = NextResponse.redirect(new URL(destination, request.url));
  if (disabledPatient) response.cookies.delete(AUTH_COOKIE_NAME);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/paciente/:path*"],
};
