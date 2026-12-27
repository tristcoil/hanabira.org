"use client";

function SubtitleInfo() {
  return (
    <div className="space-y-4">
      <div className="rounded-md bg-green-50 dark:bg-[#a3be8c]/10 border border-green-200 dark:border-[#a3be8c]/30 px-3 py-2.5">
        <p className="text-sm font-medium text-green-800 dark:text-[#a3be8c]">
          YouTube subtitles should be loaded automatically.
        </p>
      </div>

      <p className="text-sm text-gray-600 dark:text-nord4 leading-relaxed">
        Sometimes a YouTube video does not have Japanese or English subtitles available.
        In that case you can import your own subtitles.
      </p>

      <div className="space-y-2">
        <h4 className="text-sm font-medium text-gray-800 dark:text-nord5">Manual subtitle import</h4>
        <ul className="text-sm text-gray-600 dark:text-nord4 space-y-1.5 list-disc list-inside">
          <li>
            Download subtitles from{' '}
            <a
              href="https://www.downloadyoutubesubtitles.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
            >
              downloadyoutubesubtitles.com
            </a>{' '}
            or any other subtitle source
          </li>
          <li>Upload Japanese and/or English subtitles in <code className="text-xs bg-gray-100 dark:bg-nord2 px-1 py-0.5 rounded">.srt</code> format</li>
          <li>Imported subtitles are stored in your browser&apos;s Local Storage</li>
        </ul>
      </div>

      <p className="text-xs text-gray-400 dark:text-nord4/60 italic">
        Eventually, we will pre-generate subtitles for all videos in our YouTube Library.
      </p>
    </div>
  );
}

export default SubtitleInfo;
