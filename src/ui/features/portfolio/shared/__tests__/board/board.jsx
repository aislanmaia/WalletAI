import React from "react";
import { createRoot } from "react-dom/client";

import "../../../../../app-shell.css";
import { SPACE, T } from "../../../../../tokens";
import { TYPE } from "../../../../../typography";
import { installHttp, ok } from "../../../model/__tests__/portfolioHttpDouble.js";
import { AuthorMeta } from "../../AuthorMeta.jsx";
import { ChangeBadge } from "../../ChangeBadge.jsx";
import { CheckValueDialog } from "../../CheckValueDialog.jsx";
import { ClassBar } from "../../ClassBar.jsx";
import { CurrencyTotals } from "../../CurrencyTotals.jsx";
import { DetailInvite } from "../../DetailInvite.jsx";
import { ExcessSourceDialog } from "../../ExcessSourceDialog.jsx";
import { FlowAnswerField } from "../../FlowAnswerField.jsx";
import { GainText } from "../../GainText.jsx";
import { PastFlowAnswerDialog } from "../../PastFlowAnswerDialog.jsx";
import { PortfolioAlertCard } from "../../PortfolioAlertCard.jsx";
import { PortfolioHistoryChart } from "../../PortfolioHistoryChart.jsx";
import { SnoozedAlertsLine } from "../../SnoozedAlertsLine.jsx";
import { SnoozedAlertsPanel } from "../../SnoozedAlertsPanel.jsx";
import { ValueOriginTag } from "../../ValueOriginTag.jsx";
import { avenue, cdb, snoozedItem, TODAY } from "../alertFixtures.js";
import { money } from "../testKit.jsx";

/**
 * Prancha de amostra das peças da F3 (só para captura): cada peça com os estados da SPEC, API simulada no navegador
 * (o mesmo dublê dos testes). `?view=` escolhe a página; sem ela, as peças em linha. Largura < 800 = celular.
 */
const params = new URLSearchParams(window.location.search);
const view = params.get("view") ?? "pieces";
const isMobile = window.innerWidth < 800;
const ORG = "org-board";

