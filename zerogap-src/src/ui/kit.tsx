import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Info, Mic, MicOff, OctagonAlert, X } from 'lucide-react';
import { useApp } from '../app/ctx';
import { statusTone, VSTATUS_L, type Pair } from '../labels';
import type { Warning } from '../logic/rules';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export const TONE: Record<string, string> = {
  green: 'bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-300',
  gray: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300',
};
export const SOLID: Record<string, string> = {
  green: 'bg-green-600 text-white border-green-600',
  red: 'bg-red-600 text-white border-red-600',
  amber: 'bg-amber-500 text-white border-amber-500',
  gray: 'bg-slate-500 text-white border-slate-500',
  blue: 'bg-blue-600 text-white border-blue-600',
};

export function Page({ title, back, right, children, sub }: { title: string; back?: string; right?: ReactNode; children: ReactNode; sub?: ReactNode }) {
  const { go, t } = useApp();
  return (
    <div className="min-h-dvh scroll-pb">
      <header className="sticky top-0 z-20 pt-safe bg-[#f2f2f7]/90 dark:bg-black/85 backdrop-blur border-b border-black/5 dark:border-white/10 no-print">
        <div className="mx-auto max-w-5xl px-safe h-12 flex items-center gap-2">
          {back !== undefined && (
            <button
              onClick={() => (back === '' ? history.back() : go(back))}
              className="-ml-2 h-11 px-1 flex items-center text-blue-600 dark:text-blue-400 text-[17px]"
              aria-label={t('ย้อนกลับ', 'Back')}
            >
              <ChevronLeft size={26} />
              <span className="sr-only">{t('ย้อนกลับ', 'Back')}</span>
            </button>
          )}
          <h1 className="flex-1 truncate text-[17px] font-semibold">{title}</h1>
          <div className="flex items-center gap-1">{right}</div>
        </div>
        {sub}
      </header>
      <main className="mx-auto max-w-5xl px-safe pt-3 space-y-4">{children}</main>
    </div>
  );
}

export function Card({ children, className, title, right }: { children: ReactNode; className?: string; title?: ReactNode; right?: ReactNode }) {
  return (
    <section className={cx('rounded-2xl bg-white dark:bg-[#1c1c1e] shadow-sm', className)}>
      {(title || right) && (
        <div className="flex items-center gap-2 px-4 pt-3 pb-1">
          <h2 className="flex-1 text-[13px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h2>
          {right}
        </div>
      )}
      <div className="p-4 pt-2 space-y-3">{children}</div>
    </section>
  );
}

export function Btn({ variant = 'secondary', className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'green' }) {
  const v = {
    primary: 'bg-blue-600 text-white active:bg-blue-700 disabled:bg-blue-300',
    green: 'bg-green-600 text-white active:bg-green-700 disabled:bg-green-300',
    secondary: 'bg-slate-200/80 text-slate-900 active:bg-slate-300 dark:bg-white/10 dark:text-white dark:active:bg-white/20',
    danger: 'bg-red-600 text-white active:bg-red-700',
    ghost: 'text-blue-600 dark:text-blue-400 active:bg-blue-50 dark:active:bg-white/5',
  }[variant];
  return (
    <button {...rest} className={cx('min-h-11 rounded-xl px-4 text-[16px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60', v, className)}>
      {children}
    </button>
  );
}

export function Field({ label, hint, children, error }: { label: ReactNode; hint?: ReactNode; children: ReactNode; error?: string | null }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[12px] text-slate-500 mt-1">{hint}</span>}
      {error && <span className="block text-[13px] text-red-600 mt-1">{error}</span>}
    </label>
  );
}

const inputCls =
  'w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 px-3 py-2.5 min-h-11 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 disabled:opacity-70 disabled:bg-slate-100 dark:disabled:bg-white/5';

export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, p.className)} />;
}

type SR = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
};

