// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
  it("trocar de investimento descarta o estado local: a folha aberta não reaparece no outro", async () => {
    http = installHttp([...routes(), { method: "GET", match: /^\/investments\/positions\/pos-other$/, reply: () => ok({ ...cdb(), position_id: "pos-other", name: "LCI Outro" }) }]);
    const view = render(<InvestmentDetailPage organizationId="org-1" positionId="pos-cdb" onNavigate={() => {}} />);
    await screen.findByRole("heading", { level: 1, name: "CDB XP 110% do CDI" });
    fireEvent.click(screen.getByRole("button", { name: "Conferir valor" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    view.rerender(<InvestmentDetailPage organizationId="org-1" positionId="pos-other" onNavigate={() => {}} />);
    await screen.findByRole("heading", { level: 1, name: "LCI Outro" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(view.container.querySelector("[data-page='investment-detail']")).toHaveAttribute("data-position-id", "pos-other");
  });

  it("A5: trocar de organização vai para /investments (uma vez) e nunca mostra o 404 da outra org", async () => {
    http = installHttp(routes());
    const onNavigate = vi.fn();
    const view = render(<InvestmentDetailPage organizationId="org-1" positionId="pos-cdb" onNavigate={onNavigate} />);
    await screen.findByRole("heading", { level: 1 });
    expect(onNavigate).not.toHaveBeenCalled();
    http.uninstall();
    http = installHttp([{ method: "GET", match: /^\/investments\/positions\//, reply: () => ({ status: 404, data: { error: "POSITION_NOT_FOUND", params: {} } }) }]);
    view.rerender(<InvestmentDetailPage organizationId="org-2" positionId="pos-cdb" onNavigate={onNavigate} />);
    await flush();
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith("/investments");
    expect(screen.queryByText("Este investimento não existe mais.")).toBeNull();
    expect(http.calls.filter((c) => c.params.organization_id === "org-2")).toHaveLength(0);
  });
});
