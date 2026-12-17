// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fail, installHttp, ok } from "../../model/__tests__/portfolioHttpDouble.js";
import { useRefetchOnPortfolioChange } from "../../model/portfolioInvalidation.js";
import { clearPortfolioNotice } from "../portfolioNotice.jsx";
import { useAlertActions } from "../useAlertActions.js";
import { avenue, cdb, snoozedItem, TODAY } from "./alertFixtures.js";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
let http;
let reloads;
afterEach(async () => { http?.uninstall(); clearPortfolioNotice(); await flush(); cleanup(); });
beforeEach(() => { reloads = 0; });

const actionReply = (action, until = null) => ({ action_id: "act-9", alert_key: "x", action, snooze_until: until, undo: { method: "POST", path: "/v1/investments/alerts/actions/act-9/undo", body: null } });
const routes = (extra = []) => [
  ...extra,
  { method: "POST", match: /\/alerts\/actions$/, reply: (call) => ok(actionReply(call.data.action, call.data.snooze_until ?? null)) },
  { method: "POST", match: /\/alerts\/actions\/[^/]+\/undo$/, reply: () => ok({ action_id: "act-9", action: "snooze", undone: true }) },
];

function Harness({ clientName = null, data = null }) {
  const actions = useAlertActions({ organizationId: "org-1", today: TODAY, clientName, data });
  useRefetchOnPortfolioChange({ organizationId: "org-1", reload: () => { reloads += 1; } });
  return (
    <div>
      <span data-testid="hidden">{[...actions.hiddenKeys].join(",")}</span>
      <button type="button" onClick={() => actions.snooze(cdb, "2026-12-22")}>snooze-cdb</button>
      <button type="button" onClick={() => actions.dismiss(avenue)}>dismiss-avenue</button>
      <button type="button" onClick={() => actions.dismiss(cdb)}>dismiss-cdb</button>
      <button type="button" onClick={() => actions.restore(snoozedItem)}>restore</button>
    </div>
  );
}
const mount = (props) => render(<Harness {...props} />);
const click = async (name) => { fireEvent.click(screen.getByRole("button", { name })); await flush(); };
const actionCalls = () => http.calls.filter((c) => /alerts\/actions$/.test(c.path));

