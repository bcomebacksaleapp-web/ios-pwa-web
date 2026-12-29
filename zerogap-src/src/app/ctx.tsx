import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadAll, subscribe } from '../repo';
import type { AllData } from '../types';
import type { Pair } from '../labels';
import { withoutDemo } from '../demo';

export type UILang = 'th' | 'en';
export type Theme = 'system' | 'light' | 'dark';

const EMPTY: AllData = { projects: [], stakeholders: [], tasks: [], rounds: [], versions: [], relays: [], points: [], executions: [], errors: [] };

interface Ctx {
  data: AllData;
  /** The user's own records only (demo scenarios removed). */
  real: AllData;
  ready: boolean;
  lang: UILang;
  setLang: (l: UILang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** Pick Thai or English text for the current UI language. */
  t: (th: string, en: string) => string;
  L: (p: Pair) => string;
  toast: (msg: string, tone?: 'ok' | 'err') => void;
  toastMsg: { msg: string; tone: 'ok' | 'err'; id: number } | null;
  route: string;
  go: (to: string) => void;
}

const C = createContext<Ctx | null>(null);

function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', !!dark);
}

const readLS = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) || d;
  } catch {
    return d;
  }
};
const writeLS = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
};

const currentRoute = () => (location.hash.replace(/^#/, '') || '/');

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AllData>(EMPTY);
  const [ready, setReady] = useState(false);
  const [lang, setLangS] = useState<UILang>(() => (readLS('zg.lang', 'th') === 'en' ? 'en' : 'th'));
  const [theme, setThemeS] = useState<Theme>(() => readLS('zg.theme', 'system') as Theme);
  const [toastMsg, setToast] = useState<Ctx['toastMsg']>(null);
  const [route, setRoute] = useState(currentRoute);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    const load = () =>
      loadAll()
        .then((d) => alive && (setData(d), setReady(true)))
        .catch((e) => {
          console.error(e);
          if (alive) setReady(true);
        });
    load();
    const unsub = subscribe(load);
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    applyTheme(theme);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const fn = () => applyTheme(theme);
    mq?.addEventListener?.('change', fn);
    return () => mq?.removeEventListener?.('change', fn);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const fn = () => {
      setRoute(currentRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', fn);
    return () => window.removeEventListener('hashchange', fn);
  }, []);

  const setLang = useCallback((l: UILang) => {
    writeLS('zg.lang', l);
    setLangS(l);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    writeLS('zg.theme', t);
    setThemeS(t);
  }, []);
  const t = useCallback((th: string, en: string) => (lang === 'th' ? th : en), [lang]);
  const L = useCallback((p: Pair) => (lang === 'th' ? p[0] : p[1]), [lang]);
  const toast = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone, id: Date.now() });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), tone === 'err' ? 5000 : 2200);
  }, []);
  const go = useCallback((to: string) => {
    location.hash = to;
  }, []);

  const real = useMemo(() => withoutDemo(data), [data]);
  const value = useMemo(
    () => ({ data, real, ready, lang, setLang, theme, setTheme, t, L, toast, toastMsg, route, go }),
    [data, real, ready, lang, setLang, theme, setTheme, t, L, toast, toastMsg, route, go],
  );
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

/** Split "/task/abc?tab=x" into parts and query. */
export function parseRoute(r: string) {
  const [path, qs] = r.split('?');
  return { parts: path.split('/').filter(Boolean), q: new URLSearchParams(qs || '') };
}
