// JLPT-level color/description helpers for the /kanji overview.

export function getLevelBgColor(level: string): string {
  switch (level) {
    case 'N5': return 'bg-green-500 dark:bg-[#a3be8c]';
    case 'N4': return 'bg-blue-500 dark:bg-[#5e81ac]';
    case 'N3': return 'bg-purple-500 dark:bg-[#b48ead]';
    case 'N2': return 'bg-orange-500 dark:bg-[#d08770]';
    case 'N1': return 'bg-red-500 dark:bg-[#bf616a]';
    default: return 'bg-gray-500';
  }
}

export function getLevelDescription(level: string): string {
  switch (level) {
    case 'N5': return 'Beginner - Essential kanji for basic Japanese';
    case 'N4': return 'Elementary - Foundation for everyday reading';
    case 'N3': return 'Intermediate - Understanding general Japanese';
    case 'N2': return 'Upper intermediate - Business and academic Japanese';
    case 'N1': return 'Advanced - Near-native proficiency';
    default: return '';
  }
}
