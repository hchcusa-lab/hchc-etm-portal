import { useCallback, useRef } from "react";

/** Controlled dialogs have no Radix Trigger; remember their real opener. */
export function useDialogReturnFocus(fallbackId: string) {
  const opener = useRef<HTMLElement | null>(null);
  const rememberFocus = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, []);
  const restoreFocus = useCallback((event: Event) => {
    event.preventDefault();
    const target = opener.current;
    if (target?.isConnected && !target.matches(":disabled")) {
      target.focus();
    } else {
      document.getElementById(fallbackId)?.focus();
    }
  }, [fallbackId]);
  return { rememberFocus, restoreFocus };
}
