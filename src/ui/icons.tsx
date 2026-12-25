import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const SoundOn = () => (
  <Icon><path d="M4 9.5v5h3.5L12 18.500V5.5L7.5 9.500zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" /></Icon>
);
export const SoundOff = () => (
  <Icon><path d="M4 9.500v5h3.500L12 18.500V5.500L7.5 9.500zM16 9.500l5 5M21 9.500l-5 5" /></Icon>
);
export const PauseIcon = () => <Icon><path d="M8.5 5.500v13M15.5 5.500v13" /></Icon>;

export const TorpedoPip = () => (
  <svg viewBox="0 0 22 10" aria-hidden="true"><path d="M0 1h3v8H0zM4 1.500h12a4 3.5 0 0 1 0 7H4z" fill="currentColor" /></svg>
);
export const HullPip = () => (
  <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 0l7 2.500V7c0 3.5-3 6-7 7-4-1-7-3.5-7-7V2.500z" fill="currentColor" /></svg>
);

export const CoinIcon = () => (
  <svg className="coin-icon" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="8" fill="var(--color-coin-edge)" /><circle cx="8" cy="8" r="6.4" fill="var(--color-coin)" />
    <path d="M4.300 6.600q1.850-2.800 3.700 0t3.700 0M4.300 10q1.850-2.800 3.700 0t3.700 0" fill="none" stroke="var(--color-coin-edge)" strokeWidth="1.500" strokeLinecap="round" />
  </svg>
);
export const TaskIcon = () => (
  <svg className="coin-icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.500 1v14M3.500 2.200h9.500l-2.600 3.300L13 8.800H3.500" fill="var(--color-coin)" stroke="var(--color-coin)" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
