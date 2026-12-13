import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { formatOrganizationsApiError } from "../data/organizationsAdapter.js";
import { useOrganizationMembersData } from "../features/organization/useOrganizationMembersData.js";
import { changePassword as apiChangePassword } from "../../api/auth";
import { listWhatsAppConnections, linkWhatsAppPhone, unlinkWhatsAppPhone, getAssistantInfo } from "../../api/whatsappConnections";
import { WhatsAppPendingVerification } from "../features/settings/WhatsAppPendingVerification.jsx";
import { AiAppsSection } from "../features/aiApps/AiAppsSection.jsx";
import { phoneDigitsMatch } from "../features/settings/whatsappPhoneMatch.js";
import { DEFAULT_PHONE_COUNTRY, PHONE_COUNTRIES, buildE164, findPhoneCountry } from "../features/settings/phoneCountries.js";
import { handleApiError } from "../../api/client";
import {
  Settings,
  Lock,
  Building2,
  Users,
  MessageCircle,
  CreditCard,
  LogOut,
  Key,
  CheckCircle2,
  Smartphone,
  AlertTriangle,
  UserPlus,
  Plus,
} from "lucide-react";
import { T } from "../tokens";
import { G } from "../typography";
import { BillingPanel } from "../features/subscription/BillingPanel.jsx";
import { accessCheckoutPath, canSubscribeDuringCourtesy } from "../features/subscription/accessState.js";
import { ConsultantSubscriptionPanel } from "../features/consultant/ConsultantSubscriptionPanel.jsx";
import { SectionCard, SectionHeader } from "../features/settings/SectionCard.jsx";
import { PushNotificationsSettings } from "../features/settings/PushNotificationsSettings.jsx";
import { PasskeySettings } from "../features/passkeys/PasskeySettings.jsx";
import { PASSKEYS_CHANGED_EVENT } from "../features/passkeys/passkeyEvents.js";
import { ProfileTabs, profilePanelDomId, profileTabDomId } from "../features/settings/ProfileTabs.jsx";
import { PageTitle } from "../components/primitives";
import { CardEmptyWithCta } from "../features/shellExtras.jsx";
import { BaseCurrencySetting } from "../features/organization/baseCurrencyChange/BaseCurrencySetting.jsx";
import { UserTimezoneSetting } from "../features/timezone/profile/UserTimezoneSetting.jsx";
import { OrganizationTimezoneSetting } from "../features/timezone/profile/OrganizationTimezoneSetting.jsx";
import { useActiveOrganization } from "../time/ActiveOrganizationProvider.jsx";
import {
  PROFILE_SECTION_LABELS,
  PROFILE_TABS,
  profileSectionAnchorId,
  profileSettingsTabSlugFromPathname,
  profileTargetFromSlug,
} from "../routing/profileSettingsTabs.js";
import { SPACE } from "../tokens";

function formatOrgTipoLabelForSettings(t) {
  if (t == null || t === "") return "Pessoal";
  const v = String(t).toLowerCase();
  if (v === "business" || v === "negocio") return "Negócio";
  if (v === "couple" || v === "casal") return "Casal";
  if (v === "family" || v === "familia") return "Família";
  if (v === "personal" || v === "outro" || v === "other" || v === "pessoal") {
    return "Pessoal";
  }
  return String(t);
}

function FieldRow({ label, value, action }) {
  return (
    <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"13px 24px", borderBottom:`1px solid ${T.border}` }}>
      <div>
        <div style={{ ...G, fontSize:11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.07em", marginBottom:3 }}>{label}</div>
        <div style={{ ...G, fontSize:14, color:T.ink }}>{value}</div>
      </div>
      {action}
    </div>
  );
}

function BtnPrimary({ onClick, children, small }) {
  return (
    <button onClick={onClick} style={{ ...G, background:T.ink, color:"#fff", border:"none", borderRadius:9, padding:small?"7px 14px":"9px 18px", fontSize:small?11:13, fontWeight:700, cursor:"pointer", display:"flex", alignItems:"center", gap:6, whiteSpace:"nowrap" }}>
      {children}
    </button>
  );
}

function BtnGhost({ onClick, children, danger }) {
  return (
    <button onClick={onClick} style={{ ...G, background:"none", color:danger?T.red:T.inkMid, border:`1px solid ${danger?T.red+"44":T.border}`, borderRadius:9, padding:"7px 14px", fontSize:12, fontWeight:600, cursor:"pointer", display:"flex", alignItems:"center", gap:5, whiteSpace:"nowrap" }}>
      {children}
    </button>
  );
}

