import type { Metadata } from "next";

import GoldScoringReportView from "@/components/gold-scoring-report";

// Cloudflare Access gates this page like the rest of the site.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function GoldScoringReportPage() {
  return (
    <main className="soales-page min-h-dvh p-6 md:p-16">
      <div className="mx-auto w-full max-w-[1440px]">
        <GoldScoringReportView syncUrl />
      </div>
    </main>
  );
}
