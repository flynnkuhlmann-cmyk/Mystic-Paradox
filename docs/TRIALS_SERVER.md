# A private server for Trials

This guide sets up a self-hosted Mystic Paradox server for practising Trials. You choose which trial is featured, or
make the rotation fast. You can give your group endgame gear and wipe the leaderboards whenever you like.

Set up a normal self-hosted server first with [Self-hosting](SELF_HOSTING.md). Everything here is settings and commands
on top of it.

| You want to | Use |
|---|---|
| Fight one trial for as long as you like | `TRIALS_FEATURED_WEEK` |
| Cycle through every trial quickly | `TRIALS_ROTATION_MINUTES` |
| Give your group endgame progression and items | `npm run trials:max-gear` |
| Start the leaderboards fresh | `npm run trials:reset-leaderboards` |

## 1. Choose the trial

The game has 181 numbered Trials weeks (`001` to `181`). Each week is one Behemoth on Easy, Hard (Normal) and Elite.
To see which Behemoth each week fights, list them from the hunt tables you generated from your own game
([Generating game data](GENERATING_GAME_DATA.md)):

```bash
node scripts/list-trials-weeks.mjs
```

To narrow the list to one Behemoth, add part of its name:

```bash
node scripts/list-trials-weeks.mjs --filter=shrike
```

The names are the game's internal Behemoth names. The week the rotation features now is marked `<- featured now`.

## 2. The settings

Set these in **both** `ParadoxBackend/.env` and `ParadoxDirector/.env`, then restart the Backend, the Director and its
hubs. The Director passes its environment to every hub and hunt server it starts, so the game runtime reads the same
values.

### Option A: fix one trial

```ini
# The week number from list-trials-weeks.mjs. Blank = follow the rotation.
TRIALS_FEATURED_WEEK=42
```

- Every Trials hunt then launches that week's row, and Ramsgate's Trials board shows it.
- The leaderboards keep collecting runs for that row until you reset them (step 4).
- The weekly title awards still pay out at the end of each rotation period, counting only that period's runs.
- **Restart the hubs at least once a week.** The runtime schedules the fixed trial for 7 days from the hub's start, the
  length the game's HUD expects. After that the hub stops offering Trials until it restarts.

### Option B: a fast rotation

```ini
# Minutes per trial. 10080 = one week (the game's own). 60 = a new trial every hour.
TRIALS_ROTATION_MINUTES=60
TRIALS_FEATURED_WEEK=
```

Each rotation period is a separate leaderboard week, so the title awards run once per period. With a short rotation that
means many titles. Switch them off with `TRIALS_TITLE_DIFFICULTIES=off` on the Backend, or keep them for Elite only
with `TRIALS_TITLE_DIFFICULTIES=Elite`.

### Suggested settings for a small Trials group

These settings already exist. The values suit a handful of friends on one PC or a small VPS:

```ini
# ParadoxDirector/.env
RAMSGATE_HUB=on               # Trials are started from Ramsgate's Trials board: keep the dedicated Ramsgate
TRAINING_HUB=off              # the Training Grounds start only when someone asks for them
MAX_CONCURRENT_HUNT_SERVERS=2 # each hunt server takes about 1 GB of RAM; raise it if more groups play at once
ENABLE_PUBLIC_HUNT_REUSE=0    # every Trials hunt gets its own server

# ParadoxBackend/.env
MYSTICPARADOX_GAUNTLET=on     # the Gauntlet, if you also want it
```

### Realms

A trial hosted on a player's PC (a Paradox realm hunt) is pinned to the row the Backend chose, so a fixed trial also
applies there. A realm's **Ramsgate** runs with the host's own environment and does not see `TRIALS_FEATURED_WEEK`.
It can show a different Behemoth on its Trials board, but the hunt that launches is still the fixed one. For a Trials
server, play from the dedicated Ramsgate.

## 3. Give your group endgame progression and items

This uses the Backend's tester kit, the same run as the admin API's "tester max". It needs no admin sign-in.

1. Copy `ParadoxBackend/game-data/tester_max_kit.example.json` to `tester_max_kit.json` in the same folder.
2. Fill it in with ids from **your own** generated game data:
   - `progression`: the XP tracks to raise. A track must be in `progression_config.json`. `"max"` means its top rank.
   - `inventory`: stacked items by catalog id. Each id must be in `inventory_storage_policy.json`.
   - `currencies`: `CURRENCY_*` amounts.

   The command checks every id and refuses ids that are not in your data. Instanced gear, such as a specific weapon
   at a specific level, is not part of the kit. Grant that from the admin API's weapon grants
   (`/admin/v1/players/:userId/weapons/preview`).
3. Each player signs in to the game once, so they have a character.
4. Run the command from `ParadoxBackend`. It reads the same `.env` as the Backend:

   ```bash
   npm run trials:max-gear -- --player=YourName --player=friend@example.com --confirm=MAX_GEAR
   ```

   `--player` takes a username, an email or a userId; repeat it for each player. Progression is never lowered, and
   running it twice on the same day applies nothing new. Each run goes into the admin audit log as
   `cli:trials-max-gear`. The command refuses to run while the grant emergency stop is on.

## 4. Reset the leaderboards

Run these from `ParadoxBackend`. Without `--confirm`, a command only counts what it would delete.

Count the runs on the current week's Easy, Hard and Elite boards:

```bash
npm run trials:reset-leaderboards -- --current
```

Delete them:

```bash
npm run trials:reset-leaderboards -- --current --confirm=RESET_TRIALS_LEADERBOARDS
```

Delete one row's board (repeat `--row` for more):

```bash
npm run trials:reset-leaderboards -- --row=Arena_MatchmakerHunt_Elite_042 --confirm=RESET_TRIALS_LEADERBOARDS
```

Delete every Trials run:

```bash
npm run trials:reset-leaderboards -- --all --confirm=RESET_TRIALS_LEADERBOARDS
```

With `TRIALS_FEATURED_WEEK` set, `--current` means the fixed trial's boards. Titles already paid out are kept. The
Backend can stay running.

## Checking it works

- The Backend and Director logs show `[TrialsRotation] fixed by TRIALS_FEATURED_WEEK featured=_042 -> ...` when a Trials
  hunt launches.
- The hub's runtime log shows `[TrialsSchedule] Initialize: TRIALS_FEATURED_WEEK row='Scheduled_Arena_Hunt_042'`.
- An invalid value (not a whole number from 1 to 181) logs a warning and leaves the rotation running.
