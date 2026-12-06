# One library on two computers (Google Drive)

## Why

The student studies at home on the PC with the Yoga as the board, and away from home on the Yoga alone. Lessons,
topics and the Ent must be the same on both. The user chose: Rivendell installed on both computers, the library in a
Google Drive folder (option 2). At home the Yoga keeps opening the PC's Rivendell as the board, as today.

## Approaches considered

1. The Yoga always connects to the PC over Tailscale: nothing to build, but away from home the PC must be on and awake.
2. **Chosen:** each computer runs Rivendell on a library kept in Google Drive.
3. A server of our own or git syncing: too much for one student.

## Decisions

- **Where the library is, per computer.** A small device file `~/.rivendell/device.json` holds `library` and
  `materials` paths. Order: `RIVENDELL_HOME` env → device file → `~/Rivendell`. Materials: `RIVENDELL_MATERIALS` →
  device file → the kse-moodle-sync root. Settings shows both and can change them. Moving the library to a new empty
  folder copies it there; the old folder stays as a backup; pointing at a folder that already has a library (the
  second computer) adopts it.
- **What stays on each computer.** Paired devices (`devices.json`, token hashes) move to `~/.rivendell/`: another
  computer must not accept this one's tablets.
- **Who is studying where.** Each running Rivendell keeps `<library>/hosts/<computer>.json` fresh (every minute, and
  at lesson start/end) with its open lesson. One file per computer, so Drive never merges two writers. Another
  computer's file younger than 3 minutes means "Rivendell is open there": Home shows it, and continuing a practice
  that is open there is refused with a clear message.
- **Safe writes.** Every library file is written through a temp file and a rename, so Drive never uploads half a
  file. A course file that exists but can't be read (mid-sync) is never overwritten with an empty topic list.
- Session ids already carry date, time and a random part, so two computers never make the same one.

## Left to the builder

The exact Settings layout, the heartbeat interval within a minute or two, the wording.
