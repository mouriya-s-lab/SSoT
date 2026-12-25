FROM oven/bun:debian
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates git time unzip fonts-noto-cjk libfontconfig1 libfreetype6 default-jdk-headless chromium \
 && rm -rf /var/lib/apt/lists/*
COPY ssot-bench.ts /usr/local/lib/ssot-bench.ts
ENTRYPOINT ["bun", "/usr/local/lib/ssot-bench.ts"]
