"use client";

// Kamishibai mode: the story is read card by card in a paper strip under the
// scene (never over it - the fox acts near the ground), and the scene plays
// each card: rain, night, the fox moving. Questions are answered by tapping
// the scene itself or picking a phrase; a right answer earns a はなまる.

import { useCallback, useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { useUser } from "@/lib/localUser";
import { ChevronLeftIcon, ChevronRightIcon, SpeakerWaveIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { getTokens } from "@/utils/api";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { CONTENT_ID, sendLexemeEncounters } from "@/features/knowledge/encounterSync";
import { useLexemeStates, wordTier } from "@/features/knowledge/useLexemeStates";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import type { DioramaApi } from "./engine";
import { mineStoryWords } from "./hanabira";
import { CARDS, STORY_TITLE, STORY_WORDS, cardAudio, optionAudio, plain, questionAudio, segments, wordAudio } from "./story";

const EN_KEY = "kirie-story-en";
const audioSrc = (id: string) => `/audio/japanese/kirie/${id}.mp3`;
const QUESTION_COUNT = CARDS.filter((c) => c.q).length;
type Result = "first" | "later";

// The story's words at the end, each with its state dot (one batched read,
// made only once the list is opened).
function WordRows({ onHear }: { onHear: (id: string) => void }) {
  const { get } = useLexemeStates(
    STORY_WORDS.map((w) => w.ja),
    "ja",
    { flags: true },
  );
  return (
    <ul className="kr-story-words">
      {STORY_WORDS.map((w) => {
        const state = get(w.ja);
        return (
          <li key={w.id}>
            <button type="button" onClick={() => onHear(w.id)} title={w.en}>
              {state ? <WordStateDot word={w.ja} lang="ja" state={state} className="self-center" /> : <span className="inline-block w-1.5 h-1.5 shrink-0 self-center" aria-hidden="true" />}
              <span lang="ja">
                <ruby>
                  {w.ja}
                  <rt>{w.ja === w.kana ? "" : w.kana}</rt>
                </ruby>
              </span>
              <em>{w.en}</em>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Ja({ s }: { s: string }) {
  return (
    <>
      {segments(s).map((g, k) =>
        g.r ? (
          <ruby key={k}>
            {g.t}
            <rt>{g.r}</rt>
          </ruby>
        ) : (
          <span key={k}>{g.t}</span>
        ),
      )}
    </>
  );
}

// はなまる: the spiral-and-petals circle a Japanese teacher draws on a right answer.
const HANAMARU = (() => {
  let d = "";
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const a = t * Math.PI * 4 - Math.PI / 2;
    const r = 1.5 + t * 8.5;
    d += (i ? "L" : "M") + (Math.cos(a) * r).toFixed(2) + " " + (Math.sin(a) * r).toFixed(2);
  }
  const n = 7;
  const R = 13;
  const pt = (a: number, r: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((k + 1) / n) * Math.PI * 2 - Math.PI / 2;
    if (k === 0) d += "M" + pt(a0, R);
    d += "Q" + pt((a0 + a1) / 2, R + 10) + " " + pt(a1, R);
  }
  return d;
})();

function Hanamaru({ className }: { className?: string }) {
  return (
    <svg viewBox="-25 -25 50 50" className={className} aria-hidden="true" focusable="false">
      <path d={HANAMARU} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// A small bell for a right answer, a soft wooden tok for a miss.
let actx: AudioContext | null = null;
function chime(ok: boolean) {
  try {
    actx ??= new AudioContext();
    const ctx = actx;
    const t = ctx.currentTime;
    (ok ? [880, 1318.5] : [196]).forEach((f, k) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = ok ? "sine" : "triangle";
      o.frequency.value = f;
      const t0 = t + k * 0.09;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(ok ? 0.12 : 0.08, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (ok ? 0.7 : 0.18));
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.75);
    });
  } catch {
    /* no Web Audio */
  }
}

function shuffle(a: number[]) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export default function StoryMode({
  engine,
  root,
  openRef,
}: {
  engine: MutableRefObject<DioramaApi | null>;
  root: RefObject<HTMLDivElement | null>;
  openRef: MutableRefObject<() => void>;
}) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [results, setResults] = useState<Record<number, Result>>({});
  const [misses, setMisses] = useState(0);
  const [miss, setMiss] = useState(0); // bumps to replay the shake
  const [showEn, setShowEn] = useState(true);
  const [order, setOrder] = useState([0, 1, 2]);
  const [save, setSave] = useState<{ state: "idle" | "saving" | "ok" | "error"; n: number }>({ state: "idle", n: 0 });
  const [wordsOpen, setWordsOpen] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const priorNight = useRef(false);
  const live = useRef({ i: 0, misses: 0, results: {} as Record<number, Result> });
  live.current = { i, misses, results };

  const { user } = useUser();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  useEffect(() => {
    if (user?.sub) getTokens(setTokens);
  }, [user?.sub]);
  // the end card saves only the words the learner does not have yet
  const kw = useWordKnowledge("ja");
  const [savedHere, setSavedHere] = useState<ReadonlySet<string>>(() => new Set());
  const newWords = kw
    ? STORY_WORDS.filter((w) => {
        const tier = wordTier(w.ja, "ja", kw);
        return !savedHere.has(w.ja) && tier !== "learning" && tier !== "known";
      })
    : STORY_WORDS;

  useEffect(() => {
    try {
      if (localStorage.getItem(EN_KEY) === "0") setShowEn(false);
    } catch {
      /* storage blocked */
    }
  }, []);

  const play = useCallback((ids: string[]) => {
    audio.current?.pause();
    const [first, ...rest] = ids;
    if (!first) return;
    const a = new Audio(audioSrc(first));
    audio.current = a;
    a.onended = () => {
      if (audio.current === a) play(rest);
    };
    a.play().catch(() => {});
  }, []);

  const answer = useCallback(
    (ok: boolean) => {
      const { i: k, misses: m } = live.current;
      const e = engine.current;
      if (ok) {
        chime(true);
        setResults((r) => ({ ...r, [k]: m === 0 ? "first" : "later" }));
        e?.onTap(null);
        return;
      }
      chime(false);
      setMisses(m + 1);
      setMiss((n) => n + 1);
      const q = CARDS[k].q;
      if (m + 1 >= 2 && q?.kind === "tap") e?.cue(q.cue);
    },
    [engine],
  );

  const show = useCallback(
    (k: number, instant = false) => {
      const e = engine.current;
      if (!e) return;
      setI(k);
      setMisses(0);
      if (k >= CARDS.length) {
        e.onTap(null);
        audio.current?.pause();
        return;
      }
      const c = CARDS[k];
      e.setNight(c.scene.night);
      e.setRain(c.scene.rain);
      e.foxTo(c.scene.fox, instant);
      const pending = !!c.q && !live.current.results[k];
      if (c.q?.kind === "choice") setOrder(shuffle([0, 1, 2]));
      e.onTap(
        pending && c.q?.kind === "tap"
          ? (key) => {
              const q = CARDS[live.current.i].q;
              if (q?.kind === "tap") answer(q.answer.includes(key));
            }
          : null,
      );
      play(pending ? [cardAudio(k), questionAudio(k)] : [cardAudio(k)]);
    },
    [engine, play, answer],
  );

  const begin = useCallback(() => {
    const e = engine.current;
    const r = root.current;
    if (!e || !r) return;
    priorNight.current = e.isNight();
    r.classList.add("is-story");
    e.setStory(true);
    live.current.results = {};
    setResults({});
    setSave({ state: "idle", n: 0 });
    setWordsOpen(false);
    setOpen(true);
    show(0, true);
  }, [engine, root, show]);

  const close = useCallback(() => {
    const e = engine.current;
    audio.current?.pause();
    e?.setStory(false);
    e?.setNight(priorNight.current);
    root.current?.classList.remove("is-story");
    setOpen(false);
  }, [engine, root]);

  useEffect(() => {
    openRef.current = begin;
  }, [openRef, begin]);

  // The stage sits above the strip, so the strip's height must be known.
  useEffect(() => {
    const el = stripRef.current;
    const r = root.current;
    if (!open || !el || !r) return;
    const set = () => r.style.setProperty("--strip-h", `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, root]);

  const next = useCallback(() => {
    if (live.current.i < CARDS.length) show(live.current.i + 1);
  }, [show]);
  const prev = useCallback(() => {
    if (live.current.i > 0) show(live.current.i - 1);
  }, [show]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "Escape") close();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, next, prev, close]);

  useEffect(() => () => audio.current?.pause(), []);

  const toggleEn = () => {
    setShowEn((v) => {
      try {
        localStorage.setItem(EN_KEY, v ? "0" : "1");
      } catch {
        /* storage blocked */
      }
      return !v;
    });
  };

  const saveWords = async () => {
    const tok = tokens.idToken;
    if (!tok || save.state === "saving" || newWords.length === 0) return;
    setSave({ state: "saving", n: newWords.length });
    try {
      const r = await mineStoryWords(tok, newWords, kw);
      if (r.saved.length) setSavedHere((had) => new Set([...had, ...r.saved]));
      setSave(r.failed.length ? { state: "error", n: r.saved.length } : { state: "ok", n: r.saved.length });
    } catch {
      setSave({ state: "error", n: 0 });
    }
  };

  const end = i >= CARDS.length;

  // One encounter batch for the story's words when the end card comes up
  // (signed in only; once per session).
  const encounterSent = useRef(false);
  useEffect(() => {
    if (!open || !end || !tokens.idToken || encounterSent.current) return;
    const key = "hanabira-encounters:kirie:story";
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      /* storage blocked - send anyway */
    }
    encounterSent.current = true;
    void sendLexemeEncounters({
      source: "reading",
      contentId: CONTENT_ID.kirie(),
      contentTitle: plain(STORY_TITLE),
      words: STORY_WORDS.map((w) => [w.ja, 1]),
      lang: "jp",
    }).then((ok) => {
      if (!ok) encounterSent.current = false;
      else
        try {
          sessionStorage.setItem(key, "1");
        } catch {
          /* storage blocked */
        }
    });
  }, [open, end, tokens.idToken]);

  if (!open) return null;

  const card = end ? null : CARDS[i];
  const q = card?.q;
  const result = results[i];
  const pending = !!q && !result;
  const firstTry = Object.values(results).filter((r) => r === "first").length;

  return (
    <div ref={stripRef} className="kr-story" role="region" aria-label="Story: 狐の嫁入り, the fox's wedding">
      <div className="kr-story-inner">
        <div className="kr-story-top">
          <ol className="kr-story-dots" aria-label={end ? "The end" : `Card ${i + 1} of ${CARDS.length}`}>
            {CARDS.map((c, k) => (
              <li key={k} className={k === i ? "is-now" : results[k] ? "is-won" : k < i ? "is-read" : ""} />
            ))}
          </ol>
          <span className="kr-story-title" lang="ja">
            <Ja s={STORY_TITLE} />
          </span>
          <button type="button" className={`kr-story-en${showEn ? " is-on" : ""}`} onClick={toggleEn} aria-pressed={showEn} aria-label="Show English">
            EN
          </button>
          <button type="button" className="kr-story-icon" onClick={close} aria-label="Close the story">
            <XMarkIcon className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {card && (
          <div className="kr-story-body">
            <div className="kr-story-text">
              <p className="kr-story-ja" lang="ja" aria-live="polite">
                <Ja s={card.ja} />
                <button type="button" className="kr-story-say" onClick={() => play([cardAudio(i)])} aria-label="Hear this line">
                  <SpeakerWaveIcon className="w-4 h-4" aria-hidden="true" />
                </button>
              </p>
              {showEn && <p className="kr-story-trans">{card.en}</p>}
              {showEn && <p className="kr-story-note">{card.note}</p>}
            </div>

            {q && (
              <div className={`kr-story-q${result ? " is-done" : ""}`}>
                <p className="kr-story-qja" lang="ja">
                  <Ja s={q.ja} />
                  <button type="button" className="kr-story-say" onClick={() => play([questionAudio(i)])} aria-label="Hear the question">
                    <SpeakerWaveIcon className="w-4 h-4" aria-hidden="true" />
                  </button>
                </p>
                {q.kind === "choice" && (
                  <div key={miss} className={`kr-story-opts${pending && misses ? " is-miss" : ""}`}>
                    {order.map((k) => {
                      const o = q.options[k];
                      const hint = pending && misses >= 2 && k === 0;
                      return (
                        <button
                          key={k}
                          type="button"
                          lang="ja"
                          className={`kr-story-opt${result && k === 0 ? " is-right" : ""}${hint ? " is-hint" : ""}`}
                          disabled={!pending}
                          onClick={() => {
                            play([optionAudio(i, k)]);
                            answer(k === 0);
                          }}
                          aria-label={`${o.say} (${o.en})`}
                        >
                          <Ja s={o.ja} />
                        </button>
                      );
                    })}
                  </div>
                )}
                {result ? (
                  <p className="kr-story-ok">
                    <Hanamaru className="kr-hanamaru" />
                    <span lang="ja">はなまる！</span>
                  </p>
                ) : (
                  <p key={miss} className={`kr-story-qhint${misses ? " is-miss" : ""}`}>
                    {misses ? (
                      <>
                        <span lang="ja">ちがいます。</span> {misses >= 2 ? (q.kind === "tap" ? "Look inside the ring." : "Try the glowing one.") : "Try again."}
                      </>
                    ) : showEn ? (
                      q.en
                    ) : q.kind === "tap" ? (
                      "Tap the scene."
                    ) : (
                      "Pick one."
                    )}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {end && (
          <div className="kr-story-end">
            <div className="kr-story-endhead">
              <p className="kr-story-fin" lang="ja">
                おしまい
              </p>
              <p className="kr-story-score">
                <span className="kr-story-stamps" aria-hidden="true">
                  {Array.from({ length: QUESTION_COUNT }, (_, k) => (
                    <Hanamaru key={k} className={k < firstTry ? "is-won" : ""} />
                  ))}
                </span>
                {firstTry} of {QUESTION_COUNT} on the first try
              </p>
            </div>
            <div className="kr-story-actions">
                <button type="button" className="kr-story-primary" onClick={saveWords} disabled={!tokens.idToken || save.state === "saving" || save.state === "ok" || newWords.length === 0}>
                  {save.state === "saving"
                    ? `Saving ${save.n} words…`
                    : save.state === "ok"
                      ? `${save.n} words saved to your flashcards`
                      : save.state === "error"
                        ? save.n
                          ? `${save.n} saved - try again for the rest`
                          : "Saving stopped - try again"
                        : newWords.length === 0
                          ? `You already study all ${STORY_WORDS.length} words`
                          : newWords.length < STORY_WORDS.length
                            ? `Save the ${newWords.length} new words`
                            : `Save the ${STORY_WORDS.length} words to flashcards`}
                </button>
              <button type="button" className="kr-story-secondary" onClick={begin}>
                Read again
              </button>
              <button type="button" className="kr-story-secondary" onClick={close}>
                Explore the scene
              </button>
            </div>
            <button type="button" className="kr-story-more" onClick={() => setWordsOpen((v) => !v)} aria-expanded={wordsOpen}>
              {wordsOpen ? "Hide" : "Show"} the {STORY_WORDS.length} words
            </button>
            {wordsOpen && <WordRows onHear={(id) => play([wordAudio(id)])} />}
          </div>
        )}

        {!end && (
          <div className="kr-story-nav">
            <button type="button" className="kr-story-icon" onClick={prev} disabled={i === 0} aria-label="Previous card">
              <ChevronLeftIcon className="w-5 h-5" aria-hidden="true" />
            </button>
            <button key={pending ? "skip" : "next"} type="button" className={pending ? "kr-story-skip" : "kr-story-next"} onClick={next}>
              {pending ? "Skip" : i === CARDS.length - 1 ? <span lang="ja">おしまい</span> : <span lang="ja">次へ</span>}
              <ChevronRightIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
