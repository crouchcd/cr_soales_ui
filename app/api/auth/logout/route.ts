import { NextResponse } from "next/server";

import { absoluteUrl } from "@/lib/absolute-url";

// Behind Cloudflare Access, logging out ends the Access session so the next visit asks to log in.
export async function POST(request: Request) {
  const target =
    process.env.CF_ACCESS_ENABLED === "1" ? "/cdn-cgi/access/logout" : "/";
  return NextResponse.redirect(absoluteUrl(request, target), 303);
}
