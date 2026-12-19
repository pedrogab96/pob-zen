import type { NumberRow } from '../bridge/types';

export const formatNumber = (n: number, decimals: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export interface Change { text: string; className: '' | 'better' | 'worse' }
type Reading = Pick<NumberRow, 'n' | 'text' | 'lowerIsBetter'> & { decimals?: number; suffix?: string | null };

// How much a value changed between two readings. Without a visible change, returns null.
export function difference(now?: Reading | null, before?: Reading | null): Change | null {
  if (now?.n === undefined || before?.n === undefined) return now?.text === before?.text ? null : { text: 'mudou', className: '' };
  const decimals = now.decimals ?? 0, d = now.n - before.n;
  if (Math.abs(d) < 0.5 * 10 ** -decimals) return null;
  return { text: (d > 0 ? '+' : '−') + formatNumber(Math.abs(d), decimals) + (now.suffix ?? ''), className: d > 0 !== !!now.lowerIsBetter ? 'better' : 'worse' };
}

// A change told in words as well as in colour: "+1.234 ganho". For numbers where less is better the words are "melhora" and "piora".
export function verdict(change: Change, lowerIsBetter?: boolean) {
  const word = change.className && (lowerIsBetter ? { better: 'melhora', worse: 'piora' } : { better: 'ganho', worse: 'perda' })[change.className];
  return { ...change, word: word || '' };
}
