/**
 * Shared configuration for flashcard difficulty options
 * Used across all flashcard modal components for consistency (DRY principle)
 */

export const DIFFICULTY_OPTIONS = [
  {
    value: 'easy',
    label: 'Easy',
    icon: '😊',
    key: '1',
    colorActive:
      'bg-green-100 text-green-700 border-green-500 dark:bg-[#a3be8c]/40 dark:text-[#a3be8c] dark:border-[#a3be8c]',
    colorInactive:
      'bg-green-50 text-green-700 border-green-200 hover:bg-green-100 dark:bg-[#a3be8c]/20 dark:text-[#a3be8c] dark:border-[#a3be8c]/40 dark:hover:bg-[#a3be8c]/30',
  },
  {
    value: 'medium',
    label: 'Medium',
    icon: '😐',
    key: '2',
    colorActive:
      'bg-yellow-100 text-yellow-700 border-yellow-500 dark:bg-[#ebcb8b]/40 dark:text-[#ebcb8b] dark:border-[#ebcb8b]',
    colorInactive:
      'bg-yellow-50 text-yellow-700 border-yellow-200 hover:bg-yellow-100 dark:bg-[#ebcb8b]/20 dark:text-[#ebcb8b] dark:border-[#ebcb8b]/40 dark:hover:bg-[#ebcb8b]/30',
  },
  {
    value: 'hard',
    label: 'Hard',
    icon: '😰',
    key: '3',
    colorActive:
      'bg-red-100 text-red-600 border-red-500 dark:bg-[#bf616a]/40 dark:text-[#bf616a] dark:border-[#bf616a]',
    colorInactive:
      'bg-red-50 text-red-600 border-red-200 hover:bg-red-100 dark:bg-[#bf616a]/20 dark:text-[#bf616a] dark:border-[#bf616a]/40 dark:hover:bg-[#bf616a]/30',
  },
] as const;

