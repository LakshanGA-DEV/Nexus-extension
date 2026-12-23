import { Component, createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { faviconUrl } from '../core/chrome';
import { errorText } from '../core/errors';
import type { Color } from '../core/types';

export const COLOR_HEX: Record<Color, string> = { grey: '#9aa0a6', blue: '#60a5fa', red: '#f87171', yellow: '#facc15', green: '#4ade80', pink: '#f472b6', purple: '#a78bfa', cyan: '#22d3ee', orange: '#fb923c' };

export function Button({ tone = 'plain', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'plain' | 'primary' | 'danger' | 'ghost' }) {
  const tones = {
    plain: 'border border-line bg-raised hover:border-accent',
    primary: 'bg-accent text-white hover:brightness-110',
    danger: 'border border-line text-danger hover:border-danger',
    ghost: 'text-muted hover:text-text hover:bg-raised',
  };
  return <button type="button" className={`rounded-lg px-3 py-1.5 font-medium transition ${tones[tone]} ${className}`} {...props} />;
}
const field = 'w-full min-w-0 rounded-lg border border-line bg-bg px-3 py-1.5 text-text placeholder:text-muted';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${field} ${p.className ?? ''}`} />;
export const Area = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={`${field} ${p.className ?? ''}`} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`rounded-lg border border-line bg-bg px-2 py-1.5 ${p.className ?? ''}`} />;
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="block space-y-1"><span className="text-muted">{label}</span>{children}</label>;
export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <section className={`rounded-2xl border border-line bg-panel p-4 ${className}`}>{children}</section>;
export const Chip = ({ children }: { children: ReactNode }) => <span className="rounded-full bg-raised px-2 py-0.5 text-xs text-muted">{children}</span>;
export const Empty = ({ title, hint }: { title: string; hint?: string }) => (
  <div className="rounded-2xl border border-dashed border-line p-6 text-center"><p className="font-medium">{title}</p>{hint && <p className="mt-1 text-muted">{hint}</p>}</div>
);
export const Loading = () => <p className="text-muted" role="status">Loading…</p>;
export const Header = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => (
  <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{sub && <p className="text-muted">{sub}</p>}</div>
    <div className="flex flex-wrap gap-2">{children}</div>
  </header>
);
export function Favicon({ url }: { url: string }) {
  return <img src={faviconUrl(url)} alt="" width={16} height={16} className="size-4 shrink-0" />;
}
export const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </dialog>
  );
};

interface Ask { message: string; action: string; typeToConfirm?: string }
interface Ui { confirm(ask: Ask): Promise<boolean>; toast(message: string): void; run(task: () => Promise<unknown>, done?: string): Promise<void> }
const UiContext = createContext<Ui | null>(null);
export const useUi = () => useContext(UiContext)!;

export function UiProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<(Ask & { resolve: (ok: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState('');
  const timer = useRef<number>(undefined);
  const toast = useCallback((m: string) => {
    setMessage(m);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(''), 5000);
  }, []);
  const confirm = useCallback((a: Ask) => new Promise<boolean>((resolve) => { setTyped(''); setAsk({ ...a, resolve }); }), []);
  const run = useCallback(async (task: () => Promise<unknown>, done?: string) => {
    try { await task(); if (done) toast(done); } catch (e) { toast(errorText(e)); }
  }, [toast]);
  const finish = (ok: boolean) => { ask?.resolve(ok); setAsk(null); };
  return (
    <UiContext.Provider value={{ confirm, toast, run }}>
      {children}
      {ask && (
        <Modal title="Please confirm" onClose={() => finish(false)}>
          <p>{ask.message}</p>
          {ask.typeToConfirm && <Field label={`Type ${ask.typeToConfirm} to continue`}><Input value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>}
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={() => finish(false)}>Cancel</Button>
            <Button tone="primary" disabled={!!ask.typeToConfirm && typed !== ask.typeToConfirm} onClick={() => finish(true)}>{ask.action}</Button>
          </div>
        </Modal>
      )}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center">
        {message && <span className="rounded-xl border border-accent bg-panel px-4 py-2 shadow-lg">{message}</span>}
      </div>
    </UiContext.Provider>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(e: Error) { return { error: e.message }; }
  render() {
    return this.state.error
      ? <div className="p-4"><p className="font-semibold">Something broke: {this.state.error}</p><p className="text-muted">Your saved data is untouched.</p><Button onClick={() => location.reload()}>Reload</Button></div>
      : this.props.children;
  }
}
