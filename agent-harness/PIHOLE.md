# Pi-hole CLI-Anything architecture

The fork ships the Bash installer and management commands. FTL owns DNS and
the dashboard API. The dashboard's domain and list management data lives in
gravity.db, whose schema is in `advanced/Templates/gravity.db.sql`. Gravity
itself uses FTL's embedded SQLite shell to manage the database.

The harness uses that same shell for offline inspection. `gravity summary`
counts database rows and reports the schema version. `gravity lookup` finds
literal domain rules and sources containing an exact domain. It reports stored
enable flags. Evaluating regexes, group membership, and final DNS decisions
requires runtime context outside the snapshot.

One-shot commands and the REPL share Click commands. The REPL inherits its
snapshot path from startup, with an optional path override on each command
line. There is no writable Pi-hole state or session file to save or roll back.
The text and JSON results are the final output. The workflow has no separate
rendering stage.
