import { HealthCategory } from '@/types'

/** Rótulos e ícones por categoria de meta (cores da marca) — compartilhado entre a página e os componentes. */
export const CATEGORY_META: Record<
  string,
  { label: string; emoji: string; bar: string; gradient: string }
> = {
  agua: {
    label: 'Água',
    emoji: '💧',
    bar: 'bg-sky-500',
    gradient: 'from-sky-400 to-sky-600',
  },
  cafe: {
    label: 'Café',
    emoji: '☕',
    bar: 'bg-amber-700',
    gradient: 'from-amber-500 to-amber-800',
  },
  alcool: {
    label: 'Álcool',
    emoji: '🍷',
    bar: 'bg-rose-500',
    gradient: 'from-rose-400 to-rose-600',
  },
  atividade: {
    label: 'Atividade Física',
    emoji: '🏃',
    bar: 'bg-orange-500',
    gradient: 'from-orange-400 to-orange-600',
  },
  meditacao: {
    label: 'Meditação',
    emoji: '🧘',
    bar: 'bg-violet-500',
    gradient: 'from-violet-400 to-violet-600',
  },
  passos: {
    label: 'Passos',
    emoji: '👟',
    bar: 'bg-emerald-500',
    gradient: 'from-emerald-400 to-emerald-600',
  },
  sono: {
    label: 'Sono',
    emoji: '😴',
    bar: 'bg-indigo-500',
    gradient: 'from-indigo-400 to-indigo-600',
  },
  sauna: {
    label: 'Sauna',
    emoji: '♨️',
    bar: 'bg-red-500',
    gradient: 'from-red-400 to-red-600',
  },
}

export const CATEGORY_META_FALLBACK = {
  label: '',
  emoji: '🎯',
  bar: 'bg-soul-gold',
  gradient: 'from-soul-gold-light to-soul-copper',
}

export function categoryMetaOf(category: string) {
  return CATEGORY_META[category] ?? { ...CATEGORY_META_FALLBACK, label: category }
}
