# Hanabira.org - Your Path to Japanese Comprehension
## Community Edition: Free, Open-Source, Self-Hosted

[**Hanabira.org**](https://hanabira.org) is a free, open-source Japanese learning platform that helps you prepare for JLPT N5-N1. Its tools range from text parsing and grammar explanations to YouTube immersion and SRS flashcards.

This repository is the **Hanabira Community Edition**, a lean build of Hanabira for running on your own laptop or server. It is Japanese-only, has no accounts or payments, and keeps all your data on your own machine.

Tech stack: Next.js 16, React 19, Tailwind CSS, MongoDB, Express, Flask, Docker.

- Hanabira code: **MIT License**. The code is provided "as is", without any warranty. Use at your own risk.
- In-house Hanabira content: **Creative Commons**. Please credit hanabira.org as the source.
- Hanabira also ships third-party dictionaries, data, audio and software under their own licenses. See [Licenses and third-party content](#licenses-and-third-party-content).

In-house content can also be found here:
[Hanabira.org content](https://github.com/tristcoil/hanabira.org-japanese-content)


## Features

- **YouTube Immersion** - Learn from videos with interactive Japanese and English subtitles.
- **Text Parser** - Split and tokenize your own texts, with readings and dictionary lookups.
- **Grammar Explanations** - Short, clear JLPT grammar points with examples.
- **Sentence Analyzer and Word Relations** - Graphs of sentence structure and of related words, such as synonyms.
- **SRS Flashcards** - Spaced-repetition kanji, vocabulary and grammar cards with audio.
- **Vocabulary and Sentence Mining** - Save new words and sentences while you read and watch.
- **Kanji tools** - Kanji dashboard, mnemonics and a drawing canvas.
- **Readers** - EPUB, manga and light novel readers, with optional OCR for manga and novel pages.


## Screenshots

### Hanabira Project
![Hanabira Project Screenshot](docs/screenshots/hanabira_landing.png)

### Text Parser
![Text Parser Screenshot](docs/screenshots/hanabira_text_parser_tokenization.png)

### YouTube Immersion
![YouTube Immersion Screenshot](docs/screenshots/hanabira_youtube_parser.png)

### Grammar Graph
![Grammar Graph Screenshot](docs/screenshots/hanabira_grammar_graph.png)

### Grammar Explanations
![Grammar Explanations Screenshot](docs/screenshots/hanabira_grammar.png)

### Word Relations
![Word Relations Screenshot](docs/screenshots/hanabira_word_relations.png)


## Self-Hosting

Hanabira runs on your laptop or server with Docker and Docker Compose.

### Quick start: prebuilt images (recommended)

```bash
git clone https://github.com/tristcoil/hanabira.org.git
cd hanabira.org
docker compose pull
docker compose up
```

The images are on Docker Hub as `coil/hanabira.org:ce-<version>-<service>`. Each release of this repository pins its own image version in `docker-compose.yml`, so the code and the images always match. The download is about 2.6 GB (4.5 GB with the optional OCR). The prebuilt images include all the audio.

After a minute or two, Hanabira is available at:
http://localhost:8888/

The very first start takes longer: the Japanese segmenter, ichiran, needs 10-15 minutes or more to load its dictionary. The rest of the site works in the meantime. See [Ichiran](#ichiran-high-quality-japanese-segmentation).

This is the only port Hanabira opens, and only on your own machine (`127.0.0.1`), so nothing is exposed to your network. The other services are reachable only inside Docker.

If the site does not load, check that all containers are running and healthy (`docker compose ps`), then clear your browser cache.

Translation and AI features need your own API keys, see [API keys](#api-keys-optional). Everything else works without them.

### API keys (optional)

Translation uses [DeepL](https://www.deepl.com/pro-api), the AI features use [OpenAI](https://platform.openai.com/api-keys). To turn them on, create your own `.env` file next to `docker-compose.yml`:

```bash
[ -e .env ] || cp .env.example .env     # keeps an existing .env
chmod 600 .env                          # only you can read it
```

Open `.env` in a text editor and fill in one or both keys:

```bash
DEEPL_API_KEY=your-deepl-key
OPENAI_API_KEY=your-openai-key
```

Then run `docker compose up -d` to apply the change. If you have a paid DeepL plan, also set `DEEPL_API_URL=https://api.deepl.com/v2/translate`.

Git ignores `.env`, so your keys are not committed, and they are never copied into the Docker images. Do not put real keys in `.env.example` or any other file in the repository. The other optional settings (email reminders, browser push, YouTube proxy) go into the same file.

**Upgrading from an earlier release:** API keys used to be in `config_dummy.json`. They still work there, but git tracks that file, so a commit could publish them. Move them to `.env`, then run `git checkout config_dummy.json` to restore the original file.

### Updating

```bash
git pull
docker compose pull
docker compose up -d --remove-orphans
```

`--remove-orphans` removes containers of services that a new release no longer has. Coming from v0.3.8 or older you need it: the old `nginx` container would otherwise keep port 8888, and the start fails with "port is already allocated". If that already happened, run `docker compose down --remove-orphans`, then `docker compose up -d`; your data is not affected.

Your data in `./user_db` is kept (see [Your data and upgrades](#your-data-and-upgrades)).

### Building the images yourself

If you prefer not to run prebuilt images, you can build every image from this repository. A plain `git clone` is enough: the build and the app work without any extra downloads. A few large optional data files are not in the repository; without them some features are missing (see [Optional data](#optional-data-for-self-built-images)).

**Prerequisites**

- Git, to clone the repository.
- Docker Engine 23 or newer (BuildKit is its default builder) with Docker Compose v2.17 or newer (`docker compose version`). Docker Desktop on macOS and Windows meets both. The legacy `docker-compose` v1 does not work.
- An internet connection during the build. The images start from official base images on Docker Hub (`ubuntu`, `debian`, `alpine`, `node`, `python`, `postgres`, `mongo`) and install packages from the Ubuntu/Debian/Alpine repositories, npm and PyPI. Nothing is downloaded from Hanabira's own Docker Hub images.
- About 20 GB of free disk space for the images and the build cache (30 GB with OCR), plus up to 5 GB for ichiran's database.
- The same machine requirements as the prebuilt images (see [Requirements](#requirements)).

**Steps**

```bash
git clone https://github.com/tristcoil/hanabira.org.git
cd hanabira.org

# Give your images a local name, so Docker Compose never pulls the prebuilt ones
[ -e .env ] || cp .env.example .env
echo 'HANABIRA_IMAGE=hanabira-local' >> .env

# Optional: add the data files described below, before you build

docker compose build                # add --profile ocr to also build the OCR image
docker compose up -d                # add --profile ocr to also start it
```

`HANABIRA_IMAGE` matters: with the default name, `docker compose up` downloads the prebuilt images from Docker Hub whenever they are newer than or missing from your machine, for example after a `git pull`. With a local name, Compose always builds from your copy of the code instead. You can also skip `.env` and pass the name on the command line: `HANABIRA_IMAGE=hanabira-local docker compose up -d --build`.

To update a self-built install:

```bash
git pull
docker compose build
docker compose up -d --remove-orphans
```

The first build takes about 10-20 minutes. With the full audio folders it takes up to an hour, because the build also makes smaller copies of all the clips (32 kbit/s MP3, see `backend/audio-tools`); your originals are not changed. Later builds reuse them.

Do not delete the empty `backend/dictionary/jitendex_audio/` folder: the build expects it, even when it holds no audio.

#### Optional data for self-built images

Some large data files are not part of this repository. The prebuilt images contain all of them. Self-built images work without them, but the features listed here will be missing. The services start normally and return "not found" for the missing data.

| Data | Folder | Size | Without it | Where to get it |
|---|---|---|---|---|
| KANJIDIC2, as JSON | `backend/dictionary/kanjidic/kanjidic2.json` | 14 MB | No kanji readings and meanings in the dictionary | [EDRDG](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) |
| KanjiVG stroke order drawings | `backend/dictionary/kvg-kanji/` | 76 MB | No stroke order | [KanjiVG](https://github.com/KanjiVG/kanjivg) |
| Word pronunciation | `backend/dictionary/jitendex_audio/` | 2.6 GB | No recorded audio for dictionary words | Generate it with a text-to-speech tool such as [gTTS](https://github.com/pndurette/gTTS), one `v_<word>.mp3` per word |
| Vocabulary, sentence and lesson audio | `frontend-next-16/public/audio/` | about 900 MB | No recorded audio in lessons and vocabulary lists | Included in the prebuilt images only |
| PDF and CSV downloads | `frontend-next-16/public/downloads/` | 42 MB | Download links do not work | Included in the prebuilt images only |

To get the two kanji datasets, run these commands in the repository folder before you build. They need `git`, `curl` and Python 3 with `venv` (on Debian/Ubuntu: `sudo apt install python3-venv`):

```bash
# KanjiVG: copy the SVG files
git clone --depth 1 https://github.com/KanjiVG/kanjivg /tmp/kanjivg
mkdir -p backend/dictionary/kvg-kanji
cp /tmp/kanjivg/kanji/*.svg backend/dictionary/kvg-kanji/

# KANJIDIC2: download the XML file and convert it to JSON
python3 -m venv /tmp/kanjidic && /tmp/kanjidic/bin/pip install xmltodict
mkdir -p backend/dictionary/kanjidic
curl -fL https://www.edrdg.org/kanjidic/kanjidic2.xml.gz | gunzip | /tmp/kanjidic/bin/python -c \
  "import sys, json, xmltodict; json.dump(xmltodict.parse(sys.stdin.buffer), sys.stdout, ensure_ascii=False)" \
  > backend/dictionary/kanjidic/kanjidic2.json
```

If you add data after building, rebuild the affected image: `docker compose up -d --build dictionary-db` for the kanji data and word audio, `docker compose up -d --build frontend-next` for `public/audio` and `public/downloads`.

### Requirements

- Docker with Docker Compose v2 (`docker compose`).
- An x86-64 (amd64) machine whose CPU supports AVX, which MongoDB requires; nearly every CPU from 2011 onwards does.
- Apple Silicon Macs run the amd64 images under emulation, which is slower. Native arm64 images are not provided yet.
- RAM and disk: see [Resource usage](#resource-usage).

Self-hosted Hanabira in a VirtualBox VM:
![Hanabira Self Hosted in Virtual Box VM](docs/screenshots/hanabira_vm.png)

### Your data and upgrades

Your data lives in `./user_db`, next to `docker-compose.yml`. Back up this folder to keep your progress.

When you upgrade, keep the same `./user_db` folder. This edition opens the data of earlier self-hosted releases (alpha, v0.3.6, v0.3.8) and migrates it automatically on the first start: SRS progress, mined words, texts, videos and login history all carry over. A backup is written to `./user_db/hanabira-backups/` before anything is changed. See [BACKWARD_COMPATIBILITY.md](BACKWARD_COMPATIBILITY.md) for details and for how to go back.

### Ichiran: high-quality Japanese segmentation

Japanese is written without spaces, so software has to work out where each word starts and ends. For this, Hanabira uses [ichiran](https://github.com/tshatrov/ichiran) by Timofei Shatrov, a high-quality Japanese segmenter. It splits sentences into words and gives their readings, dictionary meanings and conjugations.

That quality has a cost:

- **First start:** ichiran loads a large dictionary into its own PostgreSQL database. This took about 10 minutes on an SSD and can take longer on slower disks. It happens only once; later starts are much faster.
- **Disk:** the database takes up to about 5 GB in `./docker/pgdata`, on top of the Docker images. If you delete this folder, the dictionary is loaded again on the next start.
- **RAM and CPU:** ichiran and its database use about 100-350 MB of RAM together. Each sentence is analyzed in its own process (about 120 MB), so long texts and many requests at once need more.

Until ichiran is ready, word segmentation that depends on it does not work yet. To check, run `docker compose ps` and wait until `ichiran-main` is `healthy`. On a slow or busy machine the first start can take longer than the 15 minutes Docker waits, so `ichiran-main` may show `unhealthy` for a while; it turns `healthy` by itself once the load finishes.

### Optional: manga and light novel OCR

Text recognition for manga and light novel pages runs in a separate service. It is off by default because it needs about 1 GB of RAM. To enable it:

```bash
docker compose --profile ocr up -d
```

Without it, the readers still open; only "read this page" OCR is unavailable.


## Resource usage

Measured on the full stack (December 2026):

| | Default | With OCR (`--profile ocr`) |
|---|---|---|
| RAM in use, idle | ~1.9 GB | ~2.5 GB |
| RAM in use, peak | ~2.5 GB | ~3.6 GB |
| Download (images) | ~2.6 GB | ~4.5 GB |
| Disk (images, after download) | ~9 GB | ~15 GB |
| Disk (ichiran database) | up to ~5 GB | up to ~5 GB |

**Recommended:** 8 GB of RAM or more. Hanabira itself needs about 2.5 GB (3.6 GB with OCR); the rest is for your OS, browser and other apps. On macOS and Windows, Docker Desktop's VM adds its own overhead, so give Docker at least 4 GB (5 GB with OCR).

Every service has a memory limit (`mem_limit` in `docker-compose.yml`), so a service that misbehaves is restarted instead of freezing your machine. The embedded MongoDB databases cap their cache at 256 MB; for Hanabira's database you can change this with `MONGO_CACHE_GB`.

| Service | What it does | Typical RAM | Limit |
|---|---|---|---|
| `frontend-next` | Website (Next.js) | 100-210 MB | 768 MB |
| `flask-dynamic-db` | Your data: SRS, vocabulary, progress (Flask + MongoDB) | 300-540 MB | 1.5 GB |
| `express-db` | Static learning content: grammar, kanji, vocabulary | 230-350 MB | 768 MB |
| `dictionary-db` | Dictionary and Japanese tokenizer (JMdict, MeCab) | 770-950 MB | 1.5 GB |
| `express-llm` | Translation and AI features (DeepL / OpenAI, optional keys) | 50-70 MB | 512 MB |
| `ichiran-main` | High-quality word segmentation ([ichiran](#ichiran-high-quality-japanese-segmentation)) | 30-170 MB | 1.5 GB |
| `pg` | ichiran's dictionary database (PostgreSQL) | 50-180 MB | 768 MB |
| `mokuro-service` | Manga and novel OCR, **optional** | 0.6-1.1 GB | 2 GB |


## Contact

For more information, visit [Hanabira.org](https://www.hanabira.org).

Hanabira [Discord](https://discord.com/invite/afefVyfAkH)

Note: the Hanabira project develops in a private upstream repository. This public repository contains individual releases, not day-to-day development.


# Licenses and third-party content

## Hanabira

- **Code** in this repository: [MIT License](LICENSE).
- **In-house learning content** (grammar explanations, example sentences, lessons): Creative Commons. You may use it for free; please credit hanabira.org as the source.

The third-party content and software below keep their own licenses, even where they are bundled with Hanabira, including in the prebuilt Docker images. If you redistribute Hanabira or parts of it, follow the terms of each component you include.

## Dictionaries and language data

| Component | Used for | License |
|---|---|---|
| [JLPT vocabulary and kanji lists](http://www.tanos.co.uk/jlpt/), Jonathan Waller (tanos.co.uk) | JLPT vocabulary and kanji levels | [Creative Commons BY](http://www.tanos.co.uk/jlpt/) |
| [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html), EDRDG | Dictionary, via [jmdict-simplified](https://github.com/scriptin/jmdict-simplified) (code: MIT) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), [EDRDG Licence](https://www.edrdg.org/edrdg/licence.html) |
| [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project), EDRDG | Kanji dictionary | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), [EDRDG Licence](https://www.edrdg.org/edrdg/licence.html) |
| [KRADFILE / RADKFILE](https://www.edrdg.org/krad/kradinf.html), EDRDG | Kanji radical decomposition (KRADFILE2/RADKFILE2 are not used) | [EDRDG Licence](https://www.edrdg.org/edrdg/licence.html) |
| [KanjiVG](https://kanjivg.tagaini.net/), Ulrich Apel | Kanji stroke order | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Kanjium](https://github.com/mifunetoshiro/kanjium), mifunetoshiro | Pitch accent | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [FrequencyWords](https://github.com/hermitdave/FrequencyWords), Hermit Dave | Word frequency | Content: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); code: MIT |
| [Wikipedia: Kangxi radicals](https://en.wikipedia.org/wiki/Kangxi_radical) | Radical meanings | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

## Audio

| Component | Used for | Terms |
|---|---|---|
| [VOICEVOX](https://voicevox.hiroshiba.jp/): 波音リツ (Namine Ritsu), 九州そら (Kyushu Sora) | Vocabulary audio, voices "Ritsu" and "Sora" | Generated with VOICEVOX and used under each voice's terms of use. Credit: **VOICEVOX:波音リツ**, **VOICEVOX:九州そら** |
| Google Text-to-Speech | Vocabulary audio, voice "Google" | Generated with Google's TTS service, subject to its terms |
| Microsoft Azure Speech (Nanami) | Vocabulary audio, voice "Microsoft" | Generated with Microsoft's TTS service, subject to its terms |

## Japanese language software

| Component | Used for | License |
|---|---|---|
| [ichiran](https://github.com/tshatrov/ichiran), Timofei Shatrov | Word segmentation and readings | [MIT](backend/ichiran/image/src/LICENSE). Its database is built from JMdict and KANJIDIC (CC BY-SA 4.0); the Lisp libraries it uses (via Quicklisp) keep their own licenses |
| [MeCab](https://taku910.github.io/mecab/) | Tokenizer | GPL / LGPL / BSD (triple license) |
| MeCab JUMAN dictionary (`mecab-jumandic`) | Tokenizer dictionary | BSD-style license |
| [mecab-async](https://www.npmjs.com/package/mecab-async) | MeCab bindings for Node.js | MIT |
| [kuroshiro](https://github.com/hexenq/kuroshiro) | Kana / romaji conversion | MIT |
| [kuromoji.js](https://github.com/takuyaa/kuromoji.js) | Tokenizer for kuroshiro | Apache 2.0 (its bundled IPADIC dictionary: IPADIC license) |
| [chatgpt-subtitle-translator](https://github.com/Cerlancism/chatgpt-subtitle-translator), Chen Yu | AI subtitle translation (copy in `backend/express-llm/translator-core`) | [MIT](backend/express-llm/translator-core/LICENSE) |

## OCR (optional `ocr` profile)

These run in their own container (`mokuro-service`), which is off by default. Hanabira's own code does not link them; it calls the service over HTTP. The prebuilt OCR image contains the GPL-3.0 components as their unmodified Python source, as published on PyPI; the image is built from [backend/mokuro/Dockerfile](backend/mokuro/Dockerfile).

| Component | Used for | License |
|---|---|---|
| [mokuro](https://github.com/kha-white/mokuro) | Manga OCR pipeline | [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html) |
| [comic-text-detector](https://github.com/dmMaze/comic-text-detector) | Text detection in manga pages (used by mokuro) | GPL-3.0 |
| [manga-ocr](https://github.com/kha-white/manga-ocr) | Japanese text recognition, code and model | Apache 2.0 |
| [NDLOCR-Lite](https://github.com/ndl-lab/ndlocr-lite), National Diet Library, Japan | Light novel OCR | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [PyTorch](https://pytorch.org/) | Runs the OCR models | BSD-3-Clause |

## Platform

| Component | License |
|---|---|
| [MongoDB Community Server](https://www.mongodb.com/) | [Server Side Public License (SSPL) v1](https://www.mongodb.com/legal/licensing/server-side-public-license) |
| [PostgreSQL](https://www.postgresql.org/) | PostgreSQL License |
| [Next.js](https://nextjs.org/), [React](https://react.dev/), [Express](https://expressjs.com/), [Tailwind CSS](https://tailwindcss.com/) | MIT |
| [Flask](https://flask.palletsprojects.com/) | BSD-3-Clause |
| Fonts: [Inter](https://rsms.me/inter/), [Kosugi](https://fonts.google.com/specimen/Kosugi) | SIL Open Font License 1.1, Apache 2.0 |

Other npm, Python and Lisp dependencies are listed in each service's `package.json`, `requirements.txt` or vendor folder and keep their own licenses.

## Photos

Photos in lessons are from [Unsplash](https://unsplash.com), used under the [Unsplash License](https://unsplash.com/license). Photographers are credited next to each photo.

## Sources and literature

The following books were used as references when writing Hanabira's own content:

- Nihongo So Matome JLPT N2-N5 series
- 600 Basic Japanese Verbs, Tuttle Publishing
- New Kanzen Master JLPT N3 Tango Word Book (Shin Kanzen Master: JLPT N3 1800 Important Vocabulary Words)
