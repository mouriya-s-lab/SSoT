FROM oven/bun:debian
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git procps time unzip fonts-noto-cjk libfontconfig1 libfreetype6 default-jdk-headless chromium \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /usr/local/lib/ssot-bench
COPY ssot-bench.ts package.json tsconfig.json ./
COPY src ./src
COPY datasets ./datasets
ENTRYPOINT ["bun", "/usr/local/lib/ssot-bench/ssot-bench.ts"]
