import type { PlayingCard } from './types.js';

export type PokerHandTier =
  | 'royal_flush'
  | 'straight_flush'
  | 'four_of_a_kind'
  | 'full_house'
  | 'flush'
  | 'straight'
  | 'three_of_a_kind'
  | 'two_pair'
  | 'one_pair'
  | 'high_card';

export interface PokerHandRankingInfo {
  tier: PokerHandTier;
  name: string;
  emoji: string;
  example: string;
  desc: string;
}

export const POKER_HAND_RANKINGS: readonly PokerHandRankingInfo[] = [
  {
    tier: 'royal_flush',
    name: 'Royal Flush',
    emoji: '👑',
    example: '10 J Q K A ♠',
    desc: '10-J-Q-K-A do mesmo naipe',
  },
  {
    tier: 'straight_flush',
    name: 'Straight Flush',
    emoji: '🌈',
    example: '5 6 7 8 9 ♥',
    desc: '5 cartas seguidas do mesmo naipe',
  },
  {
    tier: 'four_of_a_kind',
    name: 'Quadra',
    emoji: '🍀',
    example: 'K K K K 7',
    desc: '4 cartas do mesmo valor',
  },
  {
    tier: 'full_house',
    name: 'Full House',
    emoji: '🏠',
    example: 'Q Q Q 9 9',
    desc: 'Uma Trinca + Um Par',
  },
  {
    tier: 'flush',
    name: 'Flush',
    emoji: '💎',
    example: 'A J 8 4 2 ♦',
    desc: '5 cartas do mesmo naipe',
  },
  {
    tier: 'straight',
    name: 'Sequência',
    emoji: '📶',
    example: '6 7 8 9 10',
    desc: '5 valores seguidos',
  },
  {
    tier: 'three_of_a_kind',
    name: 'Trinca',
    emoji: '🔱',
    example: '8 8 8 K 3',
    desc: '3 cartas do mesmo valor',
  },
  {
    tier: 'two_pair',
    name: 'Dois Pares',
    emoji: '✌️',
    example: 'A A 10 10 5',
    desc: '2 pares diferentes',
  },
  {
    tier: 'one_pair',
    name: 'Um Par',
    emoji: '👯',
    example: 'J J A 7 4',
    desc: '2 cartas iguais',
  },
  {
    tier: 'high_card',
    name: 'Carta Alta',
    emoji: '🃏',
    example: 'A K 9 6 2',
    desc: 'Nenhuma combinação — vale a maior',
  },
] as const;

export interface EvaluatedPokerHand {
  tier: PokerHandTier;
  score: number;
  label: string;
  detail: string;
  strengthPct: number;
}

const RANK_VAL: Record<string, number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

function valName(v: number): string {
  if (v === 14) return 'A';
  if (v === 13) return 'K';
  if (v === 12) return 'Q';
  if (v === 11) return 'J';
  return String(v);
}

function encodeScore(cat: number, kickers: readonly number[]): number {
  let s = cat * 1_000_000;
  let mul = 50_625; // 15^4
  for (let i = 0; i < 5; i++) {
    s += (kickers[i] ?? 0) * mul;
    mul = Math.floor(mul / 15);
  }
  return s;
}

function detectStraight(sortedUniqueDesc: number[]): number | null {
  if (sortedUniqueDesc.length < 5) return null;
  if (
    sortedUniqueDesc[0] === sortedUniqueDesc[1]! + 1 &&
    sortedUniqueDesc[1] === sortedUniqueDesc[2]! + 1 &&
    sortedUniqueDesc[2] === sortedUniqueDesc[3]! + 1 &&
    sortedUniqueDesc[3] === sortedUniqueDesc[4]! + 1
  ) {
    return sortedUniqueDesc[0]!;
  }
  // Wheel straight: A-5-4-3-2
  if (
    sortedUniqueDesc[0] === 14 &&
    sortedUniqueDesc[1] === 5 &&
    sortedUniqueDesc[2] === 4 &&
    sortedUniqueDesc[3] === 3 &&
    sortedUniqueDesc[4] === 2
  ) {
    return 5;
  }
  return null;
}

