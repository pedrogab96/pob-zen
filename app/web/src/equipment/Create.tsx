// Make a new item from nothing: pick the rarity and a base the place accepts. The editor takes it from there; nothing changes in the build until "Equipar".
import { useEffect, useState } from 'react';
import { engine } from '../bridge/engine';
import type { Item, Slot } from '../bridge/types';
import { Choice } from '../common/Choice';
import { Btn } from '../common/widgets';

interface Base { name: string; label: string; id: string; type: string; level: number }
const RARITIES = [['RARE', 'Raro'], ['MAGIC', 'Mágico'], ['NORMAL', 'Normal']] as const;

export function Create({ slot, onMade, onCancel }: { slot: Slot; onMade(item: Item): void; onCancel(): void }) {
  const [bases, setBases] = useState<Base[] | null>(null), [error, setError] = useState(''), [rarity, setRarity] = useState<string>('RARE'), [choosing, setChoosing] = useState(false), [going, setGoing] = useState(''), [again, setAgain] = useState(0);
  useEffect(() => {
    let on = true;
    setError(''); setBases(null);
    engine.ask('item_bases', { slot: slot.slot }, { quiet: true }).then(r => { if (on) setBases(r.bases); }, (e: Error) => { if (on) setError(e.message || 'Não consegui carregar as bases.'); });
    return () => { on = false; };
  }, [slot.slot, again]);
  const make = async (b: Base) => {
    setChoosing(false); setGoing(b.label); setError('');
    try {
      const { text } = await engine.ask('item_new', { slot: slot.slot, id: b.id, rarity }, { quiet: true });
      const reply = await engine.ask('item_edit', { slot: slot.slot, text }, { quiet: true });
      onMade({ ...reply.item, text: reply.text });
    } catch (e) { setError((e as Error).message || 'Não consegui criar o item.'); setGoing(''); }
  };
  const types = [...new Set((bases ?? []).map(b => b.type))];
  return <div style={{ display: 'grid', gap: 12 }}>
    <p>Comece de uma base do jogo. O item nasce sem modificadores e você monta o resto na edição.</p>
    <div className="seg" role="group" aria-label="Raridade"><span className="cap">Raridade</span>{RARITIES.map(([id, label]) => <button key={id} type="button" aria-pressed={rarity === id} onClick={() => setRarity(id)}>{label}</button>)}</div>
    {error && <div className="notice bad" role="alert"><p>{error}</p>{!bases && <Btn onClick={() => setAgain(n => n + 1)}>Tentar de novo</Btn>}</div>}
    {!bases && !error && <p className="cap" role="status">Carregando as bases…</p>}
    {going && <p className="cap" role="status">Criando {going}…</p>}
    {bases && <div className="acts"><Btn kind="primary" id="pickBase" aria-haspopup="dialog" disabled={!!going || !bases.length} onClick={() => setChoosing(true)}>Escolher a base</Btn><Btn onClick={onCancel} disabled={!!going}>Cancelar</Btn></div>}
    {bases && !bases.length && <p className="cap">O motor não tem bases para este espaço.</p>}
    {choosing && bases && <Choice id="pickBaseList" title="Escolher a base" hint="por tipo, do nível mais alto ao mais baixo" listName="Bases que cabem neste espaço" all={bases} groups={types} groupOf={b => b.type} keyOf={b => b.id}
      text={b => `${b.label} ${b.type}`} option={b => <><span>{b.label}</span><span className="cap">nível {b.level}</span></>} none={t => (t ? `Nenhuma base com “${t}”.` : 'Nenhuma base.')} onClose={() => setChoosing(false)} onPick={b => void make(b)} />}
  </div>;
}
