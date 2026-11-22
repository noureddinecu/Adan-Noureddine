export type CategoryId =
  | 'utilities'
  | 'telecom'
  | 'taxes'
  | 'credit'
  | 'banks'
  | 'insurance'
  | 'subscriptions'
  | 'education'
  | 'transport'
  | 'health'
  | 'housing'
  | 'daret'
  | 'savings'
  | 'other';

export interface Category {
  id: CategoryId;
  label: string;
  emoji: string;
  color: string;
}

export const CATEGORIES: Category[] = [
  { id: 'utilities', label: 'الماء والضو', emoji: '💡', color: '#F59E0B' },
  { id: 'telecom', label: 'الاتصالات', emoji: '📱', color: '#3B82F6' },
  { id: 'taxes', label: 'الضرائب والإدارة', emoji: '🏛️', color: '#64748B' },
  { id: 'credit', label: 'كريديات وأقساط', emoji: '💳', color: '#8B5CF6' },
  { id: 'banks', label: 'البنوك', emoji: '🏦', color: '#0EA5E9' },
  { id: 'insurance', label: 'التأمين', emoji: '🛡️', color: '#14B8A6' },
  { id: 'subscriptions', label: 'اشتراكات', emoji: '🎬', color: '#EF4444' },
  { id: 'education', label: 'التعليم', emoji: '🎓', color: '#6366F1' },
  { id: 'transport', label: 'النقل', emoji: '🚗', color: '#F97316' },
  { id: 'health', label: 'الصحة والرياضة', emoji: '🏋️', color: '#22C55E' },
  { id: 'housing', label: 'السكن', emoji: '🏠', color: '#A16207' },
  { id: 'daret', label: 'دارت', emoji: '🤝', color: '#DB2777' },
  { id: 'savings', label: 'توفير ومناسبات', emoji: '🐑', color: '#059669' },
  { id: 'other', label: 'أخرى', emoji: '📌', color: '#71717A' },
];

export const CATEGORY_BY_ID: Record<CategoryId, Category> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<CategoryId, Category>;
