import React, { useMemo, useState } from "react";
import { Card } from "../../components/primitives";
import { SkelPhase, SkelText } from "../../components/Skeleton.jsx";
import { readShape } from "./dashboardShape.js";
import { useSectionHeight } from "./useSectionHeight.jsx";
import { useSkeletonGate } from "./useSkeletonGate.js";
import { fmtTotals, sumByCurrency } from "../consultant/consultantCurrency.js";
import { T } from "../../tokens";
import { G, MONEY } from "../../typography";
import { touchHeight } from "./touchTarget.js";

const DESKTOP_LIMIT = 3;
const MOBILE_LIMIT = 2;
const LINK = { ...G, background: "none", border: "none", padding: 0, fontSize: 13, fontWeight: 600, color: T.blue, cursor: "pointer", textAlign: "left" };

/* O protótipo mede 44px de conteúdo + 1px de borda por linha (content-box): 45px no total. */
/** Linha do desktop: dia grande + mês curto, nome, valor (prancha "Próximos 14 dias"). */
function DesktopRow({ row, fmt }) {
  return (
    <div data-testid="upcoming-row" style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 45, borderTop: `1px solid ${T.grayLight}` }}>
      <span style={{ flex: "0 0 44px", display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1.1 }}>
        <b style={{ ...MONEY, fontSize: 15 }}>{row.day}</b>
        <span style={{ ...G, fontSize: 11, color: T.inkGhost }}>{row.monthShort}</span>
      </span>
      <span style={{ ...G, flex: 1, minWidth: 0, fontSize: 14, color: T.ink }}>{row.name}</span>
      <span style={{ ...MONEY, fontSize: 14, fontWeight: 600, color: T.ink, whiteSpace: "nowrap" }}>{fmt(row.value, row.currency)}</span>
    </div>
  );
}

/** Linha do celular: "1 dez" numa linha só. */
function MobileRow({ row, fmt }) {
  return (
    <div data-testid="upcoming-row" style={{ ...G, display: "flex", alignItems: "center", gap: 10, minHeight: 45, borderTop: `1px solid ${T.grayLight}`, fontSize: 14, color: T.ink }}>
      <span style={{ flex: "0 0 48px", fontSize: 12, color: T.inkLight }}>{row.day} {row.monthShort}</span>
      <span style={{ flex: 1, minWidth: 0 }}>{row.name}</span>
      <b style={{ ...MONEY, whiteSpace: "nowrap" }}>{fmt(row.value, row.currency)}</b>
    </div>
  );
}

/** O esqueleto do card: o mesmo quadro, o mesmo título e as mesmas linhas de 45 px, só que cinza. */
function UpcomingSkeleton({ vm, phase, rows, minHeight, frame, titleBox }) {
  const { isMobile } = vm;
  return (
    <SkelPhase.Provider value={phase}>
      <Card as="section" aria-busy="true" data-testid="upcoming-14-days-skeleton" style={{ ...frame, minHeight }}>
        {titleBox(<span style={{ ...MONEY, fontSize: isMobile ? 12 : 13 }}><SkelText sample="0.000,00" /></span>)}
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} style={{ ...G, display: "flex", alignItems: "center", gap: isMobile ? 10 : 12, minHeight: 45, borderTop: `1px solid ${T.grayLight}`, fontSize: 14 }}>
            <span style={{ flex: isMobile ? "0 0 48px" : "0 0 44px", fontSize: 12 }}><SkelText sample="20 abr" /></span>
            <span style={{ flex: 1, minWidth: 0 }}><SkelText sample="Aluguel" /></span>
            <span style={{ ...MONEY, fontSize: 14 }}><SkelText sample="000,00" /></span>
          </div>
        ))}
        <div style={{ display: "flex", alignItems: "center", minHeight: isMobile ? 41 : undefined, padding: isMobile ? 0 : "10px 0", borderTop: `1px solid ${T.grayLight}` }}>
          <span style={{ ...LINK, cursor: "default" }}><SkelText sample="Ver recorrências" /></span>
        </div>
      </Card>
    </SkelPhase.Provider>
  );
}

/**
 * Card "Próximos 14 dias": as despesas recorrentes que vencem de amanhã a hoje + 14 dias.
 * Autocontido: quem o monta lê a seção `upcoming` do `/v1/overview` (`hasContent`) para decidir se
 * reserva a coluna dele. Sem nada a vencer o card não existe; erro NÃO é "nada a vencer",
 * por isso tem o próprio estado, com "Tentar de novo".
 * Carregando: se na última visita havia itens (formato guardado), desenha o esqueleto com as medidas do card
 * (e a página já reservou a coluna); sem itens guardados não aparece nada, como antes. Em erro nunca mostra total.
 */
