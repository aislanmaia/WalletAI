// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { forgetOrganization } from "../../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { InvestmentDetailPage } from "../../../../pages/InvestmentDetailPage.jsx";
import { cdb, money } from "./detailFixtures.js";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
let http;
afterEach(async () => { http?.uninstall(); clearPortfolioNotice(); await flush(); cleanup(); forgetOrganization("org-1"); forgetOrganization("org-2"); });

const INSTITUTION = { account_id: "acc-xp", name: "XP Investimentos", short_name: "XP", pending_new_money: { amount: money("0.00"), since: null, items: [] } };
const routes = () => [
  { method: "GET", match: /^\/investments\/positions\/pos-cdb$/, reply: () => ok(cdb()) },
  { method: "GET", match: /^\/investments\/institutions\//, reply: () => ok(INSTITUTION) },
];

describe("InvestmentDetailPage (isolamento por organização)", () => {
  it("trocar de organização descarta o estado local: a folha aberta não reaparece na outra org", async () => {
    http = installHttp(routes());
    const view = render(<InvestmentDetailPage organizationId="org-1" positionId="pos-cdb" />);
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Conferir valor" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    view.rerender(<InvestmentDetailPage organizationId="org-2" positionId="pos-cdb" />);
    await screen.findByRole("heading", { level: 1 });
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(http.calls.some((c) => c.method === "GET" && c.params.organization_id === "org-2")).toBe(true);
  });
});
