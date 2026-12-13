import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, Check, ChevronDown } from "lucide-react";
import { T } from "../../tokens";
import { G } from "../../typography";
import { BottomSheet } from "../../components/BottomSheet.jsx";
import { PeriodRangePicker } from "./PeriodRangePicker.jsx";
import { PendingToday, useBlockToday } from "../cardHub/useToday.js";
import {
  DASHBOARD_PERIOD_PRESETS,
  normalizeCustomRange,
} from "./dashboardDateRange.js";
import {
  formatPeriodBadge,
  formatPeriodDates,
  periodLabelFor,
  presetDisplayRange,
  selectionForRange,
  shiftPeriod,
} from "./dashboardPeriodNav.js";

const PRESET_LIST = DASHBOARD_PERIOD_PRESETS.filter((p) => p.id !== "personalizado");

// Medidas da prancha final/seletor-de-periodo e das final/visao-geral-*.
const BLUE_TEXT = "#1D4ED8";
const CONTROL_W = 250;
const POPOVER_W = 340;

/** Seta ‹ ou › ao lado do selo. 40 px no computador, 44 px no celular. */
function ArrowButton({ label, glyph, disabled, size, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      style={{
        ...G,
        flex: "none",
        width: size,
        height: size,
        padding: 0,
        border: `1px solid ${T.border}`,
        borderRadius: 10,
        background: T.surface,
        font: "600 18px Geist, system-ui, sans-serif",
        color: T.inkMid,
        opacity: disabled ? 0.35 : 1,
        cursor: disabled ? "default" : "pointer",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      {glyph}
    </button>
  );
}

/**
 * Gatilho único + menu com abas Predefinido | Personalizado.
 */
export function DashboardPeriodSelector({ todayYmd: todayProp = null, ...props }) {
  // F-H2: o corte "hoje" do período é o da organização; sem ele o seletor é Carregando/Erro (nunca o dia do aparelho).
  const block = useBlockToday(todayProp);
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <PeriodSelectorContent {...props} todayYmd={block.today} />;
}

function PeriodSelectorContent({
  isMobile,
  presetId,
  onPresetChange,
  customStart,
  customEnd,
  onCustomDatesChange,
  compact = false,
  /** Setas ‹ › ao lado do selo (a Visão Geral liga; o relatório do consultor não). */
  showArrows = false,
  /** "Hoje" da organização (YYYY-MM-DD); entregue pelo componente de fora. */
  todayYmd,
}) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [menuTab, setMenuTab] = useState("predefinido");
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRootRef = useRef(null);
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0, width: POPOVER_W, above: false });

  const maxYmd = todayYmd;
  // O que a pessoa vê: o intervalo cortado em hoje. A janela de DADOS do atalho continua a de
  // `rangeForDashboardPreset` (o ritmo precisa do mês inteiro); isto é só o selo e as setas.
  const custom = normalizeCustomRange(customStart, customEnd);
  const applied =
    presetId === "personalizado" && custom
      ? { start: custom.start, end: custom.end > maxYmd ? maxYmd : custom.end }
      : presetDisplayRange(presetId === "personalizado" ? "este_mes" : presetId, maxYmd);

  const rangeBadge = formatPeriodBadge(applied, maxYmd);
  const titleLine = periodLabelFor(presetId, applied, maxYmd);
  const nextRange = shiftPeriod(applied, 1, maxYmd);

  const goToPeriod = (dir) => {
    const next = shiftPeriod(applied, dir, maxYmd);
    if (!next) return;
    const sel = selectionForRange(next, maxYmd);
    onPresetChange(sel.presetId);
    onCustomDatesChange({ start: sel.start, end: sel.end });
    setPanelOpen(false);
  };

  useEffect(() => {
    if (!panelOpen) return;
    setMenuTab(presetId === "personalizado" ? "personalizado" : "predefinido");
  }, [panelOpen, presetId]);

  const updatePopoverPos = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = Math.min(POPOVER_W, window.innerWidth - 24);
    const edge = 12;
    const gap = 10;
    const panelHeight = panelRootRef.current?.getBoundingClientRect().height
      || (menuTab === "personalizado" ? 520 : 420);
    const belowTop = r.bottom + gap;
    const roomBelow = window.innerHeight - edge - belowTop;
    const roomAbove = r.top - gap - edge;
    const maxTop = Math.max(edge, window.innerHeight - panelHeight - edge);
    const preferredTop = panelHeight <= roomBelow
      ? belowTop
      : panelHeight <= roomAbove
        ? r.top - gap - panelHeight
        : roomBelow >= roomAbove
          ? belowTop
          : r.top - gap - panelHeight;
    const top = Math.max(edge, Math.min(preferredTop, maxTop));
    const left = Math.max(edge, Math.min(r.left, window.innerWidth - w - edge));
    setPopoverPos({ top, left, width: w, above: top < r.top });
  }, [menuTab]);

  useLayoutEffect(() => {
    if (!panelOpen || isMobile) return;
    updatePopoverPos();
  }, [panelOpen, isMobile, updatePopoverPos]);

  useEffect(() => {
    if (!panelOpen) return;
    const fn = () => {
      if (!isMobile) updatePopoverPos();
    };
    window.addEventListener("resize", fn);
    window.addEventListener("scroll", fn, true);
    return () => {
      window.removeEventListener("resize", fn);
      window.removeEventListener("scroll", fn, true);
    };
  }, [panelOpen, isMobile, updatePopoverPos]);

  useEffect(() => {
    // No celular o Esc é da folha (`BottomSheet`), que fecha com a saída animada.
    if (!panelOpen || isMobile) return;
    const onKey = (e) => {
      if (e.key === "Escape") setPanelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen, isMobile]);

  useEffect(() => {
    // No celular o fundo é o da folha (o toque no puxador não é "fora").
    if (!panelOpen || isMobile) return;
    const onDoc = (e) => {
      const t = e.target;
      if (wrapRef.current?.contains(e.target)) return;
      if (panelRootRef.current?.contains(e.target)) return;
      setPanelOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("touchstart", onDoc);
    };
  }, [panelOpen, isMobile]);

  // Computador: o foco entra no painel ao abrir (na aba ativa) e volta ao gatilho ao fechar.
  // No celular quem faz isso é o `BottomSheet`. O gatilho é guardado por ref: o Safari não focaliza o botão no clique.
  useEffect(() => {
    if (!panelOpen || isMobile) return undefined;
    panelRootRef.current?.querySelector('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
    const trigger = triggerRef.current;
    return () => {
      if (trigger && document.contains(trigger)) trigger.focus({ preventScroll: true });
    };
  }, [panelOpen, isMobile]);

  const applyPreset = (id) => {
    onPresetChange(id);
    const r = presetDisplayRange(id, maxYmd);
    onCustomDatesChange({ start: r.start, end: r.end });
    setPanelOpen(false);
  };

  const rowMinH = isMobile ? 44 : 40;

  const presetRows = PRESET_LIST.map((p) => {
    const selected = presetId === p.id;
    const range = presetDisplayRange(p.id, maxYmd);
    // Só "Este mês" diz o estado na linha (como na prancha); os demais mostram as datas.
    const dates =
      p.id === "este_mes" ? formatPeriodBadge(range, maxYmd) : formatPeriodDates(range, maxYmd);
    return (
      <button
        key={p.id}
        type="button"
        role="menuitemradio"
        aria-checked={selected}
        onClick={() => applyPreset(p.id)}
        style={{
          ...G,
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 10,
          minHeight: rowMinH,
          padding: "0 10px",
          margin: 0,
          border: "none",
          borderRadius: 8,
          background: selected ? T.blueLight : "transparent",
          color: selected ? BLUE_TEXT : T.ink,
          fontSize: 14,
          fontWeight: selected ? 600 : 500,
          cursor: "pointer",
          textAlign: "left",
          WebkitTapHighlightColor: "transparent",
          transition: "background 0.15s ease, color 0.15s ease",
        }}
        onMouseEnter={(e) => {
          if (!selected) e.currentTarget.style.background = T.surfaceHov;
        }}
        onMouseLeave={(e) => {
          if (!selected) e.currentTarget.style.background = "transparent";
        }}
      >
        <span style={{ flex: 1, lineHeight: 1.35 }}>{p.label}</span>
        <span style={{ fontSize: 12, fontWeight: 400, color: selected ? BLUE_TEXT : T.inkGhost, whiteSpace: "nowrap" }}>
          {dates}
        </span>
        {selected ? (
          <Check size={16} strokeWidth={2.6} color={T.blue} style={{ flexShrink: 0 }} />
        ) : (
          <span style={{ width: 16, flexShrink: 0 }} aria-hidden />
        )}
      </button>
    );
  });

  const tabIds = {
    predefinido: "dash-period-tab-predefinido",
    personalizado: "dash-period-tab-personalizado",
  };
  const panelIds = {
    predefinido: "dash-period-panel-predefinido",
    personalizado: "dash-period-panel-personalizado",
  };

  const segmentedControl = (
    <div
      role="tablist"
      aria-label="Tipo de período"
      style={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        background: T.grayLight,
        borderRadius: 10,
        padding: 3,
        flexShrink: 0,
      }}
    >
      {[
        { id: "predefinido", label: "Predefinido" },
        { id: "personalizado", label: "Personalizado" },
      ].map(({ id, label }) => {
        const active = menuTab === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={tabIds[id]}
            aria-selected={active}
            aria-controls={panelIds[id]}
            tabIndex={active ? 0 : -1}
            onClick={() => setMenuTab(id)}
            style={{
              ...G,
              height: isMobile ? 38 : 34,
              border: "none",
              borderRadius: 8,
              padding: 0,
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              background: active ? T.surface : "transparent",
              color: active ? T.ink : T.inkLight,
              boxShadow: active ? "0 1px 3px rgba(0,0,0,.12)" : "none",
              transition: "background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease",
              WebkitTapHighlightColor: "transparent",
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );

  const predefinidoPanel = (
    <div
      id={panelIds.predefinido}
      role="tabpanel"
      aria-labelledby={tabIds.predefinido}
      hidden={menuTab !== "predefinido"}
      style={{
        display: menuTab === "predefinido" ? "flex" : "none",
        flexDirection: "column",
        overflowY: "auto",
        WebkitOverflowScrolling: "touch",
      }}
    >
      <div role="menu" aria-label="Períodos" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {presetRows}
      </div>
    </div>
  );

  const personalizadoPanel = (
    <div
      id={panelIds.personalizado}
      role="tabpanel"
      aria-labelledby={tabIds.personalizado}
      hidden={menuTab !== "personalizado"}
      style={{
        display: menuTab === "personalizado" ? "flex" : "none",
        flexDirection: "column",
        gap: 8,
        overflowY: "auto",
        overflowX: "hidden",
        WebkitOverflowScrolling: "touch",
      }}
    >
      <p style={{ ...G, fontSize: 12, color: T.inkLight, lineHeight: 1.5, margin: "2px 2px 4px" }}>
        Defina o primeiro e o último dia. KPIs, ritmo e categorias usam esse intervalo.
      </p>
      <PeriodRangePicker
        start={applied.start}
        end={applied.end}
        todayYmd={maxYmd}
        onApply={({ start, end }) => {
          onPresetChange("personalizado");
          onCustomDatesChange({ start, end });
          setPanelOpen(false);
        }}
        onClose={() => setPanelOpen(false)}
      />
    </div>
  );

  const panelBody = (
    <>
      {segmentedControl}
      {predefinidoPanel}
      {personalizadoPanel}
    </>
  );

  const panelContent = isMobile ? (
    // A folha do celular é a primitiva `BottomSheet` (puxador, título no centro, "Fechar", arrastar para baixo);
    // o conteúdo é `panelBody`, o mesmo do computador. Escolher um atalho fecha na hora: a escolha é o retorno.
    <BottomSheet native title="Período" testIdPrefix="period-sheet" trapFocus returnFocusTo={triggerRef.current} onClose={() => setPanelOpen(false)}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{panelBody}</div>
    </BottomSheet>
  ) : (
    <div
      ref={panelRootRef}
      className="fincla-popover"
      role="dialog"
      aria-label="Período"
      style={{
        position: "fixed",
        top: popoverPos.top,
        left: popoverPos.left,
        width: popoverPos.width,
        zIndex: 9600,
        boxSizing: "border-box",
        padding: 12,
        background: T.surface,
        border: `1px solid ${T.border}`,
        borderRadius: 14,
        boxShadow: "0 12px 32px rgba(15,15,13,.14)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        overflow: "hidden",
        transformOrigin: popoverPos.above ? "bottom left" : "top left",
        maxHeight: "calc(100dvh - 24px)",
      }}
    >
      {panelBody}
    </div>
  );

  const overlay = panelOpen && !isMobile
    ? createPortal(
        <div
          className="fincla-popover-backdrop"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9450,
            background: "rgba(15,15,13,0.12)",
          }}
          aria-hidden
          onClick={() => setPanelOpen(false)}
        />,
        document.body,
      )
    : null;

  const floatingPanel = panelOpen ? (isMobile ? panelContent : createPortal(panelContent, document.body)) : null;

  const arrowSize = isMobile ? 44 : 40;
  const withArrows = showArrows && !compact;

  return (
    <div
      ref={wrapRef}
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        gap: 6,
        width: isMobile ? "100%" : "auto",
        maxWidth: isMobile || !withArrows ? "100%" : undefined,
        flex: "none",
      }}
    >
      {withArrows ? (
        <ArrowButton label="Período anterior" glyph="‹" size={arrowSize} onClick={() => goToPeriod(-1)} />
      ) : null}
      <button
        ref={triggerRef}
        type="button"
        aria-label={withArrows ? `Trocar período: ${titleLine}, ${rangeBadge}` : undefined}
        aria-expanded={panelOpen}
        aria-haspopup="dialog"
        onClick={() => setPanelOpen((o) => !o)}
        style={{
          ...G,
          display: "flex",
          alignItems: "center",
          gap: compact ? 8 : 10,
          flex: isMobile || !withArrows ? 1 : "none",
          // 250 px da prancha; cresce só o que o texto pedir ("em andamento" não pode ser cortado).
          width: isMobile || !withArrows ? undefined : "max-content",
          minWidth: isMobile || !withArrows ? 0 : CONTROL_W,
          minHeight: compact ? 32 : 48,
          padding: compact ? "4px 10px" : "6px 12px 6px 8px",
          borderRadius: compact ? 8 : 12,
          border: `1px solid ${T.border}`,
          background: T.surface,
          color: T.ink,
          boxSizing: "border-box",
          whiteSpace: "nowrap",
          cursor: "pointer",
          textAlign: "left",
          transition: "border-color 0.15s ease",
          WebkitTapHighlightColor: "transparent",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = T.borderHov;
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = T.border;
        }}
      >
        {compact ? (
          <Calendar size={14} color={T.inkMid} strokeWidth={2} aria-hidden />
        ) : (
          <span
            aria-hidden
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: T.grayLight,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Calendar size={16} color={T.inkLight} strokeWidth={2} />
          </span>
        )}
        <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
          <b
            style={{
              display: "block",
              fontSize: compact ? 12 : 14,
              fontWeight: 600,
              lineHeight: 1.25,
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {titleLine}
          </b>
          {compact ? null : (
            <span
              data-testid="period-badge"
              style={{
                display: "block",
                fontSize: 12,
                color: T.inkGhost,
                lineHeight: 1.3,
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {rangeBadge}
            </span>
          )}
        </span>
        <ChevronDown
          size={compact ? 14 : 16}
          color={T.inkFaint}
          strokeWidth={2}
          style={{
            flexShrink: 0,
            transform: panelOpen ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.22s cubic-bezier(0.32, 0.72, 0, 1)",
          }}
        />
      </button>
      {withArrows ? (
        <ArrowButton
          label={nextRange ? "Próximo período" : "Próximo período (desligado: o período termina hoje)"}
          glyph="›"
          size={arrowSize}
          disabled={!nextRange}
          onClick={() => goToPeriod(1)}
        />
      ) : null}
      {overlay}
      {floatingPanel}
    </div>
  );
}
