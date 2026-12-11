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

Starts in simulation mode; publishing needs two switches (`.env` and a panel button), and the first articles wait for your approval.
