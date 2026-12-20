import React from "react";

import { Card, Btn, InfoTip } from "../../../components/primitives.jsx";
import { CARD_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { ABSENT, NO_DATA_TEXT, fmtDate, fmtMoney, fmtPercent, fmtSignedMoney } from "../model/portfolioFormat.js";
import { gainView } from "../model/portfolioReturns.js";
import { GainText } from "../shared/GainText.jsx";
import { ValueOriginTag } from "../shared/ValueOriginTag.jsx";
import { monthBlock, newMoneyBlock, yearBlock } from "./homeModel.js";

const MONTH_TIP = "Último mês conferido. Ganho = valor no fim − valor no começo − o que você colocou no mês.";
const NO_DATA_TAG = <ValueOriginTag kind="missing_answer" label={NO_DATA_TEXT} />;

const strongMeta = { fontWeight: TYPE.stateTag.fontWeight, color: T.inkMid };

/** “+R$ 91,20 (5,53%)” colorido pelo sinal do ganho, em linha (I28: o dólar em linha própria). */
function InlineGainWithPercent({ gain, percent }) {
  const view = gainView({ gain, percent });
  const tone = T[view.tone];
  return <strong style={{ ...TYPE.chipLabel, color: tone }}>{`${fmtSignedMoney(gain)}${view.hasPercent ? ` (${fmtPercent(percent)})` : ""}`}</strong>;
}

/** O ganho do mês/ano com o % ao lado, no tamanho do celular (16/600). */
function MobileGain({ gain, percent, reason }) {
  const view = gainView({ gain, percent });
  if (!view.known) return <GainText amount={null} missing="dash" size="row" reason={reason} />;
  const tone = T[view.tone];
  return (
    <span data-gain={view.kind} style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end" }}>
      <span style={{ ...MONEY_SIZES.kpiMobile, color: tone }}>{fmtSignedMoney(gain)}</span>
      {view.hasPercent ? <span style={{ ...TYPE.chipLabel, color: tone }}>{fmtPercent(percent)}</span> : null}
    </span>
  );
}

function OtherCurrencies({ others }) {
  return others.map((other) => (
    <div key={other.currency} data-spec="I23" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>
      {`em ${other.word}: `}
      {other.gain ? (
        <GainText amount={other.gain} pct={other.percent} size="inline" />
      ) : (
        <>
          <span style={strongMeta}>{NO_DATA_TEXT}</span>
          {other.missingText ? <>{" · "}{other.missingText}{" "}<span style={strongMeta}>{other.missingNames.join(", ")}</span></> : null}
        </>
      )}
    </div>
  ));
}

function MonthBlock({ view, isMobile, onCheckNow }) {
  if (view.kind === "in_progress") {
    return (
      <div data-spec="I22b" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
        <span style={{ ...TYPE.rowText, color: T.ink }}>{view.text}</span>
        <Btn variant="secondary" size={isMobile ? "lg" : "sm"} full={isMobile} onClick={onCheckNow}>{view.button}</Btn>
      </div>
    );
  }
  const label = <Label text={view.label} tip={MONTH_TIP} isMobile={isMobile} />;
  const value = view.kind === "known"
    ? (isMobile ? <MobileGain gain={view.gain} percent={view.percent} /> : <GainText amount={view.gain} pct={view.percent} size="kpi" />)
    : <div style={{ display: "flex", alignItems: "center", gap: SPACE[10] }}><GainText amount={null} missing="dash" size="kpi" reason={view.reason} />{NO_DATA_TAG}</div>;
  if (isMobile) {
    return (
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12] }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>{label}<OtherCurrencies others={view.others} /></div>
        {value}
      </div>
    );
  }
  return (
    <>
      {label}
      <div data-spec="I22">{value}</div>
      <OtherCurrencies others={view.others} />
    </>
  );
}

function Label({ text, tip, isMobile }) {
  return (
    <div style={{ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight, display: "flex", alignItems: "center", gap: SPACE[6] }}>
      {text}{" "}<InfoTip text={tip} />
    </div>
  );
}

function Known({ view }) {
  return (
    <div data-spec="I-known" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>
      {view.knownParts.length ? (
        <div>
          {"Já calculado: "}
          {view.knownParts.map((part, index) => (
            <React.Fragment key={part.account_id}>
              {index ? " · " : null}
              {`${part.name} `}<GainText amount={part.gain} size="inline" />
            </React.Fragment>
          ))}
        </div>
      ) : null}
      {view.foreign.map((entry) => (
        <div key={entry.currency}>
          {`Em ${entry.word}: `}<InlineGainWithPercent gain={entry.gain} percent={entry.percent} />{entry.until ? ` até ${fmtDate(entry.until)}` : null}
        </div>
      ))}
    </div>
  );
}

