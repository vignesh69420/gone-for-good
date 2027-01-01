import { notFound } from "next/navigation";
import { RunView } from "@/components/run/run-view";
import { getDb } from "@/src/db";
import { view } from "@/src/demo";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const run = await view(await getDb(), (await params).id);
  if (!run) notFound();
  return <RunView first={JSON.parse(JSON.stringify(run))} />;
}
