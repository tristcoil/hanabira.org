'use client';

function Disclaimer() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-nord4 leading-relaxed">
        Japanese text parser is using Mecab, KuroShiro, Jitendex, JMDICT,
        KANJIDIC, Deepl and Chat GPT for translations and grammar
        explanations. We have noticed that Mecab parser is sometimes
        injecting incorrect furigana above single kanji words. But when we
        use KuroShiro on the whole sentence, we typically get correct
        furigana injections. Also Chat GPT and Deepl sometimes make
        mistakes. It is expected that reader will have
        some basic knowledge of Japanese when using this tool.
        Using Yomitan browser extension also might prove useful while reading.
      </p>
      <div className="rounded-md bg-amber-50 dark:bg-[#ebcb8b]/10 border border-amber-200 dark:border-[#ebcb8b]/30 px-3 py-2.5">
        <p className="text-sm text-amber-800 dark:text-[#ebcb8b] leading-relaxed">
          <span className="font-medium">Note:</span> Automatic translations made by DEEPL/Chat GPT may
          be misleading. The same applies to grammar and sentiment
          explanations made by Chat GPT. Do not use for translations of
          materials of high importance, such as medical, legal, and so on.
        </p>
      </div>
    </div>
  );
}

export default Disclaimer;