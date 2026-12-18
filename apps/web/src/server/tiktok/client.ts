const SELLER_ORIGIN = "https://seller-th.tiktok.com";

export async function verifyTikTokCookie(cookieValue: string): Promise<{ ok: boolean; sellerName?: string; error?: string }> {
  const cleaned = cookieValue.trim();
  if (!cleaned) return { ok: false, error: "กรุณากรอก Cookie ของ TikTok Seller" };
  try {
    const response = await fetch(`${SELLER_ORIGIN}/api/v1/seller/profile`, {
      headers: {
        cookie: cleaned,
        referer: `${SELLER_ORIGIN}/homepage?is_new_connect=0&shop_region=TH`,
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || (data.code !== 0 && !data.data)) {
      return { ok: false, error: data?.message ?? "Cookie หมดอายุหรือไม่ถูกต้อง" };
    }
    return { ok: true, sellerName: data?.data?.seller_name ?? data?.data?.shop_name ?? "TikTok Seller" };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "เชื่อมต่อ TikTok Seller ไม่สำเร็จ" };
  }
}
