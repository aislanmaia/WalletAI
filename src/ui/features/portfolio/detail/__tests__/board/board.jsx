import React from "react";
import { createRoot } from "react-dom/client";

import "../../../../../app-shell.css";
import "../../../../../injectFonts";
import { T } from "../../../../../tokens";
import { installHttp, ok, fail, hold } from "../../../model/__tests__/portfolioHttpDouble.js";
import { InvestmentDetailScreen } from "../../InvestmentDetailScreen.jsx";
import { cdb, itub4, money } from "../detailFixtures.js";

/**
 * Prancha de captura do T4 (só para medir paridade): a tela real com a API simulada no navegador, com os MESMOS dados da
 * prancha `Onda2Detalhe` (CDB com 4 conferências e dinheiro novo na XP; ITUB4 com 1). `?view=cdb|itub4|error|loading|notfound`,
 * `&sheet=1` abre a folha “Conferir valor”. Largura < 800 = celular. A área de conteúdo imita a casca (computador: 1440 − 195 de
 * menu, margens de 32; celular: margens de 14).
 */
const params = new URLSearchParams(window.location.search);
const view = params.get("view") ?? "cdb";
const isMobile = window.innerWidth < 800;
const position = view === "itub4" ? itub4() : cdb();
const institution = { account_id: "acc-xp", name: "XP Investimentos", short_name: "XP", pending_new_money: { amount: money("1000.00"), since: "2026-12-05", items: [] } };
const reply = view === "error" ? () => fail(500, { error: "BOOM", params: {} }) : view === "loading" ? hold().reply : view === "notfound" ? () => fail(404, { error: "POSITION_NOT_FOUND", params: {} }) : () => ok(position);
installHttp([
  { method: "GET", match: /^\/investments\/positions\//, reply },
  { method: "GET", match: /^\/investments\/institutions\//, reply: () => ok(institution) },
]);

const frame = isMobile ? { padding: "16px 14px 40px" } : { marginLeft: 195, padding: "20px 32px 40px" };

function Board() {
  React.useEffect(() => {
    // `?sheet=1` abre a folha “Conferir valor”; `?box=1` abre o ⓘ do “por mês” (quadro do celular).
    const pick = params.get("sheet") === "1" ? (b) => b.textContent.trim() === "Conferir valor" : params.get("box") === "1" ? (b, i, all) => b.getAttribute("aria-label") === "Por que sem dados?" && all.filter((x) => x.getAttribute("aria-label") === "Por que sem dados?")[0] === b : null;
    if (!pick) return undefined;
    const timer = setInterval(() => {
      const all = [...document.querySelectorAll("button")];
      const button = all.find((b, i) => pick(b, i, all));
      if (button) { clearInterval(timer); button.click(); }
    }, 100);
    return () => clearInterval(timer);
  }, []);
  return (
    <div style={{ background: T.bg, minHeight: "100vh", ...frame }}>
      <InvestmentDetailScreen isMobile={isMobile} organizationId="org-board" positionId={position.position_id} onNavigate={() => {}} />
    </div>
  );
}

createRoot(document.getElementById("root")).render(<Board />);