describe("useAlertActions", () => {
  it("adiar: manda a chave do aviso e o `until` do servidor, esconde o aviso, relê a carteira e avisa com Desfazer", async () => {
    http = installHttp(routes());
    mount();
    await click("snooze-cdb");
    expect(actionCalls()[0].data).toEqual({ alert_key: cdb.alert_key, action: "snooze", snooze_until: "2026-12-22" });
    expect(actionCalls()[0].params.organization_id).toBe("org-1");
    expect(screen.getByTestId("hidden").textContent).toBe(cdb.alert_key);
    expect(reloads).toBe(1);
    expect(await screen.findByText("Aviso adiado para 22/12.")).toBeInTheDocument();
  });

  it("na conta da cliente o aviso diz de quem é", async () => {
    http = installHttp(routes());
    mount({ clientName: "Camila" });
    await click("snooze-cdb");
    expect(await screen.findByText("Aviso adiado para 22/12 na conta de Camila.")).toBeInTheDocument();
  });

  it("Desfazer passa pela rota de desfazer do aviso e o aviso volta à lista", async () => {
    http = installHttp(routes());
    mount();
    await click("snooze-cdb");
    fireEvent.click(await screen.findByRole("button", { name: /Desfazer/ }));
    await waitFor(() => expect(http.count(/alerts\/actions\/act-9\/undo$/)).toBe(1));
    await flush();
    expect(screen.getByTestId("hidden").textContent).toBe("");
    expect(http.calls.find((c) => /act-9\/undo/.test(c.path)).params.organization_id).toBe("org-1");
  });

  it("dispensar: vencimento e sem atualizar têm textos diferentes", async () => {
    http = installHttp(routes());
    mount();
    await click("dismiss-cdb");
    expect(actionCalls().at(-1).data).toEqual({ alert_key: cdb.alert_key, action: "dismiss" });
    expect(await screen.findByText("Aviso do CDB XP 110% do CDI dispensado.")).toBeInTheDocument();
    await click("dismiss-avenue");
    expect(await screen.findByText("Aviso dispensado: Avenue. Volta se passar mais um mês sem conferir.")).toBeInTheDocument();
  });

  it("falha 5xx: o aviso volta para a lista e diz “Não foi possível salvar”", async () => {
    http = installHttp(routes([{ method: "POST", match: /\/alerts\/actions$/, reply: () => fail(500) }]));
    mount();
    await click("dismiss-cdb");
    expect(screen.getByTestId("hidden").textContent).toBe("");
    expect(await screen.findByText("Não foi possível salvar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desfazer/ })).toBeNull();
  });

  it("409 ALERT_NOT_ACTIVE: texto próprio e a carteira é relida (o aviso já mudou)", async () => {
    http = installHttp(routes([{ method: "POST", match: /\/alerts\/actions$/, reply: () => fail(409, { error: "ALERT_NOT_ACTIVE", params: {} }) }]));
    mount();
    await click("dismiss-cdb");
    expect(await screen.findByText("Este aviso já mudou. A lista foi atualizada.")).toBeInTheDocument();
    expect(reloads).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("hidden").textContent).toBe("");
  });

  it("422 SNOOZE_DATE_INVALID: “Escolha uma das datas da lista.” e relê", async () => {
    http = installHttp(routes([{ method: "POST", match: /\/alerts\/actions$/, reply: () => fail(422, { error: "SNOOZE_DATE_INVALID", params: {} }) }]));
    mount();
    await click("snooze-cdb");
    expect(await screen.findByText("Escolha uma das datas da lista.")).toBeInTheDocument();
    expect(reloads).toBeGreaterThanOrEqual(1);
  });

  it("toque duplo no mesmo aviso grava uma vez só", async () => {
    http = installHttp(routes());
    mount();
    fireEvent.click(screen.getByRole("button", { name: "dismiss-cdb" }));
    fireEvent.click(screen.getByRole("button", { name: "dismiss-cdb" }));
    await flush();
    expect(actionCalls()).toHaveLength(1);
  });

  it("trazer de volta: chama a rota de desfazer do adiamento, avisa “Aviso de volta.” e o Desfazer adia de novo para a mesma data", async () => {
    http = installHttp(routes());
    mount();
    await click("restore");
    expect(http.calls.find((c) => /alerts\/actions\/act-1\/undo$/.test(c.path))).toBeTruthy();
    expect(await screen.findByText("Aviso de volta.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await waitFor(() => expect(actionCalls()).toHaveLength(1));
    expect(actionCalls()[0].data).toEqual({ alert_key: cdb.alert_key, action: "snooze", snooze_until: "2026-12-22" });
  });

  it("trazer de volta com falha: mantém o adiamento e avisa", async () => {
    http = installHttp(routes([{ method: "POST", match: /\/alerts\/actions\/act-1\/undo$/, reply: () => fail(500) }]));
    mount();
    await click("restore");
    expect(await screen.findByText("Não foi possível salvar")).toBeInTheDocument();
  });

  it("trazer de volta devolve o aviso à lista (sai de hiddenKeys)", async () => {
    http = installHttp(routes());
    mount();
    await click("snooze-cdb");
    expect(screen.getByTestId("hidden").textContent).toBe(cdb.alert_key);
    await click("restore");
    expect(screen.getByTestId("hidden").textContent).toBe("");
  });

  it("dados novos da carteira (nova leitura) limpam os avisos escondidos", async () => {
    http = installHttp(routes());
    const first = { alerts: [cdb] };
    const { rerender } = render(<Harness data={first} />);
    await click("snooze-cdb");
    expect(screen.getByTestId("hidden").textContent).toBe(cdb.alert_key);
    rerender(<Harness data={{ alerts: [] }} />);
    await flush();
    expect(screen.getByTestId("hidden").textContent).toBe("");
  });
});
