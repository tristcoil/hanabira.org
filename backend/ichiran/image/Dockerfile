# ichiran-main, built end to end from resources in this repo.
#
# Everything it needs is vendored, so a build does not depend on a
# prebuilt base image from a registry.
#
#   docker compose build ichiran-main
#   docker build -t hanabira-selfhosted:ichiran-main backend/ichiran/image
#
# WHAT IS VENDORED HERE, and why: upstream's src/docker/sbcl-dockerfile fetches
# the Lisp world at build time - the quicklisp installer over plain HTTP, the
# whole quicklisp dist, and a jmdictdb clone from GitLab. That made every build
# depend on three third parties staying up, and made the set of Lisp library
# versions whatever quicklisp happened to serve that day.
#
#   vendor/quicklisp/      the quicklisp home from the last known-good image:
#                          the client, the dist metadata, and all 32 unpacked
#                          Lisp systems ichiran needs. Archives (the redundant
#                          .tgz cache) are stripped; it costs ~1 MB more in git
#                          than shipping archives instead, and needs no unpacking
#                          step and no network.
#   vendor/jmdictdb-data/  the ONLY part of the jmdictdb clone ichiran reads -
#                          settings.lisp points *jmdict-data* at it. 200 KB
#                          instead of a 6 MB checkout.
#   vendor/wheels/         flask + flask-cors and their dependencies, at the newest versions, downloaded
#                          inside the base image so the compiled markupsafe
#                          wheel matches its python .
#   src/                   ichiran itself: github.com/tristcoil/ichiran (our fork
#                          of tshatrov/ichiran, MIT) at develop = 2f8f441. 
#
# What is still fetched: the debian base image and its apt packages. Vendoring
# .debs for sbcl, postgresql-client, git and python3 would add hundreds of MB to
# the repo to insure against Debian, which is not a trade worth making.
#
# WHAT WE ADD to upstream's build, at the bottom so the expensive Lisp layers
# stay cached when we edit them:
#   - entrypoint.sh, which refuses to start the API until ichiran-cli exists.
#     `ichiran-cli` is NOT built here on purpose: it is an SBCL image dump whose
#     caches are read out of the jmdict database, so building it now would pin
#     the image to one dictionary snapshot. It is built on first boot instead,
#     and the entrypoint is what makes that safe.
#   - ichiran-healthcheck, because the wrapper's own /health is a hardcoded
#     {"status":"ok"} even when segmentation is broken.
# Base image (override with --build-arg).
ARG BASE_DEBIAN=debian:stable-slim
FROM ${BASE_DEBIAN}

RUN apt update && apt -y install locales
RUN echo "LC_ALL=en_US.UTF-8" >> /etc/environment
RUN echo "en_US.UTF-8 UTF-8" >> /etc/locale.gen
RUN echo "LANG=en_US.UTF-8" > /etc/locale.conf
RUN locale-gen en_US.UTF-8
ENV LANG en_US.UTF-8
ENV LANGUAGE en_US:en
ENV LC_ALL en_US.UTF-8

# wget is not only a build tool here - ichiran-healthcheck uses it, and the image
# ships no curl.
RUN    DEBIAN_FRONTEND=noninteractive \
       apt-get update \
    && apt-get install -y wget postgresql-client git sbcl rlwrap python3 python3-pip

# Flask, from vendor/wheels rather than PyPI. --no-index makes a network fetch an
# error instead of a silent fallback.
WORKDIR /root
COPY vendor/wheels /tmp/wheels
RUN pip3 install --no-cache-dir --no-index --find-links=/tmp/wheels flask flask-cors --break-system-packages \
    && rm -rf /tmp/wheels

# quicklisp, pre-populated. Replaces `wget beta.quicklisp.org/quicklisp.lisp` +
# (quicklisp-quickstart:install); the .sbclrc stanza is what add-to-init-file
# used to write.
COPY vendor/quicklisp /root/quicklisp
RUN printf '%s\n' \
    '#-quicklisp' \
    '(let ((quicklisp-init (merge-pathnames "quicklisp/setup.lisp"' \
    '                                       (user-homedir-pathname))))' \
    '  (when (probe-file quicklisp-init)' \
    '    (load quicklisp-init)))' \
    > /root/.sbclrc

# The one directory ichiran reads out of jmdictdb (see settings.lisp).
COPY vendor/jmdictdb-data /root/jmdictdb/jmdictdb/data

# ichiran
COPY    src/  /root/quicklisp/local-projects/ichiran/
WORKDIR /root/quicklisp/local-projects/ichiran
RUN     cp docker/settings.lisp settings.lisp

# Dump ichiran-cli UNCOMPRESSED. Upstream's ichiran.asd ends with
#
#   #+sb-core-compression
#   (defmethod asdf:perform ((o asdf:image-op) (c asdf:system))
#     (uiop:dump-image (asdf:output-file o c) :executable t :compression t))
#
# which makes the binary 23 MB instead of 141 MB - a one-off saving paid back
# thousands of times a day, because iapi.py execs this binary FRESH FOR EVERY
# REQUEST and each exec decompresses the whole heap before doing any work.
# Measured in this image against a real jmdict, 2026-09-09:
#
#                        compressed   uncompressed
#   startup (-h)             230 ms          9 ms
#   one sentence, end to end 698 ms        431 ms
#   peak RSS per request     196 MiB       119 MiB
#   4 concurrent requests   1027 MiB       479 MiB   (limit is 1331 MiB)
#
# Uncompressed is also LIGHTER, which is the counterintuitive part: a compressed
# core has to be inflated into private anonymous memory per process, while an
# uncompressed one is mapped from the file and its pages are shared between
# concurrent processes. That 2.1x is what keeps a burst of traffic away from the
# OOM killer. Output is byte-identical (verified over 16 sentences).
#
# Patched here rather than in src/ so the vendored tree stays exactly upstream.
# The binary itself is still built on first boot, and this is the file init-cli
# reads then.
RUN     sed -i 's/:executable t :compression t/:executable t :compression nil/' ichiran.asd \
     && grep -q ":compression nil" ichiran.asd

RUN     sbcl --non-interactive --eval "(ql:quickload :ichiran)"

ENV PATH=/root/quicklisp/local-projects/ichiran/docker/ichiran-scripts:$PATH

# --- ours, kept last so edits here do not invalidate the layers above ---
COPY entrypoint.sh /usr/local/bin/hanabira-entrypoint
COPY ichiran-healthcheck.sh /usr/local/bin/ichiran-healthcheck
RUN chmod +x /usr/local/bin/hanabira-entrypoint /usr/local/bin/ichiran-healthcheck

# Declared here so the image is correct wherever it runs. The compose file
# restates it, which keeps the timings tunable without a rebuild.
HEALTHCHECK --interval=30s --timeout=25s --start-period=600s --retries=3 \
  CMD /usr/local/bin/ichiran-healthcheck

ENTRYPOINT ["/usr/local/bin/hanabira-entrypoint"]
