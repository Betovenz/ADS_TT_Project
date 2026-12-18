import { NextRequest, NextResponse } from "next/server";
import { ensureWebSchema } from "@/server/db/schema";
import { query } from "@/server/db/pool";
import { getUserSession } from "@/server/auth/session";
import { updateTikTokCampaignStatus } from "@/server/tiktok/client";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await getUserSession();
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  await ensureWebSchema();

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const operation: 1 | 2 = body.status === "ACTIVE" ? 1 : 2;
  const nextStatus = operation === 1 ? "ACTIVE" : "PAUSED";

  const rows = await query<{ id: number; tt_account_id: number; campaign_id: string; campaign_name: string }[]>(
    "SELECT id, tt_account_id, campaign_id, campaign_name FROM tt_campaign_snapshots WHERE user_id = ? AND campaign_id = ? LIMIT 1",
    [session.id, id],
  );
  if (rows.length === 0) return NextResponse.json({ ok: false, error: "ไม่พบแคมเปญ" }, { status: 404 });

  const accounts = await query<{ seller_id: string | null; shop_id: string | null; advertiser_id: string | null; cookie_value: string }[]>(
    "SELECT seller_id, shop_id, advertiser_id, cookie_value FROM tt_seller_accounts WHERE id = ? AND user_id = ? LIMIT 1",
    [rows[0].tt_account_id, session.id],
  );
  if (accounts.length === 0) return NextResponse.json({ ok: false, error: "ไม่พบร้านค้า TikTok" }, { status: 404 });

  const acc = accounts[0];
  const updated = await updateTikTokCampaignStatus(
    acc.cookie_value,
    { sellerId: acc.seller_id ?? "", shopId: acc.shop_id ?? "", advertiserId: acc.advertiser_id ?? "" },
    rows[0].campaign_id,
    operation,
  );
  if (!updated.ok) return NextResponse.json({ ok: false, error: updated.error }, { status: 400 });

  await query("UPDATE tt_campaign_snapshots SET delivery_status = ? WHERE id = ?", [nextStatus, rows[0].id]);
  await query(
    "INSERT INTO tt_bot_logs (user_id, rule_id, level, action, message) VALUES (?, NULL, 'info', 'manual_status', ?)",
    [session.id, `สั่งเปลี่ยนสถานะ "${rows[0].campaign_name}" เป็น ${nextStatus}`],
  );
  return NextResponse.json({ ok: true, status: nextStatus });
}
