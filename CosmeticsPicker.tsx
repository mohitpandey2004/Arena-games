import { DICE_SKINS, PAWN_STYLES, TRAIL_LEVEL, setDiceSkin, setPawnStyle, setTrail, useCosmetics } from './cosmetics';
import { myLevel } from './themes';

export default function CosmeticsPicker() {
  const c = useCosmetics();
  const lv = myLevel();
  return (
    <>
      <label className="lbl">Dice skin</label>
      <div className="seg themes">
        {DICE_SKINS.map((d) => {
          const lock = d.minLevel > lv;
          return <button key={d.id} className={c.dice === d.id ? 'on' : ''} disabled={lock} style={lock ? { opacity: 0.55 } : undefined} onClick={() => setDiceSkin(d.id)}>{lock ? '🔒' : d.icon} {d.name}{lock ? ` · Lv ${d.minLevel}` : ''}</button>;
        })}
      </div>
      <label className="lbl">Pawn style</label>
      <div className="seg themes">
        {PAWN_STYLES.map((d) => {
          const lock = d.minLevel > lv;
          return <button key={d.id} className={c.pawn === d.id ? 'on' : ''} disabled={lock} style={lock ? { opacity: 0.55 } : undefined} onClick={() => setPawnStyle(d.id)}>{lock ? '🔒' : d.icon} {d.name}{lock ? ` · Lv ${d.minLevel}` : ''}</button>;
        })}
      </div>
      <label className="lbl">Sparkle trail</label>
      {lv < TRAIL_LEVEL
        ? <div className="seg"><button disabled style={{ opacity: 0.55 }}>🔒 Unlocks at Lv {TRAIL_LEVEL}</button></div>
        : <div className="seg"><button className={c.trail ? 'on' : ''} onClick={() => setTrail(true)}>✨ On</button><button className={!c.trail ? 'on' : ''} onClick={() => setTrail(false)}>Off</button></div>}
    </>
  );
}