const TRANSFER = { kind: "transfer", id: "t1", on: "2026-12-05", amount: money("1000.00"), direction: "added" };
const draft = { today: TODAY, client_first_name: null, rows: [{ account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL", last_check: { checked_on: "2026-11-30", value: money("67000.00") }, stale: false, stale_alert: null, question_since: "2026-11-30", prefill: { flow_answer: "added", amount: money("1000.00"), items: [TRANSFER] }, pending_answers: [] }] };
installHttp([
  { method: "GET", match: /checks\/draft/, reply: () => ok(draft) },
  { method: "POST", match: /checks\/preview/, reply: () => ok({ rows: [{ account_id: "a-xp", complete: true, gain: money("384.20"), percent: "0.57", reason: null, warnings: [] }], complete_count: 1, total_count: 1, gain_by_currency: [], value_of_complete_by_currency: [] }) },
  { method: "POST", match: /flow\/preview/, reply: () => ok({ check_id: "c-oct", month: "2026-10", gain: money("159.30"), percent: "0.83", reason: null }) },
]);

const seg = (asset_class, amount, position_count, institution_names = []) => ({ asset_class, value: money(amount), share_percent: "0.00", position_count, institution_names, positions: [] });
const BREAKDOWN = {
  currency: "BRL",
  bar_total: money("98100.95"),
  composition_status: "exact",
  segments: [seg("fixed_income", "56348.00", 2), seg("fund", "20140.65", 1), seg("equity", "6652.00", 2), seg("crypto", "2861.90", 1), seg("unspecified", "12098.40", 0, ["Nubank"])],
  idle_cash: { total: money("5000.00"), by_institution: [{ account_id: "a-xp", name: "XP Investimentos", short_name: "XP", amount: money("5000.00"), declared: money("4000.00"), pending: money("1000.00"), pending_since: "2026-12-05" }] },
};
const WITH_QUOTE = { total: money("112540.00"), by_currency: [money("103100.95"), money("1741.20", "USD")], consolidation: { target_currency: "BRL", rates: [{ base: "USD", quote: "BRL", rate: "5.4210", quoted_on: TODAY }], unavailable: null } };
const NO_QUOTE = { total: null, by_currency: [money("103100.95"), money("1741.20", "USD")], consolidation: { target_currency: "BRL", rates: [], unavailable: "quote_unavailable" } };
const ONE = { total: money("103100.95"), by_currency: [money("103100.95")], consolidation: { target_currency: "BRL", rates: [], unavailable: null } };
const POINTS = [["2026-06-30", "26000.00"], ["2026-07-31", "27100.00"], ["2026-08-31", "26800.00"], ["2026-09-30", "28500.00"], ["2026-10-31", "30000.00"], ["2026-11-30", "33000.00"]].map(([date, value]) => ({ date, value: money(value) }));

const noop = () => {};
const Section = ({ title, children }) => (
  <section style={{ display: "flex", flexDirection: "column", gap: SPACE[8], padding: `${SPACE[16]}px 0`, borderBottom: `1px solid ${T.border}` }}>
    <h2 style={{ ...TYPE.tableHead, color: T.inkGhost, margin: 0 }}>{title}</h2>
    {children}
  </section>
);
const Row = ({ children }) => <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[16] }}>{children}</div>;

function Pieces() {
  const [flow, setFlow] = React.useState({ answer: null, amount: "" });
  const [consult, setConsult] = React.useState({ answer: "added", amount: "1.000,00" });
  return (
    <div style={{ padding: SPACE[16], maxWidth: isMobile ? undefined : 1100, background: T.surface }}>
      <Section title="ValueOriginTag">
        <Row>{["estimated", "unspecified", "stale", "missing_answer"].map((kind) => <ValueOriginTag key={kind} kind={kind} />)}<ValueOriginTag kind="idle" label="R$ 5.000,00 sem detalhe" /></Row>
      </Section>
      <Section title="GainText · conhecido, negativo, zero, ausente (nunca R$ 0,00)">
        <Row>
          <GainText amount={money("384.20")} pct="0.57" />
          <GainText amount={money("-1360.00")} pct="-0.021" />
          <GainText amount={money("0.00")} pct="0" />
          <GainText amount={null} />
          <GainText amount={null} missing="dash" />
          <GainText amount={null} reason={{ code: "FLOW_ANSWER_MISSING", params: { month: "2026-12" } }} />
        </Row>
      </Section>
      <Section title="ChangeBadge">
        <Row>
          <ChangeBadge amount={money("1000.00")} period="em dezembro" />
          <ChangeBadge amount={money("-1360.00")} period="em dezembro" />
          <ChangeBadge amount={money("0.00")} period="em dezembro" />
          <ChangeBadge amount={null} period="em dezembro" />
        </Row>
      </Section>
      <Section title="CurrencyTotals · duas moedas com cotação · sem cotação · uma moeda">
        <Row>
          <CurrencyTotals totals={WITH_QUOTE} estimatedPart={[money("1000.00")]} today={TODAY} isMobile={isMobile} />
          <CurrencyTotals totals={NO_QUOTE} today={TODAY} isMobile={isMobile} />
          <CurrencyTotals totals={ONE} today={TODAY} isMobile={isMobile} />
        </Row>
      </Section>
      <Section title="ClassBar · barra de classes, dinheiro parado fora da barra">
        <ClassBar breakdown={BREAKDOWN} title="Por classe" today={TODAY} isMobile={isMobile} />
      </Section>
      <Section title="DetailInvite">
        <DetailInvite title="Receba um aviso 30 dias antes de cada vencimento" body="É só contar o que são os R$ 12.098,40 sem detalhe em Nubank." primaryLabel="Contar o que tem em Nubank" onPrimary={noop} onLater={noop} isMobile={isMobile} />
      </Section>
      <Section title="PortfolioHistoryChart">
        <PortfolioHistoryChart points={POINTS} estimatedPoint={{ date: TODAY, value: money("34000.00") }} currency="BRL" isMobile={isMobile} today={TODAY} ariaLabel="Valor em cada conferência" />
      </Section>
      <Section title="AuthorMeta">
        <Row>
          <AuthorMeta recordedBy={{ kind: "consultant", name: "Ricardo" }} verb="conferido em 30/11" />
          <AuthorMeta recordedBy={{ kind: "connector", name: null, consultant: false }} verb="conferido em 30/11" />
          <AuthorMeta recordedBy={null} verb="conferido em 30/11" />
        </Row>
      </Section>
      <Section title="FlowAnswerField · própria pessoa (sem nada marcado) e consultora com pré-preenchido">
        <FlowAnswerField since="2026-11-30" answer={flow.answer} amount={flow.amount} currency="BRL" institutionShortName="XP" isMobile={isMobile} today={TODAY} onChange={setFlow} idPrefix="a" />
        <FlowAnswerField audience="consultant" clientName="Camila" since="2026-11-30" answer={consult.answer} amount={consult.amount} currency="BRL" prefill={{ flow_answer: "added", amount: money("1000.00"), items: [TRANSFER] }} institutionShortName="XP" isMobile={isMobile} today={TODAY} onChange={setConsult} idPrefix="b" />
      </Section>
      <Section title="Avisos · vencimento, falta conferir, adiados">
        <PortfolioAlertCard alert={cdb} today={TODAY} isMobile={isMobile} onOpen={noop} onPrimary={noop} onSnooze={noop} onDismiss={noop} />
        <PortfolioAlertCard alert={avenue} today={TODAY} isMobile={isMobile} onOpen={noop} onPrimary={noop} onSnooze={noop} onDismiss={noop} />
        <SnoozedAlertsLine snoozed={{ count: 1, next_return_on: "2026-12-22", items: [snoozedItem] }} today={TODAY} onSee={noop} />
      </Section>
    </div>
  );
}

function Page() {
  switch (view) {
    case "check": return <CheckValueDialog organizationId={ORG} accountId="a-xp" isMobile={isMobile} onClose={noop} />;
    case "excess": return <ExcessSourceDialog institutionShortName="XP" available={money("5000.00")} value={money("6000.00")} excess={money("1000.00")} isMobile={isMobile} onAnswer={noop} onCancel={noop} />;
    case "past": return <PastFlowAnswerDialog organizationId={ORG} check={{ check_id: "c-oct", month: "2026-10", period_start: "2026-09-30", period_end: "2026-10-31" }} institutionName="Brasilprev" institutionShortName="Brasilprev" today={TODAY} isMobile={isMobile} onClose={noop} />;
    case "declaration": return <PastFlowAnswerDialog organizationId={ORG} mode="declaration" institutions={[{ account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL" }]} institutionShortName="XP" today={TODAY} isMobile={isMobile} onClose={noop} />;
    case "snoozed": return <SnoozedAlertsPanel snoozed={{ count: 2, next_return_on: "2026-12-22", items: [snoozedItem, { action_id: "act-2", alert: avenue, snooze_until: "2026-12-31" }] }} today={TODAY} isMobile={isMobile} onRestore={noop} onClose={noop} />;
    case "snooze": return (
      <div style={{ padding: SPACE[16], maxWidth: isMobile ? undefined : 900 }}>
        <PortfolioAlertCard alert={cdb} today={TODAY} isMobile={isMobile} onOpen={noop} onPrimary={noop} onSnooze={noop} onDismiss={noop} />
      </div>
    );
    default: return <Pieces />;
  }
}

createRoot(document.getElementById("root")).render(<Page />);
