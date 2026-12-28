"""
Vocabulary Activity Tracking Module

Tracks user vocabulary learning activities including:
- Card flips
- Status changes (unknown -> known)
- Daily aggregations
- Historical statistics

Data is stored in MongoDB collection: vocabulary_activity
"""

from flask import Blueprint, request, jsonify, g
from datetime import datetime, timedelta
from pymongo import MongoClient, ASCENDING, DESCENDING
from pymongo.errors import OperationFailure
import os
import logging
from typing import Dict, List, Any, Optional

from modules.word_norm import normalize_word
from collections import defaultdict

vocabulary_activity_bp = Blueprint('vocabulary_activity', __name__)

# MongoDB connection
MONGO_URI = os.environ.get('MONGO_URI', 'mongodb://localhost:27017/')
client = MongoClient(MONGO_URI)
db = client['login_db']
vocabulary_activity_collection = db['vocabulary_activity']
# Quick Vocab's flip blobs (login_streak.py save-vocabulary): one doc per user
# and language, {vocabularyData: {word: {flipCount, isKnown, ...}}}
vocabulary_blob_collection = db['vocabulary']

from auth import token_required


def get_date_str(date: datetime = None) -> str:
    """Get date string in YYYY-MM-DD format"""
    if date is None:
        date = datetime.utcnow()
    return date.strftime('%Y-%m-%d')


def lifetime_flips(user_id: str) -> int:
    """All-time card flips, the same number on every device: the larger of
    the activity log's sum (every flip surface, SRS reveals included, since the
    logger shipped) and the Quick Vocab blobs' flipCount sum over every
    language (history from before it). The larger, never the sum - a Quick
    Vocab flip lands in both."""
    logged = next(vocabulary_activity_collection.aggregate([
        {'$match': {'userId': user_id}},
        {'$group': {'_id': None, 'flips': {'$sum': '$totalFlips'}}},
    ]), None)
    blobs = next(vocabulary_blob_collection.aggregate([
        # $objectToArray fails on anything but an object
        {'$match': {'userId': user_id, 'vocabularyData': {'$type': 'object'}}},
        {'$project': {'cards': {'$objectToArray': '$vocabularyData'}}},
        {'$unwind': '$cards'},
        # $sum skips a missing or non-numeric flipCount
        {'$group': {'_id': None, 'flips': {'$sum': '$cards.v.flipCount'}}},
    ]), None)
    return int(max((logged or {}).get('flips') or 0, (blobs or {}).get('flips') or 0))


# Community Edition is Japanese-only: an event is Japanese when its lang is
# ja/jp or absent. Anything else (or an old client's Korean/Chinese deck tag
# in jlptLevel) is dropped, so foreign words never read as Japanese evidence.
_EVENT_LANGS = {'ja': 'ja', 'jp': 'ja'}


def event_lang(activity: Dict[str, Any]) -> Optional[str]:
    """'ja', or None for an event in another language."""
    raw = activity.get('lang')
    if raw:
        return _EVENT_LANGS.get(str(raw).lower())
    level = activity.get('jlptLevel') or ''
    if isinstance(level, str) and level.startswith(('HSK_', 'KOREAN_')):
        return None
    return 'ja'


# Practice surfaces whose answers are evidence, not quiz-counter results.
_PRACTICE_SOURCES = frozenset({'lesson'})


def counts_for_leaderboard(activity: Dict[str, Any]) -> bool:
    """Lessons fill the per-word evidence maps but never the quiz/production
    counters."""
    source = activity.get('source') or ''
    return not (isinstance(source, str) and (source.startswith('game:') or source in _PRACTICE_SOURCES))


def _field_safe(key: str) -> bool:
    """A key Mongo accepts as one field-path segment."""
    return bool(key) and '.' not in key and not key.startswith('$')


def grammar_quiz_key(title: str) -> Optional[str]:
    """The grammarQuiz field name for a grammar point title: '.' and a
    leading '$' (which Mongo would read as a path or an operator) become
    their full-width forms; None when the title is unusable."""
    if not isinstance(title, str):
        return None
    key = title.strip().replace('.', '\uff0e')
    if key.startswith('$'):
        key = '\uff04' + key[1:]
    return key if key and len(key) <= 120 else None


