'use client';

import { useState, useEffect } from 'react';

interface KanjiStrokeAnimationProps {
  character: string;
  size?: number;
  autoPlay?: boolean;
  showControls?: boolean;
}

export default function KanjiStrokeAnimation({ 
  character, 
  size = 200,
  autoPlay = false,
  showControls = true 
}: KanjiStrokeAnimationProps) {
  const [strokes, setStrokes] = useState<string[]>([]);
  // KanjiVG's own stroke-number positions (placed beside each stroke start so they never collide)
  const [numberPositions, setNumberPositions] = useState<({ x: number; y: number } | null)[]>([]);
  const [playRun, setPlayRun] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [isAnimating, setIsAnimating] = useState(autoPlay);
  const [currentStroke, setCurrentStroke] = useState(0);
  const [animationSpeed, setAnimationSpeed] = useState(1);
  const [strokeLengths, setStrokeLengths] = useState<number[]>([]);
  const [strokeDurations, setStrokeDurations] = useState<number[]>([]);
  const [isDarkMode, setIsDarkMode] = useState(false);

  // Detect dark mode
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const checkDarkMode = () => {
        setIsDarkMode(document.documentElement.classList.contains('dark'));
      };
      checkDarkMode();
      
      const observer = new MutationObserver(checkDarkMode);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      
      return () => observer.disconnect();
    }
  }, []);

  // Fetch strokes from API
  useEffect(() => {
    if (!character) return;
    
    let aborted = false;
    setLoading(true);
    setError('');

    fetch(`/d-api/v1/kvg/${encodeURIComponent(character)}`)
      .then((resp) => {
        if (!resp.ok) throw new Error(`Stroke data not available`);
        return resp.text();
      })
      .then((svgText) => {
        if (aborted) return;
        const parser = new DOMParser();
        const doc = parser.parseFromString(svgText, 'image/svg+xml');
        
        // Prefer paths inside StrokePaths group
        let paths = Array.from(doc.querySelectorAll('g[id^="kvg:StrokePaths_"] path')) as SVGPathElement[];
        if (paths.length === 0) {
          paths = Array.from(doc.querySelectorAll('svg path')) as SVGPathElement[];
        }
        
        const dList = paths
          .map((p) => p.getAttribute('d') || '')
          .filter((d) => d && d.trim().length > 0);

        const positions: ({ x: number; y: number } | null)[] = dList.map(() => null);
        doc.querySelectorAll('g[id^="kvg:StrokeNumbers_"] text').forEach((t) => {
          const n = parseInt(t.textContent || '', 10);
          const m = (t.getAttribute('transform') || '').match(/matrix\(\s*1\s+0\s+0\s+1\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\)/);
          if (m && n >= 1 && n <= dList.length) {
            positions[n - 1] = { x: parseFloat(m[1]), y: parseFloat(m[2]) };
          }
        });

        setStrokes(dList);
        setNumberPositions(positions);
        setLoading(false);
      })
      .catch((err) => {
        if (!aborted) {
          setError(String(err));
          setLoading(false);
        }
      });

    return () => { aborted = true; };
  }, [character]);

  // Calculate stroke lengths for animation timing
  useEffect(() => {
    if (strokes.length === 0) {
      setStrokeLengths([]);
      setStrokeDurations([]);
      return;
    }

    const baseSize = 109;
    const svgns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgns, 'svg');
    svg.setAttribute('width', String(baseSize));
    svg.setAttribute('height', String(baseSize));
    svg.setAttribute('viewBox', `0 0 ${baseSize} ${baseSize}`);
    svg.style.visibility = 'hidden';
    svg.style.position = 'absolute';
    svg.style.left = '-9999px';
    document.body.appendChild(svg);

    const lengths: number[] = [];
    const durations: number[] = [];

    strokes.forEach(d => {
      const path = document.createElementNS(svgns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
      
      try {
        const len = path.getTotalLength();
        lengths.push(len);
        // Duration based on stroke length (longer strokes = more time)
        const duration = Math.max(0.3, Math.min(1.5, len / 100));
        durations.push(duration);
      } catch {
        lengths.push(100);
        durations.push(0.5);
      }
    });

    document.body.removeChild(svg);
    setStrokeLengths(lengths);
    setStrokeDurations(durations);
  }, [strokes]);

  // Animation loop
  useEffect(() => {
    if (!isAnimating || strokes.length === 0) return;

    // Finished: leave the completed kanji on screen
    if (currentStroke >= strokes.length) {
      setIsAnimating(false);
      return;
    }

    const durationSec = (strokeDurations[currentStroke] || 0.5) / animationSpeed;
    const pauseMs = currentStroke === 0 ? 400 : 200;
    
    const timeout = setTimeout(() => {
      setCurrentStroke(prev => prev + 1);
    }, durationSec * 1000 + pauseMs);

    return () => clearTimeout(timeout);
  }, [isAnimating, currentStroke, strokes.length, strokeDurations, animationSpeed]);

  const handlePlay = () => {
    setCurrentStroke(0);
    setPlayRun((r) => r + 1);
    setIsAnimating(true);
  };

  const handleStop = () => {
    setIsAnimating(false);
  };

  const handleReset = () => {
    setIsAnimating(false);
    setCurrentStroke(0);
  };

  // Dash = full stroke, gap a little longer, start offset inside the gap: the hidden
  // dash's round cap would otherwise leave a dot at the stroke start before it draws.
  const dashLength = (index: number) => Math.ceil(strokeLengths[index] || 200) + 1;

  const durationFor = (index: number) => {
    const sec = (strokeDurations[index] || 0.5) / animationSpeed;
    return `${sec}s`;
  };

  if (loading) {
    return (
      <div 
        className="flex items-center justify-center bg-gray-100 dark:bg-[#2e3440] rounded-xl"
        style={{ width: size, height: size }}
      >
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 dark:border-[#88c0d0]"></div>
      </div>
    );
  }

  if (error || strokes.length === 0) {
    return (
      <div 
        className="flex flex-col items-center justify-center bg-gray-100 dark:bg-[#2e3440] rounded-xl text-center p-4"
        style={{ width: size, height: size }}
      >
        <span className="text-6xl mb-2">{character}</span>
        <span className="text-sm text-gray-500 dark:text-[#81a1c1]">
          Stroke order not available
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center">
      {/* SVG Animation */}
      <div className="relative">
        <svg 
          width={size} 
          height={size} 
          viewBox="0 0 109 109"
          className="rounded-xl border-2 border-gray-200 dark:border-[#4c566a]"
          style={{ 
            backgroundColor: isDarkMode ? '#2e3440' : '#f9f9f9',
          }}
        >
          {/* Grid lines for practice guidance */}
          <line x1="54.5" y1="0" x2="54.5" y2="109" stroke={isDarkMode ? '#4c566a' : '#ddd'} strokeWidth="0.5" strokeDasharray="4,4" />
          <line x1="0" y1="54.5" x2="109" y2="54.5" stroke={isDarkMode ? '#4c566a' : '#ddd'} strokeWidth="0.5" strokeDasharray="4,4" />
          
          {/* Background strokes (guide) */}
          {strokes.map((pathData, index) => (
            <path
              key={`guide-${index}`}
              d={pathData}
              fill="none"
              stroke={index < currentStroke ? (isDarkMode ? '#d8dee9' : '#333') : (isDarkMode ? '#4c566a' : '#ccc')}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                opacity: index < currentStroke ? 1 : 0.4,
                transition: 'opacity 0.3s ease'
              }}
            />
          ))}
          
          {/* Completed strokes */}
          {currentStroke > 0 && strokes.slice(0, currentStroke).map((pathData, index) => (
            <path
              key={`completed-${index}`}
              d={pathData}
              fill="none"
              stroke={isDarkMode ? '#eceff4' : '#1a1a1a'}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          
          {/* Active animating stroke */}
          {isAnimating && currentStroke < strokes.length && (
            <path
              key={`active-${playRun}-${currentStroke}`}
              className="stroke-draw"
              d={strokes[currentStroke]}
              fill="none"
              stroke={isDarkMode ? '#88c0d0' : '#4f46e5'}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={`${dashLength(currentStroke)} ${dashLength(currentStroke) + 10}`}
              strokeDashoffset={dashLength(currentStroke) + 5}
              style={{ animationDuration: durationFor(currentStroke) }}
            />
          )}

          {/* Stroke number indicators - small and subtle */}
          {!isAnimating && strokes.map((pathData, index) => {
            let pos = numberPositions[index];
            if (!pos) {
              // No KanjiVG label for this stroke: fall back to just above its first point
              const match = pathData.match(/M\s*(-?[\d.]+)[,\s]+(-?[\d.]+)/i);
              if (!match) return null;
              pos = { x: parseFloat(match[1]) - 6, y: parseFloat(match[2]) };
            }

            return (
              <text
                key={`number-${index}`}
                x={pos.x}
                y={pos.y}
                fontSize="7"
                fontWeight="500"
                fill={isDarkMode ? '#88c0d0' : '#6366f1'}
                stroke={isDarkMode ? '#2e3440' : '#f9f9f9'}
                strokeWidth="2"
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {index + 1}
              </text>
            );
          })}
        </svg>
        
        {/* Stroke counter */}
        <div className="absolute top-2 right-2 bg-black/50 text-white text-xs px-2 py-1 rounded">
          {isAnimating ? Math.min(currentStroke + 1, strokes.length) : currentStroke}/{strokes.length}
        </div>
      </div>

      {/* Controls */}
      {showControls && (
        <div className="flex items-center gap-2 mt-4">
          {!isAnimating ? (
            <button
              onClick={handlePlay}
              className="flex items-center gap-1 px-4 py-2 bg-indigo-600 dark:bg-[#5e81ac] text-white rounded-lg font-medium hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors text-sm"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z"/>
              </svg>
              Play
            </button>
          ) : (
            <button
              onClick={handleStop}
              className="flex items-center gap-1 px-4 py-2 bg-red-600 dark:bg-[#bf616a] text-white rounded-lg font-medium hover:bg-red-700 transition-colors text-sm"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <rect x="6" y="6" width="12" height="12"/>
              </svg>
              Stop
            </button>
          )}
          <button
            onClick={handleReset}
            className="flex items-center gap-1 px-4 py-2 bg-gray-200 dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] rounded-lg font-medium hover:bg-gray-300 dark:hover:bg-[#4c566a] transition-colors text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Reset
          </button>
          
          {/* Speed control */}
          <select
            value={animationSpeed}
            onChange={(e) => setAnimationSpeed(parseFloat(e.target.value))}
            aria-label="Animation speed"
            className="px-2 py-2 bg-white dark:bg-[#434c5e] border border-gray-300 dark:border-[#4c566a] rounded-lg text-sm text-gray-700 dark:text-[#eceff4]"
          >
            <option value="0.5">0.5x</option>
            <option value="1">1x</option>
            <option value="1.5">1.5x</option>
            <option value="2">2x</option>
          </select>
        </div>
      )}

      {/* Animation keyframes - static, so a re-render never restarts a stroke mid-draw */}
      <style jsx>{`
        .stroke-draw {
          animation: kanji-stroke-draw 0.5s cubic-bezier(0.4, 0, 0.2, 1) forwards;
        }
        @keyframes kanji-stroke-draw {
          to {
            stroke-dashoffset: 0;
          }
        }
      `}</style>
    </div>
  );
}
