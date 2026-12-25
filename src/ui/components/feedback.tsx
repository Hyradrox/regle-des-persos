/** Messages brefs (zone aria-live) et boîte de confirmation accessible (<dialog>). */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

type ToastFn = (message: string) => void;
const ToastContext = createContext<ToastFn>(() => {});

export function useToast(): ToastFn {
  return useContext(ToastContext);
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Mot à recopier avant de confirmer (suppression lourde) : évite le clic par erreur. */
  requireText?: string;
}
type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<ConfirmFn>(async () => false);

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext);
}

let toastId = 0;

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);

  const toast = useCallback<ToastFn>((message) => {
    const id = ++toastId;
    // Deux messages à la fois au plus : sur téléphone, une pile de messages cacherait l'écran.
    setToasts((t) => [...t.slice(-1), { id, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  const confirm = useCallback<ConfirmFn>(
    (opts) =>
      new Promise<boolean>((resolve) => {
        setTyped('');
        setPending({ ...opts, resolve });
      }),
    [],
  );

  useEffect(() => {
    const dlg = dialogRef.current;
    if (pending && dlg && !dlg.open) dlg.showModal();
  }, [pending]);

  const unlocked = !pending?.requireText || typed.trim().toUpperCase() === pending.requireText.toUpperCase();
  const close = (ok: boolean) => {
    pending?.resolve(ok && unlocked);
    dialogRef.current?.close();
    setPending(null);
  };

  return (
    <ToastContext.Provider value={toast}>
      <ConfirmContext.Provider value={confirm}>
        {children}
        <div className="toast" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="toast-item">
              {t.message}
            </div>
          ))}
        </div>
        <dialog ref={dialogRef} className="dialog" aria-labelledby="dlg-title" onCancel={() => close(false)}>
          {pending ? (
            <>
              <h2 id="dlg-title">{pending.title}</h2>
              <p>{pending.message}</p>
              {pending.requireText ? (
                <div className="field">
                  <label htmlFor="dlg-typed">
                    Pour confirmer, tapez <strong>{pending.requireText}</strong>
                  </label>
                  <input
                    id="dlg-typed"
                    type="text"
                    value={typed}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(e) => setTyped(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && unlocked) close(true);
                    }}
                  />
                </div>
              ) : null}
              <div className="dialog-actions">
                <button type="button" className="btn btn-secondary" onClick={() => close(false)}>
                  Annuler
                </button>
                <button type="button" className={`btn ${pending.danger ? 'btn-danger' : 'btn-primary'}`} disabled={!unlocked} onClick={() => close(true)}>
                  {pending.confirmLabel ?? 'Confirmer'}
                </button>
              </div>
            </>
          ) : null}
        </dialog>
      </ConfirmContext.Provider>
    </ToastContext.Provider>
  );
}
