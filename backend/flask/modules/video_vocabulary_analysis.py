"""
Video Vocabulary Analysis Module

Analyzes vocabulary from video subtitles:
- Extracts unique words
- Classifies by JLPT level
- Cross-checks with user's knowledge status (known/seen/unknown)
- Generates flow data for visualization
"""

from flask import Blueprint, request, jsonify, g
import os
import logging
import requests
from typing import Dict, List, Set, Any
from collections import defaultdict
try:
    import MeCab  # Optional in dev; gracefully degrade if missing
except Exception as _me:
    MeCab = None
    logging.warning(f"MeCab not available: {_me}")

video_vocab_analysis_bp = Blueprint('video_vocab_analysis', __name__)

from auth import token_required

EXPRESS_JLPT_URL = os.environ.get('EXPRESS_JLPT_URL', 'http://localhost:8000/e-api/v1/jlpt-lookup')

def bulk_jlpt_lookup(words: List[str]) -> Dict[str, str]:
    """Call the existing Express JLPT lookup API to get JLPT levels for words.

    Returns mapping: dictionary_form -> JLPT level (N1..N5), or 'Others' if not found.
    """
    if not words:
        return {}
    unique = sorted({w for w in words if isinstance(w, str) and w.strip()})
    try:
        resp = requests.post(
            EXPRESS_JLPT_URL,
            json={"words": unique},
            timeout=10,
        )
        resp.raise_for_status()
        data = resp.json()
    except Exception as e:
        logging.error(f"Error calling JLPT Express API: {e}")
        return {}

    result: Dict[str, str] = {}
    for item in data.get('results', []):
        word = item.get('word')
        level_raw = item.get('jlpt_level') or ''
        if not word:
            continue
        lvl = str(level_raw)
        # Normalize forms like 'JLPT_N3' -> 'N3'
        if 'N' in lvl:
            parts = lvl.split('_')
            lvl = parts[-1]
        lvl = lvl.upper()
        if lvl not in ['N1','N2','N3','N4','N5']:
            continue
        result[word] = lvl

    logging.info(f"JLPT API matched {len(result)} / {len(unique)} unique words")
    return result

# Initialize MeCab tagger if module is available
if MeCab is not None:
    try:
        tagger = MeCab.Tagger()
    except Exception as e:
        logging.error(f"MeCab initialization failed: {e}")
        tagger = None
else:
    tagger = None


def extract_japanese_words(text: str) -> Set[str]:
    """
    Extract Japanese words from text using MeCab tokenization
    Returns unique words (nouns, verbs, adjectives)
    """
    if not text or not tagger:
        return set()
    
    words = set()
    
    try:
        # Parse text with MeCab
        parsed = tagger.parse(text)
        
        for line in parsed.split('\n'):
            if line == 'EOS' or line == '':
                continue
            
            parts = line.split('\t')
            if len(parts) < 2:
                continue
            
            surface = parts[0]  # The word surface form
            features = parts[1].split(',')
            
            if len(features) < 7:
                continue
            
            pos = features[0]  # Part of speech
            base_form = features[6] if features[6] != '*' else surface  # Base/dictionary form
            
            # Only include nouns, verbs, adjectives, and adverbs
            if pos in ['名詞', '動詞', '形容詞', '副詞']:
                # Skip short particles and common characters
                if len(base_form) > 1 and base_form not in ['する', 'なる', 'ある', 'いる', 'こと', 'もの']:
                    words.add(base_form)
        
    except Exception as e:
        logging.error(f"Error parsing text with MeCab: {e}")
    
    return words


def get_user_word_status(user_id: str, word: str) -> str:
    """
    Get user's knowledge status for a word
    Returns: 'known', 'seen', or 'unknown'
    """
    # Deprecated: enhanced token path carries status, and raw-text path currently
    # treats everything as unknown unless this is rewired. Keep stub to avoid crashes.
    return 'unknown'


