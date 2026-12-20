import { ClientAccountStrip } from "../features/clientView/ClientAccountStrip.jsx";
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { X } from "lucide-react";
import { FC } from "../routing/searchContract.js";
import { T } from "../tokens";
import { G, NUM } from "../typography";
import { PageTitle, Card, Btn, PageEnter } from "../components/primitives";
import { useGoalsData } from "../features/goals/useGoalsData.js";
import { useEconomyCapacityData } from "../features/financialHealth/useEconomyCapacityData.js";
import {
  buildCreateGoalPayload,
  buildUpdateGoalPayload,
  deadlineToMonthInput,
  rateToPercentInput,
} from "../data/goalsAdapter.js";
import {
  GOAL_TYPES,
  goalTypeMeta,
  typeSupportsReturn,
  TERMS,
  termMeta,
  PRIORITIES,
  priorityMeta,
} from "../features/goals/goalMeta.js";
import { resolveLocalData, shouldUseRealData } from "../dataMode.js";
import { GoalProjectionModal } from "../features/goals/GoalProjectionModal.jsx";
import { formatMoney } from "../money/formatMoney.js";
import { formatAmountInput } from "../features/novaTransacao/accountConversion.js";
import { currencyInfo } from "../money/currencyRegistry.js";
import { useOrganizationBaseCurrency } from "../money/useOrganizationBaseCurrency.js";
import { moneyInputStatus, parseMoneyInputFor } from "../money/moneyInput.js";
import { MoneyInput } from "../money/MoneyInput.jsx";
import { ContributionModal } from "../features/goals/ContributionModal.jsx";
import { createAccount } from "../../api/accounts";
import { handleApiError } from "../../api/client";

/** Casas da moeda da meta (JPY/KRW: 0) — o campo pré-preenchido segue a moeda. */
const goalDecimals = (g) => currencyInfo(g.moeda || "BRL").decimalPlaces;

/**
 * O `Intl` com `currency: "BRL"` chapado era o motivo de uma meta em euro sair
 * como real — número certo, unidade errada. A moeda passou a ser ARGUMENTO
 * (fincla-frontend#136/#140); quem não passa nada continua escrevendo em real,
 * byte a byte como antes.
 */
const fmt = (v, moeda) => formatMoney(Number(v || 0), moeda || "BRL") ?? "";
const fmtPct = (rate) => `${Number(Number(rate) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% a.a.`;

const LIFE_PROJECTS_MOCK = [
  { id: "m1", nome: "Reserva de emergência", desc: "", type: "emergency_fund", meta: 30000, atual: 18500, progress: 62, monthly_target: 1000, annual_return_rate: null, deadline: "2026-12-01", prazo: "Dez 2026", term: "short", prioridade: "alta" },
  { id: "m2", nome: "Viagem Europa", desc: "", type: "travel", meta: 18000, atual: 5200, progress: 29, monthly_target: 600, annual_return_rate: null, deadline: "2027-07-01", prazo: "Jul 2027", term: "medium", prioridade: "media" },
  { id: "m3", nome: "Entrada do apê", desc: "", type: "home", meta: 80000, atual: 22000, progress: 27, monthly_target: 1500, annual_return_rate: null, deadline: "2029-01-01", prazo: "Jan 2029", term: "long", prioridade: "alta" },
  { id: "m4", nome: "Aposentadoria", desc: "", type: "retirement", meta: 500000, atual: 64000, progress: 13, monthly_target: 1200, annual_return_rate: 0.105, deadline: "2045-01-01", prazo: "Jan 2045", term: "long", prioridade: "media" },
];

function useIsWide(bp = 1100) {
  const [wide, setWide] = useState(() => (typeof window !== "undefined" ? window.innerWidth >= bp : true));
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= bp);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [bp]);
  return wide;
}

const cap = { ...G, fontSize: 11, fontWeight: 700, letterSpacing: "0.09em", textTransform: "uppercase", color: T.inkLight };
const ghost = { ...G, fontSize: 11, color: T.inkGhost };

function Pill({ children, color, bg }) {
  return (
    <span style={{ ...G, display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, borderRadius: 9999, padding: "2px 8px", color: color || T.inkMid, background: bg || T.grayLight }}>
      {children}
    </span>
  );
}

