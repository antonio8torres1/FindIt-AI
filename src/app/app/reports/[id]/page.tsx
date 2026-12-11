import { ReportView } from "@/components/report-views";

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ analizar?: string }>;
}) {
  const [{ id }, { analizar }] = await Promise.all([params, searchParams]);
  return <ReportView key={id} id={id} analyze={analizar === "1"} />;
}
