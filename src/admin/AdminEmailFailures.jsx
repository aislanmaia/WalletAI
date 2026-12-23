import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getAdminEmailFailures } from "../api/admin";
import { handleApiError } from "../api/client";
import { formatAdminDate } from "./adminDates";

// The API returns at most this many, newest first.
const LIST_LIMIT = 100;

const when = (value) => formatAdminDate(value, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const attemptsLabel = (count) => `${count} ${count === 1 ? "tentativa" : "tentativas"}`;

export function AdminEmailFailures() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getAdminEmailFailures()
      .then((response) => { if (active) setItems(response.items); })
      .catch((nextError) => { if (active) setError(handleApiError(nextError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  return <div className="admin-directory">
    <div className="admin-page-number">07 / E-MAILS</div>
    <div className="admin-directory-heading">
      <div>
        <h1>E-mails que não saíram</h1>
        <p>E-mails que o Fincla desistiu de enviar: o provedor recusou, ou 24 horas de tentativas não deram certo. Mostra os últimos 90 dias.</p>
      </div>
      <button type="button" className="admin-quiet-button" onClick={() => setReload((value) => value + 1)} disabled={loading}><RefreshCw size={16} /> Atualizar</button>
    </div>
    {error && <div className="admin-error" role="alert">{error}</div>}
    {loading ? <p role="status">Carregando…</p> : !error && <div className="admin-directory-list" aria-label="E-mails que não saíram">
      {items.map((item) => <div className="admin-directory-row admin-checkout-row is-static" key={item.job_id}>
        <span><strong>{item.subject || "E-mail sem assunto"}</strong><small>para {item.to || "destinatário desconhecido"}</small></span>
        <span className="admin-checkout-summary"><strong>Motivo</strong><small>{item.last_error || "Sem detalhe do provedor"}</small></span>
        <span className="admin-checkout-summary"><strong>{when(item.finished_at)}</strong><small>{attemptsLabel(item.attempts)}</small></span>
        <span />
      </div>)}
      {!items.length && <p className="admin-empty">Nenhum e-mail falhou nos últimos 90 dias.</p>}
    </div>}
    {!loading && items.length >= LIST_LIMIT && <p className="admin-checkout-limit" role="note">Mostrando só os {LIST_LIMIT} mais recentes; os mais antigos não aparecem nesta lista.</p>}
  </div>;
}
