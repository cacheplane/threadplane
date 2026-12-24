import { Moon, Sun } from 'lucide-react';

export type DemoTheme = 'light' | 'dark';

export function DemoThemeSelector({
  label,
  theme,
  onChange,
}: {
  label: string;
  theme: DemoTheme;
  onChange: (theme: DemoTheme) => void;
}) {
  return (
    <div className="demo-theme" role="group" aria-label={label}>
      {(['light', 'dark'] as const).map((value) => {
        const Icon = value === 'light' ? Sun : Moon;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={theme === value}
            onClick={() => onChange(value)}
          >
            <Icon size={15} aria-hidden="true" />
            {value === 'light' ? 'Light' : 'Dark'}
          </button>
        );
      })}
    </div>
  );
}
