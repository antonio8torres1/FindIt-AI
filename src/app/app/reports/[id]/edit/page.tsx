import { EditReport } from "@/components/report-form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EditReport id={(await params).id} />;
}
