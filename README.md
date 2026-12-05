# PACE

![PACE icon](icon-512.png)

**The talk you didn't know you needed, and the people who share your niche.**

CHI has grown to thousands of papers and attendees. A programme app helps you find what you already know you want. PACE helps with the rest: the surprising talk from a part of CHI you would never visit, the people working on your exact niche, and how that niche has grown over the years.

Built for the [CHI 2027 Digital Experience Competition](https://chidigitalexperience.org/) (prototype stage).

## How it works

0. **Browse the programme.** Search, filter by day and type, switch between sessions and papers, list or gallery, sort by time, title or shuffle.


1. **Tell it what you care about.** Describe your interests in your own words and mark two or three programme items that excite you.
2. **Discover.**
   - **The talk you didn't know you needed.** Items that connect to your interests through a less obvious shared idea, from other sessions and tracks. Each one says *why* it was suggested.
   - **Your niche.** The closest matches.
   - **Your people.** Authors whose work sits closest to yours, with where and when to find them.
   - **Your niche over the years.** How often your topics appeared at CHI 2023 to 2026, plus earlier work to read before you go.
3. **Save and take it with you.** Export saved items to your calendar, or download them as a reading list for after CHI.

## Privacy by design

There is no server, account or analytics. Recommendations run in your browser with a small TF-IDF model over titles, abstracts and keywords. Your interests and saved items are stored only in `localStorage`. No attendee data is collected or needed.

## Accessibility

Semantic HTML, skip link, full keyboard use, visible focus, 44px targets, screen reader announcements, plain-text explanations for every recommendation, collapsed long author lists, non-Latin names supported, and display options for larger text, high contrast, easier reading and calm mode. Respects `prefers-reduced-motion`.

## Running it

A static site with no build step:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Deployed with GitHub Pages from the `main` branch.

## Data

Programme data comes from the [CHI Digital Experience programme feed](https://chidigitalexperience.org/programme-data/) (CHI 2027 sandbox, CHI 2023 to 2026), © ACM CHI, licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). It is fetched at runtime and not redistributed here.

## Prototype status

Working: loading all feeds, search, interest profile, serendipity, niche and people recommendations with explanations, multi-year trends, saving, calendar and reading-list export, display settings.

Next, for the accepted stage: opt-in, on-device "interest cards" that attendees can share by QR code to find each other without any central database; community lenses (accessibility, students, industry); a first-timer mode explaining CHI's formats; live updates from `version.json`; offline support; and user studies to tune the recommendations.

## Tech

Plain HTML, CSS and JavaScript (ES modules). No third-party libraries or external AI APIs. AI coding assistance (Claude) was used during development.

## Licence

Code: MIT. Programme data: CC BY-NC-SA 4.0.
