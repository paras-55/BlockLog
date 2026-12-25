import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToastKind = "info" | "error" | "undo";

export interface ToastOptions {
  message: string;
  kind?: ToastKind;
  durationMs?: number;
  onUndo?: () => void;
}

interface ActiveToast {
  id: number;
  message: string;
  kind: ToastKind;
  onUndo?: () => void;
}

interface ToastContextValue {
  showToast: (options: ToastOptions) => void;
  showError: (message?: string) => void;
  dismissToast: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const timerRef = useRef<number | null>(null);
  const idCounterRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearTimer();
    setToast(null);
  }, [clearTimer]);

  const showToast = useCallback(
    ({ message, kind = "info", durationMs, onUndo }: ToastOptions) => {
      clearTimer();
      idCounterRef.current += 1;
      const id = idCounterRef.current;

      setToast({ id, message, kind, onUndo });

      const timeout = durationMs ?? (kind === "undo" ? 4500 : 3200);
      timerRef.current = window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
        timerRef.current = null;
      }, timeout);
    },
    [clearTimer]
  );

  const showError = useCallback(
    (message = "Couldn't sync — reverted") => {
      showToast({ message, kind: "error", durationMs: 3200 });
    },
    [showToast]
  );

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  function handleUndo() {
    const fn = toast?.onUndo;
    dismissToast();
    fn?.();
  }

  return (
    <ToastContext.Provider value={{ showToast, showError, dismissToast }}>
      {children}
      {toast && (
        <div
          className={`task-toast${toast.kind === "error" ? " is-error" : ""}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
          {toast.kind === "undo" && toast.onUndo && (
            <button type="button" className="task-toast-undo" onClick={handleUndo}>
              Undo
            </button>
          )}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}