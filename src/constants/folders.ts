import type { FolderAccentColor, FolderIconId } from '../types';

export interface FolderAccentTheme {
  id: FolderAccentColor;
  label: string;
  swatch: string;
  ringDark: string;
  ringLight: string;
  gradientDark: string;
  gradientLight: string;
  iconBgDark: string;
  iconBgLight: string;
}

/** Low-saturation Morandi & Private Gallery accent palette */
export const FOLDER_ACCENTS: FolderAccentTheme[] = [
  {
    id: 'champagne',
    label: '香檳金',
    swatch: 'bg-[#c9a96e]',
    ringDark: 'ring-[#c9a96e]/35 hover:ring-[#e2c792]/60',
    ringLight: 'ring-[#b58d4c]/35 hover:ring-[#9c7638]/60',
    gradientDark: 'from-[#28231c] via-[#1c1a17] to-[#141312]',
    gradientLight: 'from-[#f2e8d9] via-[#ebe0ce] to-[#e2d3bc]',
    iconBgDark: 'bg-[#c9a96e]/20 text-[#e2c792]',
    iconBgLight: 'bg-[#b58d4c]/18 text-[#8a652a]',
  },
  {
    id: 'rosewood',
    label: '煙燻玫瑰',
    swatch: 'bg-[#b57c84]',
    ringDark: 'ring-[#b57c84]/35 hover:ring-[#d19aa2]/60',
    ringLight: 'ring-[#a86a73]/35 hover:ring-[#8f525b]/60',
    gradientDark: 'from-[#291e21] via-[#1d1719] to-[#141113]',
    gradientLight: 'from-[#f3e6e8] via-[#ecdcdf] to-[#e2ccd0]',
    iconBgDark: 'bg-[#b57c84]/22 text-[#dfb0b7]',
    iconBgLight: 'bg-[#a86a73]/18 text-[#864b54]',
  },
  {
    id: 'sage',
    label: '莫蘭迪鼠尾草',
    swatch: 'bg-[#7d9b88]',
    ringDark: 'ring-[#7d9b88]/35 hover:ring-[#9ebca9]/60',
    ringLight: 'ring-[#668572]/35 hover:ring-[#4f6d5a]/60',
    gradientDark: 'from-[#1d2621] via-[#161c19] to-[#111513]',
    gradientLight: 'from-[#e5efe8] via-[#dae7de] to-[#cdded2]',
    iconBgDark: 'bg-[#7d9b88]/22 text-[#a9c7b4]',
    iconBgLight: 'bg-[#668572]/18 text-[#466351]',
  },
  {
    id: 'slate',
    label: '霧藍灰',
    swatch: 'bg-[#7b8fa6]',
    ringDark: 'ring-[#7b8fa6]/35 hover:ring-[#9eb2c9]/60',
    ringLight: 'ring-[#647991]/35 hover:ring-[#4e627a]/60',
    gradientDark: 'from-[#1c222a] via-[#161a20] to-[#111418]',
    gradientLight: 'from-[#e6ecf2] via-[#dce4ed] to-[#cfdae6]',
    iconBgDark: 'bg-[#7b8fa6]/22 text-[#aec2d9]',
    iconBgLight: 'bg-[#647991]/18 text-[#475b73]',
  },
  {
    id: 'plum',
    label: '霧紫檀',
    swatch: 'bg-[#9482a8]',
    ringDark: 'ring-[#9482a8]/35 hover:ring-[#b3a1c7]/60',
    ringLight: 'ring-[#7d6a91]/35 hover:ring-[#66547a]/60',
    gradientDark: 'from-[#231e29] via-[#1a171f] to-[#131116]',
    gradientLight: 'from-[#ede8f2] via-[#e4dceb] to-[#d9cee3]',
    iconBgDark: 'bg-[#9482a8]/22 text-[#c1b0d4]',
    iconBgLight: 'bg-[#7d6a91]/18 text-[#5f4d73]',
  },
  {
    id: 'terracotta',
    label: '赤陶暖棕',
    swatch: 'bg-[#b88267]',
    ringDark: 'ring-[#b88267]/35 hover:ring-[#d49f85]/60',
    ringLight: 'ring-[#a36d52]/35 hover:ring-[#8a573d]/60',
    gradientDark: 'from-[#29201b] via-[#1e1815] to-[#151210]',
    gradientLight: 'from-[#f4eae3] via-[#ece0d7] to-[#e3d2c6]',
    iconBgDark: 'bg-[#b88267]/22 text-[#deb098]',
    iconBgLight: 'bg-[#a36d52]/18 text-[#825138]',
  },
  {
    id: 'bronze',
    label: '古銅胡桃',
    swatch: 'bg-[#967e67]',
    ringDark: 'ring-[#967e67]/35 hover:ring-[#b59d86]/60',
    ringLight: 'ring-[#826a53]/35 hover:ring-[#6b5540]/60',
    gradientDark: 'from-[#24201c] via-[#1b1815] to-[#131210]',
    gradientLight: 'from-[#efeae3] via-[#e7dfd6] to-[#dcd2c6]',
    iconBgDark: 'bg-[#967e67]/22 text-[#c4ae98]',
    iconBgLight: 'bg-[#826a53]/18 text-[#634e3b]',
  },
  {
    id: 'indigo',
    label: '深海黛青',
    swatch: 'bg-[#6d7fa3]',
    ringDark: 'ring-[#6d7fa3]/35 hover:ring-[#8fa2c7]/60',
    ringLight: 'ring-[#596b8f]/35 hover:ring-[#465678]/60',
    gradientDark: 'from-[#1a202c] via-[#141821] to-[#101218]',
    gradientLight: 'from-[#e5eaf2] via-[#dbe2ed] to-[#ced7e6]',
    iconBgDark: 'bg-[#6d7fa3]/22 text-[#a3b5d9]',
    iconBgLight: 'bg-[#596b8f]/18 text-[#425273]',
  },
];

export const FOLDER_ICONS: Array<{ id: FolderIconId; label: string }> = [
  { id: 'book-open', label: '漫畫書' },
  { id: 'sparkles', label: 'AI 藝術' },
  { id: 'image', label: '畫集圖庫' },
  { id: 'library', label: '藏書閣' },
  { id: 'folder', label: '典藏盒' },
  { id: 'layers', label: '合集' },
  { id: 'star', label: '精選' },
  { id: 'heart', label: '珍藏' },
  { id: 'archive', label: '歸檔' },
  { id: 'compass', label: '探索' },
];

export function getFolderAccentTheme(color?: FolderAccentColor): FolderAccentTheme {
  return FOLDER_ACCENTS.find((c) => c.id === color) ?? FOLDER_ACCENTS[0];
}
