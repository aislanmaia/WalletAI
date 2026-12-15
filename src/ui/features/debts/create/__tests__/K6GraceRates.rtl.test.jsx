// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CompletePreview } from "../CompletePreview.jsx";
import { QuickReview } from "../QuickReview.jsx";
import { fixtures } from "./createHarness.js";

afterEach(cleanup);
const clone = (x) => JSON.parse(JSON.stringify(x));
const spec = (id) => document.querySelector(`[data-spec="${id}"]`);
const OWNER = fixtures.preview_grace_implied_rate;
const completeState = { amortization: "price", rateText: "2,65", ratePeriod: "month", rateBasis: "effective", paymentSource: "contract" };
const mountComplete = (data, isMobile = false) =>
  render(<CompletePreview preview={{ status: "ready", data }} state={completeState} name="Consignado" currency="BRL" isMobile={isMobile} />);

describe("K6 bloco 1: carência e as duas taxas na prévia completa", () => {
  it("caso do Owner: linha da carência, as duas taxas e o aviso (desktop)", () => {
    mountComplete(OWNER);
    expect(spec("K6-GRACE").textContent).toBe("Carência: 57 dias · R$ 5.202,70 de juros somados ao saldo");
    expect(spec("K6-RATE-CONTRACT").textContent).toBe("Taxa do contrato: 2,65% a.m.");
    expect(spec("K6-RATE-USED").textContent).toBe("Taxa que fecha com a parcela: 2,68% a.m.");
    expect(spec("K6-RATE-INFO").textContent).toBe("A parcela do contrato vale. O Fincla calcula a taxa que chega nela com as datas informadas; a diferença costuma ser seguro ou tarifa embutidos no contrato.");
  });

  it("celular: “Carência de 57 dias · +R$ 5.202,70”", () => {
    mountComplete(OWNER, true);
    expect(spec("K6-GRACE").textContent).toBe("Carência de 57 dias · +R$ 5.202,70");
  });

  it("sem taxa do contrato: uma linha só, sem aviso", () => {
    const data = clone(OWNER);
    data.rates.contract = null;
    mountComplete(data);
    expect(spec("K6-RATE-USED").textContent).toBe("Taxa calculada pela parcela: 2,68% a.m.");
    expect(spec("K6-RATE-CONTRACT")).toBeNull();
    expect(spec("K6-RATE-INFO")).toBeNull();
  });

  it("sem carência e com a taxa do contrato usada: nada aparece", () => {
    const data = clone(OWNER);
    data.grace = null;
    data.rates = { contract: data.rates.contract, used: data.rates.contract, used_source: "contract" };
    mountComplete(data);
    for (const id of ["K6-GRACE", "K6-RATE-CONTRACT", "K6-RATE-USED", "K6-RATE-INFO"]) expect(spec(id), id).toBeNull();
  });

  it("juros da carência ausentes viram “—”, nunca zero", () => {
    const data = clone(OWNER);
    data.grace.capitalized_interest = null;
    mountComplete(data);
    expect(spec("K6-GRACE").textContent).toBe("Carência: 57 dias · — de juros somados ao saldo");
    expect(spec("K6-GRACE").textContent).not.toMatch(/0,00/);
  });

  it("taxa usada ausente com origem calculada mostra “—”", () => {
    const data = clone(OWNER);
    data.rates.used = null;
    mountComplete(data);
    expect(spec("K6-RATE-USED").textContent).toBe("Taxa que fecha com a parcela: —");
  });
});

describe("K6 bloco 1: a revisão do cadastro rápido", () => {
  it("mostra a carência e as taxas que o E3 devolve", () => {
    const state = { type: "payroll_loan", name: "Consignado", counterparty: "", installmentText: "3.189,83", remainingText: "84", nextDue: "2027-02-26", balanceText: "", dontKnowBalance: true, settlementMode: "auto", currency: "BRL" };
    render(<QuickReview state={state} preview={{ status: "ready", data: OWNER }} accountName="Conta principal" candidate={null} isMobile={false} currency="BRL" onGoTo={() => {}} onUseRate={() => {}} onDropRate={() => {}} />);
    expect(spec("K6-GRACE").textContent).toContain("Carência: 57 dias");
    expect(spec("K6-RATE-USED").textContent).toBe("Taxa que fecha com a parcela: 2,68% a.m.");
  });
});