def _empty_lang_maps() -> Dict[str, Any]:
    return {'uniqueWords': set(), 'knownWords': set(), 'quizWords': {},
            'productionWords': {}, 'lookupWords': {}, 'grammarQuiz': {}}


def aggregate_activities(activities: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Aggregate a list of activities into daily statistics.

    uniqueWords / quizWords / productionWords / lookupWords / grammarQuiz
    hold Japanese events; events in another language are skipped.
    Subject 'kanji' events go to kanjiWords instead of the word maps.
    Global counters (totalFlips, newKnownWords, totalLookups, levelBreakdown)
    count every event; quiz/production counters skip game and lesson events.
    """
    total_flips = 0
    quick_vocab_flips = 0
    new_known = 0
    quiz_correct = 0
    quiz_wrong = 0
    total_lookups = 0
    production_correct = 0
    production_wrong = 0
    level_breakdown = defaultdict(int)
    known_words = set()
    maps = _empty_lang_maps()
    kanji_words: Dict[str, Dict[str, int]] = {}
    confusion_pairs = {}

    for activity in activities or []:
        if event_lang(activity) is None:
            continue
        activity_type = activity.get('type', '')
        jlpt_level = activity.get('jlptLevel', 'JLPT_N5')
        # Normalized at ingest: SRS review surfaces log raw card keys, and
        # legacy essential-verbs cards carry the retired "_" suffix.
        word = normalize_word(activity.get('word', ''))
        kanji = activity.get('subject') == 'kanji'
        ranked = counts_for_leaderboard(activity)

        def kanji_entry():
            return kanji_words.setdefault(word, {'correct': 0, 'wrong': 0, 'production': 0, 'flips': 0})

        if activity_type == 'card_flip':
            total_flips += 1
            # /japanese/quick_vocab source-tagged subset (leaderboard "Quick
            # Vocab" board) - additive, still counted in totalFlips above.
            if activity.get('source') == 'quick_vocab':
                quick_vocab_flips += 1
            if word and kanji:
                kanji_entry()['flips'] += 1
            elif word:
                maps['uniqueWords'].add(word)
        elif activity_type == 'marked_known':
            new_known += 1
            if word:
                # The SET is what the leaderboard's "Known Words" board counts
                # (every language and the kanji deck, as before). newKnownWords
                # above stays an event counter, and events repeat: the
                # flashcard deck logs marked_known on every "easy" rating, so
                # re-rating one card five times in a session added five
                # "known words" to a board whose unit is words.
                known_words.add(word)
            if word and not kanji:
                maps['uniqueWords'].add(word)
                maps['knownWords'].add(word)
        elif activity_type in ('quiz_correct', 'quiz_wrong'):
            correct = activity_type == 'quiz_correct'
            production = activity.get('mode') == 'production'
            # Quiz accuracy events (P1.1): counted separately so totalFlips
            # keeps meaning card_flip only (community avgFlips depends on it).
            # Production (audit §3.B) is a subset of quiz, not a fork.
            if ranked:
                if correct:
                    quiz_correct += 1
                else:
                    quiz_wrong += 1
                if production:
                    if correct:
                        production_correct += 1
                    else:
                        production_wrong += 1
            if word and kanji:
                entry = kanji_entry()
                entry['correct' if correct else 'wrong'] += 1
                if production:
                    entry['production'] += 1
            elif word:
                # Only a right answer is familiarity evidence; a wrong one
                # stays in quizWords (wordsInteracted feeds the flip days).
                if correct:
                    maps['uniqueWords'].add(word)
                wq = maps['quizWords'].setdefault(word, {'correct': 0, 'wrong': 0})
                wq['correct' if correct else 'wrong'] += 1
                if production:
                    wp = maps['productionWords'].setdefault(word, {'correct': 0, 'wrong': 0})
                    wp['correct' if correct else 'wrong'] += 1
            # Confusion pairs (§7): on quiz_wrong the client may report which
            # distractor word was actually picked. Accrual-only - keyed
            # "<word>→<picked>" so contrast drills can read it later.
            if not correct:
                confused_with = normalize_word(activity.get('confusedWith'))
                if (
                    word
                    and isinstance(confused_with, str)
                    and confused_with
                    and confused_with != word
                ):
                    pair_key = f'{word}→{confused_with}'
                    confusion_pairs[pair_key] = confusion_pairs.get(pair_key, 0) + 1
        elif activity_type == 'lookup':
            # Dictionary-tap events (P4.3): negative signal, capture-only
            # (blueprint §5.5). Kept out of totalFlips and wordsInteracted so
            # lookups never feed positive familiarity signals.
            total_lookups += 1
            if word:
                maps['lookupWords'][word] = maps['lookupWords'].get(word, 0) + 1
        elif activity_type == 'grammar_quiz':
            # Grammar practice: per-point {correct, wrong}. The title is
            # the key, so it is not run through normalize_word.
            key = grammar_quiz_key(activity.get('word'))
            if key:
                gq = maps['grammarQuiz'].setdefault(key, {'correct': 0, 'wrong': 0})
                gq['correct' if activity.get('correct') else 'wrong'] += 1

        # Track level breakdown for both flips and marked_known
        # (skip empty levels - 'levelBreakdown.' is an invalid Mongo path)
        if activity_type in ['card_flip', 'marked_known'] and jlpt_level:
            level_breakdown[jlpt_level] += 1

    ja = maps
    return {
        'totalFlips': total_flips,
        'quickVocabFlips': quick_vocab_flips,
        'newKnownWords': new_known,
        'quizCorrect': quiz_correct,
        'quizWrong': quiz_wrong,
        'levelBreakdown': dict(level_breakdown),
        'uniqueWords': list(ja['uniqueWords']),
        'knownWords': list(known_words),
        'quizWords': ja['quizWords'],
        'totalLookups': total_lookups,
        'lookupWords': ja['lookupWords'],
        'productionCorrect': production_correct,
        'productionWrong': production_wrong,
        'productionWords': ja['productionWords'],
        'confusionPairs': confusion_pairs,
        'grammarQuiz': ja['grammarQuiz'],
        'kanjiWords': kanji_words,
    }


def _inc_word_maps(inc_dict: Dict[str, int], add_to_set: Dict[str, Any], maps: Dict[str, Any], prefix: str) -> None:
    """$inc / $addToSet entries for one language's per-word maps under
    `prefix` ('' for Japanese). Words that cannot be Mongo
    field names are skipped."""
    for field in ('quizWords', 'productionWords', 'grammarQuiz'):
        for key, counts in maps.get(field, {}).items():
            if not _field_safe(key):
                continue
            for outcome in ('correct', 'wrong'):
                if counts[outcome]:
                    inc_dict[f'{prefix}{field}.{key}.{outcome}'] = counts[outcome]
    for key, count in maps.get('lookupWords', {}).items():
        if _field_safe(key) and count:
            inc_dict[f'{prefix}lookupWords.{key}'] = count
    if prefix:
        if maps.get('uniqueWords'):
            add_to_set[f'{prefix}wordsInteracted'] = {'$each': list(maps['uniqueWords'])}
        if maps.get('knownWords'):
            add_to_set[f'{prefix}knownWords'] = {'$each': list(maps['knownWords'])}


@vocabulary_activity_bp.route('/f-api/v1/vocabulary-activity/log', methods=['POST'])
@token_required
def log_activity():
    """
    Log vocabulary learning activities (batch endpoint)
    
    Expected JSON payload:
    {
        "activities": [
            {
                "type": "card_flip" | "marked_known" | "marked_unknown" | "quiz_correct" | "quiz_wrong" | "lookup" | "grammar_quiz",
                "word": "食べる",           // grammar_quiz: the grammar point title
                "jlptLevel": "JLPT_N5",
                "timestamp": "2024-11-14T10:30:00Z",
                "mode": "production",       // optional, quiz events only (audit §3.B)
                "lang": "ja",               // optional; other languages are ignored
                "subject": "kanji",         // optional, kanji drills
                "source": "game:kotodama",  // optional; game:* / lesson stay off the leaderboard counters
                "correct": true             // grammar_quiz only
            }
        ]
    }
    
    Returns:
        JSON response with success status
    """
    try:
        data = request.get_json()
        activities = data.get('activities', [])
        # Use the same user payload location as other f-api endpoints (auth.token_required stores it in g.user)
        payload = g.get("user", {})
        user_id = payload.get('sub')
        
        logging.info(f"log_activity: user_id={user_id}, incoming activities={len(activities)}")
        
        if not activities:
            return jsonify({'error': 'No activities provided'}), 400
        
        if not user_id:
            return jsonify({'error': 'User ID not found in token'}), 401
        
        # Group activities by date
        activities_by_date = defaultdict(list)
        
        for activity in activities:
            # Parse timestamp or use current time
            timestamp_str = activity.get('timestamp')
            if timestamp_str:
                try:
                    timestamp = datetime.fromisoformat(timestamp_str.replace('Z', '+00:00'))
                except:
                    timestamp = datetime.utcnow()
            else:
                timestamp = datetime.utcnow()
            
            date_str = get_date_str(timestamp)
            activities_by_date[date_str].append({
                'type': activity.get('type'),
                'word': activity.get('word'),
                'jlptLevel': activity.get('jlptLevel', 'JLPT_N5'),
                'timestamp': timestamp,
                # Optional production marker on quiz events (audit §3.B)
                'mode': activity.get('mode'),
                # Optional picked-distractor word on quiz_wrong (§7)
                'confusedWith': activity.get('confusedWith'),
                # Optional surface: "quick_vocab" on card_flip; "game:<name>"
                # or "lesson" keeps quiz answers off the leaderboard counters
                'source': activity.get('source'),
                # Optional study language (ja) - see event_lang
                'lang': activity.get('lang'),
                # Optional subject: "kanji" drills write kanjiWords
                'subject': activity.get('subject'),
                # grammar_quiz only: whether the answer was right
                'correct': activity.get('correct')
            })
        
        # Update database for each date
        for date_str, date_activities in activities_by_date.items():
            # Aggregate activities for this date
            aggregated = aggregate_activities(date_activities)
            
            logging.debug(f"log_activity Date {date_str}: flips={aggregated['totalFlips']}, known={aggregated['newKnownWords']}")
            
            # Build the increment dictionary for levelBreakdown
            inc_dict = {
                'totalFlips': aggregated['totalFlips'],
                'newKnownWords': aggregated['newKnownWords']
            }
            if aggregated['quickVocabFlips']:
                inc_dict['quickVocabFlips'] = aggregated['quickVocabFlips']
            # Quiz counters (P1.1): only written when present so flip-only
            # batches keep producing exactly the same docs as before
            if aggregated['quizCorrect']:
                inc_dict['quizCorrect'] = aggregated['quizCorrect']
            if aggregated['quizWrong']:
                inc_dict['quizWrong'] = aggregated['quizWrong']
            # Production counters (audit §3.B): only written when present -
            # batches without mode=="production" events keep producing exactly
            # the same docs as before
            if aggregated['productionCorrect']:
                inc_dict['productionCorrect'] = aggregated['productionCorrect']
            if aggregated['productionWrong']:
                inc_dict['productionWrong'] = aggregated['productionWrong']
            # Per-word maps: quizWords / productionWords / grammarQuiz
            # .<key>.{correct,wrong} and lookupWords.<word> (skip keys that
            # cannot be Mongo field names)
            add_to_set = {
                'wordsInteracted': {'$each': list(aggregated['uniqueWords'])}
            }
            _inc_word_maps(inc_dict, add_to_set, aggregated, '')
            # Kanji drills: kanjiWords.<c>.{correct,wrong,production,flips}
            for ch, kcounts in aggregated['kanjiWords'].items():
                if not _field_safe(ch):
                    continue
                for field, n in kcounts.items():
                    if n:
                        inc_dict[f'kanjiWords.{ch}.{field}'] = n
            # Confusion pairs (§7): confusionPairs.<word>→<picked> counters,
            # only written when present. Same Mongo-field-name guards as
            # quizWords, applied to the whole joined key, plus a length cap
            # (a mis-mapped long label must never become a field name).
            for pair_key, pcount in aggregated['confusionPairs'].items():
                if '.' in pair_key or pair_key.startswith('$') or len(pair_key) > 80:
                    continue
                if pcount:
                    inc_dict[f'confusionPairs.{pair_key}'] = pcount
            # Lookup counters (P4.3): only written when present, same as quiz
            if aggregated['totalLookups']:
                inc_dict['totalLookups'] = aggregated['totalLookups']
            # Add level breakdown increments. The level is client-supplied
            # (some surfaces pass a deck's p_tag), so it gets the same
            # field-name guard as quizWords: a '.' would silently nest, and a
            # leading '$' makes Mongo reject the WHOLE update - which used to
            # 500 the batch, and the client only drops a batch it has
            # successfully sent, so one bad tag wedged that user's queue for
            # good.
            for level, count in aggregated['levelBreakdown'].items():
                if '.' in level or level.startswith('$'):
                    continue
                inc_dict[f'levelBreakdown.{level}'] = count
            
            # Per-day set of words actually marked known - see aggregate_activities.
            # Only written when non-empty so flip-only days keep producing the
            # same documents as before, and so a day that predates this field
            # still falls back to the newKnownWords counter when read.
            if aggregated['knownWords']:
                add_to_set['knownWords'] = {'$each': list(aggregated['knownWords'])}

            # Update or insert document for this user and date
            try:
                vocabulary_activity_collection.update_one(
                    {
                        'userId': user_id,
                        'date': date_str
                    },
                    {
                        '$inc': inc_dict,
                        '$addToSet': add_to_set,
                        '$set': {
                            'lastUpdated': datetime.utcnow()
                        }
                    },
                    upsert=True
                )
            except OperationFailure:
                # Mongo rejected this day's update (a field name it will not
                # accept, a document that has grown too large). Retrying cannot
                # help, and the client keeps a batch until the server accepts
                # it - so failing the request here would stop that user's
                # counters updating permanently. Drop the day, keep the rest.
                logging.exception(
                    f"log_activity: rejected update for {user_id} on {date_str}"
                )
            # Connection-level errors deliberately propagate: those DO clear,
            # and the client should hold the batch and retry.
        
        return jsonify({
            'success': True,
            'message': f'Logged {len(activities)} activities across {len(activities_by_date)} days'
        }), 200
        
    except Exception:
        logging.exception("Error logging activity")
        return jsonify({'error': 'Failed to log activity'}), 500


@vocabulary_activity_bp.route('/f-api/v1/vocabulary-activity/stats', methods=['GET'])
@token_required
def get_stats():
    """
    Get vocabulary activity statistics for a user
    
    Query parameters:
        - days: Number of days to retrieve (default: 30, max: 365)
        - startDate: Start date in YYYY-MM-DD format (optional)
        - endDate: End date in YYYY-MM-DD format (optional)
        - lifetime: 1 adds summary.lifetimeFlips, all time and every
          language (see lifetime_flips), whatever the date range

    Returns:
        JSON response with daily statistics
    """
    try:
        # Use the same user payload location as other f-api endpoints (auth.token_required stores it in g.user)
        payload = g.get("user", {})
        user_id = payload.get('sub')
        
        logging.info(f"get_stats: user_id={user_id}")
        
        if not user_id:
            return jsonify({'error': 'User ID not found in token'}), 401
        
        # Parse query parameters
        days = int(request.args.get('days', 30))
        days = min(days, 365)  # Cap at 1 year
        
        start_date_str = request.args.get('startDate')
        end_date_str = request.args.get('endDate')
        
        # Calculate date range
        if end_date_str:
            end_date = datetime.strptime(end_date_str, '%Y-%m-%d')
        else:
            end_date = datetime.utcnow()
        
        if start_date_str:
            start_date = datetime.strptime(start_date_str, '%Y-%m-%d')
        else:
            start_date = end_date - timedelta(days=days)
        
        start_date_str = get_date_str(start_date)
        end_date_str = get_date_str(end_date)
        
        logging.debug(f"get_stats: Querying date range: {start_date_str} to {end_date_str}, days={days}")
        
        # Query database
        activities = list(vocabulary_activity_collection.find(
            {
                'userId': user_id,
                'date': {
                    '$gte': start_date_str,
                    '$lte': end_date_str
                }
            },
            {
                '_id': 0,
                'date': 1,
                'totalFlips': 1,
                'newKnownWords': 1,
                'quizCorrect': 1,
                'quizWrong': 1,
                'totalLookups': 1,
                'productionCorrect': 1,
                'productionWrong': 1,
                'levelBreakdown': 1,
                'wordsInteracted': 1,
                'knownWords': 1
            }
        ).sort('date', ASCENDING))
        
        logging.debug(f"get_stats: Found {len(activities)} raw documents from DB")

        # Report distinct words marked known that day, not marked_known events,
        # so this matches the leaderboard's Known Words board. Days written
        # before knownWords existed keep their original counter.
        for activity in activities:
            known = activity.pop('knownWords', None)
            if isinstance(known, list):
                activity['newKnownWords'] = len(known)
        
        # Fill in missing dates with zeros
        current_date = start_date
        date_map = {activity['date']: activity for activity in activities}
        complete_data = []
        
        while current_date <= end_date:
            date_str = get_date_str(current_date)
            
            if date_str in date_map:
                complete_data.append(date_map[date_str])
            else:
                # Fill with zeros
                complete_data.append({
                    'date': date_str,
                    'totalFlips': 0,
                    'newKnownWords': 0,
                    'quizCorrect': 0,
                    'quizWrong': 0,
                    'totalLookups': 0,
                    'productionCorrect': 0,
                    'productionWrong': 0,
                    'levelBreakdown': {
                        'JLPT_N5': 0,
                        'JLPT_N4': 0,
                        'JLPT_N3': 0,
                        'JLPT_N2': 0,
                        'JLPT_N1': 0
                    },
                    'wordsInteracted': []
                })
            
            current_date += timedelta(days=1)
        
        # Calculate summary statistics
        total_flips = sum(d['totalFlips'] for d in complete_data)
        total_known_words = sum(d['newKnownWords'] for d in complete_data)
        # .get(): docs written before the quiz event types lack these fields
        total_quiz_correct = sum(d.get('quizCorrect', 0) for d in complete_data)
        total_quiz_wrong = sum(d.get('quizWrong', 0) for d in complete_data)
        total_lookups = sum(d.get('totalLookups', 0) for d in complete_data)
        total_production_correct = sum(d.get('productionCorrect', 0) for d in complete_data)
        total_production_wrong = sum(d.get('productionWrong', 0) for d in complete_data)
        avg_flips_per_day = total_flips / len(complete_data) if complete_data else 0
        avg_words_per_day = total_known_words / len(complete_data) if complete_data else 0
        
        # Calculate level breakdown totals
        level_totals = defaultdict(int)
        for d in complete_data:
            for level, count in d.get('levelBreakdown', {}).items():
                level_totals[level] += count
        
        logging.info(f"get_stats: Returning {len(complete_data)} data points, totalFlips={total_flips}, totalKnown={total_known_words}")

        summary = {
            'totalFlips': total_flips,
            'totalKnownWords': total_known_words,
            'totalQuizCorrect': total_quiz_correct,
            'totalQuizWrong': total_quiz_wrong,
            'totalLookups': total_lookups,
            'totalProductionCorrect': total_production_correct,
            'totalProductionWrong': total_production_wrong,
            'avgFlipsPerDay': round(avg_flips_per_day, 1),
            'avgWordsPerDay': round(avg_words_per_day, 1),
            'levelBreakdown': dict(level_totals),
            'dateRange': {
                'start': start_date_str,
                'end': end_date_str,
                'days': len(complete_data)
            }
        }
        # Opt-in: two aggregations the activity graph does not need
        if request.args.get('lifetime') in ('1', 'true'):
            summary['lifetimeFlips'] = lifetime_flips(user_id)

        return jsonify({
            'success': True,
            'data': complete_data,
            'summary': summary
        }), 200
        
    except ValueError:
        return jsonify({'error': 'Invalid date format. Use YYYY-MM-DD'}), 400
    except Exception:
        logging.exception("Error retrieving stats")
        return jsonify({'error': 'Failed to retrieve stats'}), 500


# Personal Mix-ups (docs/CONFUSABLES_PLAN.md §7): the learner's recurring
# wrong picks, read back from the confusionPairs counters log_activity accrues.
MY_CONFUSIONS_LIMIT = 30


@vocabulary_activity_bp.route('/f-api/v1/my-confusions', methods=['GET'])
@token_required
def get_my_confusions():
    """
    Recurring "answer→picked" pairs summed over the last `days` (default 180,
    max 365), kept when picked at least `min` times (default 2, 1..10) - one
    slip is noise, a repeat is a mix-up. Most frequent first, then most recent.
    The frontend maps pairs onto curated Mix-ups groups.
    """
    try:
        user_id = g.get("user", {}).get('sub')
        if not user_id:
            return jsonify({'error': 'User ID not found in token'}), 401
        try:
            days = max(1, min(int(request.args.get('days', 180)), 365))
            min_count = max(1, min(int(request.args.get('min', 2)), 10))
        except ValueError:
            return jsonify({'error': 'days and min must be integers'}), 400
        since = get_date_str(datetime.utcnow() - timedelta(days=days))

        totals: Dict[str, int] = defaultdict(int)
        last_seen: Dict[str, str] = {}
        cursor = vocabulary_activity_collection.find(
            {'userId': user_id, 'date': {'$gte': since}, 'confusionPairs': {'$exists': True}},
            {'_id': 0, 'date': 1, 'confusionPairs': 1},
        )
        for doc in cursor:
            pairs = doc.get('confusionPairs')
            if not isinstance(pairs, dict):
                continue
            for key, count in pairs.items():
                if not isinstance(count, (int, float)) or '→' not in key:
                    continue
                totals[key] += int(count)
                if doc.get('date', '') > last_seen.get(key, ''):
                    last_seen[key] = doc.get('date', '')

        out = []
        for key, count in totals.items():
            word, picked = key.split('→', 1)
            if word and picked and word != picked and count >= min_count:
                out.append({'word': word, 'picked': picked, 'count': count, 'lastDate': last_seen.get(key, '')})
        out.sort(key=lambda p: (p['count'], p['lastDate']), reverse=True)
        return jsonify({'pairs': out[:MY_CONFUSIONS_LIMIT], 'days': days}), 200
    except Exception as e:
        logging.error(f"get_my_confusions error: {e}")
        return jsonify({'error': 'Failed to load confusions'}), 500


@vocabulary_activity_bp.route('/f-api/v1/vocabulary-activity/reset', methods=['DELETE'])
@token_required
def reset_activity():
    """
    Reset all vocabulary activity data for the current user (DEV ONLY)
    
    DELETE /f-api/v1/vocabulary-activity/reset
    
    The delete cannot be undone.

    Returns:
        JSON response with deletion count
    """
    try:
        # Get user ID from token
        payload = g.get("user", {})
        user_id = payload.get('sub')
        
        logging.info(f"reset_activity: Resetting data for user_id={user_id}")
        
        if not user_id:
            return jsonify({'error': 'User ID not found in token'}), 401
        
        # Delete all activity documents for this user
        result = vocabulary_activity_collection.delete_many({'userId': user_id})
        deleted_count = result.deleted_count
        
        logging.info(f"reset_activity: Deleted {deleted_count} documents for user {user_id}")
        
        return jsonify({
            'success': True,
            'message': f'Successfully deleted {deleted_count} activity records',
            'deletedCount': deleted_count
        }), 200
        
    except Exception:
        logging.exception("Error resetting activity")
        return jsonify({'error': 'Failed to reset activity'}), 500


# Create indexes for efficient queries
def create_indexes():
    """Create MongoDB indexes for vocabulary_activity collection"""
    try:
        vocabulary_activity_collection.create_index([('userId', ASCENDING), ('date', DESCENDING)])
        vocabulary_activity_collection.create_index([('userId', ASCENDING)])
        vocabulary_activity_collection.create_index([('date', DESCENDING)])
        logging.info("Vocabulary activity indexes created successfully")
    except Exception:
        logging.exception("Error creating indexes")


# Initialize indexes when module is imported
create_indexes()
