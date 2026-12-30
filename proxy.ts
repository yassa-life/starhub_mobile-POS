import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const DB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const DEV = process.env.NODE_ENV === "development"; // React and hot reload need more than the live site
const STAFF = /^\/(pos|admin)(\/|$)/;

/** Only scripts carrying this page's nonce run, so markup injected into a page or a receipt design cannot run code. */
const policy = (nonce: string) => [
  "default-src 'self'",
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${DEV ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'", // receipts and stickers carry their own styles
  `img-src 'self' data: blob: https: ${DB}`, // product photos may be on any site
  `connect-src 'self' ${DB}${DEV ? " ws:" : ""}`,
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");

// Adds the security policy to every page. In staff areas it also refreshes the Supabase session and keeps signed-out
// users out. Role and feature checks happen again server-side in each page (requireRole) and in the DB (RLS).
export async function proxy(request: NextRequest) {
  const csp = policy(btoa(crypto.randomUUID()));
  const next = () => {
    const headers = new Headers(request.headers);
    headers.set("Content-Security-Policy", csp); // Next.js reads the nonce from here
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("Content-Security-Policy", csp);
    return res;
  };
  let response = next();
  if (!STAFF.test(request.nextUrl.pathname)) return response;

  const supabase = createServerClient(DB, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = next();
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // checks the token here when the project uses signing keys, and asks Supabase otherwise
  const { data } = await supabase.auth.getClaims();
  return data ? response : NextResponse.redirect(new URL("/login", request.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|.*\\.(?:ico|svg|png|webmanifest)$).*)"] };
