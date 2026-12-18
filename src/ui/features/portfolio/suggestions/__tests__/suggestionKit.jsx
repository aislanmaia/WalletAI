import { act } from "@testing-library/react";

import list from "../../../../../api/__fixtures__/investments/suggestions_list.json";

export const clone = (value) => JSON.parse(JSON.stringify(value));
export const brl = (amount) => ({ amount, currency: "BRL" });
export const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

export const ORG = "org-camila";
export const TODAY = "2026-12-18";

/** The institutions of E1 as the suggestion screens read them (XP with 5.000,00 parked, Avenue in USD). */
export const XP = { account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL", idle_cash: brl("5000.00"), value: brl("68000.00") };
export const NUBANK = { account_id: "a-nu", name: "Nubank", short_name: "Nubank", currency: "BRL", idle_cash: null, value: brl("12098.40") };
export const AVENUE = { account_id: "a-av", name: "Avenue", short_name: "Avenue", currency: "USD", idle_cash: null, value: { amount: "1741.20", currency: "USD" } };
export const INSTITUTIONS = [XP, NUBANK, AVENUE];

export const OPEN = list.find((c) => c.status === "open");
export const DONE = list.find((c) => c.status === "done");
export const DISMISSED = list.find((c) => c.status === "dismissed");
export const LIST = list;

export const undoOf = (method, path, body = null) => ({ method, path, body });
