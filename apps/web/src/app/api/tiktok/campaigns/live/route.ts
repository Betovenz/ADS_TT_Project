import { NextRequest, NextResponse } from "next/server";
import { ensureWebSchema } from "@/server/db/schema";
import { query } from "@/server/db/pool";
import { getUserSession } from "@/server/auth/session";
import { createTikTokLiveCampaign } from "@/server/tiktok/client";
import { syncTikTokAccountCampaigns } from "@/server/engine/evaluator";

export async function POST(request: NextRequest) {
  const session = await getUserSession();
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  await ensureWebSchema();

  const body = await request.json().catch(() => ({}));
  const ttAccountId = Number(body.tt_account_id ?? 0);
  const campaignName = String(body.campaign_name ?? "").trim();
  const budget = Number(body.budget ?? 0);
  const roi = Number(body.roi ?? 2);
  const identityList = Array.isArray(body.identity_list) ? body.identity_list : [];

  if (!ttAccountId || !campaignName || !Number.isFinite(budget) || budget <= 0) {
    return NextResponse.json({ ok: false, error: "กรุณากรอกชื่อแคมเปญและงบประมาณให้ถูกต้อง" }, { status: 400 });
  }

  const accounts = await query<{ id: number; seller_id: string | null; shop_id: string | null; advertiser_id: string | null; cookie_value: string }[]>(
    "SELECT id, seller_id, shop_id, advertiser_id, cookie_value FROM tt_seller_accounts WHERE id = ? AND user_id = ? LIMIT 1",
    [ttAccountId, session.id],
  );
  if (accounts.length === 0) return NextResponse.json({ ok: false, error: "ไม่พบร้านค้า TikTok" }, { status: 404 });

  const acc = accounts[0];
  const created = await createTikTokLiveCampaign(
    acc.cookie_value,
    { sellerId: acc.seller_id ?? "", shopId: acc.shop_id ?? "", advertiserId: acc.advertiser_id ?? "" },
    { campaignName, budget, roi, identityList },
  );
  if (!created.ok) return NextResponse.json({ ok: false, error: created.error }, { status: 400 });

  await query(
    "INSERT INTO tt_bot_logs (user_id, rule_id, level, action, message) VALUES (?, NULL, 'success', 'create_live_campaign', ?)",
    [session.id, `สร้างแคมเปญ Live "${campaignName}" (${created.campaignId || "-"}) งบ ${budget} ROI ${roi} สำเร็จ`],
  );
  await syncTikTokAccountCampaigns(session.id, acc.id).catch(() => undefined);

  return NextResponse.json({ ok: true, campaign_id: created.campaignId });
}
