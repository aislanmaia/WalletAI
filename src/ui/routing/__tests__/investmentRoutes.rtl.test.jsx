// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { readFileSync } from "node:fs";
import nodePath from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O `App` real não está sob teste: um substituto entrega o mapa `pages` (como o `App`), um marcador por segmento da Carteira.
vi.mock("../../App.jsx", async () => {
  const { Outlet, useLocation } = await import("@tanstack/react-router");
  const { FinclaPageContext } = await import("../finclaPageContext.jsx");
  const { accountRouteParams, investmentRouteParams } = await import("../appSegments.js");
  const Marker = ({ name }) => {
    const { pathname } = useLocation();
    const inv = investmentRouteParams(pathname);
    return <div data-testid="page" data-name={name} data-position={inv.positionId ?? ""} data-mode={inv.mode ?? ""} data-idle-account={inv.accountId ?? ""} data-account={accountRouteParams(pathname).accountId ?? ""} />;
  };
  const names = ["investments", "portfolioCheck", "idleDeclaration", "investmentDetail", "accountDetail", "accounts", "statementReconciliation"];
  const pages = Object.fromEntries(names.map((name) => [name, <Marker key={name} name={name} />]));
  return { default: () => <FinclaPageContext.Provider value={{ pages }}><Outlet /></FinclaPageContext.Provider> };
});
import { finclaRouter } from "../finclaRouter.jsx";

async function open(url) {
  window.localStorage.setItem("auth_token", "token");
  const history = createMemoryHistory({ initialEntries: [url] });
  finclaRouter.update({ ...finclaRouter.options, history });
  await finclaRouter.load();
  render(<RouterProvider router={finclaRouter} />);
  await act(async () => { await finclaRouter.load(); });
}
const shown = () => screen.queryByTestId("page");
const routerSaysNotFound = () => finclaRouter.state.matches.some((m) => m.status === "notFound") || finclaRouter.state.statusCode === 404;

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("rotas da Carteira (SPEC-telas A7)", () => {
  it.each([
    ["/investments", "investments"],
    ["/investments/check", "portfolioCheck"],
    ["/investments/idle/acc-1", "idleDeclaration"],
    ["/investments/pos-1", "investmentDetail"],
    ["/accounts/acc-1", "accountDetail"],
    ["/accounts", "accounts"],
  ])("%s abre %s", async (url, name) => {
    await open(url);
    expect(shown()?.dataset.name).toBe(name);
    expect(routerSaysNotFound()).toBe(false);
  });

  it("o id vem do caminho: investimento, conta de 'O que tem aqui?' e conta do detalhe", async () => {
    await open("/investments/pos-1");
    expect(shown()?.dataset.position).toBe("pos-1");
    cleanup();
    await open("/investments/idle/acc-1");
    expect(shown()?.dataset.idleAccount).toBe("acc-1");
    cleanup();
    await open("/accounts/acc-9");
    expect(shown()?.dataset.account).toBe("acc-9");
  });

  it.each(["quick", "complete"])("/investments/new/%s abre o cadastro dentro da rota persistente da lista", async (mode) => {
    await open(`/investments/new/${mode}`);
    expect(shown()?.dataset.name).toBe("investments");
    expect(shown()?.dataset.mode).toBe(mode);
  });

  it("trocar entre /investments ↔ /investments/new/quick ↔ complete nunca desmonta a lista de trás", async () => {
    await open("/investments");
    const node = shown();
    expect(node?.dataset.mode).toBe("");
    for (const [to, mode] of [["/investments/new/quick", "quick"], ["/investments/new/complete", "complete"], ["/investments", ""]]) {
      await act(async () => { await finclaRouter.navigate({ to }); });
      expect(shown()).toBe(node);
      expect(shown()?.dataset.mode).toBe(mode);
    }
  });

  it.each(["/investments/new", "/investments/new/other", "/investments/new/quick/extra", "/investments/idle", "/investments/check/x", "/investments/pos-1/extra"])(
    "%s não é tela (new, check e idle nunca viram investimento)", async (url) => {
      await open(url);
      expect(shown(), url).toBeNull();
      expect(routerSaysNotFound(), url).toBe(true);
    },
  );

  it("conciliar extrato continua na própria rota, e não no detalhe da conta", async () => {
    await open("/accounts/acc-1/reconcile");
    expect(shown()?.dataset.name).toBe("statementReconciliation");
  });

  it.each(["/investments", "/investments/new/quick", "/investments/check", "/investments/idle/a", "/investments/p", "/accounts/a"])(
    "sem sessão, %s pede login (mesma guarda das outras telas)", async (url) => {
      window.localStorage.clear();
      const history = createMemoryHistory({ initialEntries: [url] });
      finclaRouter.update({ ...finclaRouter.options, history });
      await act(async () => { await finclaRouter.load(); });
      render(<RouterProvider router={finclaRouter} />);
      await act(async () => { await finclaRouter.load(); });
      expect(shown()).toBeNull();
      expect(finclaRouter.state.location.pathname).not.toMatch(/^\/(investments|accounts)/);
    },
  );

  it("o App registra os seis esqueletos no mapa `pages` com isMobile e organização", () => {
    const app = readFileSync(nodePath.resolve(__dirname, "../../App.jsx"), "utf8");
    expect(app).toMatch(/\binvestments:\s*<InvestmentsPage\b[^>]*isMobile=\{isMobile\}[^>]*organizationId=\{account\.organizationId\}[^>]*createMode=\{investmentRouteParams\(pathname\)\.mode\}/);
    for (const [key, comp] of [["portfolioCheck", "PortfolioCheckPage"], ["idleDeclaration", "IdleDeclarationPage"], ["investmentDetail", "InvestmentDetailPage"], ["accountDetail", "AccountDetailPage"]]) {
      expect(app).toMatch(new RegExp(`\\b${key}:\\s*<${comp}\\b[^>]*isMobile=\\{isMobile\\}[^>]*organizationId=\\{account\\.organizationId\\}`));
    }
  });
});