function ProjectCard({ g, onEdit, onContribuir, onProjection }) {
  const tm = goalTypeMeta(g.type);
  const pm = priorityMeta(g.prioridade);
  return (
    <Card style={{ padding: 13, cursor: "pointer" }} onClick={() => onEdit(g)}>
      <div style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
        <div style={{ width: 34, height: 34, flex: "0 0 34px", borderRadius: 11, display: "grid", placeItems: "center", fontSize: 17, background: tm.tint }}>{tm.emoji}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...G, fontSize: 13, fontWeight: 700, lineHeight: 1.2 }}>{g.nome}</div>
          <div style={{ display: "flex", gap: 5, marginTop: 4, flexWrap: "wrap" }}>
            <Pill>{tm.label}</Pill>
            <Pill color={pm.color} bg={pm.tint}>{pm.label.toLowerCase()}</Pill>
            {typeSupportsReturn(g.type) && g.annual_return_rate ? <Pill color={T.green} bg={T.greenLight}>{fmtPct(g.annual_return_rate)}</Pill> : null}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 11 }}>
        <span style={{ ...G, ...NUM, fontSize: 12, color: T.inkLight }}>{Math.round(g.progress)}%</span>
        <span style={{ ...G, ...NUM, fontSize: 12, color: T.inkLight }}>{fmt(g.meta, g.moeda)}</span>
      </div>
      <div style={{ height: 8, borderRadius: 99, background: T.grayLight, overflow: "hidden", marginTop: 6 }}>
        <div style={{ width: `${Math.max(2, Math.min(100, g.progress))}%`, height: "100%", borderRadius: 99, background: tm.bar }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
        <span style={ghost}>{g.monthly_target ? `${fmt(g.monthly_target, g.moeda)}/mês` : "sem aporte"} · {g.prazo}</span>
        {onContribuir && (g.status ?? "active") === "active" ? (
          <button onClick={(e) => { e.stopPropagation(); onContribuir(g); }} style={{ ...G, fontSize: 11, fontWeight: 700, color: T.green, background: "none", border: "none", cursor: "pointer", padding: 0 }}>+ Aportar</button>
        ) : null}
      </div>
      {g.projection && g.projection.monthsToTarget != null ? (
        <div onClick={(e) => { e.stopPropagation(); onProjection && onProjection(g); }} style={{ marginTop: 8, borderTop: `1px solid ${T.border}`, paddingTop: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, cursor: "pointer" }}>
          <span style={{ ...G, fontSize: 11, color: T.inkLight, display: "inline-flex", alignItems: "center", gap: 5 }}>📈 No ritmo: <b style={{ color: T.ink }}>{g.projection.completionLabel}</b></span>
          {g.projection.onTrack === false ? (
            <span style={{ ...G, fontSize: 11, fontWeight: 700, borderRadius: 9999, padding: "2px 8px", color: T.amber, background: T.amberLight }}>✕ +{g.projection.monthsVsDeadline}m</span>
          ) : g.projection.onTrack === true ? (
            <span style={{ ...G, fontSize: 11, fontWeight: 700, borderRadius: 9999, padding: "2px 8px", color: T.green, background: T.greenLight }}>✓ no prazo</span>
          ) : (
            <span style={{ ...G, fontSize: 11, fontWeight: 700, borderRadius: 9999, padding: "2px 8px", color: T.inkLight, background: T.grayLight }}>estimado</span>
          )}
        </div>
      ) : null}
    </Card>
  );
}