function getSR(): (new () => SR) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/** Voice-to-text: appends the browser's transcript into the field. The user reads and edits it before saving. */
export function MicButton({ onText }: { onText: (s: string) => void }) {
  const { t, lang, toast } = useApp();
  const [on, setOn] = useState(false);
  const [vlang, setVlang] = useState<'th-TH' | 'en-US'>(lang === 'en' ? 'en-US' : 'th-TH');
  const rec = useRef<SR | null>(null);
  const Ctor = getSR();
  useEffect(() => () => rec.current?.stop(), []);
  if (!Ctor) return null;
  const start = () => {
    const r = new Ctor();
    r.lang = vlang;
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => {
      let s = '';
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) s += e.results[i][0].transcript;
      if (s.trim()) onText(s.trim());
    };
    r.onerror = (e) => {
      toast(t('ใช้ไมค์ไม่ได้: ', 'Voice input failed: ') + e.error, 'err');
      setOn(false);
    };
    r.onend = () => setOn(false);
    rec.current = r;
    try {
      r.start();
      setOn(true);
    } catch {
      setOn(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => setVlang(vlang === 'th-TH' ? 'en-US' : 'th-TH')}
        className="h-9 px-2 rounded-lg text-[12px] font-semibold bg-slate-200/80 dark:bg-white/10"
        aria-label={t('ภาษาของเสียง', 'Voice language')}
      >
        {vlang === 'th-TH' ? 'TH' : 'EN'}
      </button>
      <button
        type="button"
        onClick={() => (on ? rec.current?.stop() : start())}
        className={cx('h-9 w-9 rounded-lg inline-flex items-center justify-center', on ? 'bg-red-600 text-white animate-pulse' : 'bg-slate-200/80 dark:bg-white/10')}
        aria-label={on ? t('หยุดฟัง', 'Stop') : t('พูดเพื่อพิมพ์', 'Dictate')}
      >
        {on ? <MicOff size={18} /> : <Mic size={18} />}
      </button>
    </span>
  );
}

export function TextArea({ value, onChange, rows = 3, mic = true, placeholder, disabled }: { value: string; onChange: (v: string) => void; rows?: number; mic?: boolean; placeholder?: string; disabled?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight + 2, 420) + 'px';
  }, [value]);
  return (
    <div className="relative">
      <textarea
        ref={ref}
        value={value}
        rows={rows}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cx(inputCls, 'resize-none leading-snug', mic && !disabled && 'pb-11')}
      />
      {mic && !disabled && (
        <div className="absolute right-2 bottom-2">
          <MicButton onText={(s) => onChange(value ? value.replace(/\s*$/, '') + ' ' + s : s)} />
        </div>
      )}
    </div>
  );
}

export function Select<K extends string>({ value, onChange, options, L, disabled, empty }: { value: K | ''; onChange: (v: K) => void; options: Record<K, Pair> | [K, string][]; L: (p: Pair) => string; disabled?: boolean; empty?: string }) {
  const entries: [string, string][] = Array.isArray(options) ? options : (Object.entries(options) as [string, Pair][]).map(([k, p]) => [k, L(p)]);
  return (
    <div className="relative">
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as K)} className={cx(inputCls, 'appearance-none pr-9 truncate')}>
        {empty !== undefined && <option value="">{empty}</option>}
        {entries.map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex items-center gap-3 min-h-11 cursor-pointer select-none">
      <span className="flex-1 text-[15px]">{label}</span>
      <input type="checkbox" className="sr-only peer" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative h-7 w-12 rounded-full bg-slate-300 dark:bg-white/20 peer-checked:bg-green-500 transition after:absolute after:top-0.5 after:left-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
    </label>
  );
}

export function Badge({ status, labels, className }: { status: string; labels?: Record<string, Pair>; className?: string }) {
  const { L } = useApp();
  const map = (labels || VSTATUS_L) as Record<string, Pair>;
  return (
    <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap', TONE[statusTone(status)], className)}>
      {map[status] ? L(map[status]) : status}
    </span>
  );
}

