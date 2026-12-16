import { Suspense } from "react";
import { connection } from "next/server";
import { Card } from "@/components/ui/card";
import { listResponses, type ResponseRow } from "@/lib/db";
import { progressLabel, sentiment, summary } from "@/lib/report";
import { roleLabel } from "@/lib/survey";
import { ResponsesTable, type TableItem } from "./responses-table";
import { SentimentCards } from "./sentiment";

export default function AdminPage() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] font-semibold tracking-tight">Responses</h1>
        <p className="text-muted-foreground">Live from the study database. Click a participant to see all of their answers.</p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading responses…</p>}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  await connection();
  const rows = listResponses();
  const s = summary(rows);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat value={s.started} label="Started" />
        <Stat value={s.completed} label="Completed" />
        <Stat value={s.avgSatisfaction} label={`Avg satisfaction today (1–5, n=${s.satisfactionN})`} />
        <Stat value={`${s.preferV3} / ${s.preferCurrent}`} label={`Prefer new UI / current (${s.noPreference} no preference)`} />
      </div>
      <SentimentCards current={sentiment(rows, "wordsBefore")} v3={sentiment(rows, "wordsAfter")} />
      <ResponsesTable rows={rows.map(toItem)} />
    </>
  );
}

/** Only the fields the table shows go to the browser. */
function toItem(r: ResponseRow): TableItem {
  const a = r.state.a;
  return {
    id: r.id, name: a.swag.name || a.swag.email || "Anonymous", role: roleLabel(a), complete: !!r.submittedAt,
    progress: progressLabel(r), stepsDone: r.state.completed.length, satisfaction: a.satisfaction, ease: a.ease,
    preference: a.preference, nps: a.nps, size: a.swag.size, updatedAt: r.updatedAt, processedAt: r.processedAt,
  };
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <Card className="gap-1 rounded-lg p-3.5">
      <b className="text-[22px] font-semibold tabular-nums">{value}</b>
      <span className="text-xs text-muted-foreground">{label}</span>
    </Card>
  );
}
