// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, fail, historyWire, money, ok, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

// BUG-04 (seam): the previous invoice's installments reach the "Velocidade de gasto" through the invoices history
// request (include_commitments=true), exactly as the App mounts the screen. The double answers `installments_amount`
// ONLY when the request asks for it, like the real API.
let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(TODAY_DATE.getTime() + 86400000)); /* aparelho um dia à frente da organização (T22) */ });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const history = (octInstallments) => {
  const wire = historyWire();
  return { ...wire, monthly_data: wire.monthly_data.map((r) => (r.month === 10 ? { ...r, installments_amount: octInstallments } : r)) };
};
/** `pace` = what the SEPARATE include_commitments request answers (a wire, or `"fail"`); the main history never carries commitments. */
let paceAnswer;
const frame = (token = 0) => (
  <CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} isMobile={false} organizationId={ORG}
    transactionsRefreshToken={token} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />
);
function mount(pace) {
  paceAnswer = pace;
  const plain = { ...historyWire() };
  const routes = [
    { method: "GET", match: /\/invoices\/history$/, reply: (call) => (call.params.include_commitments ? (paceAnswer === "fail" ? fail(500) : ok(history(paceAnswer))) : ok(plain)) },
    ...routesFor(),
  ];
  http = installHttp(routes);
  return render(frame());
}
const text = (el) => el.textContent.replace(/ /g, " ");
const SCALE = (240 - 16 - 28); // viewBox px between the baseline and the top of the plot

async function paceBlock() {
  const block = await screen.findByTestId("pace-block");
  await within(block).findByTestId("spending-pace");
  await vi.waitFor(() => expect(text(block)).toContain("a mais que outubro"));
  return block;
}
/** Vertical gap, in reais, between the drawn lines on the day of "hoje" (day 28), read from the SVG itself. */
function drawnGap(block) {
  const paths = [...block.querySelectorAll("path")];
  const prev = paths.find((p) => p.getAttribute("stroke-width") === "2").getAttribute("d");
  const currentY = Number(block.querySelector("circle").getAttribute("cy"));
  const prevY = [...prev.matchAll(/V(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]))[1]; // 3rd point of the previous line (day 1, 10, 28, 30) = day 28
  return { raw: prevY - currentY };
}

const historyCalls = () => http.calls.filter((c) => /\/invoices\/history$/.test(c.path));

describe("Faturas: Velocidade de gasto lê as parcelas da fatura anterior num pedido à parte", () => {
  it("o histórico principal sai SEM include_commitments; o do ritmo sai com ele e 2 meses; a tela diz +R$ 473,95 e o desenho bate", async () => {
    mount(money(764.07));
    const block = await paceBlock();
    expect(historyCalls().filter((c) => c.params.include_commitments)).toHaveLength(1);
    expect(historyCalls().find((c) => c.params.include_commitments).params.months).toBe(2);
    expect(historyCalls().filter((c) => !c.params.include_commitments).length).toBeGreaterThan(0);
    expect(text(block)).toContain("Até hoje, R$ 473,95 a mais que outubro no mesmo ponto do ciclo.");
    expect(text(block)).toContain("começa nos R$ 764,07 de parcelas já garantidas");
    expect(drawnGap(block).raw / SCALE).toBeCloseTo(473.95 / 1638.25, 3);
  });

  it("o valor das parcelas da anterior vem mesmo desse pedido: com R$ 500,00, texto e desenho mudam juntos (+R$ 738,02)", async () => {
    mount(money(500));
    const block = await paceBlock();
    await vi.waitFor(() => expect(text(block)).toContain("R$ 738,02 a mais que outubro"));
    expect(drawnGap(block).raw / SCALE).toBeCloseTo(738.02 / 1638.25, 3);
  });

  it("o pedido do ritmo FALHA: a aba aparece, as duas séries ficam cruas e o apoio 'começa nos' some", async () => {
    mount("fail");
    const block = await paceBlock();
    expect(http.calls.filter((c) => /\/invoices\/history$/.test(c.path) && c.params.include_commitments).length).toBeGreaterThan(0);
    expect(screen.getByTestId("invoice-panel")).toBeTruthy();
    expect(text(block)).not.toContain("começa nos");
    expect(text(block)).toContain("R$ 473,95 a mais que outubro"); // diferença crua: 874,18 − 400,23
    expect(drawnGap(block).raw / SCALE).toBeCloseTo(473.95 / 1164.3, 3); // máximo do gráfico cru = 1.164,30
  });

  it("excluir/mover uma parcelada (o token sobe): o pedido do ritmo é refeito e a frase muda para +R$ 738,02", async () => {
    const view = mount(money(764.07));
    const block = await paceBlock();
    expect(text(block)).toContain("R$ 473,95 a mais que outubro");
    const before = historyCalls().filter((c) => c.params.include_commitments).length;
    paceAnswer = money(500); // a parcela mudou no servidor
    view.rerender(frame(1));
    await vi.waitFor(() => expect(text(screen.getByTestId("pace-block"))).toContain("R$ 738,02 a mais que outubro"));
    expect(historyCalls().filter((c) => c.params.include_commitments).length).toBe(before + 1);
    expect(drawnGap(screen.getByTestId("pace-block")).raw / SCALE).toBeCloseTo(738.02 / 1638.25, 3);
  });
});
