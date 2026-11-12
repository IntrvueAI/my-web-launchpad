import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Palette } from 'lucide-react';
import './medicine-theme.css';

export type MedicineColourScheme = 'clinical' | 'coral';
export const MEDICINE_FONTS_HREF = 'https://fonts.googleapis.com/css2?family=Sora:wght@600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&family=Bricolage+Grotesque:wght@600;700&family=Inter+Tight:wght@400;500;600;700&display=swap';
const KEY = 'intrvue:medicine-colour-scheme:v1';
const EVENT = 'medicine-colour-scheme-changed';
/** How many Medicine themes wrap this point (0 at the outermost). */
const NestedMedicineTheme = createContext(0);

/**
 * Dialogs, menus, tooltips and toasts render at the end of <body>, outside every themed wrapper,
 * so on Medicine pages they used to appear in the 11+ colours. While a Medicine page is open its
 * scheme is mirrored onto <body> (the innermost wrapper wins), and medicine-theme.css gives those
 * popups the same colours as the page.
 */
type BodyTheme = { depth: number; order: number; theme: MedicineColourScheme; live: boolean };
const bodyThemes: BodyTheme[] = [];
let bodyThemeOrder = 0;
function applyBodyTheme() {
  if (typeof document === 'undefined') return;
  const body = document.body;
  const top = bodyThemes.reduce<BodyTheme | null>((best, entry) =>
    !best || entry.depth > best.depth || (entry.depth === best.depth && entry.order > best.order) ? entry : best, null);
  body.classList.toggle('medicine-portal-theme', !!top);
  body.classList.toggle('medicine-portal-live', !!top?.live);
  if (top) body.dataset.medicineTheme = top.theme;
  else delete body.dataset.medicineTheme;
}
function useBodyTheme(enabled: boolean, depth: number, theme: MedicineColourScheme, live: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const entry: BodyTheme = { depth, order: ++bodyThemeOrder, theme, live };
    bodyThemes.push(entry);
    applyBodyTheme();
    return () => {
      const index = bodyThemes.indexOf(entry);
      if (index >= 0) bodyThemes.splice(index, 1);
      applyBodyTheme();
    };
  }, [enabled, depth, theme, live]);
}
function storedTheme(): MedicineColourScheme {
  try { return localStorage.getItem(KEY) === 'coral' ? 'coral' : 'clinical'; } catch { return 'clinical'; }
}
export function useMedicineColourScheme() {
  const [theme, setTheme] = useState<MedicineColourScheme>(storedTheme);
  useEffect(() => {
    const update = (event: Event) => { const value = event instanceof CustomEvent ? event.detail : storedTheme(); if (value === 'clinical' || value === 'coral') setTheme(value); };
    window.addEventListener(EVENT, update); window.addEventListener('storage', update);
    return () => { window.removeEventListener(EVENT, update); window.removeEventListener('storage', update); };
  }, []);
  const change = (value: MedicineColourScheme) => {
    try { localStorage.setItem(KEY,value); } catch { /* Switching still works when storage is unavailable. */ }
    setTheme(value); window.dispatchEvent(new CustomEvent(EVENT, { detail: value }));
  };
  return { theme, change };
}
export function MedicineTheme({ children, bottomNav = false, live = false, enabled = true }: { children: ReactNode; bottomNav?: boolean; live?: boolean; enabled?: boolean }) {
  const depth = useContext(NestedMedicineTheme);
  const nested = depth > 0;
  const { theme, change } = useMedicineColourScheme();
  useBodyTheme(enabled, depth, theme, live);
  useEffect(() => {
    if (!enabled || document.getElementById('medicine-identity-fonts')) return;
    const link = document.createElement('link'); link.id = 'medicine-identity-fonts'; link.rel = 'stylesheet';
    link.href = MEDICINE_FONTS_HREF;
    document.head.appendChild(link);
  }, [enabled]);
  if (!enabled) return <>{children}</>;
  return <NestedMedicineTheme.Provider value={depth + 1}><div className={`medicine-theme ${live ? 'medicine-live-theme' : ''}`} data-medicine-theme={theme} data-bottom-nav={bottomNav || undefined}>
    {children}
    {!nested && <div className="medicine-theme-switch" role="group" aria-label="Medicine colour scheme">
      <Palette size={16} aria-hidden="true"/>
      <button type="button" title="Clinical teal" aria-pressed={theme === 'clinical'} onClick={() => change('clinical')}><i className="medicine-swatch-clinical"/><span>Clinical teal</span></button>
      <button type="button" title="Warm coral" aria-pressed={theme === 'coral'} onClick={() => change('coral')}><i className="medicine-swatch-coral"/><span>Warm coral</span></button>
    </div>}
  </div></NestedMedicineTheme.Provider>;
}

/** Interview controls occupy their own toolbar space instead of covering the answer buttons. */
export function MedicineColourControls() {
  const { theme, change } = useMedicineColourScheme();
  return <div className="medicine-colour-inline inline-flex items-center gap-1 rounded-lg border px-2" role="group" aria-label="Medicine colour scheme">
    <Palette className="mr-1 h-4 w-4" aria-hidden="true" />
    {(['clinical', 'coral'] as const).map(value => <button key={value} type="button" onClick={() => change(value)} aria-pressed={theme === value} aria-label={value === 'clinical' ? 'Clinical teal' : 'Warm coral'} title={value === 'clinical' ? 'Clinical teal' : 'Warm coral'} className="flex h-10 w-10 items-center justify-center rounded-full aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-current">
      <span className="h-3.5 w-3.5 rounded-full" style={{ background: value === 'clinical' ? '#19b5cc' : '#f5a887' }} />
    </button>)}
  </div>;
}
