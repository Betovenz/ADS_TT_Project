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

function parseCookieMap(cookie: string) {
  const map: Record<string, string> = {};
  cookie.split(";").forEach((part) => {
    const [rawKey, ...valueParts] = part.trim().split("=");
    const key = rawKey?.trim();
    if (!key) return;
    map[key] = valueParts.join("=").trim();
  });
  return map;
}

function buildSignedParams(cookie: string) {
  const cookies = parseCookieMap(cookie);
  const query: Record<string, string> = {};
  const headers: Record<string, string> = {};

  if (cookies.msToken) query.msToken = cookies.msToken;
  if (cookies.tt_ticket_guard_client_data) {
    headers["Tt-Ticket-Guard-Client-Data"] = cookies.tt_ticket_guard_client_data;
  }

  const csrfToken =
    cookies["x-creative-csrf-token"] ||
    cookies.csrftoken ||
    cookies.tt_csrf_token ||
    cookies.passport_csrf_token;
  if (csrfToken) {
    headers["X-Secsdk-Csrf-Token"] = csrfToken;
    headers["X-CSRFToken"] = csrfToken;
  }

  return { query, headers };
}

function sellerHeaders(cookie: string, extra?: Record<string, string>) {
  return {
    cookie,
    origin: SELLER_ORIGIN,
    referer: `${SELLER_ORIGIN}/homepage?is_new_connect=0&shop_region=TH`,
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome Safari/537.36",
    "content-type": "application/json",
    ...extra,
  };
}

