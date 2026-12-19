# CortexUI

A self-hosted journal and notebook. Every day gets a note, and everything you write about (people, places, links, recipes, movies, books, your own kinds of things) is linked together with `[[wikilinks]]`. One small Node server, with data in SQLite. No tracking and no outside services.

## Features

- **Daily notes** with a calendar, streaks and "on this day"
- **People, Places, Links, Recipes, Movies, Books, Lists and Trackers**, built in
- **Your own objects** (Cases, Clients, Projects…) with custom properties, layouts and Kanban boards
- **Live markdown editor**: you see formatting, never symbols
- **Tasks** gathered from every note, with due dates, priorities and saved views
- **Backlinks, tags, highlights, areas and favorites**
- **Workspaces**, tabs and split view
- **AI connector (MCP)** for Claude, ChatGPT and other AI apps (sign in with your subscription, or use tokens), Claude, OpenAI or Ollama for the built-in chat test, tool switches, approvals, a test console and an activity log
- **Installs as an app** on desktop and phone, with its own offline spell checker and thesaurus

## Install

You need Docker with Compose. In a new folder, create `docker-compose.yml`:

```yaml
services:
  cortexui:
    image: ghcr.io/jlindfors/cortexui:latest
    container_name: cortexui
    restart: unless-stopped
    env_file: .env
    ports:
      - "8080:8080"
    volumes:
      - cortexui-data:/data

volumes:
  cortexui-data:
```

Then create `.env` next to it:

```sh
CORTEXUI_USER=admin
CORTEXUI_PASSWORD=pick-a-long-password
```

Keep `.env` private (`chmod 600 .env`), then start CortexUI:

```sh
docker compose up -d
```

Open `http://<your server>:8080` and sign in.

**Update:** `docker compose pull && docker compose up -d`

**Back up:** **Menu → Download backup** saves a workspace, or back up the `cortexui-data` volume.

Put CortexUI behind HTTPS (Caddy, Traefik, Nginx Proxy Manager…) if it can be reached from outside your network.

## More

The [guide](docs/guide.md) covers every feature in detail, plus settings, importing an Obsidian vault, keyboard shortcuts, the API, building from source and upgrading from Grove.

## License

MIT. Third-party code, data and fonts are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
