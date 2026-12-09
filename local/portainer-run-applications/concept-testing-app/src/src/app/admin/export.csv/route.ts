import { connection } from "next/server";
import { listResponses, type ResponseRow } from "@/lib/db";
import { toCsv } from "@/lib/report";

function csv(rows: ResponseRow[], suffix = "") {
  const date = new Date().toISOString().slice(0, 10);
  return new Response(toCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="concept-test-${date}${suffix}.csv"`,
      "cache-control": "no-store",
    },
  });
}

/** Every response. */
export async function GET() {
  await connection();
  return csv(listResponses());
}

/** Only the participants ticked in the admin table (form field `id`, repeated). Same columns as the full export. */
export async function POST(req: Request) {
  await connection();
  const ids = new Set((await req.formData()).getAll("id").map(String));
  if (!ids.size) return new Response("No participants selected.", { status: 400 });
  return csv(listResponses().filter((r) => ids.has(r.id)), `-selected-${ids.size}`);
}
