import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const VALID_ROLES = new Set(["Admin", "Analyst", "Viewer"]);

function getSafeNext(nextParam: string | null): string {
  if (!nextParam) return "/";
  if (
    !nextParam.startsWith("/") ||
    nextParam.startsWith("//") ||
    nextParam.startsWith("/login") ||
    nextParam.startsWith("/admin/login")
  ) {
    return "/";
  }
  return nextParam;
}

function redirectWithCookies(sourceResponse: NextResponse, destination: URL) {
  const redirectResponse = NextResponse.redirect(destination);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/admin/login") {
    const target = request.nextUrl.clone();
    target.pathname = "/login";
    target.search = "?next=%2Fadmin";
    return NextResponse.redirect(target);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  const isConfigured =
    Boolean(supabaseUrl && supabaseAnonKey) &&
    !supabaseUrl.includes("your-project") &&
    !supabaseAnonKey.includes("your-anon-key");

  if (!isConfigured) {
    if (pathname === "/login") {
      return NextResponse.next();
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "?config=missing";
    return NextResponse.redirect(loginUrl);
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Only app_metadata is trusted for role enforcement.
  const role = String(user?.app_metadata?.role || "");
  const isAuthenticated = Boolean(user && VALID_ROLES.has(role));

  if (pathname === "/login") {
    if (isAuthenticated) {
      const nextTarget = getSafeNext(request.nextUrl.searchParams.get("next"));
      return redirectWithCookies(response, new URL(nextTarget, request.url));
    }
    return response;
  }

  if (!isAuthenticated) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
    return redirectWithCookies(response, loginUrl);
  }

  if (pathname.startsWith("/admin") && role !== "Admin") {
    const dashboardUrl = request.nextUrl.clone();
    dashboardUrl.pathname = "/dashboard";
    dashboardUrl.search = "?denied=admin";
    return redirectWithCookies(response, dashboardUrl);
  }

  if (pathname.startsWith("/add-match") && role !== "Admin" && role !== "Analyst") {
    const dashboardUrl = request.nextUrl.clone();
    dashboardUrl.pathname = "/dashboard";
    dashboardUrl.search = "?denied=analyst";
    return redirectWithCookies(response, dashboardUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api/backend|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
