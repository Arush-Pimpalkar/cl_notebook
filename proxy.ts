// Single-password gate for the whole app (CLAUDE.md §8). A public URL otherwise
// lets anyone spend the Anthropic key. Enforced only when APP_PASSWORD is set;
// in local dev with no password it's transparent (in production a missing
// password fails closed).
//
// Next 16 renamed the "middleware" convention to "proxy" (same API).

import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, authSecret, verifyToken } from "@/lib/auth";

export async function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;

  if (!password) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("APP_PASSWORD is not configured on the server.", { status: 503 });
    }
    return NextResponse.next(); // dev: no gate
  }

  const token = req.cookies.get(AUTH_COOKIE)?.value;
  if (await verifyToken(token, authSecret())) return NextResponse.next();

  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  // Gate everything except Next internals, the login page/route, and PWA assets.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|robots.txt|icon-192.png|icon-512.png|maskable-512.png|apple-touch-icon.png|login|api/login).*)",
  ],
};
