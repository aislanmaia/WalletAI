import React from "react";
import { createRoot } from "react-dom/client";

import "../../../../../app-shell.css";
import "../../../../../injectFonts";
import { T } from "../../../../../tokens";
import { installHttp, ok, fail, hold } from "../../../model/__tests__/portfolioHttpDouble.js";
import { PortfolioHomeScreen } from "../../PortfolioHomeScreen.jsx";
import { EMPTY, base, noQuote } from "../homeHarness.jsx";

/**
 * Prancha de captura da T1 (só para medir paridade): a tela real com a API simulada no navegador (mesmo dublê dos testes).
 * `?view=active|noquote|empty|error|loading|answered` escolhe o estado; largura < 800 = celular. A área de conteúdo imita a casca
 * (computador: 1440 − 195 de menu, margens de 32; celular: margens de 14).
 */
const params = new URLSearchParams(window.location.search);
const view = params.get("view") ?? "active";
const isMobile = window.innerWidth < 800;

function answered() {
  const copy = JSON.parse(JSON.stringify(base));
  Object.assign(copy.year.by_currency[0], { gain: { amount: "2780.95", currency: "BRL" }, percent: "3.20", reason: null, missing_answers: [] });
  copy.new_money_year.by_currency[0].amount = { amount: "9300.00", currency: "BRL" };
  return copy;
}
const data = view === "noquote" ? noQuote() : view === "empty" ? EMPTY : view === "answered" ? answered() : base;
const reply = view === "error" ? () => fail(500, { detail: "x" }) : view === "loading" ? hold().reply : () => ok(data);
installHttp([{ method: "GET", match: /^\/investments$/, reply }]);

const frame = isMobile
  ? { padding: "0 14px 40px" }
  : { marginLeft: 195, padding: "20px 32px 40px" };

createRoot(document.getElementById("root")).render(
  <div style={{ background: T.bg, minHeight: "100vh", ...frame }}>
    <PortfolioHomeScreen isMobile={isMobile} organizationId="org-board" navigate={() => {}} />
  </div>,
);
