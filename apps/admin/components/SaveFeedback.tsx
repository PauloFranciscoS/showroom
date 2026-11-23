'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

type ToastKind = 'success' | 'error';

type Toast = {
  kind: ToastKind;
  text: string;
};

type SaveFeedbackContextValue = {
  success: (text: string) => void;
  error: (text: string) => void;
  /** Executa ação async; toast de sucesso ou erro. */
  runAction: (action: () => Promise<unknown>, okMessage: string) => Promise<boolean>;
};

const SaveFeedbackContext = createContext<SaveFeedbackContextValue | null>(null);

const AUTO_DISMISS_MS = 5500;

export function SaveFeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);

  const show = useCallback((kind: ToastKind, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setToast({ kind, text: trimmed });
  }, []);

  const success = useCallback((text: string) => show('success', text), [show]);
  const error = useCallback((text: string) => show('error', text), [show]);

  const runAction = useCallback(
    async (action: () => Promise<unknown>, okMessage: string) => {
      try {
        await action();
        success(okMessage);
        return true;
      } catch (e) {
        error(e instanceof Error ? e.message : 'Erro ao guardar');
        return false;
      }
    },
    [error, success],
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), AUTO_DISMISS_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  const value = useMemo(
    () => ({ success, error, runAction }),
    [success, error, runAction],
  );

  return (
    <SaveFeedbackContext.Provider value={value}>
      {children}
      {toast ? (
        <div
          className={`save-feedback-toast save-feedback-toast--${toast.kind}`}
          role="status"
          aria-live="polite"
        >
          <span className="save-feedback-toast__text">{toast.text}</span>
          <button
            type="button"
            className="save-feedback-toast__close"
            aria-label="Fechar aviso"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      ) : null}
    </SaveFeedbackContext.Provider>
  );
}

export function useSaveFeedback(): SaveFeedbackContextValue {
  const ctx = useContext(SaveFeedbackContext);
  if (!ctx) {
    throw new Error('useSaveFeedback must be used inside SaveFeedbackProvider (root layout)');
  }
  return ctx;
}
