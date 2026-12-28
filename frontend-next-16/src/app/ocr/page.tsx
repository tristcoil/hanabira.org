'use client';

import dynamic from 'next/dynamic';

const BookOcrTool = dynamic(() => import('./BookOcrTool'), { loading: () => <TabLoading /> });

function TabLoading() {
  return (
    <div className="flex items-center justify-center py-24">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 dark:border-[#88c0d0] border-t-transparent dark:border-t-transparent" />
    </div>
  );
}

export default function OcrPage() {
  return (
    <div className="min-h-screen bg-gray-100 dark:bg-[#2e3440]">
      <BookOcrTool />
    </div>
  );
}
