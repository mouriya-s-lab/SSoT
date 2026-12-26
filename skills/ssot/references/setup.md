# SSoT Installation and Environment Setup

Run the zero-argument installer `npx github:mouriya-s-lab/SSoT` (or, without Node, `curl -fsSL https://raw.githubusercontent.com/mouriya-s-lab/SSoT/main/install.sh | sh`) to install all 19 pure-Markdown skills into `~/.agents/skills/`, symlink them into detected global agent skill directories, download `~/.local/bin/ssot`, and run `ssot setup` for companion programs. Re-run the same command or `ssot setup` to refresh skills and companion programs. Use this reference to verify prerequisites, locale selection, paths, or `PATH` issues.

## SETUP-1 Prerequisites and Locale Auto-Detection

- **Supported platforms**: macOS arm64 (macOS 11+), Linux x64, and Linux arm64. `ssot` and its companion programs are prebuilt; Bun, Node, and Java are not required at runtime.
- **Bilingual skills and locale auto-detection**: SSoT ships English skills (`skills/`) and Chinese skills (`skills-zh/`). English skills produce better English specifications and artifacts, while Chinese skills produce better Chinese ones. Installation and default `--lang` auto-detect system locale (`zh*` installs `skills-zh/` and defaults to `--lang zh`; all other locales install `skills/` and default to `--lang en`). Override skill language via `SSOT_LANG=en|zh` (or point directly to a local skill directory via `SSOT_SKILLS_SOURCE`).
- **Linux system libraries and fonts** (required on Linux): The rendering program requires `libfontconfig` and `libfreetype` (missing libraries prevent execution); CJK text in exported diagrams requires a CJK font such as Noto Sans CJK. On Debian/Ubuntu, run `apt install libfontconfig1 libfreetype6 fonts-noto-cjk`. macOS includes required fonts natively.
- **Artideck** (required for `ssot serve`, `adeck` on `PATH`): The interactive workbench depends on Artideck, run exclusively by the main session during SSoT tasks (`ORCH-4`, `SERVE-1`). `setup` does not install it and prints a hint when missing without blocking other commands; install from <https://artideck.dev>, where Artideck manages its own runtime and shared local service.
  - To have page comments wake the main session, also install Artideck's integration for your agent; `ssot serve` registers the session through `~/.artideck/hook/`.

## SETUP-2 Install Locations and Updates

Global skills sync from this repository (`skills/` or `skills-zh/` per locale), prebuilt programs download from this repository's GitHub Releases, and the Quint evaluator downloads from Quint releases:

| Artifact | Install location |
|---|---|
| All 19 pure-Markdown skills (overwrites, clears legacy subdirectories, and symlinks into detected global agent skill directories) | `~/.agents/skills/ssot*` |
| `ssot` binary bundling LikeC4, Quint, and node icons (latest release downloaded by `install.sh`) | `~/.local/bin/ssot` |
| VDM checker bundling VDMJ and QuickCheck (matching `ssot` version downloaded by `ssot setup`) | `${XDG_DATA_HOME:-~/.local/share}/ssot/vdm/vdm-<content-hash>/` |
| `ssot render` rendering program (matching `ssot` version downloaded by `ssot setup`) | `${XDG_DATA_HOME:-~/.local/share}/ssot/native/native-<content-hash>/` |
| Quint Rust evaluator for simulation (downloaded by `ssot setup` from Quint releases matching bundled Quint) | `~/.quint/rust-evaluator-<version>/` (or under `QUINT_HOME` if set) |

To update both `ssot` and global skills, re-run the zero-argument `npx github:mouriya-s-lab/SSoT` or `install.sh`; to refresh only global skills and companion programs, run `ssot setup`.

## SETUP-3 Post-Install Verification Checklist

1. **Verify `PATH` precedence**: `ssot setup` checks that `ssot` on `PATH` resolves to `~/.local/bin/ssot` (preventing `PATH shadowing`). IF not, THEN add the printed `export PATH=...` line to your shell profile, open a new shell, and run `command -v ssot` to confirm it outputs the full `~/.local/bin/ssot` path.
2. **Verify check pipeline**: Run `ssot check <design>` on a design directory and confirm it prints diagnostics and a `PASS`, `FAIL`, or `INCOMPLETE` verdict line.
3. **Verify render pipeline**: Run `ssot render <design>` (adding `--prec <name>` if `@<precisification>` files exist) and confirm it lists PNG paths for all C4 logical and deployment views.
4. **Verify preview dependency (when using `ssot serve`)**: Run `command -v adeck` and confirm it prints the `adeck` executable path.
