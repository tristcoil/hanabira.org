/**
 * Hook for analyzing video vocabulary and generating flow data
 */

import { useState, useEffect } from 'react';
import { makeAuthenticatedRequest, getTokens, pickBestToken } from '@/utils/api';

interface VideoVocabAnalysis {
  totalWords: number;
  statusData: {
    unknown: number;
    seen: number;
    known: number;
  };
  jlptData: {
    n5: number;
    n4: number;
    n3: number;
    n2: number;
    n1: number;
    others: number;
  };
  flows: Array<{
    from: 'Unknown' | 'Seen' | 'Known';
    to: 'N5' | 'N4' | 'N3' | 'N2' | 'N1' | 'Others';
    value: number;
  }>;
}

interface UseVideoVocabAnalysisResult {
  data: VideoVocabAnalysis | null;
  isLoading: boolean;
  error: string | null;
  analyze: (subtitleText: string) => Promise<void>;
}

export function useVideoVocabAnalysis(): UseVideoVocabAnalysisResult {
  const [data, setData] = useState<VideoVocabAnalysis | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tokens, setTokens] = useState({ idToken: '', accessToken: '' });

  // Get tokens on mount - unauthenticated users will get a 401; suppress that rejection
  useEffect(() => {
    getTokens(setTokens).catch(() => {});
  }, []);

  const analyze = async (subtitleText: string) => {
    if (!subtitleText || !subtitleText.trim()) {
      console.log('[useVideoVocabAnalysis] No subtitle text provided');
      setData(null);
      return;
    }

    console.log('[useVideoVocabAnalysis] Starting analysis, text length:', subtitleText.length);
    setIsLoading(true);
    setError(null);

    try {
      const authToken = pickBestToken(tokens) || tokens.idToken;
      if (!authToken) throw new Error('No authentication token available');

      // 1) Parse with MeCab (public d-api, no auth)
      console.log('[useVideoVocabAnalysis] Calling parse-split...');
      const parsed = await fetch('/d-api/v1/parse-split', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: subtitleText, mode: 'lyrics' })
      }).then(r => {
        if (!r.ok) throw new Error('parse-split failed');
        return r.json();
      });

      // 2) Enhance with user statuses (auth required)
      console.log('[useVideoVocabAnalysis] Calling enhance-vocabulary...');
      const enhanced = await makeAuthenticatedRequest(
        'POST',
        '/f-api/v1/enhance-vocabulary',
        authToken,
        { data: parsed }
      );

      // 3) Analyze using enhanced tokens (preferred path)
      console.log('[useVideoVocabAnalysis] Calling analyze with enhanced tokens...');
      const response = await makeAuthenticatedRequest(
        'POST',
        '/f-api/v1/video-vocabulary/analyze',
        authToken,
        { enhancedTokens: enhanced }
      ) as { success: boolean; data: VideoVocabAnalysis };

      console.log('[useVideoVocabAnalysis] Response received:', response);

      if (response.success) {
        setData(response.data);
        console.log('[useVideoVocabAnalysis] Analysis complete:', response.data);
      } else {
        throw new Error('Analysis failed');
      }
    } catch (err) {
      console.error('[useVideoVocabAnalysis] Error:', err);
      // Fallback: try raw subtitleText path if enhanced flow failed
      try {
        const authToken = pickBestToken(tokens) || tokens.idToken;
        if (!authToken) throw new Error('No authentication token available');
        console.log('[useVideoVocabAnalysis] Falling back to raw subtitleText analysis...');
        const response = await makeAuthenticatedRequest(
          'POST',
          '/f-api/v1/video-vocabulary/analyze',
          authToken,
          { subtitleText }
        ) as { success: boolean; data: VideoVocabAnalysis };
        if (response?.success) {
          setData(response.data);
          setError('');
          return;
        }
        throw new Error('Fallback analysis failed');
      } catch (fallbackErr) {
        console.error('[useVideoVocabAnalysis] Fallback error:', fallbackErr);
        setError(err instanceof Error ? err.message : 'Failed to analyze vocabulary');
        setData(null);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return { data, isLoading, error, analyze };
}
