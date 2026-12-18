import { NextRequest, NextResponse } from "next/server";
import { ensureWebSchema } from "@/server/db/schema";
import { query } from "@/server/db/pool";
import { getUserSession } from "@/server/auth/session";
import { fetchTikTokLiveIdentities } from "@/server/tiktok/client";

export async function GET(request: NextRequest) {
  const session = await getUserSession();
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  await ensureWebSchema();

  const accountId = Number(request.nextUrl.searchParams.get("account_id") ?? 0);
  if (!accountId) return NextResponse.json({ ok: false, identities: [], error: "กรุณาเลือกร้านค้า" }, { status: 400 });

  const accounts = await query<{ seller_id: string | null; shop_id: string | null; advertiser_id: string | null; cookie_value: string }[]>(
    "SELECT seller_id, shop_id, advertiser_id, cookie_value FROM tt_seller_accounts WHERE id = ? AND user_id = ? LIMIT 1",
    [accountId, session.id],
  );
  if (accounts.length === 0) return NextResponse.json({ ok: false, identities: [], error: "ไม่พบร้านค้า" }, { status: 404 });

  const acc = accounts[0];
  const res = await fetchTikTokLiveIdentities(acc.cookie_value, {
    sellerId: acc.seller_id ?? "",
    shopId: acc.shop_id ?? "",
    advertiserId: acc.advertiser_id ?? "",
  });
  return NextResponse.json(res);
}
