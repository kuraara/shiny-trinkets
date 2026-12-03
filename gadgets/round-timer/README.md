# Round Timer

A heavy-bag round timer: a guided warm-up, rounds and breaks, a combo for each round, optional
strength and cardio exercises (from bodyweight to light weights and things around the house), and
a stats page at the end. The page is [round-timer.html](round-timer.html), served unchanged by a
small Go server; the same file also works on its own from the Files app on an iPhone. The request log is in
[REQUESTS.md](REQUESTS.md), and the phases for the hosted version in [PLAN.md](PLAN.md).

**Content for other agents.** Combos, exercises, warm-up moves and equipment are plain JSON
inside the page. [AGENTS.md](AGENTS.md) says how to add or remove them, and
`python3 tools/check_content.py round-timer.html` checks the result.

**Boxing drills and exercise themes.** Two pickers, chosen separately. **Boxing drills**, at the
top of the setup screen, steps through ready-made rounds (a combo per round, and the exercises
that go with them), so there's no swapping combos one round at a time. **Exercise theme**, above
the exercise list, picks the exercises on their own: Run prep, Strength, or "With the drills".
Changing the drills keeps a chosen theme's exercises. The `round-timer-workouts` agent
(`.claude/agents/` at the repo root) researches new workouts and adds them to the content pack.

**The setup screen is kept.** Every change on it (rounds, combos, exercises, equipment, "Go easy
on", the two pickers) is saved in the browser and on the server (`GET`/`PUT /api/setup`, kept 60
days), so closing the browser halfway through setting up loses nothing, and another device opens
on the same setup. **Start over**, at the bottom, puts the defaults back.

**+30s.** During a break or an exercise, a **+30s** button makes it 30 seconds longer (the stats
and a second device count the longer phase).

**Switching apps.** The running session is saved (its plan, where it is, the stats), so a reload or
a long app switch on the phone lands back in the same session, with the clock caught up to the time
away. A second device opens into the same session and follows pauses, skips and the end. The
server keeps the one shared session in a small file in its data volume (`/data`, a Docker volume);
it forgets one nobody has touched for 24 hours. With no server (the Files app, or the chat
artifact) the page keeps the same copy in the browser's own storage instead. The API is two
calls, `GET` and `PUT /api/state`, described at the top of [main.go](main.go). The state is opaque
to the server; its shape (`v: 1`) is owned by the page, so change the page's snapshot and bump `v`
together. Opening the page in a browser while a session is running elsewhere joins it: that's the
point, but it also means the e2e test clears the session (below).

**Now:** on the Pi at `http://<pi>:8107` (plain HTTP, its own port). Because it isn't
HTTPS, the phone may not keep the screen awake (browsers only allow the wake lock on secure pages).
That and the microphone (phase 4) wait for the move behind the registry's HTTPS on the PC.

## Working on it

    tools/trinket check
    tools/trinket deploy round-timer       # builds through Portainer on the Pi
    tools/trinket deploy registry          # when gadget.json changes
    go test ./...                                  # the server (state API, the page byte for byte)
    node test/e2e.js http://<pi>:8107 /tmp/shots   # on the build box: "/" is the file byte for byte,
                                                   # 390/1280 px, light/dark, a session start, a
                                                   # reload, stats. It clears the shared session, so
                                                   # use a scratch copy: ADDR=:8199 DATA_DIR=/tmp/rt ./round-timer

The source is at `/src` in the container (the Go server, the page, the docs and `tools/`).
