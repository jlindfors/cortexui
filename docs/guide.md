# CortexUI guide

Everything the [README](../README.md) leaves out.

## Features in detail

- **Daily notes** with a calendar. Days you wrote on get a dot, and birthdays and anniversaries show at the top of the day they fall on. Give a day an optional title (the box beside its date) to make it stand out in tabs, lists, search and the calendar; otherwise it is named by its date. **Daily notes** under Objects opens a dashboard: your current and longest streak, days and words written, a year of writing as a heatmap, recent days, days with a title, *on this day* in earlier years, the people, places and pages your days link to, the tags they use, which weekdays you write on, and a few fun facts.
- **People**, shown as photo cards. Each person has contact details, birthday, anniversaries, likes and dislikes, how you met, shared connections, socials and free notes, and a list of every note that links to them. Photos can be dragged and zoomed into place before they are saved.
- **Places**, shown as cards like People: the dentist, the school, the garage, a favourite restaurant. Each place has a kind, address (with an *Open in maps* link), phone numbers, emails, websites, hours, the people you know there and free notes, plus its open tasks and every note that links to it with `[[its name]]`. Filter the grid by kind. **Import** on the Places page reads the same contacts files and ticks only the businesses that look like real places.
- **Links**, your saved web pages. Paste an address into the box at the top of Links and CortexUI reads the page for its title, description, picture and site icon, and keeps its own copy of the picture. Cards show the picture, and you can filter by tag, search, add notes, and see every note that links to it with `[[its name]]`. **Import** takes the bookmarks file that Chrome, Edge, Firefox or Safari exports (bookmark folders become tags) or any text file with web addresses in it.
- **Files**, everything you attach. Drop or paste any file (pictures, PDFs, zips, documents) into a note and it is attached where you dropped it, as a card with a preview, its size and the day it was attached. Pictures can be sized, aligned left, centered or right, resized by dragging the corner, and cropped (the original is kept). Drop a file on a person, place or link page to attach it there. Clicking a picture, PDF, video or text file opens it in a new tab; other files download. The Files page lists every file as cards or a sortable table, with where each one is used.
- **Quick create** keeps you in your note. Type `/person`, `/place`, `/link` or `/page` and then a name (or paste a web address after `/link`), or type `[[A name` and pick *New person*, *New place* or *New page*: CortexUI adds it with just the name, links it right there, and you can fill in the details later. Every new kind of object shows up in both menus.
- **Trackers**, for habits and numbers over time. Six kinds: *check off* (meditate, brush teeth), *count* (how many times), *amount* (cups of water, pages: adds up through the day), *time* (minutes), *measurement* (weight, credit score: the latest reading counts) and *rating* (mood, sleep, 1 to 5). Each can have a target per day, week, month, year or in total, days of the week it is due, a start and finish-by date, and can be a habit to *cut down* (the target becomes a limit). Log them from the side panel of any daily note, from the Trackers page (any day, not just today) or from a tracker's own page, which shows streaks, pace, a year of squares, bars per week or month, or a line chart for measurements, and the full history with a note per day. Archive a tracker to keep its history but take it out of your days. `[[Tracker name]]` links to it from any note.
- **Lists**, for shopping lists and other lists you use again and again. Put items under headings (one per store, say: type `# Walmart`, or paste a whole list with `# Store` lines). Tap an item to check it off: it is struck through, then moves to Completed. Completed items remember their heading and spot, so tapping one (or typing its name again) puts it back where it was, and *Uncheck all* gets the list ready for the next trip. As you type, items the list has had before come up as suggestions. Drag to reorder or move between headings, or use the ⋯ menu on a phone. List items are not tasks and never show on the Tasks page. To add to a list from a note, put a link to it on a task: `- [ ] Milk [[Groceries]]`, or `[[Groceries#Walmart]]` for a heading. That one stays a task too, and while it is open the two are tied: checking it off in the list ticks the task, and ticking the task checks it off in the list. `[[List name]]` links to it.
- **Recipes**, the dishes you cook. Paste a recipe's web address and CortexUI reads the recipe the site publishes for search engines (schema.org Recipe): name, picture, servings, prep and cook times, ingredients, steps with their sections, course, cuisine and nutrition. Or write one yourself: ingredients and steps are one per line, and a line like `# For the sauce` starts a section. On a recipe's page, change the **servings** (or tap ½×, 2×, 3×) and every ingredient amount scales with it, written the way a cook would (1½ cups, ¾ tsp, 375 g). **Calories and macros** are shown per **portion**: portions follow servings until you set your own number, so you can split one batch into, say, five meal-prep boxes and see the calories and protein in each without touching the ingredient amounts. Enter nutrition per serving or for the whole recipe. Tick off ingredients and steps as you go, turn on *Cook mode* (bigger text, screen stays on), rate it (half stars too: tap the left half of a star), star favorites, log when you made it, and **Add to list** puts the (scaled) ingredients on a shopping list, under the store heading you pick, with the amount noted on each item. `[[Recipe name]]` links to it; `/recipe` followed by a name or a web address adds one from any note.
- **Movies**, the films you want to see and the ones you have seen. Type a name (add the year when there are several, like *Dune 1984*), pick the right film, and CortexUI brings in its poster, year, runtime, age rating, genres, director, writers, cast and a short summary. Details come from **Wikipedia and Wikidata**, which need no account; for sharper posters, trailers and scores, add a free **TMDB** API key under **Details** on the Movies page (or set `CORTEXUI_TMDB_API_KEY`). You can also paste an IMDb, TMDB, Wikipedia or Letterboxd address. On a movie's page, mark it **Want to watch** or **Watched**, and separately **Want it** (your wish list) or **Own it** (your collection, with the formats you have: 4K, Blu-ray, DVD, Digital), tap **I watched it today** to log the day, rate it (tap the left half of a star for a half star) and star favorites; names in the credits open that person when they are in People. **Edit → Look up details** fills in a film again, or the right one when the first match was wrong. `[[Movie name]]` links to it; `/movie` followed by a name adds one from any note, looked up straight away.
- **Books**, the books you want to read, the one you are reading and the ones you have finished. Type a title (add *by* and the author when there are several, like *Dune by Frank Herbert*) or an ISBN, pick the right book, and CortexUI brings in its cover, authors, year, pages, publisher, ISBN, genres and a summary from **Open Library**, which needs no account; **Google Books** fills in what Open Library leaves out. You can also paste an Open Library, Google Books or Goodreads address, or a bookshop page with an ISBN in it. On a book's page, mark it **Want to read**, **Reading** (with the page you are on and a progress bar) or **Read**, and separately **Want it** or **Own it** (with the formats you have: Hardcover, Paperback, Ebook, Audiobook), tap **I finished it today** to log the day, rate it in half stars and star favorites; authors open their page when they are in People. **Edit → Look up details** fills in a book again, or the right one when the first match was wrong. `[[Book title]]` links to it; `/book` followed by a title adds one from any note, looked up straight away.
- **Areas**, the parts of your life you look after: Health, Home, Family, Work. Every day, page, atomic note and object (people, places, links, trackers, lists, recipes, movies, books) has an **Areas** row at the top: tap **Add area** to file it under one or more areas, or make a new area right there. An area's page gathers everything filed under it, plus anything that links to it with `[[Area name]]`, grouped by kind, with a box to capture a new atomic note straight into the area. Areas can have an icon, a colour and a short description, and can be archived. `/area` adds one from any note.
- **Favorites.** Every day, page, atomic note, area and object has a **Favorite** checkbox under **Properties** at the top of the side panel (with its Areas), and every card on the list pages has a ☆ you can tap (a recipe's own star is the same setting). **Favorites** in the sidebar gathers everything you starred, grouped by kind; tap a star there to take something off.
- **Atomic notes**, one idea each: a thought, a lesson, a quote worth keeping. They are ordinary notes kept in the `Atomic` folder (so links, backlinks, tasks and highlights all work in them) and are listed on their own page, not under Pages. Capture one from the Atomic notes page (the first line becomes its title), from an area's page, with `/atomic` in any note, or by selecting text and choosing **Convert to → Atomic note**. Filter them by area or search them.
- **Highlights and Convert to.** In Live mode, right-click selected text (or, with nothing selected, any line) for CortexUI's own menu. **Highlight** marks it, saved as `==text==` like Obsidian. A note's highlights are listed on its side panel, highlights on a line that links to a person, place or other object show on that object's page, and **Highlights** in the sidebar gathers all of them, by note, with a search. **Convert to** turns the text into a new page or any object (person, place, link, list, recipe…), leaving a `[[link]]` where it was; longer text asks for a name and moves into the new page or the object's notes. It can also put each line on a list as an item (pick the list and heading), or reformat it: text, headings, bulleted, numbered or task list, quote, code block (pick the language), bold, italic, strikethrough, inline code. Shift + right-click gives the browser's own menu.
- **Your own objects.** **Settings → Objects → New object** opens a designer for a new kind of object: Cases, Clients, Projects, anything. Give it a name, icon and color, then add properties of 16 types (text, rich text, number, checkbox, choice, multiple choice, date, rating, web address, email, phone, picture, files, **relation** to people, places, links, recipes, movies, books, lists, trackers, areas, files, pages or another of your objects, **item list** and **log by day**). The **title** can be typed by hand or **built from properties** with a separator you pick (`123456 - Test Company - Login fails`): empty parts are skipped with their separator. Choose whether adding one shows an **entry form** (and which fields it asks for) or creates it by name only. Adding works from the list page, `/name` in any note and **New …** in `[[` suggestions. Lay out its page from **blocks** (properties, rich text, item list, log & chart, gallery, related items, linked from objects, open tasks, mentioned in) in one or two columns, with headings and *show only when* a choice has a value. **Template blocks** give every new entry a ready structure: **Heading**, **Text** (starting words you write once, like *Problem / Steps tried / Next step*), **Table** (your column names, blank or prefilled rows), **Callout** (info, tip, warning or danger) and **Divider**. Each entry edits its own copy in place: click text to edit it (Ctrl+Enter or click away saves, Esc cancels), type straight into table cells (Enter goes down a row and adds one at the end). The list page shows cards, a sortable table, a **Kanban** board (columns from *Status* by default; pick another Select or Checkbox property under *Group by* and it is remembered; drag cards between columns to change the value) or a picture gallery. Start from a template (Cases, Courses, Clients, TV shows, Workouts) or a copy of one of yours, and **export/import** a design as a file. Pages of the objects that a relation points at list what points back at them. Logs marked *in daily notes* can be filled in from a daily note's side panel. Tasks (`- [ ]` lines) written in an entry's Text blocks, Callouts and rich text properties show on the **Tasks** page with the entry's name, and can be ticked off from either place; untick *Show tasks written in its entries on the Tasks page* in the designer to keep an object's tasks to itself.
- **Arrange the built-in pages.** **Settings → Objects → Arrange page** (next to People, Places, Links, Trackers, Recipes, Movies, Books or Areas) moves sections up or down or hides them, for every page of that kind.
- **Settings**, at the foot of the sidebar (or **⋯ → Settings**), keeps everything you customize in one place, away from your day-to-day pages: the **theme color** (a palette of colors picked to read well on the dark page, or any color from the color picker; links, buttons, the calendar and the tint of the sidebar all follow it, on every device you sign in from), designing and editing **your own objects**, arranging the built-in pages, your username and password, spelling, backups, importing and installing the app.
- **Worked on this day.** At the foot of every daily note, a list of everything created or changed that day: pages and other days, people, places, links, recipes, movies, books, lists, trackers, areas, your own objects, files (with thumbnails) and tasks ticked off. *New* marks what was created that day. The server notes every save (in 10-minute steps), so something you edited on several days shows on each of them. Click anything to open it; the list folds away if you don't want it.
- **Your own order.** Drag Daily notes, Favorites, Areas, Pages, Atomic notes, People, Places, Links, Files, Tasks, Trackers, Lists, Recipes, Movies, Books, Highlights and your own objects up or down the sidebar (or use Alt+Up/Down) to put them in the order you like. Each workspace remembers its own order.
- **Contacts import.** On the People page, **Import** reads a Google Contacts CSV export or a vCard (.vcf) file. You review the list first: entries that look like businesses are left unticked, contacts listed more than once are merged, and people already in CortexUI only get missing details filled in. Linked Google contact photos are downloaded and kept in CortexUI.
- **Tasks** from every note in one place. Write `[ ]` (or pick **/task**) anywhere, and add details with **/due**, **/priority** or **/in progress**. The Tasks page lists them all, with views for Active, Today, Upcoming, No date and Completed, grouping by due date, day, priority, status, note, person or tag, filters, search (completed tasks included), select-many editing, keyboard control, and views you can save. See [Tasks](#tasks).
- **Pages** for everything that is not a day: projects, lists, ideas. Open **Pages** under Objects to see them all as cards, newest first, filtered by folder. Link them with `[[`, tag them with `#tags`, see them on a graph, and see what links to each one.
- **Export as Word.** The **⋯** menu on any note, daily note or entry (people, places, links, recipes, movies, books, trackers, lists, areas and your own objects) has **Export as Word (.docx)**. The file follows the page: a properties card, then its sections in the order you laid them out, with real Word headings, tables, task boxes, callouts and pictures. Code blocks stay real, selectable text, coloured like in the app, and `[[links]]` open the entry in CortexUI.
- **Live markdown editor.** Type markdown and see it styled as you go. Source, split and reading modes are there too.
- **Tabs and split view.** Right-click any day, person or page to open it in a new tab or side by side, up to four panes in a 2×2 grid.
- **Workspaces**, like separate vaults: Personal, Work, Family. Each has its own journal, people, pages and files.
- **Files and images.** Paste or drop them into a note. They are stored with your notes.
- **One small server, no dependencies.** Node 22 and its built-in SQLite. No build step, no external services, no tracking.

## Bringing in an existing vault

Put a folder of `.md` notes (an Obsidian vault, for example) in `./vault` next to `docker-compose.yml` before the first start. CortexUI imports the notes and their images and attachments once, into the first workspace. The folder is mounted read only and CortexUI never changes it. Notes named like `Daily/2026-12-10` become daily notes.

## Where your data lives

Everything is kept in SQLite databases in the data folder (`/data` in the container, the `cortexui-data` volume in the compose file):

| File | Holds |
| --- | --- |
| `cortexui.db` | The list of workspaces |
| `workspace-<id>.db` | One workspace: its notes, people, files and recently deleted items |
| `auth.json` | The username and a salted scrypt hash of the password, once changed in the app |

A named Docker volume is used on purpose: SQLite needs proper file locking, which some bind mounts (Windows and network shares in particular) do not provide.

### Backups

**Menu → Download backup of this workspace** downloads a consistent copy of the workspace's database. It is a normal SQLite file that you can open with any SQLite tool, or restore by stopping CortexUI and putting it back in the data folder under the same name.

To back up everything from the command line:

```sh
docker run --rm -v <project>_cortexui-data:/data -v "$PWD":/out alpine tar czf /out/cortexui-backup.tgz -C /data .
```

The volume is named `<project folder>_cortexui-data`. Check it with `docker volume ls`.

## Signing in

CortexUI has its own sign-in page, in the theme color. *Keep me signed in on this device* keeps a browser signed in for 60 days from its last visit; otherwise for a day. **Sign out** is at the foot of the sidebar. If a sign-in runs out while CortexUI is open, a small box asks for the password again and nothing you typed is lost. Wrong passwords slow down after five tries. Put CortexUI behind HTTPS (a reverse proxy such as Caddy, Traefik or Nginx Proxy Manager) if it is reachable from outside your home network; the sign-in cookie is marked *Secure* when the proxy says the request came over HTTPS (`X-Forwarded-Proto`).

Scripts and tools (anything that is not a browser, such as `curl -u user:password`) can still use HTTP basic authentication.

- The first sign-in comes from `CORTEXUI_USER` and `CORTEXUI_PASSWORD`.
- Changing them in the app saves them to `auth.json`, which then takes priority over the environment. Every other browser and device is signed out when you do.
- Forgot the password? Delete `auth.json` from the data folder and restart. The environment values apply again:

  ```sh
  docker compose exec cortexui rm /data/auth.json && docker compose restart cortexui
  ```

- Leave `CORTEXUI_PASSWORD` empty to turn sign-in off, only when something else already guards CortexUI (Tailscale, Authelia, a VPN).

## Install it as an app

CortexUI is a Progressive Web App, so Chrome, Edge and Safari can install it as a desktop or phone app with its own window and icon. Your notes stay on your CortexUI server; the app is a window onto it. Open the **⋯** menu and choose **Install CortexUI as an app…**, or use the install icon in the address bar.

Browsers only install apps from a secure address:

- **On the computer that runs CortexUI**, open `http://localhost:8080` (your `CORTEXUI_PORT`) instead of the computer's network address. `localhost` counts as secure.
- **On your other devices**, reach CortexUI over HTTPS. Two easy ways:
  - **Tailscale**: on the CortexUI computer run `tailscale serve --bg 8080`, then open `https://<computer-name>.<your-tailnet>.ts.net` on any device in your tailnet.
  - **Caddy** or another reverse proxy with a real certificate (for example a domain with a DNS challenge).
- Plain `http://192.168.x.x` addresses can still be opened in a browser tab, but browsers will not install them.

When the server can't be reached, the app shows a short "can't reach the server" page and reopens by itself once CortexUI is back. Nothing is cached offline: CortexUI always reads live data. Settings kept in the browser (open tabs, editor mode) are per address, so `localhost` and an HTTPS address each keep their own.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `8080` | Port inside the container |
| `HOST` | `0.0.0.0` | Address to listen on |
| `DATA_DIR` | `./data` (`/data` in Docker) | Where the databases live |
| `IMPORT_DIR` | none | A folder of `.md` notes to import once, on first start |
| `CORTEXUI_USER` | `admin` | Username for the first sign-in |
| `CORTEXUI_PASSWORD` | none | Password for the first sign-in. Empty turns sign-in off |
| `CORTEXUI_WORKSPACE` | `Personal` | Name of the first workspace |
| `CORTEXUI_SEED` | `true` | Add a welcome note on first start |
| `CORTEXUI_MAX_UPLOAD_MB` | `100` | Largest file you can paste, drop or upload |
| `CORTEXUI_LINK_PREVIEW_PRIVATE` | `false` | Link previews are fetched by the server, which refuses addresses on your own network (192.168.x.x, localhost and so on). Set to `true` to allow previews of pages on your LAN |
| `CORTEXUI_TMDB_API_KEY` | none | A free TMDB API key (or read access token) for movie lookups. Without one, movies are looked up on Wikipedia. A key saved on the Movies page is used instead |
| `CORTEXUI_GOOGLE_BOOKS_API_KEY` | none | A free Google Books API key. Books are looked up on Open Library and Google Books without one; a key only raises Google's daily limit |
| `CORTEXUI_PHOTO_HOSTS` | none | Extra hosts, comma separated, that contact photos may be downloaded from during an import. `googleusercontent.com` is always allowed |
| `CORTEXUI_ATTACHMENTS` | `attachments` | Folder name given to pasted files inside a workspace |
| `CORTEXUI_PORT` | `8080` | Host port, used by `docker-compose.yml` only |

## Run it without Docker (development)

Node 22.5 or later:

```sh
CORTEXUI_PASSWORD=change-me node server.js
```

Data goes to `./data`. Opening `public/index.html` straight from disk also works, as a demo that keeps notes in the browser only.

## Tasks

A task is a line in any note. In Live mode you never type the symbols below: the **/** menu, the checkbox and the chips do it for you. They are saved in the note as plain text, in the same signs other markdown task tools use, so your tasks stay readable and portable.

| In the note | Means |
| --- | --- |
| `- [ ]` / `- [/]` / `- [x]` / `- [-]` | To do / in progress / done / cancelled |
| `🔺` `⏫` `🔼` `🔽` `⏬` | Priority: urgent, high, medium, low, lowest |
| `📅 2026-12-20` | Due date |
| `⏳ 2026-12-18` / `🛫 2026-12-15` | Scheduled for / starts on |
| `✅ 2026-12-11` / `❌ 2026-12-11` | Done on / cancelled on (added when you tick or cancel a task) |
| `➕ 2026-12-01` | Created on (a task in a daily note is taken to be created that day) |
| `[[Someone]]`, `#tag` | Links the task to a person or a tag, to filter and group by |

In the editor, click a date chip to move it or a priority chip to change it, and press Ctrl Enter to tick the task the cursor is in.

On the **Tasks** page:

- The box at the top adds a task to today's note. `!urgent`, `!high`, `!med`, `!low` and `due:fri`, `due:tomorrow`, `due:+3d` or `due:2026-12-20` set its details. In a list filtered to a person or a tag, new tasks get that person or tag.
- Click a row to select it, Ctrl or ⌘ click to add rows, Shift click for a range. A bar then changes all of them at once.
- Keys: ↑ ↓ (or j k) move, Space or x ticks, s marks in progress, 1 to 5 set the priority (0 clears it), Enter opens the task in its note, / searches.
- **Save view** keeps the current filters, grouping and sorting as a view of its own, stored with the workspace. Right-click a saved view to rename, update or delete it.

## Keyboard

| Keys | Does |
| --- | --- |
| Ctrl O or Ctrl K | Find or create anything |
| Ctrl E | Switch between editing and reading |
| Ctrl S | Save now |
| Alt N | New page |
| Alt D | Today's note |
| Alt T | Tasks |

On a Mac, use ⌘ in place of Ctrl.

## AI and connected apps

**Settings → AI** connects CortexUI to AI. Everything below uses one set of tools, so a tool added later shows up in every place at once.

### Connect apps over MCP

CortexUI is an MCP server at `https://<your server>/mcp`. Claude, ChatGPT, Claude Code and other MCP apps can search your notes, read entries, add to today's note, create entries and add to lists.

**Claude or ChatGPT (sign in, no token).** This works with a Claude or ChatGPT subscription; no API key is needed. CortexUI must be reachable from the internet over HTTPS.

1. In Claude: **Settings → Connectors → Add custom connector**, with `https://<your server>/mcp` as the URL. In ChatGPT: turn on Developer mode, then add a custom MCP server with that URL and **OAuth**.
2. The app opens a CortexUI page. Sign in, choose **Read only** or **Read and write** (and the workspace), and click **Allow**.
3. **Settings → AI → Connected apps** lists every app you allowed; **Disconnect** signs it out at once.

CortexUI does the sign-in itself (OAuth 2.1 with PKCE, protected resource and authorization server metadata, Client ID Metadata Documents and dynamic client registration, rotating refresh tokens). If your reverse proxy does not pass the original host and `X-Forwarded-Proto`, set the public address in Settings → AI (or `CORTEXUI_PUBLIC_URL`).

**API tokens (scripts and apps that can't sign in).**

1. In **Settings → AI → Connect apps**, make a token for each app. **Read only** tokens can search and read; **Read and write** tokens can also add things. The token is shown once; CortexUI keeps only a fingerprint.
2. Add it to the app. Claude Code:

   ```sh
   claude mcp add --transport http cortexui https://<your server>/mcp --header "Authorization: Bearer cxu_…"
   ```

   Apps that take a JSON config can use the `mcp-remote` bridge; the page shows a ready-made snippet.

The connector speaks MCP 2026-07-28 and the older 2024-11-05 to 2025-11-25 versions. Tokens and sign-ins work only at `/mcp`, never for the rest of CortexUI.

### Tools

| Tool | Does |
| --- | --- |
| `search` | Finds notes and objects by words (or lists the most recent of one type) |
| `read_entry` | Reads one note or object in full, by path, id or name |
| `get_daily_note` | Today's daily note, or another day's |
| `append_to_daily_note` | Adds Markdown to the end of a day's note |
| `list_object_types` | The built-in and custom object types, their properties, and the lists |
| `create_entry` | Makes a page or an object of any type, custom objects included |
| `add_to_list` | Adds items to a list, under a heading if given |

No tool deletes or overwrites anything. Each tool can be switched off. **Ask me first** holds every change until you approve it on the same page (requests expire after 7 days).

### Model, test console and activity

- **Connection** picks the model for the chat: Anthropic (an API key, or `CORTEXUI_ANTHROPIC_API_KEY` on the server; Claude Opus 5.5 by default), OpenAI (an API key, or `CORTEXUI_OPENAI_API_KEY`; GPT-6.3 Astra by default; the address can point at any OpenAI-style server such as LM Studio or OpenRouter) or Ollama on your own server (`CORTEXUI_OLLAMA_URL` sets a default address). The key stays on the server. The time zone decides what "today" means for the daily note tools.
- **Test console** runs any tool with your arguments and shows the raw result; write tools can be dry-run. **Chat test** talks to your model with the same tools and shows every tool call.
- **Activity** lists every tool call (from apps, the chat and the console) with its arguments, result and time.

## API

All routes take an optional `?ws=<workspace id>`. Without it they use the first workspace.

| Route | Does |
| --- | --- |
| `GET /api/notes` | Every note, file path and object in the workspace |
| `GET/PUT/DELETE /api/note?path=` | Read, save or delete a note. `PUT` takes `{ body, base }` and answers 409 if the note changed since `base` |
| `POST /api/rename` | `{ from, to }` |
| `POST /api/upload?name=` | Raw file body. Returns the stored path |
| `POST /api/photo-from-url` | `{ url, name }`. Downloads a contact photo from an allowed host and stores it |
| `POST /api/link-preview` | `{ url }`. Reads a public web page and returns `{ url, title, description, site, image, icon }`, with the picture and icon stored as files |
| `GET/PUT/DELETE /api/object` | People, places, links and trackers (`type` is `person`, `place`, `link` or `tracker`). `PUT` takes `{ type, id?, name, base?, ...fields }` |
| `POST /api/tracker-log` | `{ id, date, set }` sets one day of a tracker (`null` clears it), `{ id, date, add }` adds to it, `memo` sets that day's note |
| `POST /api/fav` | `{ id, fav }` or `{ path, fav }` stars an object or a note (notes are kept in the `note-favs` setting) |
| `POST /api/areas` | `{ id, add, remove }` files an object under areas (or takes it out); `{ path, add, remove }` does the same for a note (kept in the `note-areas` setting) |
| `GET/PUT /api/prefs?key=` | Small settings kept with the workspace, such as saved task views (`key=task-views`) |
| `GET /api/backup` | The workspace database as a file |
| `GET/POST/PATCH /api/workspaces` | List, create (`{ name }`) or rename (`{ id, name }`) workspaces |
| `GET/POST /api/account` | See or change the username and password |
| `POST /api/login`, `POST /api/logout` | `{ user, password, remember }` signs a browser in (sets the session cookie); logout ends it. No sign-in needed |
| `GET/PUT /api/settings` | App-wide settings: `{ accent: "#rrggbb" }` is the theme color (`null` goes back to the default). `GET /api/theme` gives the color without signing in, for the sign-in page |
| `GET /api/activity?from=&to=` | What was saved between two times (milliseconds, at most 3 days apart): `[{ kind: note\|obj\|file, ref, first, last }]` |
| `GET/PUT /api/ai…` | Settings → AI: `GET /api/ai`, `PUT /api/ai/settings`, `POST /api/ai/check`, `GET/POST/DELETE /api/ai/tokens`, `GET /api/ai/audit`, `GET/POST /api/ai/pending`, `POST /api/ai/run` (`{ tool, args, dry }`), `POST /api/ai/chat` |
| `POST /mcp` | The MCP connector. Needs an API token (`Authorization: Bearer cxu_…`), not the password |
| `GET /api/events` | Server-sent events when something changes |
| `GET /files/<path>` | A stored file |
| `GET /healthz` | Health check, no sign-in needed |

## Spelling and thesaurus

CortexUI checks spelling itself, so it works the same in every browser and in a desktop wrapper, with no internet connection. Misspelled words get a wavy underline in Live mode; right-click one for suggestions, **Add to dictionary** or **Ignore**. Right-click any other word and pick **Synonyms…** to swap it for another word. Code, links, #tags, web addresses, words with digits, ACRONYMS and the names of your people, places and pages are never flagged.

- Words you add are kept per workspace (setting `spell-dict`, synced to every device). Edit them under **⋯ → Spelling and dictionary…**, where you can also turn checking off on one device.
- Spelling: Hunspell en_US dictionary from [SCOWL](http://wordlist.aspell.net) (MIT/BSD, `public/vendor/dict/LICENSE-en_US.txt`), checked by [nspell](https://github.com/wooorm/nspell) (MIT) in a Web Worker (`public/vendor/spell-worker.js`, built with the editor).
- Thesaurus: [WordNet 3.1](https://wordnet.princeton.edu) from Princeton University, under the WordNet license (`public/vendor/LICENSE-wordnet.txt`, the same terms for 3.0 and 3.1), packed into `public/vendor/thesaurus.json.gz` (about 4.6 MB, fetched the first time you ask for synonyms, then cached). To rebuild it: `npm i --no-save wordnet-db && node tools/build-thesaurus.js node_modules/wordnet-db/dict`.

## Upgrading from Grove

CortexUI used to be called Grove. An existing install keeps working:

- The old `GROVE_*` settings are still read when the matching `CORTEXUI_*` one is not set.
- The default username is now `admin`. If you never set your own (no `CORTEXUI_USER`, never changed in **Settings → Account**), signing in as `grove` or `cortexui` still works. A username you set yourself is kept as it is.
- A data folder that has `grove.db` keeps using it; new installs get `cortexui.db`.
- Settings kept in the browser are carried over the first time CortexUI opens.
- The compose file now names its volume `cortexui-data`. To keep using the old `<project>_grove-data` volume, add a `docker-compose.override.yml` next to it:

  ```yaml
  volumes:
    cortexui-data:
      external: true
      name: grove_grove-data
  ```

## The editor

Live mode is a rich-text editor (built on [Tiptap](https://tiptap.dev), MIT): you see headings, lists, tasks, tables, links and pictures, never markdown symbols. Every note is still saved as plain markdown, and Source mode shows it. The editor ships prebuilt as `public/vendor/editor.js`. To change it, edit `editor/editor.js` and rebuild:

```sh
cd editor && npm install && npm run build
```

## Licenses

MIT. See [LICENSE](../LICENSE).

CortexUI ships some third-party code, data and fonts, each under its own license:

- The editor bundle (`public/vendor/editor.js`: Tiptap, ProseMirror, highlight.js, lowlight and friends) and the spell checker bundle (`public/vendor/spell-worker.js`: nspell), plus `public/vendor/marked.js` (marked, MIT) and `public/vendor/purify.js` (DOMPurify, Apache 2.0 or MPL 2.0). Their copyright and license notices are collected in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md), which `npm run build` in `editor/` regenerates.
- The spelling dictionary and WordNet thesaurus data (see [Spelling and thesaurus](#spelling-and-thesaurus)).
- The fonts in `public/fonts/` (Inter, Literata and JetBrains Mono), under the SIL Open Font License 1.1 (`public/fonts/OFL-*.txt`). They are served by CortexUI itself, so it never contacts a font service.
