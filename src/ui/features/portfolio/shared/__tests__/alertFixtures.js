import { money } from "./testKit.jsx";

export const TODAY = "2026-12-15";

export const cdb = {
  alert_key: "maturity:p1:2027-01-09",
  kind: "maturity",
  subject_id: "p1",
  cycle_key: "2027-01-09",
  params: { position_id: "p1", position_name: "CDB XP 110% do CDI", account_id: "a1", account_name: "XP Investimentos", account_short_name: "XP", maturity_on: "2027-01-09", days_left: 25, status: "upcoming", value: money("34180.42"), checked_on: "2026-11-30" },
  open_target: { type: "position", id: "p1" },
  snooze_options: [
    { code: "in_7_days", until: "2026-12-22" },
    { code: "week_before_maturity", until: "2027-01-02" },
    { code: "on_maturity", until: "2027-01-09" },
  ],
};

export const avenue = {
  alert_key: "stale:a5:2026-11",
  kind: "stale",
  subject_id: "a5",
  cycle_key: "2026-11",
  params: { account_id: "a5", account_name: "Avenue Securities", account_short_name: "Avenue", missing_month: "2026-11", last_value: money("1741.20", "USD"), last_checked_on: "2026-10-31", days_since: 45 },
  open_target: { type: "institution", id: "a5" },
  snooze_options: [
    { code: "in_7_days", until: "2026-12-22" },
    { code: "end_of_month", until: "2026-12-31" },
  ],
};

export const snoozedItem = { action_id: "act-1", alert: cdb, snooze_until: "2026-12-22" };
