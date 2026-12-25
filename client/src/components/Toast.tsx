import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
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
  timeoutMs: number;
  onUndo?: () => void;
}

interface ToastSwipeState {
  x: number;
  y: number;
  dragging: boolean;
  dismissing: boolean;
}

interface PointerStart {
  pointerId: number;
  x: number;
  y: number;
}

const EMPTY_SWIPE: ToastSwipeState = { x: 0, y: 0, dragging: false, dismissing: false };
const SWIPE_X_THRESHOLD = 80;
const SWIPE_DOWN_THRESHOLD = 48;

interface ToastContextValue {
  showToast: (options: ToastOptions) => void;
  showError: (message?: string) => void;
  dismissToast: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const [swipe, setSwipe] = useState<ToastSwipeState>(EMPTY_SWIPE);
  const timerRef = useRef<number | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<PointerStart | null>(null);
  const idCounterRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearTimer();
    clearDismissTimer();
    pointerStartRef.current = null;
    setSwipe(EMPTY_SWIPE);
    setToast(null);
  }, [clearDismissTimer, clearTimer]);

  const showToast = useCallback(
    ({ message, kind = "info", durationMs, onUndo }: ToastOptions) => {
      clearTimer();
      clearDismissTimer();
      pointerStartRef.current = null;
      setSwipe(EMPTY_SWIPE);
      idCounterRef.current += 1;
      const id = idCounterRef.current;

      const timeout = durationMs ?? (kind === "undo" ? 4500 : 3200);
      setToast({ id, message, kind, timeoutMs: timeout, onUndo });
      timerRef.current = window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
        timerRef.current = null;
        setSwipe(EMPTY_SWIPE);
      }, timeout);
    },
    [clearDismissTimer, clearTimer]
  );

  const showError = useCallback(
    (message = "Couldn't sync — reverted") => {
      showToast({ message, kind: "error", durationMs: 3200 });
    },
    [showToast]
  );

  useEffect(() => {
    return () => {
      clearTimer();
      clearDismissTimer();
    };
  }, [clearDismissTimer, clearTimer]);

  function resumeTimer() {
    if (!toast || timerRef.current !== null) return;
    const { id, timeoutMs } = toast;
    timerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
      timerRef.current = null;
      setSwipe(EMPTY_SWIPE);
    }, timeoutMs);
  }

  function dismissBySwipe(deltaX: number, deltaY: number) {
    if (!toast) return;
    clearTimer();
    pointerStartRef.current = null;

    const isHorizontalSwipe = Math.abs(deltaX) >= SWIPE_X_THRESHOLD;
    const isDownSwipe = !isHorizontalSwipe && deltaY >= SWIPE_DOWN_THRESHOLD;
    setSwipe({
      x: isHorizontalSwipe ? Math.sign(deltaX) * window.innerWidth : 0,
      y: isDownSwipe ? window.innerHeight : 0,
      dragging: false,
      dismissing: true,
    });

    const id = toast.id;
    dismissTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
      setSwipe(EMPTY_SWIPE);
      dismissTimerRef.current = null;
    }, 180);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || swipe.dismissing) return;
    if (event.target instanceof Element && event.target.closest("button")) return;

    clearTimer();
    pointerStartRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSwipe({ x: 0, y: 0, dragging: true, dismissing: false });
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;

    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    setSwipe({ x, y, dragging: true, dismissing: false });
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) >= SWIPE_X_THRESHOLD || deltaY >= SWIPE_DOWN_THRESHOLD) {
      dismissBySwipe(deltaX, deltaY);
      return;
    }

    pointerStartRef.current = null;
    setSwipe(EMPTY_SWIPE);
    resumeTimer();
  }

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
        className={`task-toast-layer${swipe.dragging ? " is-dragging" : ""}${swipe.dismissing ? " is-dismissing" : ""}`}
        style={{
          transform: `translate3d(${swipe.x}px, ${swipe.y}px, 0)`,
          opacity: swipe.dismissing
            ? 0
            : Math.max(0.2, 1 - (Math.abs(swipe.x) + Math.abs(swipe.y)) / 260),
        }}
      >
        <div
          className={`task-toast${toast.kind === "error" ? " is-error" : ""}`}
          role="status"
          aria-live="polite"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
        >
          <span>{toast.message}</span>
          {toast.kind === "undo" && toast.onUndo && (
            <button type="button" className="task-toast-undo" onClick={handleUndo}>
              Undo
            </button>
          )}
        </div>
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