import { ensureWebSchema } from "@/server/db/schema";
import { query } from "@/server/db/pool";
import { evaluateUserRules, syncTikTokAccountCampaigns } from "@/server/engine/evaluator";

const globalForScheduler = globalThis as typeof globalThis & {
  __adsTtSchedulerStarted?: boolean;
  __adsTtSchedulerRunning?: boolean;
};

async function runCycle() {
  if (globalForScheduler.__adsTtSchedulerRunning) return;
  globalForScheduler.__adsTtSchedulerRunning = true;
  try {
    await ensureWebSchema();
    const activeUsers = await query<{ user_id: number }[]>(
      "SELECT DISTINCT user_id FROM tt_campaign_rules WHERE enabled = 1",
    );
    for (const row of activeUsers) {
      const accounts = await query<{ id: number }[]>(
        "SELECT id FROM tt_seller_accounts WHERE user_id = ?",
        [row.user_id],
      );
      for (const acc of accounts) {
        await syncTikTokAccountCampaigns(row.user_id, acc.id).catch(() => undefined);
      }
      await evaluateUserRules(row.user_id).catch(() => undefined);
    }
  } catch {
    // Ignore transient startup DB errors before MariaDB is ready
  } finally {
    globalForScheduler.__adsTtSchedulerRunning = false;
  }
}

export function startBotScheduler() {
  if (globalForScheduler.__adsTtSchedulerStarted) return;
  globalForScheduler.__adsTtSchedulerStarted = true;
  const intervalMs = 5 * 60 * 1000;
  setInterval(() => {
    void runCycle();
  }, intervalMs);
}
