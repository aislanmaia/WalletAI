import React from "react";

import { getInvestmentsOverview } from "../../../api/consultant";
import { Card } from "../../components/primitives";
import { SkelBlock } from "../../components/Skeleton.jsx";
import { CONTROL_H, PILL_PAD, RADIUS, SPACE, T, TOUCH_TARGET } from "../../tokens";
import { MONEY_SIZES, TYPE } from "../../typography";
import { Avatar, useIsNarrow } from "./consultantUi";
import {
  baseInvestedView,
  baseMaturitiesView,
  baseMobileSummary,
  baseStaleView,
  clientConferenceView,
  clientInvestedView,
  clientMaturityView,
  clientRowLabel,
  panelRows,
} from "./consultantInvestmentsView.js";

const TITLE_ID = "consultant-investments-title";
// Colunas locais da prancha (SPEC-telas, constantes com tokens-ok: 150/130/120/110/96 do B12).
const COLUMNS = "minmax(0,1.3fr) 150px minmax(0,1.2fr) minmax(0,1.3fr) 14px"; // tokens-ok: colunas do bloco do consultor (B12)
const PHONE_MAX_WIDTH = 960; // computador começa em 960 (B12 §2)

/**
 * Carrega E23 (`GET /v1/consultant/investments`). Mantém o dado anterior numa recarga (revisita silenciosa) e só
 * mostra erro quando nunca houve dado. `retry` refaz só esta carga.
 */
function useInvestmentsOverview({ enabled = true } = {}) {
  const [state, setState] = React.useState({ status: "loading", data: null });
  const [tick, setTick] = React.useState(0);
  const retry = React.useCallback(() => setTick((n) => n + 1), []);

  React.useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    setState((prev) => (prev.data ? prev : { status: "loading", data: null }));
    getInvestmentsOverview()
      .then((data) => {
        if (!cancelled) setState({ status: "ready", data });
      })
      .catch(() => {
        if (!cancelled) setState((prev) => (prev.data ? prev : { status: "error", data: null }));
      });
    return () => {
      cancelled = true;
    };
  }, [tick, enabled]);

  return { ...state, retry };
}

/** Etiqueta âmbar "sem atualizar" / "vence em N dias" (PC14). */
function Tag({ children }) {
  return (
    <span style={{ ...TYPE.stateTag, display: "inline-flex", alignItems: "center", gap: SPACE[6], padding: PILL_PAD, borderRadius: RADIUS.pill, background: T.amberLight, color: T.amberInk, whiteSpace: "nowrap", alignSelf: "flex-start" }}>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: RADIUS.pill, background: T.amber, flexShrink: 0 }} /> {/* tokens-ok: bolinha da etiqueta 6 px (B12 PC14) */}
      {children}
    </span>
  );
}

const Stat = ({ label, value, support, supportStyle }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6], padding: `${SPACE[16]}px ${SPACE[20]}px`, minWidth: 0 }}>
    <div style={{ ...TYPE.kpiLabel, color: T.inkLight }}>{label}</div>
    <div style={{ ...MONEY_SIZES.kpi, color: T.ink }}>{value}</div>
    <div style={{ ...supportStyle, color: supportStyle === TYPE.chipLabel ? T.inkLight : T.inkMid }}>{support}</div>
  </div>
);

function LoadingBody({ narrow }) {
  return (
    <div aria-busy="true">
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1.4fr 1fr 1fr", borderTop: `1px solid ${T.grayLight}` }}>
        {[0, 1, 2].slice(0, narrow ? 1 : 3).map((i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: SPACE[6], padding: `${SPACE[16]}px ${SPACE[20]}px` }}>
            <SkelBlock height={22} width="60%" /> {/* tokens-ok: esqueleto do número (B12 §5: 22 + 12) */}
            <SkelBlock height={12} width="80%" /> {/* tokens-ok: esqueleto do apoio (B12 §5) */}
          </div>
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ padding: `${SPACE[8]}px ${SPACE[20]}px`, borderTop: `1px solid ${T.grayLight}` }}>
          <SkelBlock height={60} /> {/* tokens-ok: linha-esqueleto 60 (B12 §5) */}
        </div>
      ))}
    </div>
  );
}

