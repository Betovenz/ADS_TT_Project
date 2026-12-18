export type TtAccount = {
  id: number;
  account_name: string;
  seller_id: string | null;
  shop_id: string | null;
  advertiser_id: string | null;
  cookie_status: string;
  last_checked_at?: string | null;
};

export type TtCampaign = {
  id: number;
  tt_account_id: number;
  campaign_id: string;
  campaign_name: string;
  campaign_type: string;
  delivery_status: string;
  daily_budget: string | number;
  target_roi: string | number;
  cost: string | number;
  gmv: string | number;
  orders: number;
  cpa: string | number;
  roi: string | number;
  synced_at: string;
};

export type TtRule = {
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
  last_run_at: string | null;
};

export type TtLog = {
  id: number;
  rule_id: number | null;
  level: string;
  action: string;
  message: string;
  created_at: string;
};
