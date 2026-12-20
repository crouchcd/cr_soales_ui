import { redirect } from "next/navigation";

// Old share links carried a secret token in the path; send them to the plain
// report page, keeping the query string (e.g. the selected experiment).
export default async function LegacySharedReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      query.append(key, v);
    }
  }
  const qs = query.toString();
  redirect(qs ? `/reports/gold-scoring?${qs}` : "/reports/gold-scoring");
}
