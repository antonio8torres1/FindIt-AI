import { ReportForm } from "@/components/report-form";

export default async function Page({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  return <ReportForm initialType={type === "lost" || type === "found" ? type : undefined} />;
}
