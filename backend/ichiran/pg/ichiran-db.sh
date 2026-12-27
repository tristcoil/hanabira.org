echo "========================="
echo "Starting ichiran DB init!"
echo "========================="

createdb -E 'UTF8' -l 'ja_JP.utf8' -T template0 jmdict
set +e
pg_restore -d jmdict /ichiran.pgdump --no-owner --no-privileges

# Indexes ichiran's lookups need; the upstream dump does not carry them.
psql -d jmdict -v ON_ERROR_STOP=1 <<'SQL'
CREATE INDEX IF NOT EXISTS kanji_text_text_index ON kanji_text (text);
CREATE INDEX IF NOT EXISTS sense_seq_index ON sense (seq);
CREATE INDEX IF NOT EXISTS sense_prop_sense_id_tag_index ON sense_prop (sense_id, tag);
CREATE INDEX IF NOT EXISTS sense_prop_tag_text_index ON sense_prop (tag, text);
CREATE INDEX IF NOT EXISTS sense_prop_seq_tag_text_index ON sense_prop (seq, tag, text);
CREATE INDEX IF NOT EXISTS restricted_readings_seq_reading_index ON restricted_readings (seq, reading);
ANALYZE;
SQL

echo "========================="
echo "Finished ichiran DB init!"
echo "========================="