function evaluateExactly5(five: PlayingCard[]): EvaluatedPokerHand {
  const vals = five.map((c) => RANK_VAL[c.rank] ?? 2).sort((a, b) => b - a);
  const flush = five.every((c) => c.suit === five[0]!.suit);

  const counts = new Map<number, number>();
  for (const v of vals) {
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const uniqueDesc = groups.map((g) => g[0]).sort((a, b) => b - a);
  const straightHigh = detectStraight(uniqueDesc);

  if (flush && straightHigh !== null) {
    if (straightHigh === 14) {
      return {
        tier: 'royal_flush',
        score: encodeScore(9, [14]),
        label: 'Royal Flush!',
        detail: 'Royal Flush (10-J-Q-K-A do mesmo naipe)',
        strengthPct: 100,
      };
    }
    return {
      tier: 'straight_flush',
      score: encodeScore(8, [straightHigh]),
      label: 'Straight Flush!',
      detail: `Straight Flush até ${valName(straightHigh)}`,
      strengthPct: 96,
    };
  }

  if (groups[0]![1] === 4) {
    const q = groups[0]![0];
    const k = groups[1]![0];
    return {
      tier: 'four_of_a_kind',
      score: encodeScore(7, [q, k]),
      label: 'Quadra!',
      detail: `Quadra de ${valName(q)}`,
      strengthPct: 90,
    };
  }

  if (groups[0]![1] === 3 && groups[1]![1] === 2) {
    const t = groups[0]![0];
    const p = groups[1]![0];
    return {
      tier: 'full_house',
      score: encodeScore(6, [t, p]),
      label: 'Full House!',
      detail: `Full House de ${valName(t)} com ${valName(p)}`,
      strengthPct: 82,
    };
  }

  if (flush) {
    return {
      tier: 'flush',
      score: encodeScore(5, vals),
      label: 'Flush!',
      detail: `Flush com carta alta ${valName(vals[0]!)}`,
      strengthPct: 72,
    };
  }

  if (straightHigh !== null) {
    return {
      tier: 'straight',
      score: encodeScore(4, [straightHigh]),
      label: 'Sequência!',
      detail: `Sequência até ${valName(straightHigh)}`,
      strengthPct: 62,
    };
  }

  if (groups[0]![1] === 3) {
    const t = groups[0]![0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      tier: 'three_of_a_kind',
      score: encodeScore(3, [t, ...kickers]),
      label: 'Trinca!',
      detail: `Trinca de ${valName(t)}`,
      strengthPct: 50,
    };
  }

  if (groups[0]![1] === 2 && groups[1]![1] === 2) {
    const hi = groups[0]![0];
    const lo = groups[1]![0];
    const k = groups[2]![0];
    return {
      tier: 'two_pair',
      score: encodeScore(2, [hi, lo, k]),
      label: 'Dois Pares',
      detail: `Dois Pares (${valName(hi)} e ${valName(lo)})`,
      strengthPct: 38,
    };
  }

  if (groups[0]![1] === 2) {
    const p = groups[0]![0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      tier: 'one_pair',
      score: encodeScore(1, [p, ...kickers]),
      label: 'Um Par',
      detail: `Um Par de ${valName(p)}`,
      strengthPct: 24,
    };
  }

  return {
    tier: 'high_card',
    score: encodeScore(0, vals),
    label: 'Carta Alta',
    detail: `Carta Alta ${valName(vals[0]!)}`,
    strengthPct: 12,
  };
}

export function evaluatePokerHand(cards: readonly PlayingCard[]): EvaluatedPokerHand {
  if (cards.length === 0) {
    return {
      tier: 'high_card',
      score: 0,
      label: 'Carta Alta',
      detail: 'Sem cartas',
      strengthPct: 5,
    };
  }

  if (cards.length < 5) {
    const vals = cards.map((c) => RANK_VAL[c.rank] ?? 2).sort((a, b) => b - a);
    const counts = new Map<number, number>();
    for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
    const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

    if (groups[0]![1] === 4) {
      return {
        tier: 'four_of_a_kind',
        score: encodeScore(7, [groups[0]![0]]),
        label: 'Quadra!',
        detail: `Quadra de ${valName(groups[0]![0])}`,
        strengthPct: 90,
      };
    }
    if (groups[0]![1] === 3 && (groups[1]?.[1] ?? 0) === 2) {
      return {
        tier: 'full_house',
        score: encodeScore(6, [groups[0]![0], groups[1]![0]]),
        label: 'Full House!',
        detail: `Full House de ${valName(groups[0]![0])} com ${valName(groups[1]![0])}`,
        strengthPct: 82,
      };
    }
    if (groups[0]![1] === 3) {
      return {
        tier: 'three_of_a_kind',
        score: encodeScore(3, [groups[0]![0], ...groups.slice(1).map((g) => g[0])]),
        label: 'Trinca!',
        detail: `Trinca de ${valName(groups[0]![0])}`,
        strengthPct: 50,
      };
    }
    if (groups[0]![1] === 2 && (groups[1]?.[1] ?? 0) === 2) {
      return {
        tier: 'two_pair',
        score: encodeScore(2, [groups[0]![0], groups[1]![0]]),
        label: 'Dois Pares',
        detail: `Dois Pares (${valName(groups[0]![0])} e ${valName(groups[1]![0])})`,
        strengthPct: 38,
      };
    }
    if (groups[0]![1] === 2) {
      return {
        tier: 'one_pair',
        score: encodeScore(1, [groups[0]![0], ...groups.slice(1).map((g) => g[0])]),
        label: 'Um Par',
        detail: `Um Par de ${valName(groups[0]![0])}`,
        strengthPct: 24,
      };
    }
    return {
      tier: 'high_card',
      score: encodeScore(0, vals),
      label: 'Carta Alta',
      detail: `Carta Alta ${valName(vals[0]!)}`,
      strengthPct: 12,
    };
  }

  let best: EvaluatedPokerHand | null = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const candidate = evaluateExactly5([cards[a]!, cards[b]!, cards[c]!, cards[d]!, cards[e]!]);
            if (!best || candidate.score > best.score) {
              best = candidate;
            }
          }
        }
      }
    }
  }
  return best!;
}
