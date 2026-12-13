import { useCallback, useEffect, useRef, useState } from "react";

import { updateMyProfile } from "../../api/auth";
import { useSessionUser } from "./ActiveOrganizationProvider.jsx";

/**
 * O fuso próprio do usuário. `timezone` = `user.timezone` (`null` = usa o da organização);
 * `save(id | null)` faz `PATCH /v1/users/me` e entrega a resposta à sessão. Devolve `{ok, user}` ou `{ok:false, error}`.
 */
export function useUserTimezone() {
  const { user, updateUser } = useSessionUser();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const save = useCallback(async (timezone) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateMyProfile({ timezone: timezone ?? null });
      updateUser(updated);
      return { ok: true, user: updated };
    } catch (failure) {
      if (mounted.current) setError(failure);
      return { ok: false, error: failure };
    } finally {
      if (mounted.current) setSaving(false);
    }
  }, [updateUser]);

  return { timezone: user?.timezone ?? null, save, saving, error };
}
