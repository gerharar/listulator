# Databases the OLD stack wrote (Phase 65.5)

`v1.4.1.db` + `v1.4.1.db-wal` are what the 2.0.x app leaves behind: WAL mode, all 24 migrations applied (`server/drizzle/0000` to `0023`, unchanged
since v1.4.1), 1 user, 12 lists, 720 items, and the newest rows (migrations 0015 to 0023 and three progress marks) only in the `-wal` beside the
file. `v1.4.1-mid.db` + `.db-wal` is an older install: migrations 0000 to 0014 only, and every row of data in the `-wal` (the main file holds
the empty schema). Everything in them is made up.

They were written by **sqlx 0.8.6 on libsqlite3-sys 0.30.1, which is SQLite 3.46.0**, the engine of the released 2.0.x app: the header of each
`.db` says so (bytes 96 to 99 are 3046000) and `src/database_upgrade.rs` checks that before it trusts them. The test opens them on the engine the
app builds now (SQLite 3.54.1) in a scratch folder, so these files are never changed.

The names end in `.db`, not `.sqlite`, because `.gitignore` ignores `*.sqlite` and `*.sqlite-wal`.

## Making them again

Only needed if a migration is added and the fixtures should know it. They are made with the old stack ON PURPOSE: do not make them with the
app's own `Cargo.lock`. The recipe is two text files here (not a crate, so no `Cargo.lock` of a deliberately old `libsqlite3-sys` sits in the
repo for Dependabot to flag):

1. In a new empty folder outside the repo: save `make-old-stack-databases.Cargo.toml.txt` as `Cargo.toml` and
   `make-old-stack-databases.rs.txt` as `src/main.rs`.
2. `cargo build` there (it prints `SQLite 3.46.0` when it runs, and stops if it is any other version).
3. `./target/debug/make-old-stack-databases <this repo>/server/drizzle <an empty output folder>`
4. Copy the four files from the output folder over the ones here. If the migration count changed, update the constants in
   `src/database_upgrade.rs` (`MIGRATIONS`, the counts) as well.
