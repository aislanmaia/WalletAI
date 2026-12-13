import React, { useEffect, useState } from "react";
import { T } from "../../tokens";
import { G } from "../../typography";
import { PeriodCalendar } from "./PeriodCalendar.jsx";
import { periodFooterText } from "./dashboardPeriodNav.js";
import { formatYmdToLocaleDisplay } from "../../data/transactionsAdapter.js";
import { parseBrDateLooseOnCommit, maskBrDateInput } from "../../components/localeDateInputParse.js";
import { APP_UI_LOCALE } from "../../appLocale.js";

const MIN_YMD = "2000-01-01";

/**
 * Campo digitável de uma ponta (dd/mm/aaaa). Confirma com Enter ou ao sair; data impossível
 * (31/02) ou futura é recusada e o campo fica marcado. Campo vazio que ninguém digitou não é erro.
 */
function DateField({ label, id, value, maxYmd, onCommit }) {
  const shown = value ? formatYmdToLocaleDisplay(value, APP_UI_LOCALE) : "";
  const [text, setText] = useState(shown);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setText(shown);
    setInvalid(false);
  }, [shown]);
  const commit = () => {
    if (text === shown) return;
    if (text.trim() === "") {
      setText(shown);
      return;
    }
    // "3102" (dia/mês sem ano) completa com o ano do hoje da organização (`maxYmd`), nunca o do aparelho.
    const r = parseBrDateLooseOnCommit(text, MIN_YMD, maxYmd, Number(String(maxYmd).slice(0, 4)) || null);
    if (r.status !== "ok") {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onCommit(r.ymd);
  };
  return (
    <label style={{ ...G, display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600, color: T.inkLight, minWidth: 0 }}>
      <span>{label}</span>
      <input
        id={id}
        aria-label={label}
        aria-invalid={invalid ? "true" : undefined}
        inputMode="numeric"
        placeholder="dd/mm/aaaa"
        value={text}
        onChange={(e) => setText(maskBrDateInput(e.target.value))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        style={{
          ...G,
          height: 40,
          padding: "0 10px",
          border: `1px solid ${invalid ? T.red : "#D1D5DB"}`,
          borderRadius: 9,
          font: "500 14px Geist, system-ui, sans-serif",
          color: T.ink,
          background: T.surface,
          boxSizing: "border-box",
          minWidth: 0,
          width: "100%",
        }}
      />
    </label>
  );
}

/**
 * Intervalo livre do seletor de período: campos digitáveis, calendário da prancha e rodapé com
 * "Aplicar". Tudo aqui mexe só no RASCUNHO; a Visão Geral só muda no "Aplicar" (que fica desligado
 * até haver início e fim). Fechar o painel sem aplicar descarta o rascunho (este componente some).
 * O primeiro toque marca o início, o segundo o fim (se vier antes, trocam); dias depois de hoje
 * ficam desligados.
 */
export function PeriodRangePicker({ start, end, todayYmd, onApply, onClose }) {
  const [draft, setDraft] = useState({ start, end });
  const [hoverYmd, setHoverYmd] = useState(null);
  const [cursor, setCursor] = useState(() => ({ y: Number(end.slice(0, 4)), m: Number(end.slice(5, 7)) - 1 }));

  const complete = Boolean(draft.start && draft.end);
  const sorted = (a, b) => (a <= b ? { start: a, end: b } : { start: b, end: a });

  const onDay = (ymd) => {
    if (ymd > todayYmd) return;
    setHoverYmd(null);
    if (draft.end !== null) {
      setDraft({ start: ymd, end: null });
      return;
    }
    setDraft(sorted(draft.start, ymd));
  };
  const typedStart = (ymd) => setDraft(draft.end ? sorted(ymd, draft.end) : { start: ymd, end: null });
  const typedEnd = (ymd) => setDraft(draft.start ? sorted(draft.start, ymd) : { start: ymd, end: null });

  let from = draft.start;
  let to = draft.end;
  if (to === null && from && hoverYmd) ({ start: from, end: to } = sorted(from, hoverYmd));
  else if (to === null) to = from;

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <DateField id="period-start" label="Data inicial" value={draft.start} maxYmd={todayYmd} onCommit={typedStart} />
        <DateField id="period-end" label="Data final" value={draft.end} maxYmd={todayYmd} onCommit={typedEnd} />
      </div>
      <PeriodCalendar
        year={cursor.y}
        month={cursor.m}
        from={from}
        to={to}
        maxYmd={todayYmd}
        onDay={onDay}
        onHover={setHoverYmd}
        onCursor={(y, m) => setCursor({ y, m })}
      />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingTop: 8,
          borderTop: `1px solid ${T.grayLight}`,
          fontSize: 12,
          color: T.inkMid,
        }}
      >
        <span data-testid="period-footer" style={G}>
          {complete ? periodFooterText(draft, todayYmd) : "Escolha o último dia"}
        </span>
        <button
          type="button"
          disabled={!complete}
          onClick={() => (draft.start === start && draft.end === end ? onClose() : onApply(draft))}
          style={{
            ...G,
            height: 36,
            padding: "0 14px",
            border: "none",
            borderRadius: 9,
            background: T.ink,
            color: "#fff",
            fontSize: 13,
            fontWeight: 600,
            opacity: complete ? 1 : 0.35,
            cursor: complete ? "pointer" : "default",
            WebkitTapHighlightColor: "transparent",
          }}
        >
          Aplicar
        </button>
      </div>
    </>
  );
}