function YearBlock({ view, isMobile, onRespond }) {
  const label = <Label text={view.label} tip={view.tip} isMobile={isMobile} />;
  if (view.kind === "known") {
    return isMobile ? (
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12] }}>{label}<MobileGain gain={view.gain} percent={view.percent} /></div>
    ) : (
      <>{label}<div data-spec="I29"><GainText amount={view.gain} pct={view.percent} size="kpi" /></div></>
    );
  }
  const dash = isMobile
    ? <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[10] }}>{NO_DATA_TAG}<span style={{ ...MONEY_SIZES.kpiMobile, color: T.ink }}>{ABSENT}</span></span>
    : <div data-spec="I25" style={{ display: "flex", alignItems: "center", gap: SPACE[10] }}><span style={{ ...MONEY_SIZES.kpi, color: T.ink }}>{ABSENT}</span>{NO_DATA_TAG}</div>;
  return (
    <>
      {isMobile ? <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12] }}>{label}{dash}</div> : <>{label}{dash}</>}
      {view.question ? (
        <div data-spec="I26" style={{ ...TYPE.rowText, color: T.ink }}>{view.question.lead}<strong style={TYPE.rowName}>{view.question.strong}</strong></div>
      ) : null}
      {view.button ? (
        <div><Btn variant="secondary" size={isMobile ? "lg" : "sm"} full={isMobile} data-spec="I27" onClick={() => onRespond(view.button.queue)}>{view.button.label}</Btn></div>
      ) : null}
      <Known view={view} />
    </>
  );
}

function NewMoneyBlock({ view, isMobile, today }) {
  const label = <Label text={view.label} tip={view.tip} isMobile={isMobile} />;
  if (view.kind === "known") {
    const value = <span data-spec="I32" style={{ ...(isMobile ? MONEY_SIZES.kpiMobile : MONEY_SIZES.kpi), color: T.ink }}>{fmtMoney(view.amount)}</span>;
    const note = <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>já descontado o que você tirou</span>;
    return isMobile ? (
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12] }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4] }}>{label}{note}</div>{value}
      </div>
    ) : <>{label}{value}{note}</>;
  }
  const strong = { fontWeight: TYPE.stateTag.fontWeight, color: T.ink };
  const parts = [];
  if (view.known) {
    parts.push(
      <span key="known"><strong style={strong}>{fmtMoney(view.known)}</strong>{" nas respostas que existem"}
        {view.pending ? ` (inclui ${fmtMoney(view.pending.amount)} de ${fmtDate(view.pending.since, today)})` : ""}</span>,
    );
  }
  if (view.missing.length) {
    parts.push(
      <span key="missing">{view.missing.map((m, i) => <React.Fragment key={`${m.month}-${m.name}`}>{i ? " · " : null}{`${m.month} sem resposta: `}<strong style={strong}>{m.name}</strong></React.Fragment>)}</span>,
    );
  }
  for (const entry of view.foreign) parts.push(<span key={entry.currency}>{`em ${entry.word} ${fmtMoney(entry.amount)}${entry.until ? ` até ${fmtDate(entry.until, today)}` : ""}`}</span>);
  const apoio = (
    <div data-spec="I31" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>
      {parts.map((part, index) => <React.Fragment key={index}>{index ? " · " : null}{part}</React.Fragment>)}
    </div>
  );
  const dash = isMobile
    ? <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[10] }}>{NO_DATA_TAG}<span style={{ ...MONEY_SIZES.kpiMobile, color: T.ink }}>{ABSENT}</span></span>
    : <div style={{ display: "flex", alignItems: "center", gap: SPACE[10] }}><span style={{ ...MONEY_SIZES.kpi, color: T.ink }}>{ABSENT}</span>{NO_DATA_TAG}</div>;
  return (
    <>
      {isMobile ? <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12] }}>{label}{dash}</div> : <>{label}{dash}</>}
      {parts.length ? apoio : null}
    </>
  );
}

/**
 * Cartão dos números (B1 I20–I32, I-M10–I-M13): “Rendeu em {mês}”, “Rendeu no ano” e “Você colocou no ano”. Cada bloco é o
 * que o servidor entregou; faltando resposta o número vira “—” + selo + a pergunta e as partes já calculadas (nunca soma
 * parcial). `onRespond(queue)` abre a resposta do mês (Q-B1-1); `onCheckNow` abre a conferência do lote.
 */
export function ReturnsCard({ data, isMobile = false, onRespond, onCheckNow }) {
  const month = monthBlock(data);
  const year = yearBlock(data, data.institutions);
  const money = newMoneyBlock(data);
  const pad = isMobile ? SPACE[12] : SPACE[14];
  const wrap = (key, child, first) => (
    <div key={key} data-block={key} style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[8] : SPACE[6], padding: `${first ? 0 : pad}px 0 ${pad}px`, borderTop: first ? 0 : `1px solid ${T.grayLight}` }}>{child}</div>
  );
  return (
    <Card data-spec={isMobile ? "I-M10" : "I20"} style={{ padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: 0, minWidth: 0 }}>
      {wrap("month", <MonthBlock view={month} isMobile={isMobile} onCheckNow={onCheckNow} />, true)}
      {wrap("year", <YearBlock view={year} isMobile={isMobile} onRespond={onRespond} />, false)}
      {wrap("new-money", <NewMoneyBlock view={money} isMobile={isMobile} today={data.today} />, false)}
    </Card>
  );
}