function defaultRiskInfo() {
  return {
    cookie_enabled: true,
    screen_width: 1920,
    screen_height: 1080,
    browser_language: "en-US",
    browser_name: "Mozilla",
    browser_online: true,
    browser_platform: "Win32",
    browser_version: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome Safari/537.36",
    timezone_name: "Asia/Bangkok",
  };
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

    const cookies = parseCookieMap(cookie);
    const sellerId = String(data?.data?.seller_id ?? cookies.oec_seller_id_unified_seller_env ?? "");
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
  const signed = buildSignedParams(cookie);
  Object.entries(signed.query).forEach(([k, v]) => queryString.set(k, v));

  const now = Date.now();
  const start = now - 7 * 24 * 60 * 60 * 1000;
  const body = {
    campaign_shop_automation_type: 2,
    start_time: start,
    end_time: now,
    filters: [
      {
        field: "campaign_status",
        filter_type: 0,
        in_field_values: ["delivery_ok", "not_delivery", "not_enable"],
      },
    ],
    order_field: "cost",
    order_type: 1,
    page: 1,
    page_size: 50,
    query_list: [
      "campaign_id",
      "campaign_name",
      "campaign_primary_status",
      "campaign_opt_status",
      "campaign_status",
      "campaign_budget",
      "template_ad_roas_bid",
      "lod_shop_billed_cost",
      "lod_shop_cost",
      "lod_shop_onsite_roi2_shopping_sku",
      "lod_shop_cost_per_onsite_roi2_shopping_sku",
      "lod_shop_onsite_roi2_shopping_value",
      "lod_shop_onsite_roi2_shopping",
    ],
  };

  try {
    const response = await fetch(`${SELLER_ORIGIN}${CAMPAIGN_LIST_PATH}?${queryString.toString()}`, {
      method: "POST",
      headers: sellerHeaders(cookie, signed.headers),
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.code !== 0) {
      return { ok: false, error: data?.msg ?? "ดึงรายการแคมเปญจาก TikTok ไม่สำเร็จ" };
    }

    const table = Array.isArray(data?.data?.table) ? data.data.table : [];
    const campaigns: TikTokCampaignSnapshot[] = table.map((row: Record<string, unknown>) => {
      const cost = Number(row.lod_shop_cost ?? row.lod_shop_billed_cost ?? row.cost ?? 0);
      const orders = Number(row.lod_shop_onsite_roi2_shopping_sku ?? row.sku_orders ?? 0);
      const gmv = Number(row.lod_shop_onsite_roi2_shopping_value ?? row.gross_revenue ?? 0);
      const cpa = Number(row.lod_shop_cost_per_onsite_roi2_shopping_sku ?? (orders > 0 ? cost / orders : 0));
      const roi = Number(row.lod_shop_onsite_roi2_shopping ?? (cost > 0 ? gmv / cost : 0));
      const rawStatus = String(row.campaign_status ?? row.campaign_primary_status ?? "not_enable");
      const normalizedStatus = rawStatus === "delivery_ok" ? "ACTIVE" : rawStatus === "not_enable" ? "PAUSED" : rawStatus;

      return {
        campaign_id: String(row.campaign_id ?? ""),
        campaign_name: String(row.campaign_name ?? "Untitled"),
        campaign_type: "live",
        delivery_status: normalizedStatus,
        daily_budget: Number(row.campaign_budget ?? row.budget ?? 0),
        target_roi: Number(row.template_ad_roas_bid ?? row.target_roi ?? 0),
        cost: Number(cost.toFixed(2)),
        gmv: Number(gmv.toFixed(2)),
        orders,
        cpa: Number(cpa.toFixed(2)),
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
  const cookie = cookieValue.trim();
  const queryString = new URLSearchParams({
    locale: "th",
    language: "th",
    oec_seller_id: ids.sellerId || ids.shopId,
    aadvid: ids.advertiserId,
  });
  const signed = buildSignedParams(cookie);
  Object.entries(signed.query).forEach(([k, v]) => queryString.set(k, v));

  try {
    const response = await fetch(`${SELLER_ORIGIN}${CAMPAIGN_STATUS_PATH}?${queryString.toString()}`, {
      method: "POST",
      headers: sellerHeaders(cookie, signed.headers),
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

const CREATE_PATH = "/oec_ads/shopping/v1/creation/all_ad_data/create";
const IDENTITY_LIST_PATH = "/oec_ads/shopping/v1/creation/identity_list";

export type TikTokLiveIdentity = {
  id: string;
  name: string;
  handle: string;
  identity_payload: Record<string, unknown>;
};

export async function fetchTikTokLiveIdentities(
  cookieValue: string,
  ids: { sellerId: string; shopId: string; advertiserId: string },
): Promise<{ ok: boolean; identities: TikTokLiveIdentity[]; error?: string }> {
  const cookie = cookieValue.trim();
  const sellerId = ids.sellerId || ids.shopId;
  const advId = ids.advertiserId;
  if (!cookie || !sellerId || !advId) {
    return { ok: false, identities: [], error: "ข้อมูล seller_id หรือ advertiser_id ไม่ครบ" };
  }

  const queryString = new URLSearchParams({
    locale: "th",
    language: "th",
    oec_seller_id: sellerId,
    aadvid: advId,
    shop_id: ids.shopId || sellerId,
    advertiser_id: advId,
    promotion_flow_type: "2",
  });
  const signed = buildSignedParams(cookie);
  Object.entries(signed.query).forEach(([k, v]) => queryString.set(k, v));

  try {
    const response = await fetch(`${SELLER_ORIGIN}${IDENTITY_LIST_PATH}?${queryString.toString()}`, {
      headers: sellerHeaders(cookie, signed.headers),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    const rawList = data?.data?.identity_list ?? data?.data?.list ?? [];
    if (!response.ok || !Array.isArray(rawList)) {
      return { ok: false, identities: [], error: data?.msg ?? "ดึงบัญชี Live ไม่สำเร็จ" };
    }

    const identities: TikTokLiveIdentity[] = rawList.map((item: Record<string, unknown>) => ({
      id: String(item.id ?? item.tt_uid ?? item.tt_asset_id ?? ""),
      name: String(item.name ?? item.nick_name ?? item.handle ?? "TikTok Live"),
      handle: String(item.handle ?? item.unique_id ?? ""),
      identity_payload: item,
    }));
    return { ok: true, identities };
  } catch (err) {
    return { ok: false, identities: [], error: err instanceof Error ? err.message : "ดึงบัญชี Live ไม่สำเร็จ" };
  }
}

export async function createTikTokLiveCampaign(
  cookieValue: string,
  ids: { sellerId: string; shopId: string; advertiserId: string },
  input: { campaignName: string; budget: number; roi: number; identityList: Array<Record<string, unknown>> },
): Promise<{ ok: boolean; campaignId?: string; error?: string }> {
  const cookie = cookieValue.trim();
  const sellerId = ids.sellerId || ids.shopId;
  const shopId = ids.shopId || sellerId;
  const advId = ids.advertiserId;
  if (!cookie || !sellerId || !advId) {
    return { ok: false, error: "ข้อมูล seller_id หรือ advertiser_id ไม่ครบ" };
  }

  const queryString = new URLSearchParams({
    locale: "th",
    language: "th",
    oec_seller_id: sellerId,
    aadvid: advId,
  });
  const signed = buildSignedParams(cookie);
  Object.entries(signed.query).forEach(([k, v]) => queryString.set(k, v));

  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const startTime = bkk.toISOString().slice(0, 19).replace("T", " ");

  const payload = {
    campaign_info: {
      campaign_id: "",
      campaign_name: input.campaignName,
      budget_mode: 0,
      budget: input.budget,
      gmv_roi_mode: 0,
      shop_automation_type: 2,
      shop_image_aigc_mode: 0,
    },
    ad_info: {
      name: `กลุ่มโฆษณา_${bkk.toISOString().slice(5, 16).replace(/[-T:]/g, "")}`,
      campaign_id: "",
      ad_id: "",
      inventory_flow_type: 1,
      inventory_flow: [3000],
      budget_mode: 0,
      budget: input.budget,
      roas_bid: input.roi,
      pricing: 9,
      optimize_goal: 111,
      external_action: 96,
      external_type: 304,
      promotion_flow_type: 2,
      product_source: 2,
      product_bid_type: 1,
      product_platform_id: "",
      product_video_selection_type: 1,
      shopping_inventory_type: 1,
      deep_bid_type: 108,
      flow_control_mode: 1,
      cpa_skip_first_phrase: 1,
      compensation_activity_type: 3,
      country: "TH",
      shop_id: shopId,
      shop_authorized_bc: "",
      shop_type: 1,
      custom_tz_id: "7473426712694374408",
      custom_tz_type: 2,
      start_time: startTime,
      schedule_type: 1,
      identity_list: input.identityList,
      shop_live_video_identity_list: [],
      pre_item_list: [],
      key_live_days: [],
      shop_video_filters: [],
      enable_shop_video_exclusion_filter: true,
      is_comment_disable: 0,
    },
    risk_info: defaultRiskInfo(),
  };

  try {
    const response = await fetch(`${SELLER_ORIGIN}${CREATE_PATH}?${queryString.toString()}`, {
      method: "POST",
      headers: sellerHeaders(cookie, signed.headers),
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.code !== 0) {
      return { ok: false, error: data?.msg ?? "สร้างแคมเปญ Live TikTok ไม่สำเร็จ" };
    }
    const campaignId = String(data?.data?.campaign_id ?? data?.data?.campaign_info?.campaign_id ?? "");
    return { ok: true, campaignId };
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
  const cookie = cookieValue.trim();
  const queryString = new URLSearchParams({
    locale: "th",
    language: "th",
    oec_seller_id: ids.sellerId || ids.shopId,
    aadvid: ids.advertiserId,
  });
  const signed = buildSignedParams(cookie);
  Object.entries(signed.query).forEach(([k, v]) => queryString.set(k, v));

  try {
    const response = await fetch(`${SELLER_ORIGIN}${BUDGET_UPDATE_PATH}?${queryString.toString()}`, {
      method: "POST",
      headers: sellerHeaders(cookie, signed.headers),
      body: JSON.stringify({
        campaign_id: campaignId,
        update_field: { budget: Math.round(nextBudget) },
        risk_info: defaultRiskInfo(),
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
