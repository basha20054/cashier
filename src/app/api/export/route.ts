import { apiAuthorize } from "@/lib/auth";
import { addDays, todayYmd } from "@/lib/time";
import { buildWorkbook, EXPORT_TYPES, loadExportData, type ExportType } from "@/lib/exports";

const ymd = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

// Admin only (permission reports:export). A waiter gets 403, a signed-out visitor 401.
export async function GET(req: Request) {
  const user = await apiAuthorize("reports:export");
  if (user instanceof Response) return user;

  const sp = new URL(req.url).searchParams;
  const type = sp.get("type") as ExportType;
  if (!(type in EXPORT_TYPES)) return Response.json({ error: "invalid type" }, { status: 400 });
  const today = todayYmd();
  const from = ymd(sp.get("from")) ?? today;
  const to = ymd(sp.get("to")) ?? from;
  if (to < from) return Response.json({ error: "invalid range" }, { status: 400 });
  if (addDays(from, 366) < to) return Response.json({ error: "range too long (max one year)" }, { status: 400 });

  const data = await loadExportData(user.branchId, type, from, to);
  const file = await buildWorkbook(type, data);
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="cashier-${type}-${from}_${to}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