def analyze_video_vocabulary(user_id: str, subtitle_text: str) -> Dict:
    """
    Analyze vocabulary from video subtitles
    Returns categorized data for flow visualization
    """
    # Extract unique words
    unique_words = extract_japanese_words(subtitle_text)
    total_words = len(unique_words)
    
    logging.info(f"Analyzing {total_words} unique words for user {user_id}")
    if total_words > 0 and total_words <= 10:
        logging.debug(f"Sample words: {list(unique_words)[:10]}")
    
    # Initialize counters
    status_counts = {'known': 0, 'seen': 0, 'unknown': 0}
    jlpt_counts = {'N5': 0, 'N4': 0, 'N3': 0, 'N2': 0, 'N1': 0, 'Others': 0}
    
    # Flow matrix: status -> jlpt_level -> count
    flow_matrix = defaultdict(lambda: defaultdict(int))
    
    # Sample tracking for debugging
    sample_classifications = []
    
    # Bulk JLPT lookup via Express API
    jlpt_map = bulk_jlpt_lookup(list(unique_words))

    # Process each word
    for idx, word in enumerate(unique_words):
        jlpt_level = jlpt_map.get(word, 'Others')
        jlpt_counts[jlpt_level] += 1

        status = get_user_word_status(user_id, word)
        status_counts[status] += 1
        flow_matrix[status][jlpt_level] += 1

        if idx < 5:
            sample_classifications.append({'word': word, 'jlpt': jlpt_level, 'status': status})
    
    logging.debug(f"Sample classifications: {sample_classifications}")
    logging.debug(f"JLPT distribution: {dict(jlpt_counts)}")
    logging.debug(f"Status distribution: {dict(status_counts)}")
    
    # Convert flow matrix to list format
    flows = []
    for status in ['unknown', 'seen', 'known']:
        for level in ['N5', 'N4', 'N3', 'N2', 'N1', 'Others']:
            count = flow_matrix[status][level]
            if count > 0:  # Only include non-zero flows
                flows.append({
                    'from': status.capitalize(),
                    'to': level,
                    'value': count
                })
    
    result = {
        'totalWords': total_words,
        'statusData': {
            'unknown': status_counts['unknown'],
            'seen': status_counts['seen'],
            'known': status_counts['known']
        },
        'jlptData': {
            'n5': jlpt_counts['N5'],
            'n4': jlpt_counts['N4'],
            'n3': jlpt_counts['N3'],
            'n2': jlpt_counts['N2'],
            'n1': jlpt_counts['N1'],
            'others': jlpt_counts['Others']
        },
        'flows': flows
    }
    
    logging.info(f"Analysis complete: {status_counts}")
    return result


def analyze_from_enhanced_tokens(user_id: str, enhanced_sentences: List[List[Dict[str, Any]]]) -> Dict:
    """Analyze vocabulary from an already enhanced token payload coming from
    the /f-api/v1/enhance-vocabulary endpoint (used for subtitle coloring).

    Input shape (example):
      [
        [ {"original": "本当に", "dictionary": "本当だ", "furigana": "ほんとうに", "status": "seen"}, ... ],
        [ {"original": "行って", "dictionary": "行く", "furigana": "いって", "status": "unknown"}, ... ],
      ]

    We will:
      - Collapse to unique dictionary-form words
      - Resolve a single status per word using precedence known > seen > unknown
      - Lookup JLPT level per unique word via jlpt_levels
      - Build status and JLPT distributions and the flow matrix
    """
    # Precedence for merging statuses of the same word across sentences
    precedence = {"unknown": 1, "seen": 2, "known": 3}
    word_status: Dict[str, str] = {}

    PARTICLES = {"は","が","を","に","で","と","も","へ","や","か","な"}
    PUNCT = {"、","。","！","?","？","：","；","・","…","『","』","「","」","（","）","[","]","{" ,"}"}

    # Collect words and merge status with filtering / normalization
    for sentence in enhanced_sentences:
        if not isinstance(sentence, list):
            continue
        for tok in sentence:
            if not isinstance(tok, dict):
                continue
            original = tok.get('original') or ''
            dictionary = tok.get('dictionary') or ''
            # Skip placeholder or punctuation / particles
            if dictionary == '*' or dictionary in PUNCT or original in PUNCT:
                continue
            base = dictionary.strip() or original.strip()
            if not base:
                continue
            if len(base) == 1 and (base in PARTICLES or base in PUNCT):
                continue
            # Special join case: こんにち + は => こんにちは
            # If token is 'こんにち' and next token is particle は we will join later.
            # Implement lightweight look-ahead grouping.
            # (We only handle this specific phrase to reduce noise.)
            if base == 'こんにち':
                # Attempt to see next token
                # We'll rely on original sentence list ordering
                # Find index of tok inside sentence
                try:
                    idx = sentence.index(tok)
                    if idx + 1 < len(sentence):
                        nxt = sentence[idx+1]
                        if isinstance(nxt, dict):
                            nxt_dict = (nxt.get('dictionary') or nxt.get('original') or '').strip()
                            if nxt_dict == 'は':
                                base = 'こんにちは'
                except Exception:
                    pass
            status = str(tok.get('status', 'unknown')).lower()
            if status not in precedence:
                status = 'unknown'
            prev = word_status.get(base)
            if (prev is None) or (precedence[status] > precedence[prev]):
                word_status[base] = status

    unique_words = list(word_status.keys())
    logging.info(f"Filtered unique words count: {len(unique_words)} (raw sentences: {len(enhanced_sentences)})")
    if unique_words and len(unique_words) <= 10:
        logging.debug(f"Filtered sample: {unique_words[:10]}")

    # Initialize counters
    status_counts = {'known': 0, 'seen': 0, 'unknown': 0}
    jlpt_counts = {'N5': 0, 'N4': 0, 'N3': 0, 'N2': 0, 'N1': 0, 'Others': 0}
    flow_matrix = defaultdict(lambda: defaultdict(int))

    # Sample logging
    sample: List[Dict[str, Any]] = []

    # Bulk JLPT lookup
    jlpt_map = bulk_jlpt_lookup(unique_words)

    for idx, word in enumerate(unique_words):
        jlpt_level = jlpt_map.get(word, 'Others')
        jlpt_counts[jlpt_level] += 1
        status = word_status.get(word, 'unknown')
        status_counts[status] += 1
        flow_matrix[status][jlpt_level] += 1
        if idx < 5:
            sample.append({'word': word, 'jlpt': jlpt_level, 'status': status})

    logging.debug(f"Enhanced tokens sample: {sample}")

    flows = []
    for status in ['unknown', 'seen', 'known']:
        for level in ['N5', 'N4', 'N3', 'N2', 'N1', 'Others']:
            count = flow_matrix[status][level]
            if count > 0:
                flows.append({'from': status.capitalize(), 'to': level, 'value': count})

    return {
        'totalWords': len(unique_words),
        'statusData': status_counts,
        'jlptData': {
            'n5': jlpt_counts['N5'],
            'n4': jlpt_counts['N4'],
            'n3': jlpt_counts['N3'],
            'n2': jlpt_counts['N2'],
            'n1': jlpt_counts['N1'],
            'others': jlpt_counts['Others']
        },
        'flows': flows
    }


