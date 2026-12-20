import { NextResponse } from "next/server";

import { absoluteUrl } from "@/lib/absolute-url";

const COOKIE_NAME = "cr_soales_access";

export async function POST(request: Request) {
  // Behind Cloudflare Access, also end the Access session so the next visit asks to log in.
  const target =
    process.env.CF_ACCESS_ENABLED === "1" ? "/cdn-cgi/access/logout" : "/login";
  const response = NextResponse.redirect(absoluteUrl(request, target), 303);
  response.cookies.set({
    name: COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return response;
}