export function ConfiguracoesPage({
  onNav,
  isMobile = false,
  onboardingData = null,
  dataMode = "mock",
  organizationId = null,
  currentUser = null,
  membershipRole = null,
  onBaseCurrencyChanged = null,
}) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const settingsTabSlug = profileSettingsTabSlugFromPathname(pathname);
  const target = useMemo(() => profileTargetFromSlug(settingsTabSlug), [settingsTabSlug]);
  const activeTab = target.tab;

  /** Trocar de aba empilha uma entrada no histórico (voltar/avançar andam entre as abas). */
  const goToTab = useCallback(
    (tabId) => {
      navigate({ to: `/profile/${tabId}` });
    },
    [navigate],
  );

  // Link antigo (`/profile/security`, `/profile/members`): abre a aba da seção e rola até ela.
  useEffect(() => {
    if (!target.section) return;
    document.getElementById(profileSectionAnchorId(target.section))?.scrollIntoView?.({ block: "start" });
  }, [target.tab, target.section]);

  const liveMembersEnabled = Boolean(organizationId) && dataMode === "live";
  const liveMembers = useOrganizationMembersData({
    organizationId: organizationId || "",
    enabled: liveMembersEnabled,
  });
  const [inviteInput, setInviteInput] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteErr, setInviteErr] = useState("");
  const [senhaOpen, setSenhaOpen] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState("");
  const [senhaNova, setSenhaNova] = useState("");
  const [senhaConf, setSenhaConf] = useState("");
  const [senhaOk, setSenhaOk] = useState(false);
  const [whatsNums, setWhatsNums] = useState([
    { id: 1, num: "+55 11 99999-0001", nome: "Aislan (pessoal)", status: "ativo",    ultimo: "há 2h" },
    { id: 2, num: "+55 11 98888-0002", nome: "Ana (família)",     status: "ativo",    ultimo: "há 1d" },
  ]);
  const [whatsConns, setWhatsConns] = useState([]);
  const [whatsLoading, setWhatsLoading] = useState(false);
  const [whatsError, setWhatsError] = useState("");
  const [novoNum, setNovoNum] = useState("");
  // Country picked for the new number; Brazil preselected (the code is chosen, not typed).
  const [novoPais, setNovoPais] = useState(DEFAULT_PHONE_COUNTRY);
  const [addNumOpen, setAddNumOpen] = useState(false);
  const [assistantInfo, setAssistantInfo] = useState(null);
  const [pendingLink, setPendingLink] = useState(null);
  const [regenerating, setRegenerating] = useState(false);
  const [numeroCopiado, setNumeroCopiado] = useState(false);
  const [whatsVerified, setWhatsVerified] = useState(false);

  const orgNome  = onboardingData?.orgNome  || "Família Alves";
  const orgTipo  = onboardingData?.orgTipo  || "personal";
  const membros  = onboardingData?.membros?.filter(m => m.trim()) || [];

  const liveEnabled = Boolean(organizationId) && dataMode === "live";
  // F-H0: a organização ativa vem do provedor do app (uma leitura só); o erro dela aparece nas linhas que dependem dela.
  const { organization: orgData, replace: replaceOrganization } = useActiveOrganization();
  const [senhaErr, setSenhaErr] = useState("");
  const [senhaLoading, setSenhaLoading] = useState(false);

  // ── Load WhatsApp connections ──────────────────────────────────────────────
  const refreshWhats = useCallback(async () => {
    if (!liveEnabled) return;
    setWhatsLoading(true);
    setWhatsError("");
    try {
      const resp = await listWhatsAppConnections(organizationId);
      setWhatsConns(resp.connections ?? []);
    } catch (e) {
      setWhatsError(handleApiError(e));
    } finally {
      setWhatsLoading(false);
    }
  }, [liveEnabled, organizationId]);

  useEffect(() => { if (liveEnabled) void refreshWhats(); }, [liveEnabled, refreshWhats]);

  // ── Assistant number (the bot's own number, shown in the hero) ──────────────
  useEffect(() => {
    if (!liveEnabled) return;
    let cancelled = false;
    getAssistantInfo().then(info => { if (!cancelled) setAssistantInfo(info); }).catch(() => {});
    return () => { cancelled = true; };
  }, [liveEnabled]);

  // A pending link is per-organization and per-session; drop it (and any stale
  // error/success) when the active org changes, so its card and poll never bleed
  // into another org.
  useEffect(() => { setPendingLink(null); setWhatsError(""); setWhatsVerified(false); }, [organizationId]);

  // ── WhatsApp CRUD handlers ─────────────────────────────────────────────────
  const handleLinkWhats = useCallback(async () => {
    if (!novoNum.trim()) return;
    if (liveEnabled) {
      setWhatsError("");
      try {
        // POST returns a PENDING link with a one-time code — not an active
        // connection. Show the verification card; the poll below watches for
        // the number to activate once the user sends the code over WhatsApp.
        const pending = await linkWhatsAppPhone({ organization_id: organizationId, phone_number: buildE164(findPhoneCountry(novoPais).dial, novoNum) });
        setPendingLink(pending);
        setNovoNum(""); setAddNumOpen(false);
      } catch (e) { setWhatsError(handleApiError(e)); }
    } else {
      const demoNum = buildE164(findPhoneCountry(novoPais).dial, novoNum);
      setWhatsNums(prev => [...prev, { id: Date.now(), num: demoNum, nome: demoNum, status: "pendente", ultimo: "nunca" }]);
      setNovoNum(""); setAddNumOpen(false);
    }
  }, [liveEnabled, organizationId, novoNum, novoPais]);

  const handleRegenerateCode = useCallback(async () => {
    if (!pendingLink || !liveEnabled) return;
    setRegenerating(true);
    setWhatsError("");
    try {
      const pending = await linkWhatsAppPhone({ organization_id: organizationId, phone_number: pendingLink.phone_number });
      setPendingLink(pending);
    } catch (e) { setWhatsError(handleApiError(e)); }
    finally { setRegenerating(false); }
  }, [pendingLink, liveEnabled, organizationId]);

  // ── Poll for the pending number to activate ─────────────────────────────────
  useEffect(() => {
    if (!liveEnabled || !pendingLink) return;
    let cancelled = false;
    const id = setInterval(async () => {
      try {
        const resp = await listWhatsAppConnections(organizationId);
        const conns = resp.connections ?? [];
        if (cancelled) return;
        setWhatsConns(conns);
        // Match on the exact line (tolerating only the BR 9th-digit variance),
        // NOT on a digit suffix — a different DDD must never look verified.
        const active = conns.some(c => c.is_active && phoneDigitsMatch(c.phone_number, pendingLink.phone_number));
        if (active) {
          setPendingLink(null); // verified → back to the list
          setWhatsVerified(true);
        }
      } catch { /* transient; keep polling */ }
    }, 3000);
    return () => { cancelled = true; clearInterval(id); };
  }, [liveEnabled, pendingLink, organizationId]);

  // Auto-dismiss the "verified" banner.
  useEffect(() => {
    if (!whatsVerified) return;
    const id = setTimeout(() => setWhatsVerified(false), 5000);
    return () => clearTimeout(id);
  }, [whatsVerified]);

  const handleCopyAssistant = useCallback(async () => {
    const number = assistantInfo?.phone_number;
    if (!number || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(number);
      setNumeroCopiado(true);
    } catch { /* permission denied — the number is on screen */ }
  }, [assistantInfo]);

  // Reset the "copied" hint without leaking a timer if the page unmounts.
  useEffect(() => {
    if (!numeroCopiado) return;
    const id = setTimeout(() => setNumeroCopiado(false), 1800);
    return () => clearTimeout(id);
  }, [numeroCopiado]);

  const handleUnlinkWhats = useCallback(async (connId) => {
    if (liveEnabled) {
      setWhatsError("");
      try {
        await unlinkWhatsAppPhone(connId);
        await refreshWhats();
      } catch (e) { setWhatsError(handleApiError(e)); }
    } else {
      setWhatsNums(prev => prev.filter(x => x.id !== connId));
    }
  }, [liveEnabled, refreshWhats]);

  // ── Password change handler ────────────────────────────────────────────────
  const handleSenha = useCallback(async () => {
    if (!senhaAtual || !senhaNova || !senhaConf) return;
    if (senhaNova !== senhaConf) { setSenhaErr("As senhas não coincidem."); return; }
    setSenhaLoading(true);
    setSenhaErr("");
    try {
      await apiChangePassword(senhaAtual, senhaNova);
      // O servidor remove as biometrias ao trocar a senha: a lista do bloco "Entrar sem senha" precisa reler.
      window.dispatchEvent(new CustomEvent(PASSKEYS_CHANGED_EVENT));
      setSenhaOk(true);
      setSenhaOpen(false);
      setSenhaAtual(""); setSenhaNova(""); setSenhaConf("");
      setTimeout(() => setSenhaOk(false), 3000);
    } catch (e) {
      setSenhaErr(handleApiError(e));
    } finally {
      setSenhaLoading(false);
    }
  }, [senhaAtual, senhaNova, senhaConf]);

  // ── Content renderers ──────────────────────────────────────────────────────
  const renderPerfil = () => {
    const fullName = currentUser
      ? [currentUser.first_name, currentUser.last_name].filter(Boolean).join(" ") || currentUser.email
      : "—";
    const email = currentUser?.email ?? "—";
    const initials = (() => {
      const parts = fullName.trim().split(/\s+/).filter(Boolean);
      if (!parts.length) return "??";
      if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    })();
    const plan = currentUser?.subscription?.plan ?? "free";
    // Catalog now ships multiple slugs (essential/pro/beta/…); render the slug
    // uppercased so the badge reflects whatever the backend returns instead of
    // collapsing everything not-premium-not-beta to FREE.
    const planLabel = plan ? String(plan).toUpperCase() : "—";
    const rolePt = currentUser?.role === "owner" ? "Administrador" : currentUser?.role === "member" ? "Membro" : currentUser?.role ?? "—";
    const memberSince = currentUser?.created_at
      ? new Date(currentUser.created_at).toLocaleDateString("pt-BR")
      : "—";
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        <SectionCard>
          <div style={{ height:72, background:`linear-gradient(135deg, #1A1A2E 0%, #2563EB 60%, #7C3AED 100%)`, position:"relative" }}/>
          <div style={{ padding:"0 24px 20px", position:"relative" }}>
            <div style={{ display:"flex", alignItems:"flex-end", justifyContent:"space-between", marginBottom:14 }}>
              <div style={{ width:64, height:64, borderRadius:9999, background:`linear-gradient(135deg, ${T.blue}, ${T.purple})`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:20, fontWeight:800, color:"#fff", border:"3px solid #fff", marginTop:-32, flexShrink:0 }}>{initials}</div>
              <BtnGhost onClick={() => onNav("__logout__")} danger><LogOut size={13}/> Sair da conta</BtnGhost>
            </div>
            <div style={{ ...G, fontSize:18, fontWeight:800, color:T.ink, marginBottom:3 }}>{fullName}</div>
            <div style={{ ...G, fontSize:13, color:T.inkMid, marginBottom:10 }}>{email}</div>
            <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
              <span style={{ ...G, fontSize:11, fontWeight:700, background:T.purpleLight, color:T.purple, padding:"3px 10px", borderRadius:99 }}>{planLabel}</span>
              <span style={{ ...G, fontSize:11, fontWeight:600, background:T.grayLight, color:T.inkMid, padding:"3px 10px", borderRadius:99 }}>{rolePt}</span>
              <span style={{ ...G, fontSize:11, color:T.inkLight, padding:"3px 10px" }}>Membro desde {memberSince}</span>
            </div>
          </div>
        </SectionCard>

        <SectionCard>
          <SectionHeader icon={<Settings size={16} color={T.blue}/>} title="Informações da conta" sub="Dados pessoais e de acesso"/>
          <FieldRow label="Nome completo" value={fullName} action={<BtnGhost onClick={()=>{}}>Editar</BtnGhost>}/>
          <FieldRow label="E-mail" value={email} action={<BtnGhost onClick={()=>{}}>Alterar</BtnGhost>}/>
          <UserTimezoneSetting currentUser={currentUser} isMobile={isMobile}/>
          <div style={{ padding:"13px 24px" }}>
            <div style={{ ...G, fontSize:11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.07em", marginBottom:3 }}>Idioma</div>
            <div style={{ ...G, fontSize:14, color:T.ink }}>Português (Brasil)</div>
          </div>
        </SectionCard>

        <PasskeySettings />
        <PushNotificationsSettings />
      </div>
    );
  };

  const renderSeguranca = () => (
    <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
      <SectionCard>
        <SectionHeader icon={<Lock size={16} color={T.blue}/>} title="Segurança" sub="Gerencie o acesso à sua conta"/>
        <div style={{ padding:"16px 24px", borderBottom:`1px solid ${T.border}` }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom: senhaOpen ? 16 : 0 }}>
            <div>
              <div style={{ ...G, fontSize:13, fontWeight:700, color:T.ink, marginBottom:2 }}>Senha</div>
              <div style={{ ...G, fontSize:12, color:T.inkMid }}>Última alteração: nunca</div>
            </div>
            <BtnGhost onClick={() => setSenhaOpen(o => !o)}><Key size={12}/> Alterar Senha</BtnGhost>
          </div>
          {senhaOpen && (
            <div style={{ display:"flex", flexDirection:"column", gap:10, marginTop:16, paddingTop:16, borderTop:`1px solid ${T.border}` }}>
              {[["Senha atual", senhaAtual, setSenhaAtual],["Nova senha", senhaNova, setSenhaNova],["Confirmar nova senha", senhaConf, setSenhaConf]].map(([label, val, set]) => (
                <div key={label}>
                  <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.07em", marginBottom:6 }}>{label}</div>
                  <input type="password" value={val} onChange={e => set(e.target.value)} placeholder="••••••••"
                    style={{ ...G, width:"100%", padding:"10px 13px", border:`1.5px solid ${T.border}`, borderRadius:9, fontSize:13, color:T.ink, background:T.bg, outline:"none" }}/>
                </div>
              ))}
              <div style={{ ...G, fontSize:12, color:T.inkMid }}>Ao trocar a senha, as biometrias cadastradas são removidas e precisam ser ativadas de novo.</div>
              {senhaErr && (
                <div style={{ ...G, fontSize:12, color:T.red, marginTop:4 }}>{senhaErr}</div>
              )}
              <div style={{ display:"flex", gap:10, marginTop:4 }}>
                <BtnGhost onClick={() => { setSenhaOpen(false); setSenhaAtual(""); setSenhaNova(""); setSenhaConf(""); setSenhaErr(""); }}>Cancelar</BtnGhost>
                <BtnPrimary onClick={handleSenha}>
                  {senhaOk ? <><CheckCircle2 size={13}/> Salvo!</> : senhaLoading ? "Salvando…" : "Salvar senha"}
                </BtnPrimary>
              </div>
            </div>
          )}
        </div>
        <div style={{ padding:"14px 24px", borderBottom:`1px solid ${T.border}` }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div>
              <div style={{ ...G, fontSize:13, fontWeight:700, color:T.ink, marginBottom:2 }}>Autenticação em dois fatores</div>
              <div style={{ ...G, fontSize:12, color:T.inkMid }}>Adicione uma camada extra de proteção</div>
            </div>
            <span style={{ ...G, fontSize:11, fontWeight:700, background:T.amberLight, color:T.amber, padding:"3px 10px", borderRadius:99 }}>Desativado</span>
          </div>
        </div>
        <div style={{ padding:"14px 24px" }}>
          <div style={{ ...G, fontSize:13, fontWeight:700, color:T.ink, marginBottom:10 }}>Sessões ativas</div>
          {[
            { device:"Chrome — macOS", ip:"189.6.xxx.xxx", last:"Agora", current:true },
            { device:"Safari — iPhone 15", ip:"189.6.xxx.xxx", last:"há 3h", current:false },
          ].map((s, i) => (
            <div key={i} style={{ display:"flex", alignItems:"center", gap:12, padding:"10px 0", borderBottom: i===0 ? `1px solid ${T.border}` : "none" }}>
              <div style={{ width:36, height:36, borderRadius:9, background:T.grayLight, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
                <Smartphone size={16} color={T.inkMid}/>
              </div>
              <div style={{ flex:1 }}>
                <div style={{ ...G, fontSize:12, fontWeight:600, color:T.ink }}>{s.device} {s.current && <span style={{ ...G, fontSize: 11, fontWeight:700, background:T.greenLight, color:T.green, padding:"1px 7px", borderRadius:99, marginLeft:6 }}>atual</span>}</div>
                <div style={{ ...G, fontSize:11, color:T.inkLight }}>{s.ip} · {s.last}</div>
              </div>
              {!s.current && <BtnGhost danger onClick={()=>{}}>Revogar</BtnGhost>}
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );

  const renderOrganizacao = () => {
    const nome = orgData?.name ?? onboardingData?.orgNome ?? "—";
    const tipo = orgData?.org_type ?? onboardingData?.orgTipo ?? null;
    const orgId = orgData?.id ?? organizationId ?? null;
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        <SectionCard>
          <SectionHeader icon={<Building2 size={16} color={T.blue}/>} title="Organização" sub="Gerencie seu espaço de trabalho"/>
          <FieldRow label="Nome" value={nome} action={<BtnGhost onClick={()=>{}}>Editar</BtnGhost>}/>
          <FieldRow label="Tipo" value={formatOrgTipoLabelForSettings(tipo)} action={null}/>
          {liveEnabled ? (
            <>
              <BaseCurrencySetting organizationId={orgId} baseCurrency={orgData?.base_currency ?? null} membershipRole={membershipRole} isMobile={isMobile}
                onGoToTransactions={() => onNav?.("transactions")}
                onChanged={(applied) => {
                  if (applied?.organization) replaceOrganization(applied.organization);
                  onBaseCurrencyChanged?.(applied);
                }} />
              <OrganizationTimezoneSetting key={orgId} membershipRole={membershipRole} isMobile={isMobile} />
            </>
          ) : null}
          <FieldRow label="ID da organização" value={<span style={{ ...G, fontFamily:"'Geist Mono', monospace", fontSize:12, color:T.inkLight }}>{orgId ?? "—"}</span>} action={null}/>
          <div style={{ padding:"13px 24px" }}>
            <div style={{ ...G, fontSize:11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.07em", marginBottom:3 }}>Status</div>
            <span style={{ ...G, fontSize:12, fontWeight:700, background:T.greenLight, color:T.green, padding:"3px 10px", borderRadius:99 }}>Ativa</span>
          </div>
        </SectionCard>
        <SectionCard>
          <div style={{ padding:"16px 24px", display:"flex", alignItems:"center", gap:10 }}>
            <AlertTriangle size={16} color={T.red}/>
            <div style={{ flex:1 }}>
              <div style={{ ...G, fontSize:13, fontWeight:700, color:T.red, marginBottom:2 }}>Zona de perigo</div>
              <div style={{ ...G, fontSize:12, color:T.inkMid }}>Ações irreversíveis que afetam toda a organização.</div>
            </div>
            <BtnGhost danger onClick={()=>{}}>Excluir organização</BtnGhost>
          </div>
        </SectionCard>
      </div>
    );
  };

  const renderMembros = () => {
    if (liveMembersEnabled) {
      const displayName = (u) =>
        [u?.first_name, u?.last_name].filter(Boolean).join(" ").trim() || u?.email || "Conta";
      const rowInitials = (label) => {
        const parts = String(label).trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return "??";
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
      };
      const pendingInvites = liveMembers.invitations.filter((inv) => inv.status === "pending");
      const memberColors = [T.purple, T.blue, T.green, "#D97706"];

      return (
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
          <SectionCard>
            <div style={{ padding:"16px 24px 14px", borderBottom:`1px solid ${T.border}`, display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10 }}>
              <div style={{ display:"flex", alignItems:"center", gap:12 }}>
                <div style={{ width:36, height:36, borderRadius:10, background:T.blueLight, display:"flex", alignItems:"center", justifyContent:"center" }}>
                  <Users size={16} color={T.blue}/>
                </div>
                <div>
                  <div style={{ ...G, fontSize:16, fontWeight:800, color:T.ink }}>Membros</div>
                  <div style={{ ...G, fontSize:12, color:T.inkMid }}>
                    {liveMembers.totalMembers ? `${liveMembers.totalMembers} na organização` : "Gerencie quem tem acesso à organização"}
                  </div>
                </div>
              </div>
            </div>

            {liveMembers.loading && (
              <div style={{ padding:"16px 24px", ...G, fontSize:13, color:T.inkLight }}>Carregando membros…</div>
            )}
            {liveMembers.error && (
              <div style={{ padding:"16px 24px", display:"flex", gap:8, alignItems:"flex-start" }}>
                <AlertTriangle size={16} color={T.red} style={{ flexShrink:0, marginTop:2 }} />
                <div style={{ ...G, fontSize:13, color:T.red }}>{liveMembers.error}</div>
              </div>
            )}

            <div style={{ padding:"12px 24px", borderBottom:`1px solid ${T.border}`, display:"flex", flexDirection: isMobile ? "column" : "row", gap:10, alignItems: isMobile ? "stretch" : "center" }}>
              <input
                value={inviteInput}
                onChange={(e) => { setInviteInput(e.target.value); setInviteErr(""); }}
                placeholder="email@convidado.com (vários separados por vírgula)"
                style={{ ...G, flex:1, minWidth:0, padding:"9px 12px", border:`1.5px solid ${T.border}`, borderRadius:9, fontSize:13, color:T.ink, background:T.surface, outline:"none" }}
              />
              <BtnPrimary
                small
                onClick={async () => {
                  const parts = inviteInput.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
                  if (!parts.length) {
                    setInviteErr("Informe pelo menos um e-mail.");
                    return;
                  }
                  setInviteBusy(true);
                  setInviteErr("");
                  try {
                    await liveMembers.inviteByEmails(parts);
                    setInviteInput("");
                  } catch (e) {
                    setInviteErr(formatOrganizationsApiError(e));
                  } finally {
                    setInviteBusy(false);
                  }
                }}
              >
                {inviteBusy ? "Enviando…" : <><UserPlus size={12}/> Convidar</>}
              </BtnPrimary>
            </div>
            {inviteErr && (
              <div style={{ padding:"0 24px 12px", ...G, fontSize:12, color:T.red }}>{inviteErr}</div>
            )}

            {!liveMembers.loading && liveMembers.members.map((m, i, arr) => {
              const self = currentUser && m.user_id === currentUser.id;
              const label = self ? displayName(currentUser) : `Participante (${m.user_id.slice(0, 8)}…)`;
              const sub = self && currentUser?.email ? currentUser.email : `ID ${m.user_id}`;
              const rolePt = m.role === "owner" ? "Administrador" : "Membro";
              const color = memberColors[i % memberColors.length];
              return (
                <div key={m.membership_id || m.user_id} style={{ display:"flex", alignItems:"center", gap:12, padding:"13px 24px", borderBottom: i < arr.length - 1 ? `1px solid ${T.border}` : "none" }}>
                  <div style={{ width:38, height:38, borderRadius:9999, background:`linear-gradient(135deg,${color},${color}99)`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:800, color:"#fff", flexShrink:0 }}>{rowInitials(label)}</div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ ...G, fontSize:13, fontWeight:700, color:T.ink, display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                      {label}
                      {self && <span style={{ ...G, fontSize: 11, fontWeight:700, background:T.grayLight, color:T.inkLight, padding:"1px 7px", borderRadius:99 }}>você</span>}
                    </div>
                    <div style={{ ...G, fontSize:11, color:T.inkLight, wordBreak:"break-all" }}>{sub}</div>
                  </div>
                  <span style={{ ...G, fontSize:11, fontWeight:600, background: m.role === "owner" ? T.purpleLight : T.grayLight, color: m.role === "owner" ? T.purple : T.inkMid, padding:"3px 10px", borderRadius:99, flexShrink:0 }}>{rolePt}</span>
                  {!self && m.role !== "owner" && (
                    <BtnGhost danger onClick={() => { void liveMembers.removeOrgMember(m.user_id); }}>Remover</BtnGhost>
                  )}
                </div>
              );
            })}

            {pendingInvites.length > 0 && (
              <>
                <div style={{ padding:"14px 24px 6px", ...G, fontSize:11, fontWeight:700, color:T.inkLight, letterSpacing:"0.06em" }}>CONVITES PENDENTES</div>
                {pendingInvites.map((inv, j) => (
                  <div key={inv.id} style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap", padding:"10px 24px", borderBottom: j < pendingInvites.length - 1 ? `1px solid ${T.border}` : "none" }}>
                    <div style={{ flex:1, minWidth:160, ...G, fontSize:13, color:T.ink }}>{inv.email}</div>
                    <BtnGhost onClick={() => { void liveMembers.resendInvite(inv.id); }}>Reenviar</BtnGhost>
                    <BtnGhost danger onClick={() => { void liveMembers.cancelInvite(inv.id); }}>Cancelar</BtnGhost>
                  </div>
                ))}
              </>
            )}
          </SectionCard>
        </div>
      );
    }

    return (
      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        <SectionCard>
          <div style={{ padding:"16px 24px 14px", borderBottom:`1px solid ${T.border}`, display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div style={{ display:"flex", alignItems:"center", gap:12 }}>
              <div style={{ width:36, height:36, borderRadius:10, background:T.blueLight, display:"flex", alignItems:"center", justifyContent:"center" }}>
                <Users size={16} color={T.blue}/>
              </div>
              <div>
                <div style={{ ...G, fontSize:16, fontWeight:800, color:T.ink }}>Membros</div>
                <div style={{ ...G, fontSize:12, color:T.inkMid }}>Gerencie quem tem acesso à organização</div>
              </div>
            </div>
            <BtnPrimary small onClick={()=>{}}><UserPlus size={12}/> Convidar</BtnPrimary>
          </div>
          {/* Owner */}
          {[
            { initials:"AS", name:"Aislan Santos", email:"aislan@email.com", role:"Administrador", since:"04/03/2026", color:T.purple, self:true },
            ...(membros.length > 0 ? membros.map((m) => ({
              initials: m.substring(0,2).toUpperCase(), name:m, email:`${m.toLowerCase().replace(/\s+/g,".")}@email.com`,
              role:"Membro", since:"04/03/2026", color:T.blue, self:false,
            })) : [
              { initials:"AS", name:"Ana Souza", email:"ana.souza@email.com", role:"Membro", since:"04/03/2026", color:T.green, self:false },
            ]),
          ].map((m, i, arr) => (
            <div key={i} style={{ display:"flex", alignItems:"center", gap:12, padding:"13px 24px", borderBottom: i < arr.length-1 ? `1px solid ${T.border}` : "none" }}>
              <div style={{ width:38, height:38, borderRadius:9999, background:`linear-gradient(135deg,${m.color},${m.color}99)`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:800, color:"#fff", flexShrink:0 }}>{m.initials}</div>
              <div style={{ flex:1 }}>
                <div style={{ ...G, fontSize:13, fontWeight:700, color:T.ink, display:"flex", alignItems:"center", gap:7 }}>
                  {m.name} {m.self && <span style={{ ...G, fontSize: 11, fontWeight:700, background:T.grayLight, color:T.inkLight, padding:"1px 7px", borderRadius:99 }}>você</span>}
                </div>
                <div style={{ ...G, fontSize:11, color:T.inkLight }}>{m.email}</div>
              </div>
              <span style={{ ...G, fontSize:11, fontWeight:600, background: m.role==="Administrador" ? T.purpleLight : T.grayLight, color: m.role==="Administrador" ? T.purple : T.inkMid, padding:"3px 10px", borderRadius:99 }}>{m.role}</span>
              {!m.self && <BtnGhost danger onClick={()=>{}}>Remover</BtnGhost>}
            </div>
          ))}
        </SectionCard>
      </div>
    );
  };

  const renderWhatsAppBody = () => (
    <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
      {/* Hero informativo */}
      <div style={{ background:"#1A1A2E", borderRadius:16, padding:"20px 24px", position:"relative", overflow:"hidden" }}>
        <div style={{ position:"absolute", top:-40, right:-40, width:130, height:130, borderRadius:"50%", background:"rgba(37,99,235,0.12)" }}/>
        <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:12 }}>
          <div style={{ width:40, height:40, borderRadius:11, background:"rgba(37,99,235,0.2)", display:"flex", alignItems:"center", justifyContent:"center" }}>
            <MessageCircle size={20} color="#60A5FA"/>
          </div>
          <div>
            <div style={{ ...G, fontSize:15, fontWeight:800, color:"#fff" }}>Assistente WhatsApp</div>
            <div style={{ ...G, fontSize:12, color:"rgba(255,255,255,0.45)" }}>Registre transações por voz ou texto</div>
          </div>
        </div>
        <div style={{ ...G, fontSize:13, color:"rgba(255,255,255,0.6)", lineHeight:1.7 }}>
          Envie uma mensagem para o número do assistente e ele registrará automaticamente a transação na sua conta Fincla. Os números autorizados abaixo têm acesso.
        </div>
        <div style={{ marginTop:14, display:"flex", alignItems:"center", gap:10, background:"rgba(255,255,255,0.06)", borderRadius:10, padding:"10px 14px" }}>
          <div style={{ ...G, fontSize:11, color:"rgba(255,255,255,0.4)", textTransform:"uppercase", letterSpacing:"0.07em" }}>Número do assistente</div>
          <div style={{ ...G, fontFamily:"'Geist Mono',monospace", fontSize:14, fontWeight:700, color:"#60A5FA", flex:1 }}>
            {assistantInfo?.phone_number || (liveEnabled ? "carregando…" : "+55 11 9xxxx-xxxx")}
          </div>
          <button
            onClick={handleCopyAssistant}
            disabled={!assistantInfo?.phone_number}
            aria-label="Copiar número do assistente"
            style={{ ...G, fontSize:11, fontWeight:700, color: numeroCopiado ? "#34D399" : "rgba(255,255,255,0.5)", background:"rgba(255,255,255,0.08)", border:"none", borderRadius:7, padding:"5px 10px", cursor: assistantInfo?.phone_number ? "pointer" : "default" }}>
            {numeroCopiado ? "Copiado" : "Copiar"}
          </button>
        </div>
      </div>

      <SectionCard>
        <div style={{ padding:"16px 24px 14px", borderBottom:`1px solid ${T.border}`, display:"flex", alignItems:"center", justifyContent:"space-between" }}>
          <div>
            <div style={{ ...G, fontSize:15, fontWeight:800, color:T.ink }}>Números autorizados</div>
            <div style={{ ...G, fontSize:12, color:T.inkMid }}>
              {liveEnabled ? whatsConns.length : whatsNums.length} número{(liveEnabled ? whatsConns.length : whatsNums.length) !== 1 ? "s" : ""} com acesso
            </div>
          </div>
          <BtnPrimary small onClick={() => setAddNumOpen(o => !o)}><Plus size={12}/> Vincular número</BtnPrimary>
        </div>
        {whatsLoading && <div style={{ padding:"12px 24px", ...G, fontSize:13, color:T.inkLight }}>Carregando conexões…</div>}
        {whatsError && <div style={{ padding:"12px 24px", ...G, fontSize:12, color:T.red }}>{whatsError}</div>}
        {liveEnabled && whatsVerified && (
          <div role="status" style={{ padding:"11px 24px", ...G, fontSize:13, fontWeight:700, color:T.green, background:T.greenLight, borderBottom:`1px solid ${T.border}` }}>
            ✅ Número verificado e ativado.
          </div>
        )}
        {/* Pending verification — the number was just linked and awaits its code */}
        {liveEnabled && pendingLink && (
          <WhatsAppPendingVerification
            code={pendingLink.verification_code}
            phoneNumber={pendingLink.phone_number}
            expiresAt={pendingLink.expires_at}
            waMeUrl={pendingLink.wa_me_url}
            onRegenerate={handleRegenerateCode}
            regenerating={regenerating}
          />
        )}
        {/* Add form */}
        {addNumOpen && (
          <div style={{ padding:"14px 24px", borderBottom:`1px solid ${T.border}`, background:T.greenLight }}>
            <div style={{ ...G, fontSize:11, fontWeight:700, color:T.green, textTransform:"uppercase", letterSpacing:"0.07em", marginBottom:10 }}>Novo número</div>
            <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
              <select value={novoPais} onChange={e => setNovoPais(e.target.value)} aria-label="País do número"
                style={{ ...G, flex:"1 1 160px", padding:"9px 10px", border:`1.5px solid ${T.border}`, borderRadius:9, fontSize:13, color:T.ink, background:T.surface, outline:"none" }}>
                {PHONE_COUNTRIES.map(c => <option key={c.code} value={c.code}>{c.flag} {c.name} (+{c.dial})</option>)}
              </select>
              <input value={novoNum} onChange={e => setNovoNum(e.target.value)} placeholder={findPhoneCountry(novoPais).placeholder}
                inputMode="tel" aria-label="Número com DDD"
                style={{ ...G, flex:"1 1 200px", padding:"9px 12px", border:`1.5px solid ${T.border}`, borderRadius:9, fontSize:13, color:T.ink, background:T.surface, outline:"none" }}/>
              <BtnPrimary small onClick={handleLinkWhats}>Vincular</BtnPrimary>
              <BtnGhost onClick={() => { setAddNumOpen(false); setNovoNum(""); }}>Cancelar</BtnGhost>
            </div>
            <div style={{ ...G, fontSize:11, color:T.green, marginTop:8 }}>💡 Geramos um código; você o envia ao assistente pelo WhatsApp, do próprio número, para verificá-lo.</div>
          </div>
        )}
        {/* Numbers list — live */}
        {liveEnabled && whatsConns.map((c, i) => (
          <div key={c.id} style={{ display:"flex", alignItems:"center", gap:12, padding:"13px 24px", borderBottom: i < whatsConns.length-1 ? `1px solid ${T.border}` : "none" }}>
            <div style={{ width:38, height:38, borderRadius:9, background: c.is_active ? T.greenLight : T.amberLight, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
              <Smartphone size={16} color={c.is_active ? T.green : T.amber}/>
            </div>
            <div style={{ flex:1 }}>
              <div style={{ ...G, fontFamily:"'Geist Mono',monospace", fontSize:13, fontWeight:700, color:T.ink }}>{c.phone_number}</div>
              <div style={{ ...G, fontSize:11, color:T.inkLight, marginTop:2 }}>Conectado em {new Date(c.connected_at).toLocaleDateString("pt-BR")}</div>
            </div>
            <span style={{ ...G, fontSize:11, fontWeight:700, background: c.is_active ? T.greenLight : T.amberLight, color: c.is_active ? T.green : T.amber, padding:"3px 10px", borderRadius:99 }}>
              {c.is_active ? "Ativo" : "Inativo"}
            </span>
            <BtnGhost danger onClick={() => handleUnlinkWhats(c.id)}>Revogar</BtnGhost>
          </div>
        ))}
        {/* Numbers list — mock */}
        {!liveEnabled && whatsNums.map((n, i) => (
          <div key={n.id} style={{ display:"flex", alignItems:"center", gap:12, padding:"13px 24px", borderBottom: i < whatsNums.length-1 ? `1px solid ${T.border}` : "none" }}>
            <div style={{ width:38, height:38, borderRadius:9, background: n.status==="ativo" ? T.greenLight : T.amberLight, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
              <Smartphone size={16} color={n.status==="ativo" ? T.green : T.amber}/>
            </div>
            <div style={{ flex:1 }}>
              <div style={{ ...G, fontSize:13, fontWeight:700, color:T.ink, marginBottom:2 }}>{n.nome}</div>
              <div style={{ ...G, fontFamily:"'Geist Mono',monospace", fontSize:12, color:T.inkMid }}>{n.num}</div>
              <div style={{ ...G, fontSize:11, color:T.inkLight, marginTop:2 }}>Último uso: {n.ultimo}</div>
            </div>
            <span style={{ ...G, fontSize:11, fontWeight:700, background: n.status==="ativo" ? T.greenLight : T.amberLight, color: n.status==="ativo" ? T.green : T.amber, padding:"3px 10px", borderRadius:99 }}>
              {n.status === "ativo" ? "Ativo" : "Pendente"}
            </span>
            <BtnGhost danger onClick={() => handleUnlinkWhats(n.id)}>Revogar</BtnGhost>
          </div>
        ))}
        {liveEnabled && !whatsLoading && whatsConns.length === 0 && (
          <CardEmptyWithCta
            icon="📱"
            iconSize={28}
            title="Nenhum número vinculado"
            sub="Vincule um número autorizado para registrar transações pelo assistente no WhatsApp."
            primaryLabel="Vincular número"
            onPrimary={() => setAddNumOpen(true)}
          />
        )}
        {!liveEnabled && whatsNums.length === 0 && (
          <CardEmptyWithCta
            icon="📱"
            iconSize={28}
            title="Nenhum número vinculado"
            sub="Vincule um número autorizado para registrar transações pelo assistente no WhatsApp."
            primaryLabel="Vincular número"
            onPrimary={() => setAddNumOpen(true)}
          />
        )}
      </SectionCard>
    </div>
  );

  const renderAssinatura = () => currentUser?.subscription?.checkout_selection?.persona === "consultant" ? <ConsultantSubscriptionPanel /> : (
    <BillingPanel
      SectionCard={SectionCard}
      SectionHeader={SectionHeader}
      dataMode={dataMode}
      onSubscribe={canSubscribeDuringCourtesy(currentUser) ? () => navigate({ to: accessCheckoutPath(currentUser) }) : null}
    />
  );

  // Sem gate de plano: o assistente WhatsApp não é restrito por plano. O
  // backend ainda fecha a porta para assinatura em atraso, cancelada ou
  // vencida — isso é cobrança, não plano.
  const renderWhatsApp = () => renderWhatsAppBody();

  // Apps de IA (conector MCP): lista e guias vêm de /v1/connector; fora do modo live a seção só mostra os guias.
  const renderAiApps = () => <AiAppsSection isMobile={isMobile} organizationId={organizationId} live={liveEnabled} />;

  const RENDERERS = { perfil:renderPerfil, seguranca:renderSeguranca, organizacao:renderOrganizacao, membros:renderMembros, whatsapp:renderWhatsApp, "apps-ia":renderAiApps, assinatura:renderAssinatura };

  const activeDef = PROFILE_TABS.find((t) => t.id === activeTab) ?? PROFILE_TABS[0];

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:SPACE[16], width:"100%" }}>
      <PageTitle sans="Meu" serif="Perfil" />
      <ProfileTabs tab={activeTab} onSelect={goToTab} isMobile={isMobile} />
      <div role="tabpanel" id={profilePanelDomId(activeTab)} aria-labelledby={isMobile ? undefined : profileTabDomId(activeTab)} aria-label={isMobile ? activeDef.label : undefined}
        style={{ display:"flex", flexDirection:"column", gap:SPACE[24], maxWidth:860, minWidth:0 }}>
        {activeDef.sections.map((section) => (
          <section key={section} id={profileSectionAnchorId(section)} aria-label={PROFILE_SECTION_LABELS[section]}
            style={{ display:"flex", flexDirection:"column", gap:SPACE[12], scrollMarginTop:SPACE[28] * 2 }}>
            {(RENDERERS[section] || (() => null))()}
          </section>
        ))}
      </div>
    </div>
  );
}
