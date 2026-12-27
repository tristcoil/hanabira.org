"use client";

import React, { useEffect, useState } from 'react';
import { useParserStore } from '@/features/parser/store';
import * as parserCfg from '@/features/parser/config';

interface RadicalInfoProps {
    word?: string | null;
    url?: string;
  }
  
  interface Radical {
    radical: string;
    meaning: string;
  }
  
  interface KanjiData {
    kanji: string;
    radicals?: Radical[];
    error?: string;
  }
  
  const RadicalInfo: React.FC<RadicalInfoProps> = ({ word, url }) => {
    const storeDetails = useParserStore(s => s.clickedWordDetails);
    const effectiveWord = word ?? storeDetails?.original ?? '';
    const effectiveUrl = url ?? parserCfg.radicalUrl;
    const [kanjiData, setKanjiData] = useState<KanjiData[]>([]);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
  
    useEffect(() => {
      const fetchRadicalInfo = async () => {
        if (!effectiveWord) {
          setKanjiData([]);
          return;
        }
  
        setLoading(true);
        setError(null);
  
        try {
          const response = await fetch(effectiveUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ kanjiList: effectiveWord }),
          });
  
          const data: KanjiData[] = await response.json();
          if (Array.isArray(data)) {
            setKanjiData(data);
          } else {
            throw new Error('API response is not an array');
          }
        } catch (err) {
          setError('Failed to fetch Kanji information.');
        } finally {
          setLoading(false);
        }
      };
  
      fetchRadicalInfo();
    }, [effectiveWord, effectiveUrl]);
  
    if (loading) {
      return (
        <div className="flex items-center justify-center py-6">
          <svg className="animate-spin h-5 w-5 text-gray-400 dark:text-nord4" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
        </div>
      );
    }
  
    if (error) {
      return <div className="text-center text-sm text-red-500 dark:text-[#bf616a] py-4">{error}</div>;
    }
  
    return (
      <div className="px-4 mt-1">
        <h2 className="text-sm font-semibold mb-3 text-gray-500 dark:text-nord4 uppercase tracking-wider">
          Radicals
        </h2>
        <div className="space-y-3">
          {kanjiData.map((item, index) => (
            <div key={index} className="bg-white dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
              {/* Kanji header */}
              <div className="flex items-center gap-3 px-4 py-2.5 bg-gray-50 dark:bg-[#2e3440] border-b border-gray-100 dark:border-[#4c566a]">
                <span className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">{item.kanji}</span>
                {!item.error && item.radicals && (
                  <span className="text-[10px] text-gray-400 dark:text-[#81a1c1]">
                    {item.radicals.length} radical{item.radicals.length !== 1 ? 's' : ''}
                  </span>
                )}
              </div>
              {item.error ? (
                <div className="px-4 py-2.5 text-sm text-red-500 dark:text-[#bf616a]">{item.error}</div>
              ) : (
                <div className="flex flex-wrap gap-1.5 px-4 py-2.5">
                  {item.radicals?.map((radical, idx) => (
                    <div
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-gray-50 dark:bg-[#2e3440] border border-gray-150 dark:border-[#4c566a] group"
                      title={radical.meaning}
                    >
                      <span className="text-base font-bold text-gray-900 dark:text-[#eceff4]">
                        {radical.radical}
                      </span>
                      <span className="text-[11px] text-gray-500 dark:text-[#81a1c1] leading-tight max-w-[140px] truncate">
                        {radical.meaning === 'Meaning not found' ? (
                          <span className="italic text-gray-400 dark:text-[#4c566a]">-</span>
                        ) : (
                          radical.meaning
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };
  
export default RadicalInfo;