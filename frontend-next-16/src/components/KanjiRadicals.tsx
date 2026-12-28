'use client';

import { useState, useEffect } from 'react';

interface RadicalInfo {
  radical: string;
  meaning: string;
}

interface KanjiRadicalsProps {
  character: string;
}

export default function KanjiRadicals({ character }: KanjiRadicalsProps) {
  const [radicals, setRadicals] = useState<RadicalInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!character) return;

    let aborted = false;
    setLoading(true);
    setError('');

    fetch('/d-api/v1/radical-info', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ kanjiList: character }),
    })
      .then((resp) => {
        if (!resp.ok) throw new Error('Failed to fetch radical info');
        return resp.json();
      })
      .then((data) => {
        if (aborted) return;
        if (data && data.length > 0 && data[0].radicals) {
          setRadicals(data[0].radicals);
        } else {
          setRadicals([]);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!aborted) {
          setError(String(err));
          setLoading(false);
        }
      });

    return () => {
      aborted = true;
    };
  }, [character]);

  if (loading) {
    return (
      <div className="flex items-center gap-2">
        <div className="animate-pulse flex gap-2">
          <div className="h-10 w-20 bg-gray-200 dark:bg-[#434c5e] rounded-lg"></div>
          <div className="h-10 w-24 bg-gray-200 dark:bg-[#434c5e] rounded-lg"></div>
        </div>
      </div>
    );
  }

  if (error || radicals.length === 0) {
    return (
      <p className="text-gray-500 dark:text-[#81a1c1] italic text-sm">
        No radical information available
      </p>
    );
  }

  return (
    <div className="flex flex-wrap gap-3">
      {radicals.map((radical, idx) => (
        <div 
          key={idx} 
          className="flex items-center bg-indigo-50 dark:bg-[#5e81ac]/20 rounded-lg px-4 py-2 border border-indigo-100 dark:border-[#5e81ac]/30"
        >
          <span className="text-2xl mr-2 text-gray-900 dark:text-[#eceff4]">
            {radical.radical}
          </span>
          <span className="text-sm text-gray-600 dark:text-[#d8dee9]">
            {radical.meaning}
          </span>
        </div>
      ))}
    </div>
  );
}
