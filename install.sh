#!/bin/sh
set -eu

if [ "$#" -gt 0 ]; then
  echo "usage error: install.sh does not accept argument $1" >&2
  echo "Usage: curl -fsSL https://raw.githubusercontent.com/mouriya-s-lab/SSoT/main/install.sh | sh" >&2
  exit 2
fi

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) platform=darwin-arm64 ;;
  Linux-x86_64) platform=linux-x64 ;;
  Linux-aarch64) platform=linux-arm64 ;;
  *)
    echo "ssot does not support $(uname -s) $(uname -m): supported platforms are macOS arm64, Linux x64, and Linux arm64" >&2
    exit 1
    ;;
esac

tmp_dir=""
partial=""
trap 'if [ -n "$tmp_dir" ]; then rm -rf "$tmp_dir"; fi; if [ -n "$partial" ]; then rm -f "$partial"; fi' EXIT

detect_skills_dir() {
  raw=""
  for val in "${SSOT_LANG:-}" "${LC_ALL:-}" "${LC_MESSAGES:-}" "${LANG:-}" "${LANGUAGE:-}"; do
    if [ -n "$val" ]; then
      raw="$val"
      break
    fi
  done
  lower=$(printf '%s' "$raw" | tr '[:upper:]' '[:lower:]')
  case "$lower" in
    zh|zh_*|zh-*|zh.*|zh@*|zh:*) printf '%s\n' "skills-zh" ;;
    *) printf '%s\n' "skills" ;;
  esac
}

skills_dir=$(detect_skills_dir)
skills_src=""
if [ -n "${SSOT_SKILLS_SOURCE:-}" ]; then
  if [ ! -f "$SSOT_SKILLS_SOURCE/ssot/SKILL.md" ]; then
    echo "ssot skills source $SSOT_SKILLS_SOURCE is missing ssot/SKILL.md" >&2
    exit 1
  fi
  skills_src="$SSOT_SKILLS_SOURCE"
else
  case "$0" in
    */install.sh|install.sh)
      if [ -f "$0" ]; then
        script_dir=$(CDPATH="" cd -- "$(dirname -- "$0")" && pwd)
        if [ -f "$script_dir/$skills_dir/ssot/SKILL.md" ]; then
          skills_src="$script_dir/$skills_dir"
        fi
      fi
      ;;
  esac
fi

if [ -z "$skills_src" ]; then
  tmp_dir=$(mktemp -d "${TMPDIR:-/tmp}/ssot-install.XXXXXX")
  archive="$tmp_dir/archive.tar.gz"
  extract="$tmp_dir/extract"
  mkdir -p "$extract"
  archive_url="${SSOT_ARCHIVE_URL:-https://codeload.github.com/mouriya-s-lab/SSoT/tar.gz/refs/heads/main}"
  curl -fL --retry 3 -sS -o "$archive" "$archive_url"
  tar -xzf "$archive" -C "$extract"
  if [ -f "$extract/$skills_dir/ssot/SKILL.md" ]; then
    skills_src="$extract/$skills_dir"
  else
    for candidate in "$extract"/*/"$skills_dir"; do
      if [ -f "$candidate/ssot/SKILL.md" ]; then
        skills_src="$candidate"
        break
      fi
    done
  fi
  if [ -z "$skills_src" ] || [ ! -f "$skills_src/ssot/SKILL.md" ]; then
    echo "ssot archive is missing $skills_dir/ssot/SKILL.md" >&2
    exit 1
  fi
fi

canonical="$HOME/.agents/skills"
mkdir -p "$canonical"
canonical_real=$(CDPATH="" cd -- "$canonical" && pwd -P)

skill_count=0
for src in "$skills_src"/ssot*; do
  if [ -d "$src" ] && [ -f "$src/SKILL.md" ]; then
    name=$(basename -- "$src")
    src_real=$(CDPATH="" cd -- "$src" && pwd -P)
    dst="$canonical/$name"
    if [ ! -e "$dst" ] || [ "$(CDPATH="" cd -- "$dst" 2>/dev/null && pwd -P || true)" != "$src_real" ]; then
      rm -rf "$dst"
      cp -R "$src" "$dst"
    fi
    skill_count=$((skill_count + 1))
  fi
done

if [ "$skill_count" -eq 0 ]; then
  echo "no ssot* skill directories found in $skills_src" >&2
  exit 1
fi

link_skills() {
  target_dir="$1"
  mkdir -p "$target_dir"
  target_real=$(CDPATH="" cd -- "$target_dir" && pwd -P)
  if [ "$target_real" = "$canonical_real" ]; then
    return 0
  fi
  for src in "$skills_src"/ssot*; do
    if [ -d "$src" ] && [ -f "$src/SKILL.md" ]; then
      name=$(basename -- "$src")
      rm -rf "$target_dir/$name"
      ln -s "$canonical/$name" "$target_dir/$name"
    fi
  done
}

claude_dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
if [ -d "$claude_dir" ]; then
  link_skills "$claude_dir/skills"
fi

if [ -d "$HOME/.gemini/antigravity" ] || [ -d "$HOME/.gemini/antigravity-ide" ] || [ -d "$HOME/.gemini/config/skills" ] || [ -e "$HOME/.gemini/config/config.json" ]; then
  link_skills "$HOME/.gemini/config/skills"
fi

if [ -n "${OPENCLAW_STATE_DIR:-}" ] && [ -d "$OPENCLAW_STATE_DIR" ]; then
  link_skills "$OPENCLAW_STATE_DIR/skills"
else
  for dir in "${OPENCLAW_HOME:-$HOME/.openclaw}" "$HOME/.clawdbot" "$HOME/.moltbot"; do
    if [ -d "$dir" ]; then
      link_skills "$dir/skills"
    fi
  done
fi

hermes_dir="${HERMES_HOME:-$HOME/.hermes}"
if [ -d "$hermes_dir" ]; then
  link_skills "$hermes_dir/skills"
fi

if [ -d "$HOME/.snowflake/cortex" ]; then
  link_skills "$HOME/.snowflake/cortex/skills"
fi

if [ -d "$HOME/.astrbot" ]; then
  link_skills "$HOME/.astrbot/data/skills"
fi

for dot in .continue .trae .trae-cn .codebuddy .lingma .ona .aider-desk .bob .codeartsdoer .codemaker .inferencesh .kode .moxby .neovate .terramind .tinycloud .adal; do
  if [ -d "$HOME/$dot" ]; then
    link_skills "$HOME/$dot/skills"
  fi
done

echo "global skills (${skill_count}) -> $canonical"

bin="$HOME/.local/bin"
partial="$bin/.ssot.$$"
mkdir -p "$bin"
release_base="${SSOT_RELEASE_BASE_URL:-https://github.com/mouriya-s-lab/SSoT/releases/latest/download}"
curl -fL --retry 3 --progress-bar -o "$partial" "$release_base/ssot-$platform"
chmod 755 "$partial"
mv -f "$partial" "$bin/ssot"
partial=""
SSOT_SKILLS_SOURCE="$skills_src" "$bin/ssot" setup
