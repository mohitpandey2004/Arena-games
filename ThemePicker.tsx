import { THEMES, setTheme, useTheme } from './themes';

export default function ThemePicker() {
  const cur = useTheme();
  return (
    <div className="seg themes">
      {THEMES.map((t) => (
        <button key={t.id} className={cur.id === t.id ? 'on' : ''} onClick={() => setTheme(t.id)}>{t.icon} {t.name}</button>
      ))}
    </div>
  );
}
