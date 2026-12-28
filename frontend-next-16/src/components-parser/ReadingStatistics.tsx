/**
 * ReadingStatistics Component
 * 
 * Displays reading session statistics including:
 * - Words looked up
 * - Unique words encountered
 * - Session duration
 * - Recent activity
 */




// Hook to track word lookups
export function useReadingStatistics() {
  const trackWordLookup = (word: string) => {
    const savedStats = localStorage.getItem('zen-lingo-reading-stats');
    let stats: any = {
      totalWordsLookedUp: 0,
      uniqueWords: [],
      sessionStartTime: Date.now(),
      wordsPerSession: [],
      lastUpdated: Date.now(),
    };

    if (savedStats) {
      try {
        stats = JSON.parse(savedStats);
      } catch (error) {
        console.error('Failed to parse reading stats:', error);
      }
    }

    // Update stats
    stats.totalWordsLookedUp += 1;
    const uniqueWordsSet = new Set(stats.uniqueWords);
    uniqueWordsSet.add(word);
    stats.uniqueWords = Array.from(uniqueWordsSet);
    stats.lastUpdated = Date.now();

    // Save back to localStorage
    localStorage.setItem('zen-lingo-reading-stats', JSON.stringify(stats));

    // Dispatch custom event for real-time updates
    window.dispatchEvent(new CustomEvent('readingStatsUpdated', { 
      detail: stats 
    }));
  };

  return { trackWordLookup };
}
