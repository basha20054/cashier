import { apiAuthorize } from "@/lib/auth";
import { db } from "@/lib/db";

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif", "image/heic", "image/heif"]);

/**
 * The photo of one payment receipt, for the platform owner only. Kept out of the dashboard page
 * itself, because the photos are large and were making the page very slow to open.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await apiAuthorize("users:manage");
  if (admin instanceof Response) return admin;

  const { id } = await params;
  const row = await db.subscriptionPaymentRequest.findUnique({ where: { id }, select: { receiptImageUrl: true } });
  if (!row?.receiptImageUrl) return new Response("Not found", { status: 404 });

  if (/^https:\/\//i.test(row.receiptImageUrl)) return Response.redirect(row.receiptImageUrl, 302);
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(row.receiptImageUrl);
  if (!match) return new Response("Not found", { status: 404 });
  const type = match[1].toLowerCase();
  if (!IMAGE_TYPES.has(type)) return new Response("Unsupported", { status: 415 });

  return new Response(Buffer.from(match[2], "base64"), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
    },
  });
}
