"use client";

import { useState } from "react";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/Button";

/**
 * Ends the employee login and goes back to the administrator's own account.
 * The expired page needs its own button: there the shell may not know about
 * the session, so its banner is not always shown.
 */
export function ViewAsReturnButton() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function returnToAccount() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/view-as/exit", { method: "POST" });
      const result = (await response.json().catch(() => ({}))) as {
        returnPath?: string;
        error?: string;
      };
      if (!response.ok) {
        setError(t(result.error ?? "Could not return to your account."));
        setBusy(false);
        return;
      }
      window.location.assign(result.returnPath ?? "/employees");
    } catch {
      setError(t("Could not return to your account."));
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="primary"
        onClick={() => void returnToAccount()}
        disabled={busy}
      >
        {busy ? t("Returning…") : t("Return to my account")}
      </Button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
