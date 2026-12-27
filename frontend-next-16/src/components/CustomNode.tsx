// CustomNode.tsx
import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';

const HAS_KANJI = /[一-鿿々]/;

// SRS knowledge-state border colors (Nord): 3+ known, 1-2 learning
const srsBorderColor = (srs) => {
  if (!srs) return undefined;
  if (srs.s >= 3) return '#a3be8c';
  if (srs.s >= 1) return '#ebcb8b';
  return undefined;
};

// Compact node: word + reading + meaning. Example/usage live in the details
// panel the page shows on node click. In quiz mode (data.hidden) the reading
// and meaning are masked until the node is clicked.
function CustomNode({ data }) {
  const readings = Array.isArray(data.readings) ? data.readings : [];
  const reading = readings[0];
  const showRuby = reading && reading !== data.word && HAS_KANJI.test(data.word);
  const borderColor = srsBorderColor(data.srs);
  return (
    <div
      className="px-3 py-2 shadow-lg rounded-lg bg-white dark:bg-[#3b4252] border-2 border-gray-300 dark:border-[#4c566a] w-[200px] cursor-pointer hover:border-indigo-400 dark:hover:border-[#88c0d0] transition-colors relative"
      style={borderColor ? { borderColor } : undefined}
    >
      {data.srs?.leech && (
        <span
          className="absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-[#bf616a] ring-2 ring-white dark:ring-[#3b4252]"
          title="Leech - you keep missing this word"
        />
      )}
      <div className="text-center">
        <div className="text-lg font-semibold text-gray-900 dark:text-[#eceff4] leading-relaxed">
          {showRuby && !data.hidden ? (
            <ruby>
              {data.word}
              <rt className="text-[9px] font-normal text-gray-500 dark:text-[#81a1c1]">{reading}</rt>
            </ruby>
          ) : (
            data.word
          )}
        </div>
        {data.hidden ? (
          <div className="text-xs text-gray-400 dark:text-[#81a1c1] mt-1 tracking-widest">？？？</div>
        ) : (
          <>
            {!showRuby && reading && reading !== data.word && (
              <div className="text-xs text-gray-500 dark:text-[#81a1c1]">{reading}</div>
            )}
            {data.meaning && (
              <div className="text-xs text-gray-700 dark:text-[#d8dee9] mt-1 line-clamp-2">{data.meaning}</div>
            )}
          </>
        )}
      </div>
      {data.expandable && data.onExpand && !data.hidden && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (!data.expanding) data.onExpand();
          }}
          title="Expand this word's own relations"
          aria-label={`Expand ${data.word}`}
          className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 z-10 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-medium ${
            data.expanding ? 'opacity-100' : 'opacity-35 hover:opacity-100'
          } text-gray-500 dark:text-[#81a1c1] bg-gray-100 dark:bg-[#434c5e] border border-gray-300 dark:border-[#4c566a] hover:text-indigo-600 dark:hover:text-[#88c0d0] hover:border-indigo-400 dark:hover:border-[#88c0d0] transition-all`}
        >
          {data.expanding ? (
            <span className="animate-spin h-2.5 w-2.5 border-2 border-current border-t-transparent rounded-full" />
          ) : (
            '+'
          )}
        </button>
      )}
      <Handle type="target" position={Position.Top} className="w-8 h-2 bg-blue-500 dark:bg-[#88c0d0] !pointer-events-none" isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className="w-8 h-2 bg-blue-500 dark:bg-[#88c0d0] !pointer-events-none" isConnectable={false} />
    </div>
  );
}

export default memo(CustomNode);