const MaturityCell = ({ maturity }) =>
  maturity ? (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
      <Tag>{maturity.tag}</Tag>
      <span style={{ ...TYPE.rowMeta, color: T.inkMid, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{maturity.text}</span>
    </div>
  ) : (
    <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>—</span>
  );

const ConferenceCell = ({ conference }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
    {conference.stale && <Tag>sem atualizar</Tag>}
    <span style={{ ...TYPE.rowMeta, color: conference.empty ? T.inkGhost : T.inkMid }}>{conference.text}</span>
  </div>
);

function ClientRow({ client, narrow, onOpen }) {
  const [hover, setHover] = React.useState(false);
  const invested = clientInvestedView(client);
  const conference = clientConferenceView(client);
  const maturity = clientMaturityView(client);
  const href = `/consultant/clients/${encodeURIComponent(client.organization_id)}?tab=investments`;
  const open = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    onOpen?.(client.organization_id, "investments");
  };
  const investedStyle = { ...MONEY_SIZES.row, color: invested.primary === "—" ? T.inkGhost : T.ink };
  const rowStyle = {
    display: "grid",
    alignItems: "center",
    gap: SPACE[16],
    textDecoration: "none",
    borderTop: `1px solid ${T.grayLight}`,
    background: hover ? T.surfaceHov : "transparent",
    cursor: "pointer",
    boxSizing: "border-box",
  };
  const investedCell = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: narrow ? "flex-end" : "flex-start" }}>
      <span style={investedStyle}>{invested.primary}</span>
      {invested.others.map((o) => <span key={o} style={{ ...TYPE.chipLabel, color: T.inkLight }}>{o}</span>)}
    </div>
  );
  const handlers = { onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false), onClick: open, "aria-label": clientRowLabel(client), href };

  if (narrow) {
    return (
      <li style={{ listStyle: "none" }}>
        <a {...handlers} style={{ ...rowStyle, gridTemplateColumns: "minmax(0,1fr) auto 12px", minHeight: TOUCH_TARGET, padding: `${SPACE[10]}px ${SPACE[14]}px`, color: "inherit" }}> {/* tokens-ok: seta 12 (B12 PC-M6) */}
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: SPACE[10], minWidth: 0 }}>
              <Avatar name={client.client_name} seed={client.organization_id} size={28} />
              <span style={{ ...TYPE.rowName, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{client.client_name}</span>
            </div>
            <ConferenceCell conference={conference} />
            {maturity && <MaturityCell maturity={maturity} />}
          </div>
          {investedCell}
          <span aria-hidden="true" style={{ color: T.inkGhost, fontSize: 18 }}>›</span> {/* tokens-ok: seta 18 px como a produção (B12 PC16) */}
        </a>
      </li>
    );
  }
  return (
    <li style={{ listStyle: "none" }}>
      <a {...handlers} style={{ ...rowStyle, gridTemplateColumns: COLUMNS, minHeight: 60, padding: `${SPACE[8]}px ${SPACE[20]}px`, color: "inherit" }}> {/* tokens-ok: altura mínima da linha 60 (B12 PC12) */}
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[10], minWidth: 0 }}>
          <Avatar name={client.client_name} seed={client.organization_id} size={32} />
          <span style={{ ...TYPE.rowName, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{client.client_name}</span>
        </div>
        {investedCell}
        <ConferenceCell conference={conference} />
        <MaturityCell maturity={maturity} />
        <span aria-hidden="true" style={{ color: hover ? T.ink : T.inkGhost, fontSize: 18 }}>›</span> {/* tokens-ok: seta 18 px como a produção (B12 PC16) */}
      </a>
    </li>
  );
}

/**
 * B12 · "Investimentos dos clientes" no Painel da base. Lê E23; o servidor já manda cada número e a ordem das
 * linhas (R-K7), a tela só escolhe o texto (`consultantInvestmentsView.js`). Um erro aqui fica dentro do card.
 */
export function ConsultantInvestmentsBlock({ hasClients = true, ...props }) {
  // `hasClients`: o Painel já sabe se a base tem clientes. `false` → nada (nem pedido, nem esqueleto, nem erro);
  // `null` → ainda não sabe: esqueleto, sem pedido; `true` → carrega o E23.
  if (hasClients === false) return null;
  return <InvestmentsBlockBody {...props} enabled={hasClients === true} />;
}

