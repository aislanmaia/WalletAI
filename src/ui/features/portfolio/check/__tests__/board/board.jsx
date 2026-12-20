import React from "react";
import { createRoot } from "react-dom/client";

import "../../../../../app-shell.css";
import "../../../../../injectFonts";
import { mainScrollStyle } from "../../../../../layouts/mainScroll.js";
import { T } from "../../../../../tokens";
import { PortfolioCheckPage } from "../../../../../pages/PortfolioCheckPage.jsx";
import { fail, installHttp, ok, hold } from "../../../model/__tests__/portfolioHttpDouble.js";
import { ROWS, draftOf, money, serverPreview } from "../checkFixtures.js";

/**
 * Prancha de captura do T6 (só para medir paridade): a tela real com a API simulada no navegador (o mesmo dublê dos
 * testes) e os dados da prancha Onda 3. `?view=` escolhe o estado; largura < 800 = celular. A área de conteúdo imita a
 * casca (computador: 1440 − 195 de menu, margens de 32; celular: `mainScrollStyle`, barra de baixo de 76).
 */
const params = new URLSearchParams(window.location.search);
const view = params.get("view") ?? "idle";
const isMobile = window.innerWidth < 800;
const gate = hold();
/** `view=drop`: o servidor avisa que o valor do Nubank caiu para um décimo (R-CF11). */
function preview(call) {
  const base = serverPreview(call.data, ROWS);
  if (view !== "drop") return ok(base);
  const warn = { code: "VALUE_DROP_UNUSUAL", params: { previous: money("12098.40"), ratio: "0.10" } };
  return ok({ ...base, rows: base.rows.map((r) => (r.account_id === "a-nu" && r.complete ? { ...r, warnings: [warn] } : r)) });
}
installHttp([
  { method: "GET", match: /checks\/draft/, reply: view === "loading" ? gate.reply : view === "error" ? () => fail(500) : () => ok(draftOf(ROWS)) },
  { method: "POST", match: /checks\/preview/, reply: preview },
  { method: "POST", match: /checks$/, reply: () => ({ status: 201, data: { batch_id: "b-1", saved_count: 3, checks: [], institutions: [], totals: {}, undo: null } }) },
]);

const frame = isMobile
  ? <div style={{ height: "100vh", display: "flex", flexDirection: "column", background: T.bg }}>
      <div style={{ height: 44, flex: "none", background: T.surface }} />
      <div className="fincla-scroll" style={mainScrollStyle({ selfScrolling: false, fillsHeight: false, isMobile: true, mobileTop: "compact" })}>
        <PortfolioCheckPage isMobile organizationId="org-board" navigate={() => {}} />
      </div>
      <div style={{ height: 76, flex: "none", background: T.surface, borderTop: `1px solid ${T.border}` }} />
    </div>
  : <div style={{ background: T.bg, minHeight: "100vh", marginLeft: 195, padding: "20px 32px 40px" }}>
      <PortfolioCheckPage isMobile={false} organizationId="org-board" navigate={() => {}} />
    </div>;

createRoot(document.getElementById("root")).render(frame);
