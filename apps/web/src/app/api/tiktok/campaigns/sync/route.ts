import { NextRequest, NextResponse } from "next/server";
import { ensureWebSchema } from "@/server/db/schema";
import { getUserSession } from "@/server/auth/session";
import { syncTikTokAccountCampaigns } from "@/server/engine/evaluator";

export async function POST(request: NextRequest) {
  const session = await getUserSession();
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  await ensureWebSchema();

  const body = await request.json().catch(() => ({}));
  const ttAccountId = Number(body.tt_account_id ?? 0);
  if (!ttAccountId) {
    return NextResponse.json({ ok: false, error: "กรุณาเลือกร้านค้า TikTok" }, { status: 400 });
  }

  const result = await syncTikTokAccountCampaigns(session.id, ttAccountId);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, synced: result.synced });
}