export function Chip({ tone, children }: { tone: keyof typeof TONE; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-semibold', TONE[tone])}>{children}</span>;
}

/** Single-selection status buttons, color-coded. */
export function StatusPicker<K extends string>({ value, onChange, options, labels, columns = 2 }: { value: K; onChange: (v: K) => void; options: K[]; labels: Record<K, Pair>; columns?: number }) {
  const { L } = useApp();
  return (
    <div role="radiogroup" className={cx('grid gap-2', columns === 2 ? 'grid-cols-2' : columns === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3')}>
      {options.map((o) => {
        const sel = o === value;
        const tone = statusTone(o);
        return (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={sel}
            onClick={() => onChange(o)}
            className={cx(
              'min-h-12 rounded-xl border-2 px-2 text-[14px] font-semibold leading-tight',
              sel ? SOLID[tone] : 'border-slate-200 dark:border-white/10 bg-white dark:bg-black/30 text-slate-700 dark:text-slate-200',
            )}
          >
            {sel ? '✓ ' : ''}
            {L(labels[o])}
          </button>
        );
      })}
    </div>
  );
}

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const { t } = useApp();
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative w-full sm:max-w-xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#f2f2f7] dark:bg-[#111] shadow-2xl">
        <div className="flex items-center gap-2 px-4 h-14 border-b border-black/5 dark:border-white/10 shrink-0">
          <h2 className="flex-1 font-semibold text-[17px] truncate">{title}</h2>
          <button onClick={onClose} className="h-11 w-11 -mr-2 flex items-center justify-center text-slate-500" aria-label={t('ปิด', 'Close')}>
            <X size={22} />
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-3 space-y-3 flex-1">{children}</div>
        {footer && <div className="shrink-0 px-4 pt-3 pb-safe border-t border-black/5 dark:border-white/10"><div className="pb-3 flex gap-2">{footer}</div></div>}
      </div>
    </div>
  );
}

export function RowLink({ onClick, children, right }: { onClick: () => void; children: ReactNode; right?: ReactNode }) {
  return (
    <button onClick={onClick} className="w-full text-left flex items-center gap-3 py-3 min-h-12 active:bg-slate-100 dark:active:bg-white/5 -mx-1 px-1 rounded-lg">
      <div className="flex-1 min-w-0">{children}</div>
      {right}
      <ChevronRight size={18} className="text-slate-400 shrink-0" />
    </button>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-[14px] text-slate-500 py-2">{children}</p>;
}

export function Warnings({ items }: { items: Warning[] }) {
  const { L } = useApp();
  if (!items.length) return null;
  return (
    <ul className="space-y-2">
      {items.map((w) => (
        <li
          key={w.code}
          className={cx(
            'flex gap-2 rounded-xl px-3 py-2 text-[14px]',
            w.level === 'critical' ? TONE.red : w.level === 'warn' ? TONE.amber : TONE.blue,
          )}
        >
          {w.level === 'critical' ? <OctagonAlert size={18} className="shrink-0 mt-0.5" /> : w.level === 'warn' ? <AlertTriangle size={18} className="shrink-0 mt-0.5" /> : <Info size={18} className="shrink-0 mt-0.5" />}
          <span>
            {L([w.th, w.en])}
            {w.detail && <span className="block text-[12px] opacity-80 break-words">{w.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Seg<K extends string>({ value, onChange, options }: { value: K; onChange: (v: K) => void; options: [K, string][] }) {
  return (
    <div className="flex rounded-xl bg-slate-200/80 dark:bg-white/10 p-1 gap-1 overflow-x-auto no-scrollbar">
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          className={cx('flex-1 min-h-9 whitespace-nowrap rounded-lg px-3 text-[14px] font-medium', value === k ? 'bg-white dark:bg-[#3a3a3c] shadow-sm' : 'text-slate-600 dark:text-slate-300')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function fmtDateTime(ms: number, lang: 'th' | 'en') {
  return new Date(ms).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function fmtMoney(n: number) {
  return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

export async function copyText(s: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(s);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = s;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok: boolean;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}
