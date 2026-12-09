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
  const dialogRef = useRef<HTMLDialogElement>(null);

  const toast = useCallback<ToastFn>((message) => {
    const id = ++toastId;
    setToasts((t) => [...t, { id, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  const confirm = useCallback<ConfirmFn>((opts) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve })), []);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (pending && dlg && !dlg.open) dlg.showModal();
  }, [pending]);

  const close = (ok: boolean) => {
    pending?.resolve(ok);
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
              <div className="dialog-actions">
                <button type="button" className="btn btn-secondary" onClick={() => close(false)}>
                  Annuler
                </button>
                <button type="button" className={`btn ${pending.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>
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
