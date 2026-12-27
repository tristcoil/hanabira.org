"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import ChannelGallery, { ChannelEntry } from "@/components/ChannelGallery";
import { CheckIcon } from "@heroicons/react/24/outline";
import { FIT_IDEAL_PCT } from "@/features/knowledge/videoFit";
import { useLibraryFit, type LibraryFit } from "@/features/knowledge/useLibraryFit";
import { useWatchedVideos, type WatchedVideoState } from "@/features/today/useWatchedVideos";
import type { StudyLang } from "@/lib/studyLang";
import {
  podcasts,
  commonSituations,
  techReviews,
  study,
  society,
  comprehensibleInput,
  news,
  streetInterviews,
  entertainment,
  dailyLife,
  foodCooking,
  dramaClips,
  japaneseMukbang,
  japaneseBeauty,
  japaneseTravel,
  japaneseDocumentary,
  japaneseAnime,
  japaneseGaming,
  japaneseMusicLyrics,
  japaneseHorror,
  japaneseComedy,
  martialArts,
} from "@/data/videoLibrary";

// Dummy data for other video categories (replace with your actual data)
// const podcasts = []; // Replace with your actual data
// const commonSituations = [];
// const techReviews = [];


type Language = 'japanese';

const STUDY_LANG: Record<Language, StudyLang> = { japanese: 'ja' };

// Every library video of a tab, for one batched fit request per tab.
const LIBRARY: Record<Language, { url: string }[][]> = {
  japanese: [
    podcasts, commonSituations, techReviews, study, society, comprehensibleInput, news,
    streetInterviews, entertainment, dailyLife, foodCooking, dramaClips, japaneseMukbang,
    japaneseBeauty, japaneseTravel, japaneseDocumentary, japaneseAnime, japaneseGaming,
    japaneseMusicLyrics, japaneseHorror, japaneseComedy, martialArts,
  ],
};

const YT_ID = /^[0-9A-Za-z_-]{11}$/;

/**
 * Personal fit for every card on the page (signed-in only): "% you know" from
 * one batched request per 150 videos, and the watched state from the
 * account's history. Guests get enabled=false and nothing is requested.
 */
interface LibraryKnowledge {
  enabled: boolean;
  ready: boolean;
  fit: Record<string, LibraryFit>;
  watched: Map<string, WatchedVideoState>;
  scoreInView: (id: string) => void;
}
const LibraryKnowledgeContext = createContext<LibraryKnowledge>({
  enabled: false,
  ready: false,
  fit: {},
  watched: new Map(),
  scoreInView: () => {},
});