MAX_SUBTITLE_CHARS = 400_000
MAX_TOKEN_LINES = 20_000
MAX_TOKENS = 150_000


@video_vocab_analysis_bp.route('/f-api/v1/video-vocabulary/analyze', methods=['OPTIONS'])
def analyze_vocabulary_preflight():
    """Preflight handler for CORS (OPTIONS)."""
    return ("", 204)


@video_vocab_analysis_bp.route('/f-api/v1/video-vocabulary/analyze', methods=['POST'])
@token_required
def analyze_vocabulary():
    """
    Analyze vocabulary from video subtitles
    
    POST /f-api/v1/video-vocabulary/analyze
    Body (either):
      1) Raw text path
         { "subtitleText": "Japanese subtitle text..." }
      2) Enhanced tokens path (preferred)
         { "enhancedTokens": [[ {original, dictionary, furigana, status}, ...], ...] }
    
    Returns: {
        "success": true,
        "data": {
            "totalWords": 400,
            "statusData": {...},
            "jlptData": {...},
            "flows": [...]
        }
    }
    """
    try:
        # Get user ID from token
        payload = g.get("user", {})
        user_id = payload.get('sub')
        
        if not user_id:
            return jsonify({'error': 'User ID not found in token'}), 401
        
        # Get subtitle text or enhanced tokens from request
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({'error': 'Missing JSON body'}), 400
        enhanced_tokens = data.get('enhancedTokens') or data.get('enhancedData')
        subtitle_text = data.get('subtitleText', '')
        if not isinstance(subtitle_text, str):
            return jsonify({'error': 'subtitleText must be a string'}), 400

        # The parse runs on the request thread, and flask has four of them:
        # an unbounded body let one free user freeze the API (and risk the
        # container's memory, which mongod shares). A full feature film is
        # ~50-150k characters, so these caps only stop abuse.
        if len(subtitle_text) > MAX_SUBTITLE_CHARS:
            return jsonify({'error': 'Subtitle text too long'}), 413
        if isinstance(enhanced_tokens, list):
            if len(enhanced_tokens) > MAX_TOKEN_LINES or sum(
                len(line) if isinstance(line, list) else 1 for line in enhanced_tokens
            ) > MAX_TOKENS:
                return jsonify({'error': 'Too many tokens'}), 413

        if enhanced_tokens and isinstance(enhanced_tokens, list) and len(enhanced_tokens) > 0:
            logging.info(f"Using enhanced tokens payload for user {user_id}")
            analysis_result = analyze_from_enhanced_tokens(user_id, enhanced_tokens)
        else:
            if not subtitle_text:
                return jsonify({'error': 'No subtitle text or enhanced tokens provided'}), 400
            logging.info(f"Using raw subtitleText for user {user_id}")
            analysis_result = analyze_video_vocabulary(user_id, subtitle_text)
        
        return jsonify({
            'success': True,
            'data': analysis_result
        }), 200
        
    except Exception:
        logging.exception("Error analyzing vocabulary")
        return jsonify({
            'error': 'Failed to analyze vocabulary'
        }), 500
