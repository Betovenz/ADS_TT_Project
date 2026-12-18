import { NextRequest, NextResponse } from "next/server";
import { ensureWebSchema } from "@/server/db/schema";
import { query } from "@/server/db/pool";
import { getUserSession } from "@/server/auth/session";
import { verifyTikTokCookie } from "@/server/tiktok/client";

export async function GET() {
  const session = await getUserSession();
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  await ensureWebSchema();

  const accounts = await query<Record<string, unknown>[]>(
    "SELECT id, account_name, seller_id, shop_id, advertiser_id, cookie_status, last_checked_at, created_at FROM tt_seller_accounts WHERE user_id = ? ORDER BY id DESC",
    [session.id],
  );
  return NextResponse.json({ ok: true, accounts });
}

export async function POST(request: NextRequest) {
  const session = await getUserSession();
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  await ensureWebSchema();

  const body = await request.json().catch(() => ({}));
  const cookieValue = String(body.cookie_value ?? "").trim();
  const customName = String(body.account_name ?? "").trim();
  if (!cookieValue) {
    return NextResponse.json({ ok: false, error: "กรุณากรอก Cookie ของ TikTok Seller" }, { status: 400 });
  }

  const verified = await verifyTikTokCookie(cookieValue);
  await query(
    "INSERT INTO tt_seller_accounts (user_id, account_name, seller_id, shop_id, advertiser_id, cookie_value, cookie_status, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())",
    [
      session.id,
      customName || verified.sellerName || "TikTok Shop",
      verified.sellerId || null,
      verified.shopId || null,
      verified.advertiserId || null,
      cookieValue,
      verified.ok ? "healthy" : "need_login",
    ],
  );
  return NextResponse.json({ ok: true, status: verified.ok ? "healthy" : "need_login", message: verified.error ?? "บันทึกบัญชีสำเร็จ" });
}
