'use client';


import { useEffect, useState } from 'react';

// Two of these writes run inside state updaters (i.e. during render): a
// storage error there - a full origin, blocked site data - would unmount the
// whole page each time a counter gains a digit.
const safeSet = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage full/blocked - the timer keeps counting in memory */
  }
};

const PageTimer = () => {
  const [seconds, setSeconds] = useState(0); // Total time on the page
  const [todaySeconds, setTodaySeconds] = useState(0); // Time spent on the page today
  const [active, setActive] = useState(true); // Track whether the page is active

  // Helper function to get today's date in "YYYY-MM-DD" format
  const getTodayDate = () => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  };

  // Load initial times from local storage if they exist
  useEffect(() => {
    const storedTotalTime = localStorage.getItem('pageTime');
    if (storedTotalTime) {
      setSeconds(parseInt(storedTotalTime, 10));
    }

    const storedTodayTime = localStorage.getItem('pageTimeToday');
    const storedDate = localStorage.getItem('pageTimeDate');

    const todayDate = getTodayDate();
    if (storedTodayTime && storedDate === todayDate) {
      setTodaySeconds(parseInt(storedTodayTime, 10));
    } else {
      safeSet('pageTimeToday', '0');
      safeSet('pageTimeDate', todayDate);
    }
  }, []);

  // Effect to handle timing and updating local storage
  useEffect(() => {
    let interval;

    if (active) {
      interval = setInterval(() => {
        setSeconds((prevSeconds) => {
          const updatedTotalTime = prevSeconds + 1;
          safeSet('pageTime', updatedTotalTime.toString());
          return updatedTotalTime;
        });

        setTodaySeconds((prevTodaySeconds) => {
          const updatedTodayTime = prevTodaySeconds + 1;
          safeSet('pageTimeToday', updatedTodayTime.toString());
          return updatedTodayTime;
        });
      }, 1000);
    }

    // Event listeners to detect when user switches tabs, windows, or applications
    const handleVisibilityChange = () => {
      if (document.hidden) {
        setActive(false);
      } else {
        setActive(true);
      }
    };

    const handleWindowBlur = () => {
      setActive(false);
    };

    const handleWindowFocus = () => {
      setActive(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);

    // Cleanup interval and event listeners on component unmount
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [active]);

  const formatTotalTime = (totalSeconds) => {
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    return `${days}d ${hours}h ${minutes}m ${secs}s`;
  };

  const formatTodayTime = (totalSeconds) => {
    const minutes = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;

    return `${minutes}m ${secs}s`;
  };

  // Compact form for the inline row - drops the units that are still zero
  const formatCompact = (totalSeconds) => {
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    if (days) return `${days}d ${hours}h`;
    if (hours) return `${hours}h ${minutes}m`;
    if (minutes) return `${minutes}m ${secs}s`;
    return `${secs}s`;
  };

return (
    <span
      className="inline-flex items-center gap-1 tabular-nums"
      title={`Today: ${formatTodayTime(todaySeconds)} · All time: ${formatTotalTime(seconds)}`}
    >
      <span>{formatCompact(todaySeconds)} today</span>
      <span className="opacity-60">· {formatCompact(seconds)} all time</span>
    </span>
  );
};

export default PageTimer;