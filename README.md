# PACE

![PACE icon](icon-512.png)

**The CHI 2027 programme, in your pocket.**

PACE is a semi-official website for people coming to, or already at, CHI 2027 in Pittsburgh. It works on phone and desktop, needs no install and no account, and turns the official programme feed into something you can browse quickly by time.

Built for the [CHI 2027 Digital Experience Competition](https://chidigitalexperience.org/) (prototype stage).

## What it does

- **Pittsburgh hero.** A full-width photo of the host city, with the conference dates and a link to the official CHI 2027 site.
- **Bridge time dial.** An arch-shaped dial, inspired by Pittsburgh's bridges, sits under the hero. Turn it (drag, swipe or keyboard) to pick a day and time slot, and the programme list scrolls to that slot. Scroll the list and the dial follows.
- **Edition switcher.** Browse the CHI 2027 programme (sandbox feed) or past editions, CHI 2023 to 2026.
- **Search** across titles, authors, abstracts and keywords.
- **Filters.** Content type (with the official CHI colours), happening soon, my schedule only, and award winners.
- **Sessions or content**, shown as a **list or gallery**, sorted by **time, title or shuffle**.
- **My schedule.** Save sessions and papers, then export them as an `.ics` file for any calendar app.
- **Display settings (Aa).** Larger text, high contrast, easier reading and calm mode.

## Privacy

There is no server, account or analytics. Saved items and display settings are stored only in your browser's `localStorage`. No attendee data is collected or needed.

## Accessibility

Semantic HTML, skip link, full keyboard use, visible focus and 44px targets. The dial is an ARIA slider with spoken time values; with reduced motion or calm mode it becomes a plain list of buttons. Screen reader announcements for changes, dark theme with a high-contrast option, and respect for `prefers-reduced-motion`.

## Running it

A static site with no build step:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Deployed with GitHub Pages from the `main` branch.

## Data

Programme data comes from the [CHI Digital Experience programme feed](https://chidigitalexperience.org/programme-data/) (CHI 2027 sandbox, CHI 2023 to 2026), © ACM CHI, licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). It is fetched at runtime and not redistributed here. Hero photo from Wikimedia Commons, credited on the page.

## Prototype status

Working: loading all feeds, bridge time dial synced with the programme, search, filters, sessions/content views, list/gallery, sorting, saving, calendar export and display settings.

Next, for the accepted stage: room maps and walking directions inside the venue, live updates from `version.json`, offline support, and user studies of the dial with attendees.

## Tech

Plain HTML, CSS and JavaScript (ES modules). No third-party libraries or external AI APIs. AI coding assistance (Claude) was used during development.

## Licence

Code: MIT. Programme data: CC BY-NC-SA 4.0.
