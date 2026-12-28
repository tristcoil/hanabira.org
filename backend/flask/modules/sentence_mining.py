import logging
from datetime import datetime
from flask import request, jsonify
from pymongo import MongoClient
#from bson.objectid import ObjectId  # Add this line
from bson import ObjectId
from urllib.parse import urlparse, parse_qs

from auth import token_required  # Import the decorator from auth.py
from flask import g

from modules.flashcards import normalize_study_lang, srs_fields_for_rating, study_lang_filter
from modules.kanji_queue import queue_word_kanji

# Words one store-vocabulary-batch request may save (a deck, not a dump).
MAX_VOCABULARY_BATCH = 300

logger = logging.getLogger(__name__)

# Maximum allowed size per sentence_picture field (500 KB base64 ≈ ~375 KB image)
MAX_PICTURE_SIZE = 500 * 1024  # 500 KB


def _validate_sentences_pictures(sentences):
    """Reject any sentence_picture that exceeds the size limit."""
    if not isinstance(sentences, list):
        return None
    for s in sentences:
        pic = s.get("sentence_picture", "")
        if pic and len(pic) > MAX_PICTURE_SIZE:
            return f"sentence_picture exceeds {MAX_PICTURE_SIZE // 1024}KB limit"
    return None


SOURCE_KINDS = {"manga"}


def _card_kind(data):
    """'sentence' for a whole-line card, 'word' otherwise. Knowledge readers
    skip sentence cards: a line is not a word the learner knows."""
    return "sentence" if data.get("card_kind") == "sentence" else "word"


def _clean_source(raw):
    """Where a mined card came from, e.g. {kind: "manga", series, volume, page}.

    Kept as a list on the card (`sources`), so a word met in volume 1 and again
    in volume 3 remembers both - that is what lets the manga shelf offer
    "review what you mined from this series" before the next volume."""
    if not isinstance(raw, dict) or raw.get("kind") not in SOURCE_KINDS:
        return None
    out = {"kind": raw["kind"]}
    for field in ("series", "volume", "key"):
        value = raw.get(field)
        if isinstance(value, str) and value.strip():
            out[field] = value.strip()[:120]
    page = raw.get("page")
    if isinstance(page, int) and not isinstance(page, bool) and 0 <= page <= 100_000:
        out["page"] = page
    return out