function EmptyLane({ term, onCreate }) {
  const tm = termMeta(term);
  return (
    <div style={{ border: `1.5px dashed ${T.border}`, borderRadius: 12, background: "rgba(255,255,255,0.5)", padding: "16px 12px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 7, flex: 1, justifyContent: "center" }}>
      <div style={{ ...G, fontSize: 12, fontWeight: 700 }}>{tm.label}</div>
      <div style={{ ...G, fontSize: 11, color: T.inkLight, lineHeight: 1.4 }}>{tm.hint}. {tm.examples}</div>
      <Btn variant="outGray" small onClick={() => onCreate(term)}>+ Criar projeto</Btn>
    </div>
  );
}


/**
 * A soma de um conjunto de metas, escrita de um jeito que não mente.
 *
 * Somar `atual` de uma meta em euro com o de uma em real e carimbar "R$" é um
 * número de moeda nenhuma — o mesmo defeito que o épico multi-moeda existe para
 * matar. Com UMA moeda sai o total nela; com mais de uma, sai a quebra
 * ("R$ 18.500,00 · € 5.200,00"), porque a pessoa guardou os dois e precisa ver
 * os dois.
 *
 * Converter aqui seria pior: a meta RESTRINGE em vez de converter (fincla-api#142),
 * senão o progresso oscilaria com o câmbio sem ninguém ter aportado nada.
 */
function somaPorMoeda(items, campo) {
  const porMoeda = new Map();
  for (const g of items ?? []) {
    const moeda = g.moeda || "BRL";
    porMoeda.set(moeda, (porMoeda.get(moeda) ?? 0) + Number(g[campo] || 0));
  }
  return [...porMoeda.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/** O texto da soma: um número quando há uma moeda, a quebra quando há várias. */
function textoDaSoma(items, campo) {
  const fatias = somaPorMoeda(items, campo);
  if (fatias.length === 0) return fmt(0);
  return fatias.map(([moeda, valor]) => fmt(valor, moeda)).join(" · ");
}

/** `true` quando todas as metas do conjunto estão na mesma moeda. */
function moedaUnica(items) {
  return somaPorMoeda(items, "meta").length <= 1;
}

function laneSubtotal(items) {
  return `${textoDaSoma(items, "atual")} / ${textoDaSoma(items, "meta")}`;
}

const EMPTY_FORM = { nome: "", desc: "", type: "emergency_fund", meta: "", deadline: "", prioridade: "media", monthly_target: "", annual_return_rate: "", term: "", status: "active" };

/** M1 — Projetos de Vida. Vive dentro do hub Planejamento (área "goals"). */
export function LifeProjectsPage({ organizationId = null, dataMode = "live", isMobile = false, initialMetas }) {
  const navigate = useNavigate();
  const urlSearch = useSearch({ strict: false });
  const live = shouldUseRealData(organizationId, dataMode);
  const goalsData = useGoalsData({ organizationId, enabled: live });
  const orgBase = useOrganizationBaseCurrency(organizationId, { enabled: live });
  const capacity = useEconomyCapacityData({ organizationId, months: 3, enabled: live });
  const isWide = useIsWide(1100);

  const [localGoals, setLocalGoals] = useState(() =>
    resolveLocalData({ dataMode, mockData: initialMetas !== undefined ? initialMetas : LIFE_PROJECTS_MOCK, emptyData: initialMetas ?? [] }),
  );
  const goals = live ? goalsData.goals : localGoals;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [projGoal, setProjGoal] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const [contribGoal, setContribGoal] = useState(null);

  /**
   * O aporte é da META: grava uma contribuição nela (e a barra anda). Antes o
   * botão abria a transação genérica como receita e a meta ficava parada.
   */
  async function submitContribution(goal, payload, { newAccount = null } = {}) {
    if (live) {
      let body = payload;
      if (newAccount) {
        // A conta nasce antes do aporte. Se o aporte falhar depois, ela já existe:
        // o erro leva a conta junto, e o modal passa a usá-la em vez de criar outra.
        let created;
        try {
          created = await createAccount(organizationId, newAccount);
        } catch (e) {
          throw new Error(handleApiError(e));
        }
        body = { ...payload, destination_account_id: created.id };
        try {
          await goalsData.contribute(goal.id, body);
        } catch (e) {
          throw Object.assign(new Error(e?.message || "Não foi possível registrar o aporte."), { createdAccount: created });
        }
      } else {
        await goalsData.contribute(goal.id, body);
      }
    } else {
      setLocalGoals((cur) => cur.map((g) => {
        if (g.id !== goal.id) return g;
        const atual = Number(g.atual || 0) + payload.amount;
        return { ...g, atual, progress: g.meta ? Math.min(100, (atual / Number(g.meta)) * 100) : 0 };
      }));
    }
    setContribGoal(null);
  }

  function openCreate(term = "") {
    setEditing(null);
    setForm({ ...EMPTY_FORM, term });
    setModalOpen(true);
  }
  function openEdit(g) {
    setEditing(g);
    setForm({
      nome: g.nome, desc: g.desc || "", type: g.type || "other", meta: g.meta ? formatAmountInput(g.meta, goalDecimals(g)) : "",
      deadline: deadlineToMonthInput(g.deadline), prioridade: g.prioridade || "media",
      /* No formato do campo ("1.500,50"), não `String(1500.5)`: o parser do campo
         lê ponto como milhar, e "1500.5" virava 15005 ao salvar (#288). */
      monthly_target: g.monthly_target ? formatAmountInput(g.monthly_target, goalDecimals(g)) : "",
      annual_return_rate: rateToPercentInput(g.annual_return_rate), term: g.termExplicit || "", status: g.status || "active",
    });
    setModalOpen(true);
  }

  // deep-link: ?add=1 abre o form
  useEffect(() => {
    if (urlSearch[FC.ADD] !== "1") return;
    openCreate();
    navigate({ replace: true, search: (prev) => { const n = { ...prev }; delete n[FC.ADD]; return n; } });
  }, [urlSearch[FC.ADD], navigate]);

  // Moeda dos valores do formulário (#284): a da meta ao editar; a base ao criar.
  const formCurrency = editing?.moeda ?? orgBase.currency ?? null;
  const formMoneyInvalid = goalFormMoneyInvalid(form, formCurrency);
  // Moeda ainda chegando (base da org): salvar agora leria "1,500" em R$ por engano.
  const formCurrencyPending = !editing?.moeda && live && orgBase.status === "loading";

  async function submit() {
    if (!form.nome.trim() || formMoneyInvalid.meta || formMoneyInvalid.monthly_target || formCurrencyPending) return;
    if (live) {
      try {
        // Lido na moeda da meta (#284): a dela ao editar; a base ao criar.
        if (editing) await goalsData.updateGoal(editing.id, buildUpdateGoalPayload(form, formCurrency));
        else await goalsData.createGoal({ ...buildCreateGoalPayload(form, formCurrency), organization_id: organizationId });
        setModalOpen(false);
      } catch { /* erro em goalsData.error */ }
    } else {
      // modo mock/empty: atualiza estado local
      const meta = parseMoneyInputFor(form.meta, formCurrency) || 0;
      const next = {
        id: editing?.id || `local-${Date.now()}`, nome: form.nome, desc: form.desc, type: form.type,
        meta, atual: editing?.atual || 0, progress: editing ? editing.progress : 0,
        monthly_target: form.monthly_target ? (parseMoneyInputFor(form.monthly_target, formCurrency) ?? null) : null,
        annual_return_rate: form.annual_return_rate ? Number(String(form.annual_return_rate).replace(",", ".")) / 100 : null,
        deadline: form.deadline ? `${form.deadline}-01` : null,
        prazo: form.deadline ? form.deadline.split("-").reverse().join("/") : "Sem prazo",
        term: form.term || "none", prioridade: form.prioridade,
      };
      setLocalGoals((cur) => (editing ? cur.map((g) => (g.id === editing.id ? next : g)) : [...cur, next]));
      setModalOpen(false);
    }
  }

  // hero
  const totalSaved = goals.reduce((s, g) => s + Number(g.atual || 0), 0);
  const totalTarget = goals.reduce((s, g) => s + Number(g.meta || 0), 0);
  const overallPct = totalTarget > 0 ? Math.min(100, (totalSaved / totalTarget) * 100) : 0;
  const totalMonthly = goals.reduce((s, g) => s + Number(g.monthly_target || 0), 0);
  const avgSurplus = live && capacity.data ? Number(capacity.data.avg_surplus) : null;
  const hasCap = avgSurplus != null && avgSurplus > 0 && totalMonthly > 0;
  const fits = hasCap ? totalMonthly <= avgSurplus : null;
  const usagePct = hasCap ? Math.min(100, (totalMonthly / avgSurplus) * 100) : 0;
  const diff = hasCap ? Math.abs(avgSurplus - totalMonthly) : 0;

  const byTerm = useMemo(() => {
    const groups = { short: [], medium: [], long: [], none: [] };
    for (const g of goals) (groups[g.term] || groups.none).push(g);
    for (const k of Object.keys(groups)) groups[k].sort((a, b) => priorityMeta(b.prioridade).n - priorityMeta(a.prioridade).n);
    return groups;
  }, [goals]);

  const isEmpty = goals.length === 0 && (!live || goalsData.hasLoaded);
  const verdictColor = fits === false ? T.amber : T.green;
  const verdictTint = fits === false ? T.amberLight : T.greenLight;

  return (
    <PageEnter>
      <div style={{ ...G, fontSize: 11, color: T.inkLight, marginBottom: 6 }}>Planejamento · Objetivos</div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <PageTitle sans="Projetos de" serif="Vida" />
        <Btn variant="dark" onClick={() => openCreate()} small={isMobile}>+ Novo projeto</Btn>
      </div>

      {live && goalsData.error ? (
        <div style={{ ...G, fontSize: 12, color: T.red, background: T.redLight, borderRadius: 9, padding: "9px 12px", marginTop: 12 }}>{goalsData.error}</div>
      ) : null}

      {/* HERO — 2 cards */}
      <div style={{ display: "grid", gridTemplateColumns: isWide ? "1.1fr 1fr" : "1fr", gap: 14, marginTop: 14 }}>
        <Card style={{ background: T.ink, borderColor: T.ink, padding: 18, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ ...cap, color: "rgba(255,255,255,0.55)" }}>{isEmpty ? "Comece seus projetos de vida" : "Guardado no total"}</div>
          {isEmpty ? (
            <>
              <div style={{ ...G, fontSize: 15, fontWeight: 600, color: "#fff", marginTop: 6, lineHeight: 1.5 }}>Defina objetivos — reserva, viagem, casa, aposentadoria — e acompanhe o progresso mês a mês.</div>
              <button onClick={() => openCreate()} style={{ ...G, marginTop: 14, alignSelf: "flex-start", background: "#fff", color: T.ink, border: "none", borderRadius: 9, padding: "8px 14px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>+ Criar primeiro projeto</button>
            </>
          ) : (
            <>
              <div style={{ ...G, ...NUM, fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em", color: "#fff", marginTop: 4 }}>{textoDaSoma(goals, "atual")}</div>
              <div style={{ ...G, fontSize: 12, color: "rgba(255,255,255,0.7)", marginTop: 3 }}>
                de {textoDaSoma(goals, "meta")}
                {/* O percentual só existe quando há UMA moeda: 5.200 euros sobre
                    18.000 reais não é uma fração de coisa nenhuma. */}
                {moedaUnica(goals) ? ` · ${Math.round(overallPct)}% do objetivo` : ""}
              </div>
              <div style={{ height: 8, borderRadius: 99, background: "rgba(255,255,255,0.15)", overflow: "hidden", marginTop: 12 }}><div style={{ width: `${overallPct}%`, height: "100%", borderRadius: 99, background: T.greenBar }} /></div>
            </>
          )}
        </Card>

        <Card style={{ padding: 18, display: "flex", flexDirection: "column", justifyContent: "center", background: hasCap ? verdictTint : T.surface, borderColor: hasCap ? (fits === false ? T.amberBorder : T.greenBorder) : T.border }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 9, display: "grid", placeItems: "center", fontSize: 16, background: hasCap ? "#fff" : T.grayLight, color: hasCap ? verdictColor : T.inkLight }}>{hasCap ? (fits === false ? "⚠" : "✓") : "ℹ️"}</div>
            <div>
              <div style={cap}>Aportes × Capacidade</div>
              <div style={{ ...G, fontSize: 11, fontWeight: 600, color: hasCap ? verdictColor : T.inkLight }}>{hasCap ? (fits === false ? "Aperta na sua sobra" : "Cabe na sua sobra") : "Aguardando dados"}</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 24, marginTop: 11 }}>
            <div><div style={ghost}>Aporte planejado</div><div style={{ ...G, ...NUM, fontSize: 18, fontWeight: 800, marginTop: 2 }}>{totalMonthly ? `${fmt(totalMonthly)}` : "—"}</div></div>
            <div><div style={ghost}>Sobra média (M3)</div><div style={{ ...G, ...NUM, fontSize: 18, fontWeight: 800, marginTop: 2, color: avgSurplus != null ? verdictColor : T.inkGhost }}>{avgSurplus != null ? fmt(avgSurplus) : "—"}</div></div>
          </div>
          <div style={{ height: 8, borderRadius: 99, background: hasCap ? "rgba(0,0,0,0.06)" : T.grayLight, overflow: "hidden", marginTop: 12 }}><div style={{ width: `${usagePct}%`, height: "100%", borderRadius: 99, background: hasCap ? verdictColor : T.greenBar }} /></div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
            <span style={ghost}>{hasCap ? (fits === false ? `excede ${fmt(diff)}/mês` : `folga ${fmt(diff)}/mês`) : "Defina lançamentos para comparar"}</span>
            {hasCap ? <span style={ghost}>usa {Math.round((totalMonthly / avgSurplus) * 100)}%</span> : null}
          </div>
        </Card>
      </div>

      {/* BOARD por prazo */}
      {isWide ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14, marginTop: 16 }}>
          {TERMS.map((tm) => {
            const items = byTerm[tm.id];
            return (
              <div key={tm.id} style={{ background: T.grayLight, border: `1px solid ${T.border}`, borderRadius: 14, padding: 10, display: "flex", flexDirection: "column", gap: 9, minHeight: 150 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "3px 4px 2px" }}>
                  <span style={{ width: 14, height: 3, borderRadius: 99, background: tm.color }} />
                  <span style={{ ...G, fontSize: 11, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: tm.color }}>{tm.short}</span>
                  {items.length ? <span style={{ ...ghost, marginLeft: "auto" }}>{laneSubtotal(items)}</span> : null}
                </div>
                {items.length ? items.map((g) => <ProjectCard key={g.id} g={g} onEdit={openEdit} onContribuir={setContribGoal} onProjection={setProjGoal} />) : <EmptyLane term={tm.id} onCreate={openCreate} />}
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ marginTop: 16 }}>
          {TERMS.map((tm) => {
            const items = byTerm[tm.id];
            return (
              <div key={tm.id} style={{ marginTop: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 9 }}>
                  <span style={{ width: 16, height: 2, borderRadius: 99, background: tm.color }} />
                  <span style={{ ...G, fontSize: 11, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: tm.color }}>{tm.label}</span>
                  <span style={{ ...ghost, marginLeft: "auto" }}>{items.length ? laneSubtotal(items) : "0"}</span>
                </div>
                {items.length ? <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>{items.map((g) => <ProjectCard key={g.id} g={g} onEdit={openEdit} onContribuir={setContribGoal} onProjection={setProjGoal} />)}</div> : <EmptyLane term={tm.id} onCreate={openCreate} />}
              </div>
            );
          })}
        </div>
      )}

      {/* Sem prazo */}
      {byTerm.none.length ? (
        <Card style={{ marginTop: 14, padding: "12px 14px" }}>
          <div style={{ ...G, fontSize: 12, fontWeight: 700, marginBottom: 8 }}>🗓️ Sem prazo definido · {byTerm.none.length}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>{byTerm.none.map((g) => <ProjectCard key={g.id} g={g} onEdit={openEdit} onContribuir={setContribGoal} onProjection={setProjGoal} />)}</div>
        </Card>
      ) : null}

      {modalOpen ? (
        <ProjectFormModal editing={editing} form={form} setF={setF} onClose={() => setModalOpen(false)} onSubmit={submit} isSaving={live && goalsData.isSaving} currency={formCurrency} currencyPending={formCurrencyPending} />
      ) : null}

      {contribGoal ? (
        <ContributionModal goal={contribGoal} organizationId={organizationId} live={live} onClose={() => setContribGoal(null)} onSubmit={submitContribution} isSaving={live && goalsData.isSaving} />
      ) : null}

      {projGoal ? (
        <GoalProjectionModal goal={projGoal} organizationId={organizationId} onClose={() => setProjGoal(null)} />
      ) : null}
    </PageEnter>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <span style={{ ...G, fontSize: 11, fontWeight: 600, color: T.inkMid, display: "block", marginBottom: 5 }}>{label}</span>
      {children}
    </label>
  );
}
const inputStyle = { ...G, width: "100%", fontSize: 14, color: T.ink, background: T.surface, border: `1.5px solid ${T.border}`, borderRadius: 9, padding: "9px 11px", outline: "none", boxSizing: "border-box" };

/** Valor ou aporte que não se lê na moeda da meta (#284) — nunca vira 0 em silêncio. */
function goalFormMoneyInvalid(form, currency) {
  return {
    meta: moneyInputStatus(form.meta, currency) === "invalid",
    monthly_target: moneyInputStatus(form.monthly_target, currency) === "invalid",
  };
}

function InvalidHint({ show }) {
  return show ? <span role="alert" style={{ ...G, display: "block", fontSize: 11, color: T.red, marginTop: 4 }}>Valor inválido</span> : null;
}

function ProjectFormModal({ editing, form, setF, onClose, onSubmit, isSaving, currency = null, currencyPending = false }) {
  const invalid = goalFormMoneyInvalid(form, currency);
  const symbol = currencyInfo(currency || "BRL").symbol;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 16px", overflowY: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 460, maxWidth: "100%", background: T.surface, borderRadius: 14, boxShadow: T.lg, padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <PageTitle sans={editing ? "Editar" : "Novo"} serif="projeto" />
          <button onClick={onClose} aria-label="Fechar" style={{ border: "none", background: "none", cursor: "pointer", color: T.inkLight }}><X size={18} /></button>
        </div>
        <ClientAccountStrip style={{ width: "auto", margin: "0 -20px 14px" }} />

        <Field label="Nome"><input style={inputStyle} value={form.nome} onChange={(e) => setF("nome", e.target.value)} placeholder="ex: Reserva de emergência" /></Field>

        <Field label="Tipo">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {GOAL_TYPES.map((t) => {
              const on = form.type === t.id;
              return (
                <button key={t.id} onClick={() => setF("type", t.id)} style={{ ...G, fontSize: 12, fontWeight: 600, border: `1.5px solid ${on ? T.ink : T.border}`, background: on ? T.ink : "transparent", color: on ? "#fff" : T.inkMid, borderRadius: 9, padding: "6px 10px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}>{t.emoji} {t.label}</button>
              );
            })}
          </div>
        </Field>

        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ flex: 1 }}><Field label={`Valor da meta (${symbol})`}><MoneyInput style={inputStyle} value={form.meta} currency={currency} onValueChange={(text) => setF("meta", text)} placeholder="30.000,00" aria-invalid={invalid.meta || undefined} /><InvalidHint show={invalid.meta} /></Field></div>
          <div style={{ flex: 1 }}><Field label="Prazo (mês/ano)"><input type="month" style={inputStyle} value={form.deadline} onChange={(e) => setF("deadline", e.target.value)} /></Field></div>
        </div>

        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ flex: 1 }}><Field label={`Aporte mensal alvo (${symbol})`}><MoneyInput style={inputStyle} value={form.monthly_target} currency={currency} onValueChange={(text) => setF("monthly_target", text)} placeholder="1.000,00" aria-invalid={invalid.monthly_target || undefined} /><InvalidHint show={invalid.monthly_target} /></Field></div>
          {typeSupportsReturn(form.type) ? (
            <div style={{ flex: 1 }}><Field label="Rendimento esperado (% a.a.)"><input style={inputStyle} value={form.annual_return_rate} onChange={(e) => setF("annual_return_rate", e.target.value)} placeholder="10,5" inputMode="decimal" /></Field></div>
          ) : null}
        </div>

        <Field label="Prioridade">
          <div style={{ display: "flex", gap: 6 }}>
            {PRIORITIES.map((p) => {
              const on = form.prioridade === p.id;
              return (
                <button key={p.id} onClick={() => setF("prioridade", p.id)} style={{ ...G, flex: 1, fontSize: 12, fontWeight: 600, border: `1.5px solid ${on ? p.color : T.border}`, background: on ? p.tint : "transparent", color: on ? p.color : T.inkMid, borderRadius: 9, padding: "7px 8px", cursor: "pointer" }}>{p.label}</button>
              );
            })}
          </div>
        </Field>

        <Field label="Descrição (opcional)"><input style={inputStyle} value={form.desc} onChange={(e) => setF("desc", e.target.value)} placeholder="Detalhes do projeto" /></Field>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 9, marginTop: 6 }}>
          <Btn variant="outGray" onClick={onClose}>Cancelar</Btn>
          <Btn variant="dark" onClick={onSubmit} disabled={invalid.meta || invalid.monthly_target || currencyPending}>{isSaving ? "Salvando…" : editing ? "Salvar" : "Criar projeto"}</Btn>
        </div>
      </div>
    </div>
  );
}