/** "92% known · +3% warming", with a quiet check when watched. Height reserved. */
const FitCaption = ({ id, darkMode }: { id: string; darkMode: boolean }) => {
  const { enabled, ready, fit, watched, scoreInView } = useContext(LibraryKnowledgeContext);
  const ref = useRef<HTMLParagraphElement>(null);
  const f = fit[id];
  const scorable = enabled && ready && !f && YT_ID.test(id);
  // Videos the server has no word list for are scored once they scroll into view.
  useEffect(() => {
    const el = ref.current;
    if (!scorable || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        scoreInView(id);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [scorable, id, scoreInView]);
  if (!enabled) return null;
  const seen = watched.has(id);
  return (
    <p
      ref={ref}
      className={`-mt-0.5 mb-1 min-h-[1rem] flex items-center gap-1 text-xs tabular-nums ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}
    >
      {seen && <CheckIcon className="w-3 h-3 shrink-0" aria-label="Watched" />}
      {f && (
        <span title={`${f.pct}% of this video's words are known to you`}>
          {f.pct}% known{f.seenPct >= 1 ? ` · +${f.seenPct}% warming` : ''}
        </span>
      )}
    </p>
  );
};

const Home = () => {
  const { user } = useUser();
  const [darkMode, setDarkMode] = useState(false);
  const selectedLanguage: Language = 'japanese';
  const [podcastVideos, setPodcastVideos] = useState([]);
  const [situationVideos, setSituationVideos] = useState([]);
  const [techReviewVideos, setTechReviewVideos] = useState([]);
  const [studyVideos, setStudyVideos] = useState([]);
  const [societyVideos, setSocietyVideos] = useState([]);
  const [comprehensibleInputVideos, setComprehensibleInputVideos] = useState([]);
  const [newsVideos, setNewsVideos] = useState([]);
  const [streetInterviewVideos, setStreetInterviewVideos] = useState([]);
  const [entertainmentVideos, setEntertainmentVideos] = useState([]);
  const [dailyLifeVideos, setDailyLifeVideos] = useState([]);
  const [foodCookingVideos, setFoodCookingVideos] = useState([]);
  const [dramaVideos, setDramaVideos] = useState([]);
  const [mukbangVideos, setMukbangVideos] = useState([]);
  const [beautyVideos, setBeautyVideos] = useState([]);
  const [japaneseTravelVideos, setJapaneseTravelVideos] = useState([]);
  const [documentaryVideos, setDocumentaryVideos] = useState([]);
  const [animeVideos, setAnimeVideos] = useState([]);
  const [gamingVideos, setGamingVideos] = useState([]);
  const [musicLyricsVideos, setMusicLyricsVideos] = useState([]);
  const [horrorVideos, setHorrorVideos] = useState([]);
  const [comedyVideos, setComedyVideos] = useState([]);
  const [martialArtsVideos, setMartialArtsVideos] = useState([]);


  // Personal fit is logged-in only; the anonymous page is unchanged.
  const libraryIds = useMemo(
    () =>
      LIBRARY[selectedLanguage]
        .flat()
        .map((v) => getVideoId(v.url))
        .filter((id): id is string => !!id && YT_ID.test(id)),
    [selectedLanguage]
  );
  const { fit, ready, scoreInView } = useLibraryFit(libraryIds, STUDY_LANG[selectedLanguage]);
  const watched = useWatchedVideos();
  const libraryKnowledge = useMemo<LibraryKnowledge>(
    () => ({ enabled: true, ready, fit, watched, scoreInView }),
    [user, ready, fit, watched, scoreInView]
  );

  useEffect(() => {
    const syncDarkMode = () => {
      const savedMode = localStorage.getItem('darkMode');
      setDarkMode(savedMode === 'true');
    };
    syncDarkMode();
    window.addEventListener('storage', syncDarkMode);
    const interval = setInterval(syncDarkMode, 500);
    return () => {
      window.removeEventListener('storage', syncDarkMode);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    // Japanese videos
    setPodcastVideos(podcasts.map(v => getVideoData(v, 'ja')));
    setSituationVideos(commonSituations.map(v => getVideoData(v, 'ja')));
    setTechReviewVideos(techReviews.map(v => getVideoData(v, 'ja')));
    setStudyVideos(study.map(v => getVideoData(v, 'ja')));
    setSocietyVideos(society.map(v => getVideoData(v, 'ja')));
    setComprehensibleInputVideos(comprehensibleInput.map(v => getVideoData(v, 'ja')));
    setNewsVideos(news.map(v => getVideoData(v, 'ja')));
    setStreetInterviewVideos(streetInterviews.map(v => getVideoData(v, 'ja')));
    setEntertainmentVideos(entertainment.map(v => getVideoData(v, 'ja')));
    setDailyLifeVideos(dailyLife.map(v => getVideoData(v, 'ja')));
    setFoodCookingVideos(foodCooking.map(v => getVideoData(v, 'ja')));
    setDramaVideos(dramaClips.map(v => getVideoData(v, 'ja')));
    setMukbangVideos(japaneseMukbang.map(v => getVideoData(v, 'ja')));
    setBeautyVideos(japaneseBeauty.map(v => getVideoData(v, 'ja')));
    setJapaneseTravelVideos(japaneseTravel.map(v => getVideoData(v, 'ja')));
    setDocumentaryVideos(japaneseDocumentary.map(v => getVideoData(v, 'ja')));
    setAnimeVideos(japaneseAnime.map(v => getVideoData(v, 'ja')));
    setGamingVideos(japaneseGaming.map(v => getVideoData(v, 'ja')));
    setMusicLyricsVideos(japaneseMusicLyrics.map(v => getVideoData(v, 'ja')));
    setHorrorVideos(japaneseHorror.map(v => getVideoData(v, 'ja')));
    setComedyVideos(japaneseComedy.map(v => getVideoData(v, 'ja')));
    setMartialArtsVideos(martialArts.map(v => getVideoData(v, 'ja')));

  }, []);

  return (
    <LibraryKnowledgeContext.Provider value={libraryKnowledge}>
    <div className={`min-h-screen ${darkMode ? 'bg-gradient-to-br from-[#2e3440] via-[#3b4252] to-[#434c5e]' : 'bg-gradient-to-br from-gray-50 to-gray-100'}`}>
      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
        {/* Header Section */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <svg className={`w-8 h-8 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            <h1 className={`text-3xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
              Japanese Learning Videos
            </h1>
          </div>
          <p className={`text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>
            Curated YouTube channels and videos for learning Japanese with dual subtitles.
          </p>
        </div>

        {/* Japanese Content */}
        {selectedLanguage === 'japanese' && (
          <>
            {/* YouTube Channels */}
            <CollapsibleSection title="YouTube Channels" darkMode={darkMode}>
              <div className="mb-6">
                <ChannelGallery darkMode={darkMode} channels={channelEntries} />
              </div>
            </CollapsibleSection>

            {/* Video Sections */}
            <div className="mb-8">
              <div className="flex items-center gap-3 mb-4">
                <svg className={`w-7 h-7 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                </svg>
                <div className="flex items-center gap-2">
                  <h2 className={`text-2xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>YouTube Videos</h2>
                  <span className={`text-xs px-2 py-0.5 rounded-full border ${darkMode ? 'bg-[#5e81ac]/20 text-[#d8dee9] border-[#5e81ac]/40' : 'bg-indigo-50 text-indigo-700 border-indigo-200'}`}>
                    Dual Subtitles
                  </span>
                </div>
              </div>
            
              <VideoSection title="Podcasts" videos={podcastVideos} darkMode={darkMode} />
              <VideoSection title="Comprehensible Input" videos={comprehensibleInputVideos} darkMode={darkMode} />
              <VideoSection title="Tech Reviews" videos={techReviewVideos} darkMode={darkMode} />
              <VideoSection title="Study" videos={studyVideos} darkMode={darkMode} />
              <VideoSection title="Society" videos={societyVideos} darkMode={darkMode} />
              <VideoSection title="Common Situations" videos={situationVideos} darkMode={darkMode} />
              <VideoSection title="News" videos={newsVideos} darkMode={darkMode} />
              <VideoSection title="Street Interviews" videos={streetInterviewVideos} darkMode={darkMode} />
              <VideoSection title="Entertainment" videos={entertainmentVideos} darkMode={darkMode} />
              <VideoSection title="Daily Life & Vlogs" videos={dailyLifeVideos} darkMode={darkMode} />
              <VideoSection title="Food & Cooking" videos={foodCookingVideos} darkMode={darkMode} />
              <VideoSection title="J-Drama Clips" videos={dramaVideos} darkMode={darkMode} />
              <VideoSection title="Mukbang & Eating Shows" videos={mukbangVideos} darkMode={darkMode} />
              <VideoSection title="J-Beauty & Fashion" videos={beautyVideos} darkMode={darkMode} />
              <VideoSection title="Travel & Tourism" videos={japaneseTravelVideos} darkMode={darkMode} />
              <VideoSection title="Documentary & History" videos={documentaryVideos} darkMode={darkMode} />
              <VideoSection title="Anime Clips" videos={animeVideos} darkMode={darkMode} />
              <VideoSection title="Gaming & Let's Plays" videos={gamingVideos} darkMode={darkMode} />
              <VideoSection title="Music & Lyrics" videos={musicLyricsVideos} darkMode={darkMode} />
              <VideoSection title="Horror & Mystery Stories" videos={horrorVideos} darkMode={darkMode} />
              <VideoSection title="Comedy & Manzai" videos={comedyVideos} darkMode={darkMode} />
              <VideoSection title="Martial Arts" videos={martialArtsVideos} darkMode={darkMode} />
            </div>
          </>
        )}

      </div>
    </div>
    </LibraryKnowledgeContext.Provider>
  );
};


export default Home;

// Helper functions
const getVideoId = (url) => {
  const urlObj = new URL(url);
  return urlObj.searchParams.get("v");
};

const getVideoData = (video, lang: 'ja' = 'ja') => {
  const videoId = getVideoId(video.url);
  return {
    id: video._id || videoId, // Ensure the ID is coming from MongoDB (_id)
    title: video.customTitle || "Untitled Video",
    description: video.customDescription || "",
    thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
    internalLink: `/text-parser?type=youtube&url=https://www.youtube.com/watch?v=${videoId}&lang=${lang}`,
  };
};

// Channel visual metadata entries (handles allow grouping & fetching)
const channelEntries: ChannelEntry[] = [
  { name: 'Bite Size Japanese', handle: 'the_bitesize_japanese_podcast', url: 'https://www.youtube.com/@the_bitesize_japanese_podcast', category: 'Podcasts' },
  { name: 'Yoshie Wasabi Listening', handle: 'Wasabito.Listening.Japanese', url: 'https://www.youtube.com/@Wasabito.Listening.Japanese', category: 'Podcasts' },
  { name: 'YUYUの日本語Podcast', handle: 'yuyunihongopodcast', url: 'https://www.youtube.com/@yuyunihongopodcast', category: 'Podcasts' },
  { name: 'Daily Japanese with Naoko', handle: 'DailyJapanese', url: 'https://www.youtube.com/@DailyJapanese', category: 'Podcasts' },
  { name: 'Akane Nihongo', handle: 'Akane-JapaneseClass', url: 'https://www.youtube.com/@Akane-JapaneseClass', category: 'Daily situations' },
  { name: 'Japanese Listening Shower', handle: 'Japanese-Listening-Shower', url: 'https://www.youtube.com/@Japanese-Listening-Shower', category: 'Long form reading' },
  { name: 'Nihongo No Mori', handle: 'nihongonomori2013', url: 'https://www.youtube.com/@nihongonomori2013', category: 'Grammar' },
  { name: 'Game Gengo (Grammar)', handle: 'GameGengo', url: 'https://www.youtube.com/@GameGengo', category: 'Grammar' },
  { name: 'Game Gengo (Vocab Playlist)', handle: 'GameGengoPlaylist', url: 'https://www.youtube.com/watch?v=zbjakTmdBhM&list=PLT12i1gB38HH4mCaEmcuc2c5kxdkvxF96', category: 'Vocabulary' },
  { name: 'Yuta Hiraoka', handle: 'Yuta_Hiraoka', url: 'https://www.youtube.com/@Yuta_Hiraoka', category: 'Tech channels' },
  { name: 'Watanabe Kazumasa', handle: 'WatanabeKazumasa', url: 'https://www.youtube.com/@WatanabeKazumasa', category: 'Tech channels' },
  { name: 'トーマスガジェマガ (Thomas Gadgemaga)', handle: 'ThomasGadgemaga', url: 'https://www.youtube.com/@ThomasGadgemaga', category: 'Tech channels' },
  // Added per request
  { name: "Let's speak Japanese with Yuki", handle: 'withyuki1030', url: 'https://www.youtube.com/@withyuki1030', category: 'Japanese lessons', description: 'Japanese lessons' },
  { name: "Ayano\'s Japanese Learning Hub𓂃𖧷", handle: 'am_japanese', url: 'https://www.youtube.com/@am_japanese', category: 'Long form reading', description: 'Long form reading content' },
  { name: '乃木坂配信中', handle: 'nogizakahaishinchu', url: 'https://www.youtube.com/@nogizakahaishinchu', category: 'Podcasts', description: 'Podcasts' },
  { name: 'Dreaming Japanese', handle: 'DreamingJapanesePlaylist', url: 'https://www.youtube.com/playlist?list=PLiPR3922q7iAsSm2EsQVMou0kCVavNR2c', category: 'Playlists', description: 'Huge playlist with various videos' },
  // Podcast channels added
  { name: 'Nihongo con Teppei', handle: 'nihongoconteppei', url: 'https://www.youtube.com/@nihongoconteppei', category: 'Podcasts', description: '1500+ beginner podcast episodes' },
  { name: 'Comprehensible Japanese', handle: 'ComprehensibleJapanese', url: 'https://www.youtube.com/@ComprehensibleJapanese', category: 'Comprehensible Input', description: 'CI-based learning across all levels' },
  { name: 'Learn Japanese with Noriko', handle: 'LearnJapanesewithNoriko', url: 'https://www.youtube.com/@LearnJapanesewithNoriko', category: 'Podcasts', description: 'Natural Japanese podcast for learners' },
  { name: 'Sakura Tips', handle: 'SAKURATIPS', url: 'https://www.youtube.com/@SAKURATIPS', category: 'Podcasts', description: 'Short Japanese listening episodes' },
  { name: 'Nihongo SWiTCH', handle: 'NihongoSwitch', url: 'https://www.youtube.com/@NihongoSwitch', category: 'Podcasts', description: 'Japanese podcast for intermediate learners' },
  { name: 'Japanese with Shun', handle: 'JapanesewithShun', url: 'https://www.youtube.com/@JapanesewithShun', category: 'Podcasts', description: 'Slow Japanese conversations' },
  { name: 'Miku Real Japanese', handle: 'mikurealjapanese', url: 'https://www.youtube.com/@mikurealjapanese', category: 'Podcasts', description: 'Real Japanese conversations for learners' },
  { name: 'ゆる言語学ラジオ', handle: 'yurugengo', url: 'https://www.youtube.com/@yurugengo', category: 'Advanced', description: 'Casual linguistics radio (native level)' },
  { name: 'COTEN RADIO', handle: 'cotenradio', url: 'https://www.youtube.com/@cotenradio', category: 'Advanced', description: 'History podcast in Japanese (native level)' },
  // News channels
  { name: 'ANNnewsCH', handle: 'ANNnewsCH', url: 'https://www.youtube.com/@ANNnewsCH', category: 'News', description: 'TV Asahi official news (4.97M subs)' },
  { name: 'NHK WORLD-JAPAN', handle: 'NHKWORLDJAPAN', url: 'https://www.youtube.com/@NHKWORLDJAPAN', category: 'News', description: 'NHK international broadcast service (3.5M subs)' },
  { name: 'Nippon TV News 24 Japan', handle: 'NipponTVNews24Japan', url: 'https://www.youtube.com/@NipponTVNews24Japan', category: 'News', description: 'Nippon Television news channel (216K subs)' },
  // Street interview channels
  { name: 'TAKASHii', handle: 'TAKASHii_YT', url: 'https://www.youtube.com/@TAKASHii_YT', category: 'Street Interviews', description: 'Japanese street interviews on culture & society' },
  { name: 'Interviewing Japan', handle: 'InterviewingJapan', url: 'https://www.youtube.com/@InterviewingJapan', category: 'Street Interviews', description: 'Asking Japanese people questions (90K subs)' },
  // Entertainment channels
  { name: 'HikakinTV', handle: 'HikakinTV', url: 'https://www.youtube.com/@HikakinTV', category: 'Entertainment', description: 'Japan\'s #1 YouTuber (19.6M subs)' },
  { name: 'はじめしゃちょー (Hajime)', handle: 'hajimesyacho', url: 'https://www.youtube.com/@hajimesyacho', category: 'Entertainment', description: 'Top Japanese entertainment YouTuber (16.3M subs)' },
  // Daily life vlog channels
  { name: 'Gumi - daily life in Japan', handle: 'gumi-japan', url: 'https://www.youtube.com/@gumi-japan', category: 'Daily Life', description: 'Peaceful daily life vlogs from Osaka (222K subs)' },
  // Food & Cooking channels
  { name: 'JAPANESE COOKING CHANNEL', handle: 'JapaneseCookingChannel', url: 'https://www.youtube.com/@JapaneseCookingChannel', category: 'Food & Cooking', description: 'Easy Japanese home cooking by Sayaka (449K subs)' },
  // J-Drama channels
  { name: '名言から学ぶ', handle: 'meigen-kara-manabu', url: 'https://www.youtube.com/@meigen-kara-manabu', category: 'J-Drama Clips', description: 'Drama quotes and famous scenes compilations' },
  { name: 'Netflix Japan', handle: 'NetflixJP', url: 'https://www.youtube.com/@NetflixJP', category: 'J-Drama Clips', description: 'Netflix Japan official channel with drama clips' },
  // Mukbang & Eating Show channels
  { name: 'しのけん大食い', handle: 'shinoken', url: 'https://www.youtube.com/@shinoken', category: 'Mukbang & Eating Shows', description: 'Popular Japanese big eater channel' },
  { name: '高橋ちなり', handle: 'takahashichinari', url: 'https://www.youtube.com/@takahashichinari', category: 'Mukbang & Eating Shows', description: 'Japanese mukbang with home cooking' },
  { name: 'はらぺこツインズ', handle: 'harapeko-twins', url: 'https://www.youtube.com/@harapeko-twins', category: 'Mukbang & Eating Shows', description: 'Twin big eaters with all-you-can-eat challenges' },
  // J-Beauty & Fashion channels
  { name: 'VOGUE JAPAN', handle: 'VOGUEJAPAN', url: 'https://www.youtube.com/@VOGUEJAPAN', category: 'J-Beauty & Fashion', description: 'VOGUE Japan beauty secrets and makeup tutorials' },
  { name: 'ELLE Japan', handle: 'ellejapan', url: 'https://www.youtube.com/@ellejapan', category: 'J-Beauty & Fashion', description: 'ELLE Japan beauty routines and fashion' },
  { name: 'アオイの。', handle: 'aoinoroom', url: 'https://www.youtube.com/@aoinoroom', category: 'J-Beauty & Fashion', description: 'GRWM skincare and makeup routines' },
  // Travel & Tourism channels
  { name: 'Unique Japan Travel', handle: 'UniqueJapanTravel', url: 'https://www.youtube.com/@UniqueJapanTravel', category: 'Travel & Tourism', description: 'Beautiful Japanese countryside and hidden spots' },
  { name: 'rootrip イケノウエノ旅ch', handle: 'rootrip', url: 'https://www.youtube.com/@rootrip', category: 'Travel & Tourism', description: 'Hidden travel spots in Kansai and Japan' },
  { name: 'ゆめたび全国版', handle: 'yumetabi', url: 'https://www.youtube.com/@yumetabi', category: 'Travel & Tourism', description: 'Travel guide videos for Japan destinations' },
  // Documentary & History channels
  { name: 'NPO法人科学映像館', handle: 'kagakueizo', url: 'https://www.youtube.com/@kagakueizo', category: 'Documentary & History', description: 'Scientific and cultural documentaries about Japan' },
  { name: 'ABEMAニュース', handle: 'ABEMAnews', url: 'https://www.youtube.com/@ABEMAnews', category: 'Documentary & History', description: 'ABEMA documentaries and news features' },
  { name: '日テレNEWS', handle: 'ntv-news', url: 'https://www.youtube.com/@ntv-news', category: 'Documentary & History', description: 'Nippon TV news documentaries' },
  // Anime Clips channels
  { name: 'アニメ名言集', handle: 'anime-meigen', url: 'https://www.youtube.com/@anime-meigen', category: 'Anime Clips', description: 'Curated anime quotes and iconic scenes' },
  // Gaming & Let\'s Plays channels
  { name: 'キヨ。', handle: 'kiyo', url: 'https://www.youtube.com/@kiyo', category: 'Gaming & Let\'s Plays', description: 'Popular Japanese gaming let\'s plays with humor' },
  { name: 'SAWAYAN GAMES', handle: 'SAWAYANGAMES', url: 'https://www.youtube.com/@SAWAYANGAMES', category: 'Gaming & Let\'s Plays', description: 'Energetic game commentary and challenges' },
  { name: 'いぬけんch', handle: 'inuken', url: 'https://www.youtube.com/@inuken', category: 'Gaming & Let\'s Plays', description: 'Funny indie game let\'s plays' },
  // Music & Lyrics channels
  { name: 'はなおでんがん', handle: 'hanao', url: 'https://www.youtube.com/@hanao', category: 'Music & Lyrics', description: 'J-Pop lyrics analysis and music commentary' },
  // Horror & Mystery channels
  { name: 'ヤミツキテレビ', handle: 'yamitsukitv', url: 'https://www.youtube.com/@yamitsukitv', category: 'Horror & Mystery Stories', description: 'Japanese horror narration and urban legend exploration' },
  // Comedy & Manzai channels
  { name: 'NON STYLE', handle: 'NONSTYLE', url: 'https://www.youtube.com/@NONSTYLE', category: 'Comedy & Manzai', description: 'Award-winning manzai comedy duo' },
  { name: 'チョコレートプラネット', handle: 'chocopla', url: 'https://www.youtube.com/@chocopla', category: 'Comedy & Manzai', description: 'Popular comedy duo sketches and manzai' },

  { name: 'Japan Karate Association [JKA]', handle: 'JKA', url: 'https://www.youtube.com/channel/UCmA1UdAKQHseE76uYikYVuA', category: 'Martial Arts', description: 'Official Shotokan karate association - kata & kumite' },
  { name: '全日本空手道連盟 [JKF]', handle: 'JKF', url: 'https://www.youtube.com/channel/UCuRYr09nQrX1cAzqobI2ohw', category: 'Martial Arts', description: 'Japan Karatedo Federation - kata tutorials & tournaments' },
  { name: '柔道チャンネル', handle: 'JudochannelTV', url: 'https://www.youtube.com/@JudochannelTV', category: 'Martial Arts', description: 'Judo matches and technique breakdowns' },
  { name: '全柔連TV', handle: 'JAPAN-JUDO', url: 'https://www.youtube.com/@JAPAN-JUDO', category: 'Martial Arts', description: 'All Japan Judo Federation official channel' },
  { name: '全日本剣道連盟', handle: 'AJKF', url: 'https://www.youtube.com/channel/UCvUsUINDduxwvnHZb6ds3_Q', category: 'Martial Arts', description: 'All Japan Kendo Federation - kendo & iaido' },
  { name: '親方ちゃんねる【日本相撲協会公式】', handle: 'oyakata', url: 'https://www.youtube.com/channel/UCrWfOS5omb6eSDJbpY8aMYQ', category: 'Martial Arts', description: 'Official sumo channel - sumo stables, training & cooking' },
  { name: '日本相撲協会公式チャンネル', handle: 'sumokyokai', url: 'https://www.youtube.com/channel/UC6ZZhovRZpUA4VafgBdECZQ', category: 'Martial Arts', description: 'Japan Sumo Association official channel' },
];

// VideoSection Component
const VideoSection = ({
  title,
  videos,
  onDelete = null,
  initialOpen = true,
  darkMode = false,
}) => {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [sortByFit, setSortByFit] = useState(false);
  const { enabled: fitEnabled, fit } = useContext(LibraryKnowledgeContext);

  if (!videos.length) {
    return null;
  }

  const scoredCount = fitEnabled ? videos.filter((v) => fit[v?.id]).length : 0;

  // Scored videos ranked by closeness to the ~93% sweet spot; unscored
  // keep their original order at the end (Array.sort is stable).
  const displayVideos = sortByFit
    ? [...videos].sort((a, b) => {
        const fa = fit[a?.id]?.pct;
        const fb = fit[b?.id]?.pct;
        const aScored = typeof fa === "number";
        const bScored = typeof fb === "number";
        if (aScored && bScored)
          return (
            Math.abs((fa as number) - FIT_IDEAL_PCT) -
            Math.abs((fb as number) - FIT_IDEAL_PCT)
          );
        if (aScored) return -1;
        if (bScored) return 1;
        return 0;
      })
    : videos;

  return (
    <div className="mb-4">



{/* Collapsible Header */}
<button
  onClick={() => setIsOpen(!isOpen)}
  className={`flex justify-between items-center w-full text-left mb-3 px-4 py-1.5 rounded-lg transition-all ${
    darkMode 
      ? 'bg-[#3b4252] hover:bg-[#434c5e] border border-[#4c566a]' 
      : 'bg-gray-100 hover:bg-gray-200'
  }`}
>
  <span className={`text-base font-semibold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{title}</span>
  <span className="flex items-center gap-2">
    {fitEnabled && scoredCount >= 2 && (
      <span
        onClick={(e) => { e.stopPropagation(); setSortByFit(!sortByFit); }}
        role="button"
        aria-label="Sort videos by comprehensibility fit"
        className={`px-2 py-0.5 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
          sortByFit
            ? darkMode
              ? 'bg-[#5e81ac]/30 border-[#5e81ac] text-[#88c0d0]'
              : 'bg-blue-50 border-blue-400 text-blue-700'
            : darkMode
              ? 'bg-[#434c5e] border-[#4c566a] text-[#d8dee9] hover:bg-[#4c566a]'
              : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
        }`}
      >
        Sort by fit
      </span>
    )}
    <svg
      className={`w-4 h-4 transform transition-transform ${isOpen ? "rotate-180" : ""} ${darkMode ? 'text-[#88c0d0]' : 'text-gray-600'}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  </span>
</button>







      {/* Collapsible Content */}
      {isOpen && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {displayVideos.map((video) => (
            <div
              key={video.id}
              className={`rounded-lg shadow-md overflow-hidden transition-all hover:shadow-lg hover:-translate-y-1 ${
                darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white'
              }`}
            >
              <Link href={video.internalLink}>
                <div className="cursor-pointer">
                  {/* Thumbnail */}
                  <div className="aspect-video w-full overflow-hidden relative group">
                    <img
                      src={video.thumbnail}
                      alt={video.title}
                      className="w-full h-full object-cover opacity-80 saturate-[.85] transition-all group-hover:opacity-100 group-hover:saturate-100 group-hover:scale-105"
                    />
                  </div>

                  <div className="p-3">
                    <h3 className={`text-sm font-semibold mb-1 leading-snug line-clamp-2 ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{video.title}</h3>
                    <FitCaption id={video.id} darkMode={darkMode} />
                    {video.description && (
                      <p className={`text-xs leading-tight line-clamp-2 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>{video.description}</p>
                    )}
                  </div>
                </div>
              </Link>
              {onDelete && (
                <div className="p-3 pt-0">
                  <button
                    onClick={() => onDelete(video.id)}
                    className={`px-3 py-1.5 rounded-lg w-full font-medium text-sm transition-colors ${
                      darkMode 
                        ? 'bg-[#bf616a] text-[#eceff4] hover:bg-[#bf616a]/80' 
                        : 'bg-red-500 text-white hover:bg-red-600'
                    }`}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// CollapsibleSection Component
const CollapsibleSection = ({ title, children, initialOpen = false, darkMode = false }) => {
  const [isOpen, setIsOpen] = useState(initialOpen);

  return (
    <div className="mb-4">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex justify-between items-center w-full text-left mb-3 px-4 py-1.5 rounded-lg transition-all ${
          darkMode 
            ? 'bg-[#3b4252] hover:bg-[#434c5e] border border-[#4c566a]' 
            : 'bg-gray-100 hover:bg-gray-200'
        }`}
      >
        <span className={`text-base font-semibold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>{title}</span>
        <svg
          className={`w-4 h-4 transform transition-transform ${isOpen ? "rotate-180" : ""} ${darkMode ? 'text-[#88c0d0]' : 'text-gray-600'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Collapsible Content */}
      {isOpen && <div>{children}</div>}
    </div>
  );
};

// --- //

