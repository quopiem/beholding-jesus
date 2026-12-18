import { createContext, useContext } from 'react';
import { Sun, Moon } from 'lucide-react';

export const ThemeContext = createContext<{dark: boolean; select: (dark: boolean) => void} | null>(null);

export function ThemeChoice() {
  const theme = useContext(ThemeContext);
  if (!theme) return null;
  return (
    <div className="theme-choice" role="group" aria-label="Appearance">
      <span>Appearance</span>
      <div>
        <button type="button" aria-pressed={!theme.dark} onClick={() => theme.select(false)}>
          <Sun size={16} /> Light mode
        </button>
        <button type="button" aria-pressed={theme.dark} onClick={() => theme.select(true)}>
          <Moon size={16} /> Dark mode
        </button>
      </div>
    </div>
  );
}
