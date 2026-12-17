import { NextResponse, type NextRequest } from "next/server";

// Convenience only (skips an extra round trip for signed-out visitors).
// The real security checks run on the server in src/lib/auth.ts for every page, action and API.
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const signedIn = req.cookies.has("cashier_session");
  if (!signedIn && pathname !== "/login" && pathname !== "/trial" && !pathname.startsWith("/api/")) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