function InvestmentsBlockBody({ onOpenClient, onViewAll, enabled }) {
  const narrow = useIsNarrow(PHONE_MAX_WIDTH - 1);
  const { status, data, retry } = useInvestmentsOverview({ enabled });

  // Base sem clientes: o Painel já trata a base vazia, o bloco não aparece.
  if (status === "ready" && (data?.base?.total_clients ?? 0) === 0) return null;

  const header = (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12], padding: narrow ? `${SPACE[14]}px ${SPACE[14]}px ${SPACE[6]}px` : `${SPACE[16]}px ${SPACE[20]}px ${SPACE[10]}px` }}>
      <div style={{ minWidth: 0 }}>
        <h2 id={TITLE_ID} style={{ ...(narrow ? TYPE.cardTitleMobile : TYPE.cardTitle), color: T.ink, margin: 0 }}>Investimentos dos clientes</h2>
        <div style={{ ...TYPE.rowMeta, color: T.inkMid, marginTop: SPACE[2] }}>quem precisa conferir e quem tem vencimento perto · valores informados pelos clientes</div>
      </div>
      {status === "ready" && (
        <button type="button" onClick={onViewAll} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", cursor: "pointer", padding: `${SPACE[4]}px ${SPACE[8]}px`, minHeight: CONTROL_H.xs, whiteSpace: "nowrap", flexShrink: 0 }}>Ver todos ›</button>
      )}
    </div>
  );

  let body = null;
  if (status === "loading") body = <LoadingBody narrow={narrow} />;
  else if (status === "error") {
    body = (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8], padding: `${SPACE[16]}px ${SPACE[20]}px`, borderTop: `1px solid ${T.grayLight}` }}>
        <span role="alert" style={{ ...TYPE.support, color: T.inkMid }}>Não foi possível carregar os investimentos dos clientes.</span>
        <button type="button" onClick={retry} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", cursor: "pointer", padding: 0 }}>Tentar de novo</button>
      </div>
    );
  } else {
    const rows = panelRows(data.clients);
    const strip = narrow ? null : [
      { label: "Investido pelos clientes", ...baseInvestedView(data.base), supportStyle: TYPE.chipLabel },
      { label: "Sem atualizar", ...baseStaleView(data.base), supportStyle: TYPE.rowMeta },
      { label: "Vencem em 30 dias", ...baseMaturitiesView(data.base), supportStyle: TYPE.rowMeta },
    ];
    const summary = narrow ? baseMobileSummary(data.base) : null;
    body = (
      <>
        {narrow ? (
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], padding: `0 ${SPACE[14]}px ${SPACE[10]}px` }}>
            <div style={{ ...MONEY_SIZES.figure, color: summary.value === "—" ? T.inkGhost : T.ink }}>{summary.value}</div>
            <div style={{ ...TYPE.chipLabel, color: T.inkLight }}>{summary.support}</div>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", borderTop: `1px solid ${T.grayLight}` }}>
            {strip.map((s, i) => (
              <div key={s.label} style={{ borderLeft: i === 0 ? "none" : `1px solid ${T.grayLight}`, minWidth: 0 }}>
                <Stat {...s} />
              </div>
            ))}
          </div>
        )}
        {!narrow && (
          <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: COLUMNS, gap: SPACE[16], alignItems: "center", minHeight: 36, padding: `0 ${SPACE[20]}px`, color: T.inkLight, ...TYPE.tableHead }}> {/* tokens-ok: cabeçalho da tabela, altura 36 (B12 PC11) */}
            <span>Cliente</span><span>Investido</span><span>Conferência</span><span>Vence em 30 dias</span><span />
          </div>
        )}
        <ul style={{ margin: 0, padding: 0 }}>
          {rows.map((client) => <ClientRow key={client.organization_id} client={client} narrow={narrow} onOpen={onOpenClient} />)}
        </ul>
      </>
    );
  }

  return (
    <Card as="section" aria-labelledby={TITLE_ID} style={{ padding: 0, boxShadow: "none", borderRadius: RADIUS.card, overflow: "hidden" }}>
      {header}
      {body}
    </Card>
  );
}
