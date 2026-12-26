# Laya background services (macOS)

Two login services keep Laya's judgments current without a browser tab open:

- `ai.leadpulse.laya-server` runs the local Laya server on `127.0.0.1:8765`.
- `ai.leadpulse.laya-worker` runs `scripts/laya-judgment-worker.ts --watch 900`: every 15 minutes
  it saves fit judgments for new or edited prospects and buyer-reply judgments for deals into
  `laya_judgments`. The Hermes enrichment queue reads the fit judgments to research likely buyers first.

The worker reads new buyer replies with Liquid AI's LFM3-1.7B (the whole deal set; Laya
still judges prospect fit). It needs `brew install llama.cpp` (0.8.0 or newer) and the model at
`~/Models/LiquidAI/LFM3-1.7B-GGUF/LFM3-1.7B-Q4_K_M.gguf`; it starts `llama-server` on
`127.0.0.1:8766` only while it has replies to read, then stops it. Without them, that part
logs `lfm3_reader_missing` and new replies stay unjudged. To go back to Laya reading deals,
add `--deal-reader laya` to the worker's arguments in its plist (or set
`LAYA_DEAL_READER=laya`) and restart it.

The worker needs the service-role key in `~/.config/leadpulse/supabase-secret-key` (mode 600).
Both run from this working tree, so a checkout of a broken branch stops them until you switch back.

Install (run each in Terminal):

```bash
mkdir -p ~/Library/Logs/leadpulse
cp scripts/launchd/ai.leadpulse.laya-*.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/ai.leadpulse.laya-server.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/ai.leadpulse.laya-worker.plist
```

Check: `launchctl print gui/$(id -u)/ai.leadpulse.laya-worker | grep state` and
`tail ~/Library/Logs/leadpulse/laya-worker.log` (counts only; never reply text or keys).

Remove:

```bash
launchctl bootout gui/$(id -u)/ai.leadpulse.laya-worker
launchctl bootout gui/$(id -u)/ai.leadpulse.laya-server
rm ~/Library/LaunchAgents/ai.leadpulse.laya-*.plist
```

# The Sunday backup (macOS)

`ai.leadpulse.weekly-backup` runs `scripts/weekly-backup.ts --if-due` at login and every day at
09:00. It copies only when this week (from Sunday) has no copy yet, so a Mac that was off or
offline on Sunday catches up. The database plan makes no backups of its own.

- Where: `~/LeadPulse backups`, readable by this user only. Never put it inside the repo: the repo is public.
- What: `leadpulse-<date>.json` (every table, exactly as stored) and `leadpulse-<date>.xlsx` (for reading).
  Logo pictures are not in it.
- Kept: the newest eight. When a copy is much smaller than the last one, no older copy is removed.
- It uses the same private key file as the worker. With the public key, the invoice tables come back empty.
- The app shows the last one in Accounts → Your data, with a red dot when it is late.

Install:

```bash
mkdir -p ~/Library/Logs/leadpulse
cp scripts/launchd/ai.leadpulse.weekly-backup.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/ai.leadpulse.weekly-backup.plist
```

Check: `tail ~/Library/Logs/leadpulse/weekly-backup.log` (table names and row counts only).
A copy right now: `node --no-warnings scripts/weekly-backup.ts`. Remove:

```bash
launchctl bootout gui/$(id -u)/ai.leadpulse.weekly-backup
rm ~/Library/LaunchAgents/ai.leadpulse.weekly-backup.plist
```

Putting data back: the `tables` part of the JSON holds the rows of each table. Upsert them by their
key, accounts first (`companies`, `contacts`, `deals`, then the rest), and only the rows that are
missing or damaged: a full overwrite would also undo everything logged since.