export function UpcomingCard({ upcoming, vm }) {
  const { fmtRowAbs, baseCode, isMobile, onNav } = vm;
  const { status, rows, retry } = upcoming;
  const [expanded, setExpanded] = useState(false);
  const shapeOrg = vm.shapeOrgId ?? vm.organizationId;
  const shapeRows = useMemo(() => readShape(shapeOrg).upcomingRows, [vm.shapeOrgId, vm.organizationId]);
  const expectsItems = status === "loading" && shapeRows > 0;
  const phase = useSkeletonGate(expectsItems, "upcoming-card");
  const skeleton = expectsItems || (status === "loading" && (phase === "blank" || phase === "skeleton"));
  const { sentinel, minHeight } = useSectionHeight(shapeOrg, `upcoming${isMobile ? "-m" : ""}`, { skeleton, hidden: phase === "blank", morph: false });
  if (!skeleton && !upcoming.hasContent) return null;

  const frame = {
    borderRadius: 16,
    boxShadow: "none",
    alignSelf: "start",
    padding: isMobile ? "12px 16px 4px" : "18px 22px 8px",
    display: "flex",
    flexDirection: "column",
  };
  const titleBox = (right) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", paddingBottom: isMobile ? 4 : 6 }}>
      <h2 id="upcoming-14-title" style={{ ...G, margin: 0, fontSize: isMobile ? 15 : 16, fontWeight: 600, color: T.ink }}>Próximos 14 dias</h2>
      {right}
    </div>
  );

  if (skeleton) {
    return <UpcomingSkeleton vm={vm} phase={phase} rows={Math.min(shapeRows, isMobile ? MOBILE_LIMIT : DESKTOP_LIMIT)} minHeight={minHeight} frame={frame} titleBox={titleBox} />;
  }

  if (status === "error") {
    return (
      <Card as="section" aria-labelledby="upcoming-14-title" data-testid="upcoming-14-days" style={frame}>
        {sentinel}
        {titleBox(null)}
        <div role="alert" style={{ ...G, borderTop: `1px solid ${T.grayLight}`, padding: "12px 0", fontSize: 14, color: T.inkLight }}>
          Não deu para carregar os próximos vencimentos.
        </div>
        <div style={{ borderTop: `1px solid ${T.grayLight}`, padding: "10px 0" }}>
          <button type="button" style={isMobile ? { ...LINK, ...touchHeight(17) } : LINK} onClick={retry}>Tentar de novo</button>
        </div>
      </Card>
    );
  }

  const limit = isMobile ? MOBILE_LIMIT : DESKTOP_LIMIT;
  const hidden = expanded ? 0 : Math.max(0, rows.length - limit);
  const shown = hidden > 0 ? rows.slice(0, limit) : rows;
  const totals = sumByCurrency(rows, (r) => r.value, (r) => r.currency ?? baseCode);
  totals?.sort((a, b) => (a.currency === baseCode ? -1 : b.currency === baseCode ? 1 : 0));
  const Row = isMobile ? MobileRow : DesktopRow;

  return (
    <Card as="section" aria-labelledby="upcoming-14-title" data-testid="upcoming-14-days" style={frame}>
      {sentinel}
      {titleBox(<span data-testid="upcoming-total" style={{ ...MONEY, fontSize: isMobile ? 12 : 13, color: T.inkLight }}>{fmtTotals(totals, fmtRowAbs)}</span>)}
      {shown.map((r) => (
        <Row key={r.key} row={r} fmt={fmtRowAbs} />
      ))}
      <div style={{ display: "flex", alignItems: "center", minHeight: isMobile ? 41 : undefined, padding: isMobile ? 0 : "10px 0", borderTop: `1px solid ${T.grayLight}` }}>
        {hidden > 0 ? (
          <button type="button" style={isMobile ? { ...LINK, ...touchHeight(17) } : LINK} onClick={() => setExpanded(true)}>Ver mais {hidden}</button>
        ) : (
          <button type="button" style={isMobile ? { ...LINK, ...touchHeight(17) } : LINK} onClick={() => onNav("recurring")}>Ver recorrências</button>
        )}
      </div>
    </Card>
  );
}
