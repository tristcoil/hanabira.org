import { useCallback, useRef } from 'react';


interface CacheEntry {
  data: any;
  timestamp: number;
}

interface BatchRequest {
  texts: string[];
  callbacks: Array<(data: any) => void>;
  timestamp: number;
}

const BATCH_SIZE = 10; // Process 10 subtitles at once
const BATCH_DELAY = 100; // Wait 100ms to collect requests before sending
const CACHE_TTL = 1000 * 60 * 60; // 1 hour cache
const PREFETCH_AHEAD = 15; // Prefetch 15 subtitles ahead

// Global cache shared across all components
const globalCache = new Map<string, CacheEntry>();

// Pending batch queue
let pendingBatch: BatchRequest | null = null;
let batchTimer: NodeJS.Timeout | null = null;

export function useIchiranCache() {
  const processingRef = useRef<Set<string>>(new Set());
  const lastPrefetchIndexRef = useRef<number>(-1);

  // Get cached result
  const getCached = useCallback((text: string): any | null => {
    const cached = globalCache.get(text);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.data;
    }
    globalCache.delete(text);
    return null;
  }, []);

  // Process batch of texts
  const processBatch = useCallback(async (texts: string[], callbacks: Array<(data: any) => void>) => {
    try {
      // For single text, just process it directly without batching complexity
      if (texts.length === 1) {
        const text = texts[0];
        const response = await fetch('/i-api/v1/ichiran', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, format: 'full' }),
        });

        if (!response.ok) throw new Error('Segmentation failed');

        const result = await response.json();
        const timestamp = Date.now();
        
        // Cache the full result data array
        globalCache.set(text, { data: result.data, timestamp });
        
        // Call the callback with the data array
        if (callbacks[0]) {
          callbacks[0](result.data);
        }
        
        processingRef.current.delete(text);
        return;
      }

      // For multiple texts, process them sequentially with delays to avoid server overload
      // Add 100ms gap between each request
      for (let idx = 0; idx < texts.length; idx++) {
        const text = texts[idx];
        
        // Add delay before each request (except the first one)
        if (idx > 0) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        try {
          const response = await fetch('/i-api/v1/ichiran', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, format: 'full' }),
          });

          if (!response.ok) throw new Error('Segmentation failed');

          const result = await response.json();
          const timestamp = Date.now();
          
          globalCache.set(text, { data: result.data, timestamp });
          
          if (callbacks[idx]) {
            callbacks[idx](result.data);
          }
          
          processingRef.current.delete(text);
        } catch (error) {
          console.error('Segmentation error for text:', text, error);
          processingRef.current.delete(text);
          if (callbacks[idx]) {
            callbacks[idx](null);
          }
        }
      }
      
    } catch (error) {
      console.error('Batch processing error:', error);
      // Mark all as error
      texts.forEach((text, idx) => {
        processingRef.current.delete(text);
        if (callbacks[idx]) {
          callbacks[idx](null);
        }
      });
    }
  }, []);

  // Flush pending batch
  const flushBatch = useCallback(() => {
    if (batchTimer) {
      clearTimeout(batchTimer);
      batchTimer = null;
    }
    
    if (pendingBatch && pendingBatch.texts.length > 0) {
      const { texts, callbacks } = pendingBatch;
      pendingBatch = null;
      processBatch(texts, callbacks);
    }
  }, [processBatch]);

  // Segment with batching
  const segment = useCallback((text: string, callback: (data: any) => void, priority: 'high' | 'low' = 'high') => {
    // Check cache first
    const cached = getCached(text);
    if (cached !== null) {
      callback(cached);
      return;
    }

    // Skip if already processing
    if (processingRef.current.has(text)) {
      return;
    }

    processingRef.current.add(text);

    // High priority: flush immediately
    if (priority === 'high') {
      // Add to current batch
      if (!pendingBatch) {
        pendingBatch = { texts: [], callbacks: [], timestamp: Date.now() };
      }
      
      pendingBatch.texts.push(text);
      pendingBatch.callbacks.push(callback);
      
      // If batch is full or high priority, flush immediately
      if (pendingBatch.texts.length >= BATCH_SIZE) {
        flushBatch();
      } else {
        // Set short timer to collect a few more requests
        if (batchTimer) clearTimeout(batchTimer);
        batchTimer = setTimeout(flushBatch, 50); // Very short delay for high priority
      }
    } else {
      // Low priority: wait longer to batch more
      if (!pendingBatch) {
        pendingBatch = { texts: [], callbacks: [], timestamp: Date.now() };
      }
      
      pendingBatch.texts.push(text);
      pendingBatch.callbacks.push(callback);
      
      if (pendingBatch.texts.length >= BATCH_SIZE) {
        flushBatch();
      } else {
        if (batchTimer) clearTimeout(batchTimer);
        batchTimer = setTimeout(flushBatch, BATCH_DELAY);
      }
    }
  }, [getCached, flushBatch]);

  // Prefetch ahead
  const prefetchAhead = useCallback((currentIndex: number, allSubtitles: string[]) => {
    // Avoid redundant prefetching
    if (Math.abs(currentIndex - lastPrefetchIndexRef.current) < 5) {
      return;
    }
    
    lastPrefetchIndexRef.current = currentIndex;
    
    // Prefetch next N subtitles
    const startIdx = currentIndex + 1;
    const endIdx = Math.min(startIdx + PREFETCH_AHEAD, allSubtitles.length);
    
    for (let i = startIdx; i < endIdx; i++) {
      const text = allSubtitles[i];
      if (text && !getCached(text) && !processingRef.current.has(text)) {
        segment(text, () => {}, 'low'); // Low priority prefetch
      }
    }
  }, [segment, getCached]);

  // NOTE: no unmount cleanup of batchTimer - the timer and queue are
  // module-global, shared by every hook instance. Clearing it from one
  // instance's cleanup (as this used to do) killed pending flushes whenever
  // any instance unmounted - StrictMode's dev double-mount hit this on every
  // load: the queued text stayed in processingRef, retries early-returned,
  // and the panel spun forever without a single request. A timer firing
  // after unmount is harmless: results land in the global cache.

  return {
    segment,
    getCached,
    prefetchAhead,
  };
}
