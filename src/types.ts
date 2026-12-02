export interface Benefit {
  id: string;
  title: string;
  content: string;
  date: string;
  source: string;
  category: string;
  views: number;
  isFavorite: boolean;
  createdAt: number;
  fontSize?: 'sm' | 'base' | 'lg' | 'xl' | '2xl';
  fontFamily?: 'amiri' | 'cairo' | 'traditional' | 'system';
  textColor?: string;
  isBold?: boolean;
}

export interface ClipboardItem {
  id: string;
  text: string;
  html?: string;
  createdAt: number;
  sourceLabel?: string;
}

export interface ScientificQuery {
  id: string;
  title: string;
  content: string;
  date: string;
  source: string;
  isResolved: boolean;
  resolution?: string;
  createdAt: number;
}

export type AppThemeType = 'scholarly' | 'warm_desert' | 'dark_emerald' | 'royal_blue' | 'andalusian';
export type ColorModeType = 'light' | 'dark' | 'sepia' | 'system';

export interface AppSettings {
  notificationInterval: '5m' | '30m' | '1h' | '6h' | '12h' | '24h' | 'off';
  theme: AppThemeType;
  colorMode?: ColorModeType;
  fontScale?: 'sm' | 'md' | 'lg' | 'xl';
  readingFont?: 'default' | 'amiri' | 'cairo' | 'traditional';
  compactCards?: boolean;
  programmerName: string;
  programmerEmail: string;
  autoBackupInterval?: 'on_change' | 'daily' | 'on_exit' | 'off';
  lastBackupTimestamp?: number;
  backupType?: 'local' | 'cloud';
}

export const CATEGORIES = [
  'العقيدة',
  'الفرق والردود',
  'علوم القرآن',
  'التفسير',
  'التجويد والقراءات',
  'الحديث',
  'العلل',
  'مصطلح الحديث',
  'علم الرجال',
  'الفقه',
  'أصول الفقه',
  'السيرة',
  'التاريخ',
  'التراجم',
  'الفتاوى',
  'الزهد والرقائق',
  'النحو والصرف',
  'الأدب والبلاغة',
  'الثقافة',
  'علوم أخرى'
] as const;

export type CategoryType = typeof CATEGORIES[number];
