import { THEMES, myLevel, setTheme, useTheme } from './themes';

export default function ThemePicker() {
  const cur = useTheme();
  return (
    <div className="seg themes">
      {THEMES.map((t) => {
        const locked = (t.minLevel || 0) > myLevel();
        return (
          <button key={t.id} className={cur.id === t.id ? 'on' : ''} disabled={locked} style={locked ? { opacity: 0.55 } : undefined} onClick={() => setTheme(t.id)}>
            {locked ? '🔒' : t.icon} {t.name}{locked ? ` · Lv ${t.minLevel}` : ''}
          </button>);
      })}
    </div>
  );
}
