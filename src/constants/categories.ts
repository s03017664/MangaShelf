import type { CategoryColorId, CategoryIconId } from '../types';

export interface CategoryColorTheme {
  id: CategoryColorId;
  label: string;
  swatch: string;
  pillActive: string;
  pillInactiveDark: string;
  pillInactiveLight: string;
  badgeDark: string;
  badgeLight: string;
}

export const CATEGORY_COLORS: CategoryColorTheme[] = [
  {
    id: 'rose',
    label: '玫紅',
    swatch: 'bg-rose-500',
    pillActive: 'bg-rose-500 text-white shadow-sm shadow-rose-500/30',
    pillInactiveDark: 'bg-rose-500/12 text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/20',
    pillInactiveLight: 'bg-rose-100 text-rose-800 ring-1 ring-rose-300 hover:bg-rose-200/80',
    badgeDark: 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/30',
    badgeLight: 'bg-rose-100 text-rose-800 ring-1 ring-rose-300/80',
  },
  {
    id: 'amber',
    label: '琥珀',
    swatch: 'bg-amber-500',
    pillActive: 'bg-amber-500 text-zinc-950 shadow-sm shadow-amber-500/30',
    pillInactiveDark: 'bg-amber-500/12 text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/20',
    pillInactiveLight: 'bg-amber-100 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200/80',
    badgeDark: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30',
    badgeLight: 'bg-amber-100 text-amber-900 ring-1 ring-amber-300/80',
  },
  {
    id: 'emerald',
    label: '翠綠',
    swatch: 'bg-emerald-500',
    pillActive: 'bg-emerald-500 text-zinc-950 shadow-sm shadow-emerald-500/30',
    pillInactiveDark: 'bg-emerald-500/12 text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/20',
    pillInactiveLight: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-200/80',
    badgeDark: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30',
    badgeLight: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300/80',
  },
  {
    id: 'sky',
    label: '晴藍',
    swatch: 'bg-sky-500',
    pillActive: 'bg-sky-500 text-zinc-950 shadow-sm shadow-sky-500/30',
    pillInactiveDark: 'bg-sky-500/12 text-sky-300 ring-1 ring-sky-500/30 hover:bg-sky-500/20',
    pillInactiveLight: 'bg-sky-100 text-sky-800 ring-1 ring-sky-300 hover:bg-sky-200/80',
    badgeDark: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30',
    badgeLight: 'bg-sky-100 text-sky-800 ring-1 ring-sky-300/80',
  },
  {
    id: 'violet',
    label: '紫羅蘭',
    swatch: 'bg-violet-500',
    pillActive: 'bg-violet-500 text-white shadow-sm shadow-violet-500/30',
    pillInactiveDark: 'bg-violet-500/12 text-violet-300 ring-1 ring-violet-500/30 hover:bg-violet-500/20',
    pillInactiveLight: 'bg-violet-100 text-violet-800 ring-1 ring-violet-300 hover:bg-violet-200/80',
    badgeDark: 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/30',
    badgeLight: 'bg-violet-100 text-violet-800 ring-1 ring-violet-300/80',
  },
  {
    id: 'teal',
    label: '青碧',
    swatch: 'bg-teal-500',
    pillActive: 'bg-teal-500 text-zinc-950 shadow-sm shadow-teal-500/30',
    pillInactiveDark: 'bg-teal-500/12 text-teal-300 ring-1 ring-teal-500/30 hover:bg-teal-500/20',
    pillInactiveLight: 'bg-teal-100 text-teal-800 ring-1 ring-teal-300 hover:bg-teal-200/80',
    badgeDark: 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/30',
    badgeLight: 'bg-teal-100 text-teal-800 ring-1 ring-teal-300/80',
  },
  {
    id: 'pink',
    label: '櫻粉',
    swatch: 'bg-pink-500',
    pillActive: 'bg-pink-500 text-white shadow-sm shadow-pink-500/30',
    pillInactiveDark: 'bg-pink-500/12 text-pink-300 ring-1 ring-pink-500/30 hover:bg-pink-500/20',
    pillInactiveLight: 'bg-pink-100 text-pink-800 ring-1 ring-pink-300 hover:bg-pink-200/80',
    badgeDark: 'bg-pink-500/20 text-pink-300 ring-1 ring-pink-400/30',
    badgeLight: 'bg-pink-100 text-pink-800 ring-1 ring-pink-300/80',
  },
  {
    id: 'indigo',
    label: '靛青',
    swatch: 'bg-indigo-500',
    pillActive: 'bg-indigo-500 text-white shadow-sm shadow-indigo-500/30',
    pillInactiveDark: 'bg-indigo-500/12 text-indigo-300 ring-1 ring-indigo-500/30 hover:bg-indigo-500/20',
    pillInactiveLight: 'bg-indigo-100 text-indigo-800 ring-1 ring-indigo-300 hover:bg-indigo-200/80',
    badgeDark: 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30',
    badgeLight: 'bg-indigo-100 text-indigo-800 ring-1 ring-indigo-300/80',
  },
];

export const CATEGORY_ICONS: Array<{ id: CategoryIconId; label: string }> = [
  { id: 'heart', label: '愛心' },
  { id: 'compass', label: '冒險' },
  { id: 'crown', label: '經典' },
  { id: 'flame', label: '熱血' },
  { id: 'sparkles', label: '奇幻' },
  { id: 'star', label: '精選' },
  { id: 'ghost', label: '懸疑' },
  { id: 'rocket', label: '科幻' },
  { id: 'coffee', label: '日常' },
  { id: 'tag', label: '標籤' },
];

export const PRESET_CATEGORIES: Array<{
  name: string;
  color: CategoryColorId;
  icon: CategoryIconId;
}> = [
  { name: '愛情', color: 'rose', icon: 'heart' },
  { name: '冒險', color: 'emerald', icon: 'compass' },
  { name: '經典', color: 'amber', icon: 'crown' },
  { name: '熱血', color: 'pink', icon: 'flame' },
  { name: '懸疑', color: 'violet', icon: 'ghost' },
  { name: '日常', color: 'sky', icon: 'coffee' },
  { name: '科幻', color: 'indigo', icon: 'rocket' },
];

export function getCategoryColorTheme(color?: CategoryColorId): CategoryColorTheme {
  return CATEGORY_COLORS.find((c) => c.id === color) ?? CATEGORY_COLORS[1];
}
