"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Loader2, PackageCheck, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { setProcessedTag } from "../actions";
import { dash, fmtDate } from "./format";
import { DeleteParticipant, ParticipantRow } from "./participant-row";

/** One table row, already flattened on the server so the client gets only what the table shows. */
export type TableItem = {
  id: string; name: string; role: string; complete: boolean; progress: string; stepsDone: number;
  satisfaction: number | null; ease: number | null; preference: string; nps: number | null; size: string; updatedAt: string; processedAt: string | null;
};

type Key = "name" | "role" | "progress" | "satisfaction" | "ease" | "preference" | "nps" | "size" | "processedAt" | "updatedAt";
const COLUMNS: [Key, string][] = [
  ["name", "Participant"], ["role", "Role"], ["progress", "Progress"], ["satisfaction", "Sat."], ["ease", "Ease"],
  ["preference", "Prefers"], ["nps", "Recommend"], ["size", "Hoodie size"], ["processedAt", "Processed"], ["updatedAt", "Updated"],
];

/** Completed sorts above every in-progress count; blanks always sink to the bottom. */
const value = (r: TableItem, k: Key): string | number | null => {
  if (k === "progress") return r.complete ? Infinity : r.stepsDone;
  const v = r[k];
  return v === "" ? null : v;
};

export function ResponsesTable({ rows }: { rows: TableItem[] }) {
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "updatedAt", dir: -1 });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"tag" | "untag" | null>(null);
  const [error, setError] = useState("");

  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const x = value(a, sort.key), y = value(b, sort.key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: "base", numeric: true });
    return c * sort.dir;
  }), [rows, sort]);

  // Drop ids that no longer exist (e.g. after a delete) so the count and export stay honest.
  const selected = rows.filter((r) => picked.has(r.id));
  const completedIds = rows.filter((r) => r.complete).map((r) => r.id);
  const all = rows.length > 0 && selected.length === rows.length;
  const toTag = selected.filter((r) => !r.processedAt), toUntag = selected.filter((r) => r.processedAt);

  // Selection is kept afterwards so the same people can be exported straight away.
  const tag = (on: boolean) => start(async () => {
    setBusy(on ? "tag" : "untag"); setError("");
    const res = await setProcessedTag((on ? toTag : toUntag).map((r) => r.id), on)
      .catch(() => ({ error: "Your session has expired. Sign in again to update records." }));
    if (res.error) setError(res.error); else router.refresh();
    setBusy(null);
  });

  const toggle = (id: string, on: boolean) => setPicked((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  const sortBy = (key: Key) => setSort((s) => s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "name" || key === "role" ? 1 : -1 });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={!completedIds.length} onClick={() => setPicked(new Set(completedIds))}>
          Select completed ({completedIds.length})
        </Button>
        {selected.length > 0 && (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setPicked(new Set())}>Clear selection</Button>
        )}
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {selected.length ? `${selected.length} selected` : "Tick rows to export just those participants."}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={!toTag.length || pending} onClick={() => tag(true)}>
          {busy === "tag" ? <Loader2 className="animate-spin" /> : <PackageCheck />} Tag as processed{toTag.length ? ` (${toTag.length})` : ""}
        </Button>
        <Button variant="outline" size="sm" disabled={!toUntag.length || pending} onClick={() => tag(false)}>
          {busy === "untag" ? <Loader2 className="animate-spin" /> : <Undo2 />} Remove processed tag{toUntag.length ? ` (${toUntag.length})` : ""}
        </Button>
        {/* A real form POST so the browser downloads the file, and long id lists don't end up in a URL. */}
        <form method="post" action="/admin/export.csv">
          {selected.map((r) => <input key={r.id} type="hidden" name="id" value={r.id} />)}
          <Button type="submit" size="sm" disabled={!selected.length}><Download /> Export selected{selected.length ? ` (${selected.length})` : ""}</Button>
        </form>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-neg">
          {error}{error.includes("expired") && <> <Link href="/admin/login" className="font-medium underline underline-offset-4">Sign in</Link></>}
        </p>
      )}
      <Card className="gap-0 rounded-lg py-0">
        <Table>
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead className="w-10 pl-3">
                <Checkbox aria-label="Select all participants" checked={all ? true : selected.length ? "indeterminate" : false}
                  onCheckedChange={(c) => setPicked(c === true ? new Set(rows.map((r) => r.id)) : new Set())} />
              </TableHead>
              {COLUMNS.map(([k, label]) => {
                const on = sort.key === k, Icon = !on ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
                return (
                  <TableHead key={k} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className="text-xs text-muted-foreground">
                    <button type="button" onClick={() => sortBy(k)}
                      className="-mx-1.5 inline-flex items-center gap-1 rounded px-1.5 py-1 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[on=true]:text-foreground"
                      data-on={on}>
                      {label}<Icon aria-hidden className={on ? "size-3.5" : "size-3.5 opacity-40"} />
                    </button>
                  </TableHead>
                );
              })}
              <TableHead className="w-12"><span className="sr-only">Delete</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow><TableCell colSpan={12} className="py-8 text-center text-muted-foreground">No responses yet. Share the test link with participants to start collecting.</TableCell></TableRow>
            ) : sorted.map((r) => {
              const href = `/admin/${r.id}`, on = picked.has(r.id);
              return (
                <ParticipantRow key={r.id} href={href} selected={on}>
                  <TableCell className="pl-3" data-no-nav><Checkbox aria-label={`Select ${r.name}`} checked={on} onCheckedChange={(c) => toggle(r.id, c === true)} /></TableCell>
                  <TableCell>
                    <Link href={href} className="font-medium underline-offset-4 hover:underline">{r.name}</Link>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{r.id.slice(0, 6)}</span>
                  </TableCell>
                  <TableCell>{dash(r.role)}</TableCell>
                  <TableCell>{r.complete ? <Badge className="bg-pos-soft text-pos">Complete</Badge> : r.progress}</TableCell>
                  <TableCell className="tabular-nums">{dash(r.satisfaction)}</TableCell>
                  <TableCell className="tabular-nums">{dash(r.ease)}</TableCell>
                  <TableCell>{dash(r.preference)}</TableCell>
                  <TableCell className="tabular-nums">{dash(r.nps)}</TableCell>
                  <TableCell>{dash(r.size)}</TableCell>
                  <TableCell>
                    {r.processedAt ? <Badge className="bg-brand-soft text-brand" title={`Tagged ${fmtDate(r.processedAt)}`}>Processed</Badge> : "–"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{fmtDate(r.updatedAt)}</TableCell>
                  <TableCell className="py-1 pr-2 text-right"><DeleteParticipant id={r.id} name={r.name} /></TableCell>
                </ParticipantRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