class SentenceMiningModule:
    def __init__(self):
        # Setup MongoDB connection for sentence mining
        self.client = MongoClient("mongodb://localhost:27017/")
        self.sentence_mining_db = self.client["sentenceMining"]
        self.vocabulary_collection = self.sentence_mining_db["vocabulary"]

        # Initialize logging if needed
        logging.basicConfig(level=logging.INFO)  # Set logging level to INFO

    def register_routes(self, app):



        # Fixed: now upserts instead of always inserting - prevents duplicate entries on difficulty update
        @app.route("/f-api/v1/store-vocabulary-data", methods=["POST"])
        @token_required
        def store_vocabulary_data():
            data = request.json
            logging.debug(f"Incoming vocabulary data for store_vocabulary_data")


            # ---
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            # Access user information from the g object
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400
            
            
            # ---



            #user_id = data["userId"]
            user_id = user_sub

            vocabulary_original = data.get("vocabulary_original")
            p_tag = data.get("p_tag")
            s_tag = data.get("s_tag")
            source = _clean_source(data.get("source"))

            if not vocabulary_original:
                return jsonify({"error": "vocabulary_original is required"}), 400

            if data.get("lang") not in (None, "", "jp", "ja"):
                return jsonify({"error": "lang must be jp"}), 400

            try:
                # Check for existing document by userId + word + p_tag + s_tag.
                # A Chinese card left in a shared database shares spellings
                # (大学) and must never be merged into.
                existing = None
                if vocabulary_original and p_tag and s_tag:
                    existing = self.vocabulary_collection.find_one({
                        "userId": user_id,
                        "vocabulary_original": vocabulary_original,
                        "p_tag": p_tag,
                        "s_tag": s_tag,
                        "lang": {"$ne": "zh"},
                    })

                if existing:
                    # Update existing document instead of creating a duplicate
                    update_fields = {}
                    if "difficulty" in data:
                        update_fields["difficulty"] = data["difficulty"]
                    if "vocabulary_english" in data:
                        update_fields["vocabulary_english"] = data["vocabulary_english"]
                    if "vocabulary_simplified" in data:
                        update_fields["vocabulary_simplified"] = data["vocabulary_simplified"]
                    if "vocabulary_audio" in data:
                        update_fields["vocabulary_audio"] = data["vocabulary_audio"]
                    if "word_type" in data:
                        update_fields["word_type"] = data["word_type"]
                    if "notes" in data:
                        update_fields["notes"] = data["notes"]
                    if "lang" in data:
                        update_fields["lang"] = data["lang"]
                    if "card_kind" in data:
                        update_fields["card_kind"] = _card_kind(data)

                    # Merge sentences: append new ones that don't already exist
                    new_sentences = data.get("sentences", [])
                    existing_sentences = existing.get("sentences", [])
                    unique_new = [s for s in new_sentences if s not in existing_sentences]
                    
                    update_ops = {}
                    if update_fields:
                        update_ops["$set"] = update_fields
                    if unique_new:
                        update_ops["$push"] = {"sentences": {"$each": unique_new}}
                    if source:
                        update_ops["$addToSet"] = {"sources": source}

                    if update_ops:
                        self.vocabulary_collection.update_one(
                            {"_id": existing["_id"]},
                            update_ops
                        )
                        logging.info(f"Updated existing vocabulary '{vocabulary_original}' (set: {list(update_fields.keys())}, new sentences: {len(unique_new)})")
                    else:
                        logging.info(f"Vocabulary '{vocabulary_original}' already exists, no changes needed")

                    return jsonify({
                        "message": "Vocabulary data updated successfully",
                        "id": str(existing["_id"]),
                        "updated": True
                    }), 200

                # No existing document - insert new
                vocabulary_document = {
                    "difficulty": data.get("difficulty"),
                    "p_tag": p_tag,
                    "s_tag": s_tag,
                    "lang": data.get("lang"),
                    "sentences": data.get("sentences", []),
                    "userId": user_id,
                    "vocabulary_audio": data.get("vocabulary_audio"),
                    "vocabulary_english": data.get("vocabulary_english"),
                    "vocabulary_original": vocabulary_original,
                    "vocabulary_simplified": data.get("vocabulary_simplified"),
                    "word_type": data.get("word_type"),
                    "notes": data.get("notes", ""),
                    "card_kind": _card_kind(data),
                }
                if source:
                    vocabulary_document["sources"] = [source]

                insert_result = self.vocabulary_collection.insert_one(vocabulary_document)
                if insert_result.inserted_id:
                    logging.info("Vocabulary data stored successfully")
                    # The kanji of a word being learned are the next kanji
                    # to learn (one queue - modules/kanji_queue.py).
                    if data.get("difficulty") != "easy":
                        queue_word_kanji(user_id, vocabulary_original, data.get("lang"))
                    return jsonify({"message": "Vocabulary data stored successfully", "id": str(insert_result.inserted_id)}), 201
                else:
                    logging.error("Failed to store vocabulary data")
                    return jsonify({"error": "Failed to store data"}), 500
            except Exception:
                logging.exception("Error while inserting vocabulary data")
                return jsonify({"error": "Internal server error"}), 500

        # -------------------------------------------------------------------------------------
        # POST /f-api/v1/store-vocabulary-batch
        # A whole word list as flashcards in one request (the coding round's
        # glossary deck, ~130 words) instead of one request per word, which
        # would spend the learner's hourly API budget. The card is the one
        # store-vocabulary-data makes; Japanese only. A card the
        # learner already has is left exactly as it is (its notes and SRS).
        # -------------------------------------------------------------------------------------
        @app.route("/f-api/v1/store-vocabulary-batch", methods=["POST"])
        @token_required
        def store_vocabulary_batch():
            user_id = (g.get("user") or {}).get("sub")
            if not user_id:
                return jsonify({"error": "Invalid token payload"}), 400
            data = request.get_json(silent=True) or {}
            words, lang = data.get("words"), data.get("lang")
            p_tag, s_tag = data.get("p_tag"), data.get("s_tag")
            if lang != "jp" or not isinstance(words, list) or not 0 < len(words) <= MAX_VOCABULARY_BATCH:
                return jsonify({"error": "Send 1 to %d words" % MAX_VOCABULARY_BATCH}), 400
            if not all(isinstance(t, str) and 0 < len(t) <= 64 for t in (p_tag, s_tag)):
                return jsonify({"error": "p_tag and s_tag are required"}), 400
            notes = data.get("notes") if isinstance(data.get("notes"), str) else ""
            added = kept = 0
            try:
                for w in words:
                    original = w.get("vocabulary_original") if isinstance(w, dict) else None
                    if not isinstance(original, str) or not original.strip() or len(original) > 100:
                        continue
                    if self.vocabulary_collection.find_one(
                        {"userId": user_id, "vocabulary_original": original, "p_tag": p_tag, "s_tag": s_tag, "lang": {"$ne": "zh"}},
                        {"_id": 1},
                    ):
                        kept += 1
                        continue
                    english, simplified = w.get("vocabulary_english"), w.get("vocabulary_simplified")
                    self.vocabulary_collection.insert_one({
                        "difficulty": None,
                        "p_tag": p_tag,
                        "s_tag": s_tag,
                        "lang": lang,
                        "sentences": [],
                        "userId": user_id,
                        "vocabulary_audio": None,
                        "vocabulary_english": english[:500] if isinstance(english, str) else "",
                        "vocabulary_original": original,
                        "vocabulary_simplified": simplified[:200] if isinstance(simplified, str) and simplified else original,
                        "word_type": None,
                        "notes": notes[:200],
                    })
                    queue_word_kanji(user_id, original, lang)
                    added += 1
            except Exception:
                logging.exception("Error while storing a vocabulary batch")
                return jsonify({"error": "Internal server error", "added": added, "kept": kept}), 500
            return jsonify({"added": added, "kept": kept}), 200



        # ------------------------Custom mined vocabulary (+ sentences) ---------------------------------------- #
        # is used also for vocab cards

        # -------------------------------------------------------------------------------------
        # GET Endpoint
        # Fetch user-specific vocabulary data and return `id`
        #
        # Example curl:
        # curl -X GET -H "Content-Type: application/json" \
        # "http://localhost:5100/f-api/v1/text-parser-words?userId=testUser&collectionName=vocabulary&p_tag=sentence_mining&s_tag=verbs-1"
        # -------------------------------------------------------------------------------------
        @app.route("/f-api/v1/text-parser-words", methods=["GET"])
        @token_required
        def get_vocabulary():
            logging.info("Processing GET request for /f-api/v1/text-parser-words")
            try:
                data = request.args.to_dict()
                logging.info(f"Query string data: {data}")


                # ---
                if request.method == "OPTIONS":
                    return jsonify({"message": "Preflight OK"}), 200

                # Access user information from the g object
                payload = g.get("user", {})
                user_sub = payload.get("sub")

                if not user_sub:
                    logger.warning("Required user information is missing in the token payload.")
                    return jsonify({"error": "Invalid token payload"}), 400
                # ---




                #user_id = data.get("userId")
                user_id = user_sub




                collection_name = data.get("collectionName")
                p_tag = data.get("p_tag")
                s_tag = data.get("s_tag")
                video_url_filter = data.get("videoUrl")  # Optional filter to limit results to a specific video
                limit = data.get("limit")  # Optional: limit number of cards returned (for study sessions)
                page = data.get("page")  # Optional: page number for pagination (1-indexed)
                per_page = data.get("per_page")  # Optional: items per page (default 50, max 200)
                lang = data.get("lang")  # Optional: "jp"

                if not all([user_id, collection_name, p_tag, s_tag]):
                    logging.error("Missing required parameters in GET request")
                    return jsonify({"error": "Missing required parameters"}), 400

                # s_tag accepts a comma-separated list so merged decks (e.g.
                # the four text-parser buckets) can be fetched in one call.
                s_tag_filter = (
                    {"$in": [t for t in s_tag.split(",") if t]}
                    if "," in s_tag
                    else s_tag
                )
                query_filter = {"userId": user_id, "p_tag": p_tag, "s_tag": s_tag_filter}
                if lang and lang not in ("jp", "ja"):
                    return jsonify({"error": "lang must be jp"}), 400
                # Japanese cards, including those mined before the lang field
                # existed. Foreign cards left in a shared database (a Chinese
                # 大学 especially) never appear.
                query_filter["lang"] = {"$nin": ["zh", "ko", "kr"]}

                # Get total count for pagination metadata
                total_count = self.vocabulary_collection.count_documents(query_filter)

                # Determine if we're using pagination mode (page param present)
                use_pagination = page is not None
                skip_count = 0
                page_size = 50  # default

                if use_pagination:
                    try:
                        page_int = max(1, int(page))
                        page_size = min(200, max(1, int(per_page))) if per_page else 50
                        skip_count = (page_int - 1) * page_size
                    except (ValueError, TypeError):
                        page_int = 1
                        skip_count = 0

                logging.info("Fetching user-specific vocabulary data")

                if use_pagination:
                    # Paginated mode: sort by _id descending (newest first), skip & limit
                    user_vocabulary = list(
                        self.vocabulary_collection.find(query_filter)
                        .sort("_id", -1)
                        .skip(skip_count)
                        .limit(page_size)
                    )
                else:
                    # Legacy mode: return all records
                    user_vocabulary = list(
                        self.vocabulary_collection.find(query_filter)
                    )

                def _extract_youtube_id(url: str) -> str:
                    try:
                        if not url:
                            return ""
                        parsed = urlparse(url)
                        if parsed.netloc in ("youtu.be", "www.youtu.be"):
                            # e.g., https://youtu.be/<id>
                            return parsed.path.lstrip("/")
                        if parsed.netloc in ("youtube.com", "www.youtube.com", "m.youtube.com"):
                            qs = parse_qs(parsed.query)
                            return (qs.get("v", [""])[0])
                        return ""
                    except Exception:
                        return ""

                def _extract_video_id(url: str) -> str:
                    """Extract a video identifier from YouTube or Netflix URLs."""
                    try:
                        if not url:
                            return ""
                        parsed = urlparse(url)
                        # YouTube URLs
                        if parsed.netloc in ("youtu.be", "www.youtu.be"):
                            return "yt:" + parsed.path.lstrip("/")
                        if parsed.netloc in ("youtube.com", "www.youtube.com", "m.youtube.com"):
                            qs = parse_qs(parsed.query)
                            vid = qs.get("v", [""])[0]
                            return "yt:" + vid if vid else ""
                        # Netflix URLs - e.g. https://www.netflix.com/watch/81625154
                        if parsed.netloc in ("netflix.com", "www.netflix.com"):
                            parts = parsed.path.strip("/").split("/")
                            if len(parts) >= 2 and parts[0] == "watch":
                                return "nf:" + parts[1]
                        # Disney+ URLs - e.g. https://www.disneyplus.com/play/<uuid>
                        if parsed.netloc in ("disneyplus.com", "www.disneyplus.com", "apps.disneyplus.com"):
                            parts = parsed.path.strip("/").split("/")
                            if "play" in parts:
                                idx = parts.index("play")
                                if idx + 1 < len(parts):
                                    return "dp:" + parts[idx + 1]
                            if "video" in parts:
                                idx = parts.index("video")
                                if idx + 1 < len(parts):
                                    return "dp:" + parts[idx + 1]
                        return ""
                    except Exception:
                        return ""
                transformed_data = []
                for vocab in user_vocabulary:
                    # Build sentences list first, then apply optional video URL filtering
                    sentences_list = [
                        {
                            "sentence_original": sentence.get("sentence_original", ""),
                            "sentence_simplified": sentence.get("sentence_simplified", ""),
                            "sentence_romaji": sentence.get("sentence_romaji", ""),
                            "sentence_english": sentence.get("sentence_english", ""),
                            "sentence_audio": sentence.get("sentence_audio", ""),
                            "sentence_picture": sentence.get("sentence_picture", ""),
                            **({key: sentence[key] for key in ("source_url", "source_title") if key in sentence}),
                            "videoUrl": sentence.get("videoUrl", ""),
                            "startTime": sentence.get("startTime", 0)
                        }
                        for sentence in vocab.get("sentences", [])
                    ]

                    if video_url_filter:
                        filter_id = _extract_video_id(video_url_filter) or _extract_youtube_id(video_url_filter)
                        sentences_list = [
                            s for s in sentences_list
                            if (_extract_video_id(s.get("videoUrl", "")) or _extract_youtube_id(s.get("videoUrl", ""))) == filter_id
                        ]

                    # If filtering is enabled and this vocab has no matching sentences, skip it
                    if video_url_filter and not sentences_list:
                        continue

                    question = {
                        "id": str(vocab["_id"]),
                        "vocabulary_original": vocab.get("vocabulary_original", ""),
                        "vocabulary_simplified": vocab.get("vocabulary_simplified", ""),
                        "vocabulary_english": vocab.get("vocabulary_english", ""),
                        "vocabulary_audio": vocab.get("vocabulary_audio", ""),
                        "word_type": vocab.get("word_type", ""),
                        "notes": vocab.get("notes", ""),
                        "difficulty": vocab.get("difficulty", "unknown"),
                        "status": vocab.get("status", "unknown"),
                        "p_tag": vocab.get("p_tag", ""),
                        "s_tag": vocab.get("s_tag", ""),
                        "sentences": sentences_list,
                    }
                    transformed_data.append(question)

                # If limit is specified, randomize and truncate for study sessions
                if limit:
                    import random
                    try:
                        limit_int = int(limit)
                        if limit_int > 0 and len(transformed_data) > limit_int:
                            random.shuffle(transformed_data)
                            transformed_data = transformed_data[:limit_int]
                    except (ValueError, TypeError):
                        pass  # Ignore invalid limit values

                logging.info(f"Returning {len(transformed_data)} words (limit={limit})")
                
                response_data = {"words": transformed_data, "total": total_count}
                
                # Add pagination metadata when in pagination mode
                if use_pagination:
                    import math
                    total_pages = math.ceil(total_count / page_size) if page_size > 0 else 1
                    response_data["pagination"] = {
                        "page": page_int,
                        "per_page": page_size,
                        "total": total_count,
                        "total_pages": total_pages,
                        "has_next": page_int < total_pages,
                        "has_prev": page_int > 1,
                    }
                
                return jsonify(response_data), 200

            except Exception:
                logging.exception("An error occurred while processing the GET request")
                return jsonify({"error": "Internal server error"}), 500


        # -------------------------------------------------------------------------------------
        # POST Endpoint
        # Create new vocabulary records (unchanged)
        #
        # Example curl:
        # curl -X POST -H "Content-Type: application/json" \
        # -d '{
        #   "userId": "testUser",
        #   "difficulty": "easy",
        #   "collectionName": "vocabulary",
        #   "vocabulary_original": "紹介",
        #   "p_tag": "sentence_mining",
        #   "s_tag": "verbs-1"
        # }' "http://localhost:5100/f-api/v1/text-parser-words"
        # -------------------------------------------------------------------------------------
        @app.route("/f-api/v1/text-parser-words", methods=["POST"])
        @token_required
        def create_vocabulary_record():
            logging.info("Processing POST request for /f-api/v1/text-parser-words")



            # ---
            if request.method == "OPTIONS":
                return jsonify({"message": "Preflight OK"}), 200

            # Access user information from the g object
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400
            # ---


            try:
                data = request.json
                logging.info(f"Request data: {data}")

                #user_id = data.get("userId")
                user_id = user_sub
                collection_name = data.get("collectionName")
                vocabulary_original = data.get("vocabulary_original")
                p_tag = data.get("p_tag")
                s_tag = data.get("s_tag")
                lang = data.get("lang")
                if lang not in (None, "", "jp", "ja"):
                    return jsonify({"error": "lang must be jp"}), 400
                # "unknown" (not "") - the SRS new-card filter classifies by
                # difficulty; "" matched neither new nor due, leaving mined
                # cards invisible to the review queue forever.
                difficulty = data.get("difficulty") or "unknown"
                status = data.get("status", "unknown")
                vocabulary_simplified = data.get("vocabulary_simplified", "")
                vocabulary_english = data.get("vocabulary_english", "")
                vocabulary_audio = data.get("vocabulary_audio", "")
                word_type = data.get("word_type", "")
                notes = data.get("notes", "")
                sentences = data.get("sentences", [])

                if not all([user_id, collection_name, p_tag, s_tag, vocabulary_original]):
                    logging.error("Missing required parameters in POST request")
                    return jsonify({"error": "Missing required parameters"}), 400

                # Validate sentence_picture sizes
                pic_err = _validate_sentences_pictures(sentences)
                if pic_err:
                    logging.error(f"Picture validation failed: {pic_err}")
                    return jsonify({"error": pic_err}), 413

                # Check for duplicate: same user + word + p_tag + s_tag, never
                # a Chinese card left in a shared database (大学 is in both).
                existing = self.vocabulary_collection.find_one({
                    "userId": user_id,
                    "vocabulary_original": vocabulary_original,
                    "p_tag": p_tag,
                    "s_tag": s_tag,
                    "lang": {"$ne": "zh"},
                })

                if existing:
                    # Word already exists - append new sentences instead of creating a duplicate
                    existing_sentences = existing.get("sentences", [])
                    new_sentences = [s for s in sentences if s not in existing_sentences]
                    if new_sentences:
                        self.vocabulary_collection.update_one(
                            {"_id": existing["_id"]},
                            {"$push": {"sentences": {"$each": new_sentences}}}
                        )
                        logging.info(f"Appended {len(new_sentences)} new sentence(s) to existing word '{vocabulary_original}'")
                    else:
                        logging.info(f"Word '{vocabulary_original}' already exists with same sentences, skipping")
                    return jsonify({
                        "message": "Word already exists, sentences merged",
                        "id": str(existing["_id"]),
                        "merged": True
                    }), 200

                doc = {
                    "userId": user_id,
                    "collection_name": collection_name,
                    "vocabulary_original": vocabulary_original,
                    "p_tag": p_tag,
                    "s_tag": s_tag,
                    "lang": lang,
                    "difficulty": difficulty,
                    "status": status,
                    "vocabulary_simplified": vocabulary_simplified,
                    "vocabulary_english": vocabulary_english,
                    "vocabulary_audio": vocabulary_audio,
                    "word_type": word_type,
                    "notes": notes,
                    "sentences": sentences
                }

                result = self.vocabulary_collection.insert_one(doc)
                logging.info("Document inserted successfully")
                if difficulty != "easy" and status != "known":
                    queue_word_kanji(user_id, vocabulary_original, lang)
                return jsonify({"message": "Document inserted successfully", "id": str(result.inserted_id)}), 201

            except Exception:
                logging.exception("An error occurred while processing the POST request")
                return jsonify({"error": "Internal server error"}), 500


        # -------------------------------------------------------------------------------------
        # PATCH Endpoint
        # Update an existing vocabulary record by its ID
        #
        # Example curl:
        # curl -X PATCH -H "Content-Type: application/json" \
        # -d '{"difficulty": "medium"}' \
        # "http://localhost:5100/f-api/v1/text-parser-words/INSERT_RECORD_ID_HERE"
        # -------------------------------------------------------------------------------------
        @app.route("/f-api/v1/text-parser-words/<string:record_id>", methods=["PATCH"])
        @token_required
        def update_vocabulary_record(record_id):
            logging.info(f"Processing PATCH request for /f-api/v1/text-parser-words/{record_id}")

            # --- Ownership guard: the request's user ---
            payload = g.get("user", {})
            user_sub = payload.get("sub")

            if not user_sub:
                logger.warning("Required user information is missing in the token payload.")
                return jsonify({"error": "Invalid token payload"}), 400
            # ---

            try:
                data = request.json
                logging.info(f"Request data for PATCH: {data}")

                # Convert record_id to ObjectId and scope to the authenticated user
                from bson import ObjectId
                filter_query = {"_id": ObjectId(record_id), "userId": user_sub}

                # Allow partial updates for multiple fields
                update_doc = {"$set": {}}

                # Editable fields
                if "difficulty" in data:
                    update_doc["$set"]["difficulty"] = data["difficulty"]
                    # A review rating also advances the stage-based SRS
                    # ladder, same as static-deck cards - this is what makes
                    # mined cards show up as due and in the review queue.
                    if data["difficulty"] in ("easy", "medium", "hard"):
                        existing = self.vocabulary_collection.find_one(filter_query)
                        if existing:
                            update_doc["$set"].update(
                                srs_fields_for_rating(existing, data["difficulty"])
                            )
                if "notes" in data:
                    update_doc["$set"]["notes"] = data["notes"]
                if "vocabulary_english" in data:
                    update_doc["$set"]["vocabulary_english"] = data["vocabulary_english"]
                if "vocabulary_simplified" in data:
                    update_doc["$set"]["vocabulary_simplified"] = data["vocabulary_simplified"]
                if "sentences" in data:
                    # Validate sentence_picture sizes before updating
                    pic_err = _validate_sentences_pictures(data["sentences"])
                    if pic_err:
                        logging.error(f"Picture validation failed: {pic_err}")
                        return jsonify({"error": pic_err}), 413
                    update_doc["$set"]["sentences"] = data["sentences"]
                if "status" in data:
                    update_doc["$set"]["status"] = data["status"]

                result = self.vocabulary_collection.update_one(filter_query, update_doc)

                if result.matched_count == 0:
                    logging.error(f"No document found with id {record_id}")
                    return jsonify({"error": "Document not found"}), 404

                logging.info("Document updated successfully")
                return jsonify({"message": "Document updated successfully"}), 200

            except Exception:
                logging.exception("An error occurred while processing the PATCH request")
                return jsonify({"error": "Internal server error"}), 500





        # -------------------------------------------------------------------------------------
        # DELETE Endpoint
        # Delete a vocabulary record by its id
        #
        # Example curl:
        # curl -X DELETE -H "Content-Type: application/json" -d '{
        #   "userId": "testUser",
        #   "id": "64bdfsomeObjectIdValue",
        #   "collectionName": "vocabulary",
        #   "p_tag": "sentence_mining",
        #   "s_tag": "verbs-1"
        # }' "http://localhost:5100/f-api/v1/text-parser-words"
        # -------------------------------------------------------------------------------------
        @app.route("/f-api/v1/text-parser-words", methods=["DELETE"])
        @token_required
        def delete_vocabulary():
            logging.info("Processing DELETE request for /f-api/v1/text-parser-words")
            try:
                data = request.json
                logging.info(f"Request data: {data}")



                # ---
                if request.method == "OPTIONS":
                    return jsonify({"message": "Preflight OK"}), 200

                # Access user information from the g object
                payload = g.get("user", {})
                user_sub = payload.get("sub")

                if not user_sub:
                    logger.warning("Required user information is missing in the token payload.")
                    return jsonify({"error": "Invalid token payload"}), 400
                # ---


                #user_id = data.get("userId")
                user_id = user_sub


                collection_name = data.get("collectionName")
                p_tag = data.get("p_tag")
                s_tag = data.get("s_tag")
                vocab_id = data.get("id")

                if not all([user_id, collection_name, p_tag, s_tag, vocab_id]):
                    logging.error("Missing required parameters in DELETE request")
                    return jsonify({"error": "Missing required parameters"}), 400

                logging.info("Deleting vocabulary from the collection")
                # _id is unique and userId scopes ownership; also matching
                # p_tag/s_tag made deletes 404 whenever a client guessed the
                # tags wrong. The tags stay required in the body (unchanged
                # API contract) but no longer gate the delete.
                result = self.vocabulary_collection.delete_one(
                    {
                        "_id": ObjectId(vocab_id),
                        "userId": user_id,
                    }
                )

                if result.deleted_count == 0:
                    logging.error("No matching document found for deletion")
                    return jsonify({"error": "No matching document found"}), 404

                logging.info("Vocabulary deleted successfully")
                return jsonify({"message": "Vocabulary deleted successfully"}), 200

            except Exception:
                logging.exception("An error occurred while processing the DELETE request")
                return jsonify({"error": "Internal server error"}), 500


        # -------------------------------------------------------------------------------------
        # STATS Endpoint
        # Returns mining statistics for the authenticated user:
        #   - Total words, words by JLPT level, words by collection
        #   - Daily mining counts for the last 30 days (streak data)
        #   - Top videos by mined word count
        #
        # Example curl:
        # curl -X GET -H "Authorization: Bearer <token>" \
        # "http://localhost:5100/f-api/v1/mining-stats"
        # -------------------------------------------------------------------------------------
        @app.route("/f-api/v1/mining-stats", methods=["GET"])
        @token_required
        def get_mining_stats():
            logging.info("Processing GET request for /f-api/v1/mining-stats")
            try:
                payload = g.get("user", {})
                user_sub = payload.get("sub")

                if not user_sub:
                    return jsonify({"error": "Invalid token payload"}), 400

                # ?lang=ja|ko|zh: one study language's mined cards (the
                # flashcards study_lang_filter rules - lang-less legacy cards
                # are Japanese). No lang: every mined card, as before.
                user_filter = {"userId": user_sub}
                if request.args.get("lang"):
                    study_lang = normalize_study_lang(request.args.get("lang"))
                    if study_lang is None:
                        return jsonify({"error": "lang must be ja, ko or zh"}), 400
                    user_filter = {"$and": [user_filter, study_lang_filter("mining", study_lang)]}

                # Total word count
                total_words = self.vocabulary_collection.count_documents(user_filter)

                # Words by s_tag (collection)
                pipeline_by_collection = [
                    {"$match": user_filter},
                    {"$group": {"_id": "$s_tag", "count": {"$sum": 1}}},
                    {"$sort": {"count": -1}},
                ]
                by_collection = {
                    doc["_id"]: doc["count"]
                    for doc in self.vocabulary_collection.aggregate(pipeline_by_collection)
                    if doc["_id"]
                }

                # Words by difficulty
                pipeline_by_difficulty = [
                    {"$match": user_filter},
                    {"$group": {"_id": "$difficulty", "count": {"$sum": 1}}},
                ]
                by_difficulty = {
                    (doc["_id"] or "unknown"): doc["count"]
                    for doc in self.vocabulary_collection.aggregate(pipeline_by_difficulty)
                }

                # JLPT distribution - extract from notes field
                # Notes format examples:
                #   "Source | Title | N3"
                #   "Mined from YouTube | Video: Title | JLPT: N3"
                pipeline_all = [
                    {"$match": user_filter},
                    {"$project": {"notes": 1, "_id": 1}},
                ]
                jlpt_counts = {"N5": 0, "N4": 0, "N3": 0, "N2": 0, "N1": 0, "unknown": 0}
                for doc in self.vocabulary_collection.aggregate(pipeline_all):
                    notes = doc.get("notes", "")
                    found = False
                    for level in ["N1", "N2", "N3", "N4", "N5"]:
                        if level in notes:
                            jlpt_counts[level] += 1
                            found = True
                            break
                    if not found:
                        jlpt_counts["unknown"] += 1

                # Daily mining counts for last 30 days (using ObjectId timestamp)
                from datetime import timedelta
                today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
                thirty_days_ago = today - timedelta(days=30)
                # ObjectId encodes creation timestamp; create a boundary ObjectId
                boundary_oid = ObjectId.from_datetime(thirty_days_ago)

                pipeline_daily = [
                    {"$match": {**user_filter, "_id": {"$gte": boundary_oid}}},
                    {"$project": {
                        "date": {"$dateToString": {
                            "format": "%Y-%m-%d",
                            "date": {"$toDate": "$_id"}
                        }}
                    }},
                    {"$group": {"_id": "$date", "count": {"$sum": 1}}},
                    {"$sort": {"_id": 1}},
                ]
                daily_raw = {
                    doc["_id"]: doc["count"]
                    for doc in self.vocabulary_collection.aggregate(pipeline_daily)
                }
                # Fill in zeros for days with no activity
                daily_counts = []
                for i in range(31):
                    day = (thirty_days_ago + timedelta(days=i)).strftime("%Y-%m-%d")
                    daily_counts.append({"date": day, "count": daily_raw.get(day, 0)})

                # Current streak (consecutive days ending today or yesterday)
                today_str = today.strftime("%Y-%m-%d")
                yesterday_str = (today - timedelta(days=1)).strftime("%Y-%m-%d")
                streak = 0
                # Check if user mined today or yesterday to start counting
                check_date = today
                if daily_raw.get(today_str, 0) > 0:
                    check_date = today
                elif daily_raw.get(yesterday_str, 0) > 0:
                    check_date = today - timedelta(days=1)
                else:
                    streak = 0
                    check_date = None

                if check_date:
                    for i in range(31):
                        day_str = (check_date - timedelta(days=i)).strftime("%Y-%m-%d")
                        if daily_raw.get(day_str, 0) > 0:
                            streak += 1
                        else:
                            break

                # Top videos (by number of words mined from each)
                pipeline_videos = [
                    {"$match": user_filter},
                    {"$unwind": "$sentences"},
                    {"$match": {"sentences.videoUrl": {"$ne": ""}}},
                    {"$group": {
                        "_id": "$sentences.videoUrl",
                        "word_count": {"$addToSet": "$vocabulary_original"},
                        "notes_sample": {"$first": "$notes"},
                    }},
                    {"$project": {
                        "videoUrl": "$_id",
                        "word_count": {"$size": "$word_count"},
                        "notes_sample": 1,
                    }},
                    {"$sort": {"word_count": -1}},
                    {"$limit": 10},
                ]
                top_videos = []
                for doc in self.vocabulary_collection.aggregate(pipeline_videos):
                    top_videos.append({
                        "videoUrl": doc.get("videoUrl", ""),
                        "word_count": doc.get("word_count", 0),
                        "notes": doc.get("notes_sample", ""),
                    })

                # Words mined today
                today_boundary = ObjectId.from_datetime(today)
                words_today = self.vocabulary_collection.count_documents(
                    {**user_filter, "_id": {"$gte": today_boundary}}
                )

                stats = {
                    "total_words": total_words,
                    "words_today": words_today,
                    "streak": streak,
                    "by_collection": by_collection,
                    "by_difficulty": by_difficulty,
                    "jlpt_distribution": jlpt_counts,
                    "daily_counts": daily_counts,
                    "top_videos": top_videos,
                }

                logging.info(f"Returning mining stats: {total_words} total, {words_today} today, {streak}-day streak")
                return jsonify(stats), 200

            except Exception:
                logging.exception("An error occurred while processing mining stats")
                return jsonify({"error": "Internal server error"}), 500

