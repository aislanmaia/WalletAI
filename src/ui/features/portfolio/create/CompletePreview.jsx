import React, { useEffect, useState } from "react";

import { previewPosition } from "../../../../api/portfolio";
import { RADIUS, SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { InfoBox } from "../../debts/create/fields.jsx";
import { fmtDate, fmtMoney } from "../model/portfolioFormat.js";
import { GainText } from "../shared/GainText.jsx";
import { formKindOf, maturityReward, readAmount } from "./createModel.js";

/**
 * A prévia do servidor (E7) com debounce de 300 ms: sem corpo, nada; resposta de um corpo que já mudou nunca aparece
 * (cancelada); erro de validação (422) é “ainda sem prévia”, nunca um zero. `{ status, data }`.
 */
export function usePositionPreview({ organizationId, body, enabled = true }) {
  const [state, setState] = useState({ status: "idle", data: null, signature: null });
  const signature = enabled && body ? JSON.stringify(body) : null;
  useEffect(() => {
    if (!signature) { setState({ status: "idle", data: null, signature: null }); return undefined; }
    setState((prev) => (prev.signature === signature && prev.status === "ready" ? prev : { status: "loading", data: null, signature }));
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewPosition(organizationId, JSON.parse(signature), { signal: controller.signal })
        .then((data) => { if (!controller.signal.aborted) setState({ status: "ready", data, signature }); })
        .catch(() => { if (!controller.signal.aborted) setState({ status: "idle", data: null, signature }); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [organizationId, signature]);
  // No quadro em que o corpo muda a resposta antiga ainda está no estado: ela nunca vale para o corpo novo.
  if (signature && state.signature !== signature) return { status: "loading", data: null };
  return state;
}

const rowStyle = (first) => ({ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: SPACE[12], padding: `${SPACE[8]}px 0`, borderTop: first ? "none" : `1px solid ${T.grayLight}` });
const Row = ({ first = false, label, children }) => (
  <div style={rowStyle(first)}>
    <span style={{ ...TYPE.rowText, color: T.inkMid }}>{label}</span>
    <span style={{ ...TYPE.rowName, color: T.ink, textAlign: "right" }}>{children}</span>
  </div>
);

/** “Prévia” (CC15, CC22): o servidor calcula; a tela formata e nunca mostra “0%” quando falta dado (R-CC4, R-CC6). */
export function PreviewBox({ form, preview, currency, today, isMobile = false }) {
  const kind = formKindOf(form.productType);
  if (kind !== "fixed" && kind !== "equity") return null;
  const gain = preview?.since_applied ?? null;
  if (kind === "fixed") {
    const applied = readAmount(form.appliedText, currency);
    if (applied.status !== "ok" || !preview) return null;
    return (
      <InfoBox dataSpec="CC15">
        <span style={{ ...TYPE.kpiLabelMobile, color: T.inkLight }}>Prévia</span>
        <div aria-live="polite">
          <Row first label="Rendeu desde a aplicação"><GainText size="inline" amount={gain?.gain ?? null} pct={gain?.percent ?? null} currency={currency} reason={gain?.reason ?? null} /></Row>
          <Row label="Aplicado">{`${fmtMoney({ amount: applied.decimal, currency })}${form.appliedOn ? ` em ${fmtDate(form.appliedOn, today)}` : ""}`}</Row>
        </div>
      </InfoBox>
    );
  }
  const cost = preview?.cost ?? null;
  const withDividends = Boolean(gain?.includes_dividends);
  return (
    <InfoBox dataSpec="CC22">
      <span style={{ ...TYPE.kpiLabelMobile, color: T.inkLight }}>Prévia</span>
      <div aria-live="polite">
        <Row first label={`Custo · ${form.quantityText} × ${fmtMoney({ amount: readAmount(form.averageText, currency).decimal, currency })}`}>{fmtMoney(cost, currency)}</Row>
        <Row label={`Vale hoje · ${form.quantityText} × ${fmtMoney({ amount: readAmount(form.unitText, currency).decimal, currency })}`}>{fmtMoney(preview?.value ?? null, currency)}</Row>
        <Row label={isMobile ? `Rendeu${withDividends ? ", com dividendos" : ""}` : `Rendeu desde a compra${withDividends ? ", com dividendos" : ""}`}>
          <GainText size="inline" amount={gain?.gain ?? null} pct={gain?.percent ?? null} currency={currency} reason={gain?.reason ?? null} />
        </Row>
      </div>
    </InfoBox>
  );
}

/** CC16: a recompensa do vencimento (data = vencimento − 30 dias, R-CC7); sem vencimento, nada. */
export function RewardLine({ maturityOn, today }) {
  const text = maturityReward(maturityOn, today);
  if (!text) return null;
  return <div data-spec="CC16" style={{ ...TYPE.support, background: T.blueLight, color: T.blueDeep, borderRadius: RADIUS.panel, padding: `${SPACE[10]}px ${SPACE[14]}px` }}>{text}</div>;
}
