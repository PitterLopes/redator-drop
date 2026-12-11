# Redator Drop

**A WordPress blog that writes itself, guided by what people actually search on Google.**

Redator Drop runs on your computer and, every week:

1. Reads your **Google Search Console** data.
2. Picks the topic with proven demand and decides: new article, rewrite a weak post, **merge duplicate posts** (with 301 redirects) or only **add** to a page that already ranks.
3. **Writes** with AI (via OpenRouter) in the format Google and AI assistants like to cite.
4. **Checks** every claim against facts you approved and official sources, tests every link, and blocks invented prices and promises.
5. **Draws the images** with your brand colors and logo.
6. **Publishes**, adds internal links and checks the live page.
7. Finds **one official news item per week** about your subject and writes about it.
8. **Reviews after 4 weeks** and rolls back any ranking page that dropped.

The interface, prompts and docs are in Brazilian Portuguese; the `idioma` field in `config/blog.json` sets the article language.

## Install

Open [Claude Code](https://claude.com/claude-code) (or Codex) in an empty folder and say:

> Install Redator Drop: https://github.com/PitterLopes/redator-drop

The AI follows [CLAUDE.md](CLAUDE.md) and walks you through everything, including creating a WordPress site if you don't have one. Manual steps: [SETUP.md](SETUP.md).

**Recommended model and effort.** To install and configure it for your company, use **Claude Opus 5.5 at high effort** in Claude Code (Sonnet 5.5 at high effort is fine for the mechanical steps; go back to Opus for `config/blog.json` and for reviewing the first test article; Haiku is not recommended). Articles are written through OpenRouter with `anthropic/claude-opus-5.5` (high effort), `claude-haiku-5.5` for triage and `claude-sonnet-5.5` as fallback. Details in the Portuguese [README](README.md#modelo-e-esforço-recomendados).

Starts in simulation mode; publishing needs two switches (`.env` and a panel button), and the first articles wait for your approval.
