const SELLER_ORIGIN = "https://seller-th.tiktok.com";
const CAMPAIGN_LIST_PATH = "/oec_ads/shopping/v1/oec/stat/post_campaign_list";
const CAMPAIGN_STATUS_PATH = "/oec_ads/shopping/v1/creation/campaign/update_status";
const BUDGET_UPDATE_PATH = "/oec_ads/shopping/v1/creation/specific_field/update";

export type SellerProfileResult = {
  ok: boolean;
  sellerName?: string;
  sellerId?: string;
  shopId?: string;
  advertiserId?: string;
  error?: string;
};

export type TikTokCampaignSnapshot = {
  campaign_id: string;
  campaign_name: string;
  campaign_type: string;
  delivery_status: string;
  daily_budget: number;
  target_roi: number;
  cost: number;
  gmv: number;
  orders: number;
  cpa: number;
  roi: number;
};

function sellerHeaders(cookie: string, extra?: Record<string, string>) {
  return {
    cookie,
    origin: SELLER_ORIGIN,
    referer: `${SELLER_ORIGIN}/homepage?is_new_connect=0&shop_region=TH`,
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "content-type": "application/json",
    ...extra,
  };
}

function extractCookieValue(cookie: string, key: string) {
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${key}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : "";
}

export async function verifyTikTokCookie(cookieValue: string): Promise<SellerProfileResult> {
  const cookie = cookieValue.trim();
  if (!cookie) return { ok: false, error: "กรุณากรอก Cookie ของ TikTok Seller" };

  try {
    const response = await fetch(`${SELLER_ORIGIN}/api/v1/seller/profile`, {
      headers: sellerHeaders(cookie),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || (data.code !== 0 && !data.data)) {
      return { ok: false, error: data?.message ?? "Cookie หมดอายุหรือไม่ถูกต้อง" };
    }

    const sellerId = String(data?.data?.seller_id ?? extractCookieValue(cookie, "oec_seller_id_unified_seller_env") ?? "");
    const shopId = String(data?.data?.shop_id ?? sellerId);
    const sellerName = String(data?.data?.seller_name ?? data?.data?.shop_name ?? "TikTok Seller");

    let advertiserId = "";
    if (sellerId) {
      const advUrl = `${SELLER_ORIGIN}/oec_ads/shopping/v1/adv/get_user_own_advs?locale=th&language=th&oec_seller_id=${encodeURIComponent(sellerId)}&shop_id=${encodeURIComponent(shopId || sellerId)}`;
      const advRes = await fetch(advUrl, { headers: sellerHeaders(cookie), cache: "no-store" });
      const advData = await advRes.json().catch(() => ({}));
      const list = advData?.data?.adv_list ?? advData?.data?.list ?? [];
      if (Array.isArray(list) && list.length > 0) {
        advertiserId = String(list[0]?.advertiser_id ?? list[0]?.aadvid ?? list[0]?.id ?? "");
      }
    }

    return { ok: true, sellerName, sellerId, shopId, advertiserId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "เชื่อมต่อ TikTok Seller ไม่สำเร็จ" };
  }
}

export async function fetchTikTokCampaigns(
  cookieValue: string,
  ids: { sellerId: string; shopId: string; advertiserId: string },
): Promise<{ ok: boolean; campaigns?: TikTokCampaignSnapshot[]; error?: string }> {
  const cookie = cookieValue.trim();
  const sellerId = ids.sellerId || ids.shopId;
  const advId = ids.advertiserId;
  if (!cookie || !sellerId || !advId) {
    return { ok: false, error: "ข้อมูล seller_id หรือ advertiser_id ไม่ครบ กรุณาตรวจสอบ Cookie ใหม่" };
  }

  const queryString = new URLSearchParams({
    locale: "th",
    language: "th",
    oec_seller_id: sellerId,
    aadvid: advId,
  });

  const today = new Date().toISOString().slice(0, 10);
  const body = {
    advertiser_id: advId,
    shop_id: ids.shopId || sellerId,
    campaign_type: 2,
    start_date: today,
    end_date: today,
    page: 1,
    page_size: 50,
  };

  try {
    const response = await fetch(`${SELLER_ORIGIN}${CAMPAIGN_LIST_PATH}?${queryString.toString()}`, {
      method: "POST",
      headers: sellerHeaders(cookie),
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.code !== 0) {
      return { ok: false, error: data?.msg ?? "ดึงรายการแคมเปญจาก TikTok ไม่สำเร็จ" };
    }

    const table = Array.isArray(data?.data?.table) ? data.data.table : [];
    const campaigns: TikTokCampaignSnapshot[] = table.map((row: Record<string, unknown>) => {
      const cost = Number(row.cost ?? row.stat_cost ?? 0);
      const orders = Number(row.sku_orders ?? row.orders ?? 0);
      const gmv = Number(row.gross_revenue ?? row.gmv ?? 0);
      const roi = Number(row.roi ?? (cost > 0 ? gmv / cost : 0));
      const cpa = orders > 0 ? Number((cost / orders).toFixed(2)) : 0;

      return {
        campaign_id: String(row.campaign_id ?? ""),
        campaign_name: String(row.campaign_name ?? "Untitled"),
        campaign_type: "live",
        delivery_status: String(row.delivery_status ?? row.operation_status ?? "PAUSED"),
        daily_budget: Number(row.budget ?? row.daily_budget ?? 0),
        target_roi: Number(row.target_roi ?? row.roas_bid ?? 0),
        cost,
        gmv,
        orders,
        cpa,
        roi: Number(roi.toFixed(2)),
      };
    });

    return { ok: true, campaigns };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "เชื่อมต่อ TikTok Seller ไม่สำเร็จ" };
  }
}

export async function updateTikTokCampaignStatus(
  cookieValue: string,
  ids: { sellerId: string; shopId: string; advertiserId: string },
  campaignId: string,
  operation: 1 | 2,
): Promise<{ ok: boolean; error?: string }> {
  const queryString = new URLSearchParams({
    locale: "th",
    language: "th",
    oec_seller_id: ids.sellerId || ids.shopId,
    aadvid: ids.advertiserId,
  });

  try {
    const response = await fetch(`${SELLER_ORIGIN}${CAMPAIGN_STATUS_PATH}?${queryString.toString()}`, {
      method: "POST",
      headers: sellerHeaders(cookieValue.trim()),
      body: JSON.stringify({ campaign_list: [campaignId], operation }),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.code !== 0) {
      return { ok: false, error: data?.msg ?? "อัปเดตสถานะแคมเปญ TikTok ไม่สำเร็จ" };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "เชื่อมต่อ TikTok ไม่สำเร็จ" };
  }
}

export async function updateTikTokCampaignBudget(
  cookieValue: string,
  ids: { sellerId: string; shopId: string; advertiserId: string },
  campaignId: string,
  nextBudget: number,
): Promise<{ ok: boolean; error?: string }> {
  const queryString = new URLSearchParams({
    locale: "th",
    language: "th",
    oec_seller_id: ids.sellerId || ids.shopId,
    aadvid: ids.advertiserId,
  });

  try {
    const response = await fetch(`${SELLER_ORIGIN}${BUDGET_UPDATE_PATH}?${queryString.toString()}`, {
      method: "POST",
      headers: sellerHeaders(cookieValue.trim()),
      body: JSON.stringify({
        advertiser_id: ids.advertiserId,
        campaign_id: campaignId,
        budget: Math.round(nextBudget),
      }),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.code !== 0) {
      return { ok: false, error: data?.msg ?? "ปรับงบแคมเปญ TikTok ไม่สำเร็จ" };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "เชื่อมต่อ TikTok ไม่สำเร็จ" };
  }
}
