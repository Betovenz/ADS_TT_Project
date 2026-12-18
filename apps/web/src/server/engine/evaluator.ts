import { query } from "@/server/db/pool";
import { fetchTikTokCampaigns, updateTikTokCampaignBudget, updateTikTokCampaignStatus } from "@/server/tiktok/client";

type AccountRow = {
  id: number;
  seller_id: string | null;
  shop_id: string | null;
  advertiser_id: string | null;
  cookie_value: string;
};

type CampaignRow = {
  id: number;
  tt_account_id: number;
  campaign_id: string;
  campaign_name: string;
  delivery_status: string;
  daily_budget: string | number;
  cost: string | number;
  orders: number;
  cpa: string | number;
  roi: string | number;
};

type RuleRow = {
  id: number;
  tt_account_id: number;
  name: string;
  rule_type: "stop_loss" | "scale_budget";
  target_campaign_id: string | null;
  condition_json: string | Record<string, unknown>;
  action_json: string | Record<string, unknown>;
  cooldown_minutes: number;
  dry_run: number;
  enabled: number;
  last_run_at: Date | string | null;
};

function parseJson(val: string | Record<string, unknown>): Record<string, unknown> {
  if (typeof val === "object" && val !== null) return val;
  try {
    return JSON.parse(String(val)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function writeLog(userId: number, ruleId: number | null, level: string, action: string, message: string) {
  await query(
    "INSERT INTO tt_bot_logs (user_id, rule_id, level, action, message) VALUES (?, ?, ?, ?, ?)",
    [userId, ruleId, level, action, message],
  );
}

export async function syncTikTokAccountCampaigns(userId: number, ttAccountId: number) {
  const accounts = await query<AccountRow[]>(
    "SELECT id, seller_id, shop_id, advertiser_id, cookie_value FROM tt_seller_accounts WHERE id = ? AND user_id = ? LIMIT 1",
    [ttAccountId, userId],
  );
  if (accounts.length === 0) return { ok: false, error: "ไม่พบร้านค้า TikTok", synced: 0 };

  const acc = accounts[0];
  const fetched = await fetchTikTokCampaigns(acc.cookie_value, {
    sellerId: acc.seller_id ?? "",
    shopId: acc.shop_id ?? "",
    advertiserId: acc.advertiser_id ?? "",
  });

  if (!fetched.ok || !fetched.campaigns) {
    await writeLog(userId, null, "error", "sync_campaigns", fetched.error ?? "Sync failed");
    return { ok: false, error: fetched.error ?? "Sync failed", synced: 0 };
  }

  for (const camp of fetched.campaigns) {
    await query(
      `INSERT INTO tt_campaign_snapshots
        (user_id, tt_account_id, campaign_id, campaign_name, campaign_type, delivery_status, daily_budget, target_roi, cost, gmv, orders, cpa, roi)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
        campaign_name = VALUES(campaign_name),
        delivery_status = VALUES(delivery_status),
        daily_budget = VALUES(daily_budget),
        target_roi = VALUES(target_roi),
        cost = VALUES(cost),
        gmv = VALUES(gmv),
        orders = VALUES(orders),
        cpa = VALUES(cpa),
        roi = VALUES(roi)`,
      [
        userId,
        acc.id,
        camp.campaign_id,
        camp.campaign_name,
        camp.campaign_type,
        camp.delivery_status,
        camp.daily_budget,
        camp.target_roi,
        camp.cost,
        camp.gmv,
        camp.orders,
        camp.cpa,
        camp.roi,
      ],
    );
  }

  await query("UPDATE tt_seller_accounts SET last_checked_at = NOW() WHERE id = ?", [acc.id]);
  return { ok: true, synced: fetched.campaigns.length };
}

export async function evaluateUserRules(userId: number) {
  const rules = await query<RuleRow[]>(
    "SELECT * FROM tt_campaign_rules WHERE user_id = ? AND enabled = 1 ORDER BY id ASC",
    [userId],
  );

  let checked = 0;
  let triggered = 0;
  let skippedCooldown = 0;

  for (const rule of rules) {
    if (rule.last_run_at) {
      const elapsedMs = Date.now() - new Date(rule.last_run_at).getTime();
      if (elapsedMs < rule.cooldown_minutes * 60 * 1000) {
        skippedCooldown += 1;
        continue;
      }
    }

    const accounts = await query<AccountRow[]>(
      "SELECT id, seller_id, shop_id, advertiser_id, cookie_value FROM tt_seller_accounts WHERE id = ? AND user_id = ? LIMIT 1",
      [rule.tt_account_id, userId],
    );
    if (accounts.length === 0) continue;
    const acc = accounts[0];
    const ids = { sellerId: acc.seller_id ?? "", shopId: acc.shop_id ?? "", advertiserId: acc.advertiser_id ?? "" };

    const campaigns = await query<CampaignRow[]>(
      rule.target_campaign_id
        ? "SELECT * FROM tt_campaign_snapshots WHERE user_id = ? AND tt_account_id = ? AND campaign_id = ?"
        : "SELECT * FROM tt_campaign_snapshots WHERE user_id = ? AND tt_account_id = ?",
      rule.target_campaign_id ? [userId, rule.tt_account_id, rule.target_campaign_id] : [userId, rule.tt_account_id],
    );

    const cond = parseJson(rule.condition_json);
    const act = parseJson(rule.action_json);

    for (const camp of campaigns) {
      checked += 1;
      const cost = Number(camp.cost ?? 0);
      const orders = Number(camp.orders ?? 0);
      const cpa = Number(camp.cpa ?? 0);
      const roi = Number(camp.roi ?? 0);
      const dailyBudget = Number(camp.daily_budget ?? 0);
      const isActive = camp.delivery_status.toUpperCase().includes("ACTIVE") || camp.delivery_status.toUpperCase().includes("DELIVERING");

      if (rule.rule_type === "stop_loss" && isActive) {
        const minSpend = Number(cond.min_spend ?? 0);
        const maxOrders = Number(cond.max_orders ?? 0);
        const maxCpa = Number(cond.max_cpa ?? 0);

        const hitNoOrders = cost >= minSpend && orders <= maxOrders;
        const hitHighCpa = maxCpa > 0 && cost >= minSpend && cpa > maxCpa;

        if (hitNoOrders || hitHighCpa) {
          triggered += 1;
          if (rule.dry_run) {
            await writeLog(userId, rule.id, "info", "dry_run_pause", `[DRY-RUN] กฎ "${rule.name}" จะสั่งหยุด "${camp.campaign_name}" (Cost: ${cost}, Orders: ${orders}, CPA: ${cpa})`);
          } else {
            const res = await updateTikTokCampaignStatus(acc.cookie_value, ids, camp.campaign_id, 2);
            if (res.ok) {
              await query("UPDATE tt_campaign_snapshots SET delivery_status = 'PAUSED' WHERE id = ?", [camp.id]);
              await writeLog(userId, rule.id, "warning", "pause_campaign", `กฎ "${rule.name}" สั่งหยุด "${camp.campaign_name}" สำเร็จ (Cost: ${cost}, CPA: ${cpa})`);
            } else {
              await writeLog(userId, rule.id, "error", "pause_campaign", `กฎ "${rule.name}" สั่งหยุด "${camp.campaign_name}" ไม่สำเร็จ: ${res.error}`);
            }
          }
        }
      }

      if (rule.rule_type === "scale_budget" && isActive && dailyBudget > 0) {
        const minOrders = Number(cond.min_orders ?? 1);
        const minRoi = Number(cond.min_roi ?? 0);
        const maxCpa = Number(cond.max_cpa ?? 0);
        const scalePercent = Number(act.scale_percent ?? 20);
        const maxBudget = Number(act.max_daily_budget ?? 10000);

        const roiOk = minRoi <= 0 || roi >= minRoi;
        const cpaOk = maxCpa <= 0 || (cpa > 0 && cpa <= maxCpa);

        if (orders >= minOrders && roiOk && cpaOk) {
          const nextBudget = Math.min(maxBudget, Math.round(dailyBudget * (1 + scalePercent / 100)));
          if (nextBudget > dailyBudget) {
            triggered += 1;
            if (rule.dry_run) {
              await writeLog(userId, rule.id, "info", "dry_run_scale", `[DRY-RUN] กฎ "${rule.name}" จะเพิ่มงบ "${camp.campaign_name}" จาก ${dailyBudget} -> ${nextBudget}`);
            } else {
              const res = await updateTikTokCampaignBudget(acc.cookie_value, ids, camp.campaign_id, nextBudget);
              if (res.ok) {
                await query("UPDATE tt_campaign_snapshots SET daily_budget = ? WHERE id = ?", [nextBudget, camp.id]);
                await writeLog(userId, rule.id, "success", "scale_budget", `กฎ "${rule.name}" เพิ่มงบ "${camp.campaign_name}" จาก ${dailyBudget} -> ${nextBudget} สำเร็จ`);
              } else {
                await writeLog(userId, rule.id, "error", "scale_budget", `กฎ "${rule.name}" เพิ่มงบไม่สำเร็จ: ${res.error}`);
              }
            }
          }
        }
      }
    }

    await query("UPDATE tt_campaign_rules SET last_run_at = NOW() WHERE id = ?", [rule.id]);
  }

  return { checked, triggered, skippedCooldown };
}
