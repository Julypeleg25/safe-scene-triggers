# Safe Scene

Search a film or show and see only *when to look away*: the time and the scene
just before. Data comes from Does the Dog Die, filtered to a single topic, with
every trigger word removed before anything reaches the page.

## Run it

```
npm install
DDD_API_KEY=your-key npm start      # then open http://localhost:3000
```

- `DDD_API_KEY` (required): free, from your profile page on doesthedogdie.com.
- `ANTHROPIC_API_KEY` (optional): when set, Claude writes the "just before"
  cue for each moment. Without it the site shows the times, plus a lead-up
  only when a viewer note contains a simple "after ..." phrase.
  Set `USE_CLAUDE=0` to switch this off.
- `PORT` (optional, default 3000).
- `DEBUG=1` (optional): turns on `/api/debug/<id>`, which shows the raw data
  for one title. For troubleshooting only; leave it off when deployed.

## How it stays safe

- `lib/ddd.js` keeps only the one topic; other topics never leave the server.
- The scene itself is never described: each moment is only a time and the
  scene before it.
- `lib/scrub.js` catches every trigger word and close spelling. It runs on
  every string sent to the page; any lead-up containing one is dropped whole.
  Add words to `PATTERNS` there if one ever slips through.
- `npm test` checks the word list.

## Deploying

On Render: New > Blueprint, pick this repository, and enter `DDD_API_KEY` when
asked (`render.yaml` holds the rest). Every push to `main` redeploys.

Elsewhere: it is a plain Node 18+ server with no build step, so any Node host works
(Render, Railway, Fly.io, a VPS). Set the environment variables above there.
