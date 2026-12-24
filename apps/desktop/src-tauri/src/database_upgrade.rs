//! Phase 65.5: databases the OLD stack wrote, on the engine the app builds now.
//!
//! The SQL stack moved from sqlx 0.8.6 (SQLite 3.46.0) to 0.9.1 (SQLite 3.54.1). Every test of the new stack until here made its own database
//! with the new engine, so none of them could say whether a file an installed app wrote still opens, migrates, backs up and vacuums. These do,
//! with files the old stack wrote (`tests/fixtures/old-stack/`, see its README: WAL mode, with the newest rows only in the `-wal` beside the
//! file, as an app that was not closed cleanly leaves it). Each test copies the fixture into a folder of its own; the fixtures are never opened
//! in place.
//!
//! The migrations are run the way the page runs them (`localDb.ts`: the file split at `--> statement-breakpoint`, the tag row last, all of it
//! one `sql_batch` call), from the real files in `server/drizzle/`.

use crate::backup;
use crate::sql_batch::{run, Limits, Statement};
use crate::vacuum;
use serde_json::{json, Value};
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};
use sqlx::{Row, SqlitePool};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const FIXTURES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/old-stack");
const MIGRATIONS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../server/drizzle");
/// The count the fixtures were made against (`make-old-stack-databases.rs.txt` stops if the folder holds another number).
const MIGRATION_COUNT: usize = 24;
/// What the old engine writes into byte 96 of the header: its SQLite version number, 3.46.0.
const OLD_ENGINE: u32 = 3_046_000;

/// A folder of its own for one use in one test, removed after. Tests run in parallel and several install the same fixture, so the name carries a counter.
struct Folder(PathBuf);

static FOLDERS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

impl Folder {
  fn new(name: &str) -> Folder {
    let n = FOLDERS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!("listulator-upgrade-{name}-{}-{n}", std::process::id()));
    let _ = std::fs::remove_dir_all(&path);
    std::fs::create_dir_all(&path).unwrap();

    Folder(path)
  }

  fn database(&self) -> PathBuf {
    self.0.join(vacuum::DATABASE_FILE)
  }
}

impl Drop for Folder {
  fn drop(&mut self) {
    let _ = std::fs::remove_dir_all(&self.0);
  }
}

fn block<F: std::future::Future>(future: F) -> F::Output {
  tauri::async_runtime::block_on(future)
}

/// A fixture as the app finds its database: `listulator.sqlite` and the `-wal` beside it (never a `-shm`; SQLite makes that one). The header
/// proves the old engine wrote the file, so a fixture somebody remade by accident with the new stack is refused instead of trusted.
fn install(name: &str, with_log: bool) -> Folder {
  let folder = Folder::new(&format!("{name}{}", if with_log { "" } else { "-no-log" }));
  let source = Path::new(FIXTURES).join(format!("{name}.db"));
  let header = std::fs::read(&source).unwrap();
  assert_eq!(u32::from_be_bytes(header[96..100].try_into().unwrap()), OLD_ENGINE, "{name}.db was not written by SQLite 3.46.0");
  std::fs::copy(&source, folder.database()).unwrap();
  if with_log {
    let log = Path::new(FIXTURES).join(format!("{name}.db-wal"));
    assert!(std::fs::metadata(&log).unwrap().len() > 0, "{name}: an empty log is not what this test is about");
    std::fs::copy(log, folder.0.join(format!("{}-wal", vacuum::DATABASE_FILE))).unwrap();
  }

  folder
}

/// A pool like the app's: the file in WAL, foreign keys on, patience for the write lock. Never creates a file.
async fn open(path: &Path) -> SqlitePool {
  let options = SqliteConnectOptions::new().filename(path).create_if_missing(false).journal_mode(SqliteJournalMode::Wal);

  SqlitePoolOptions::new().max_connections(4).connect_with(options).await.unwrap()
}

fn statement(query: &str) -> Statement {
  Statement { query: query.to_string(), values: Vec::new() }
}

async fn rows(pool: &SqlitePool, query: &str) -> Vec<Vec<Value>> {
  run(pool, &[statement(query)], false, &Limits::DEFAULT).await.unwrap().remove(0).rows
}

async fn number(pool: &SqlitePool, query: &str) -> i64 {
  rows(pool, query).await[0][0].as_i64().unwrap()
}

/// The migration files as the page reads them: tag and statements, in order.
fn migration_files() -> Vec<(String, Vec<String>)> {
  let mut files: Vec<PathBuf> = std::fs::read_dir(MIGRATIONS).unwrap().map(|entry| entry.unwrap().path()).filter(|path| path.extension().is_some_and(|e| e == "sql")).collect();
  files.sort();
  assert_eq!(files.len(), MIGRATION_COUNT, "a migration was added: remake the fixtures (tests/fixtures/old-stack/README.md) and update MIGRATION_COUNT");

  files
    .iter()
    .map(|file| {
      let tag = file.file_stem().unwrap().to_string_lossy().to_string();
      // A Windows checkout may hold the files with CRLF (the first Windows run of this test found it): the fixtures were written from LF text, and
      // SQLite keeps the text of a CREATE as it was given, so the line ends are made the same before the schemas are compared.
      let statements = std::fs::read_to_string(file).unwrap().replace("\r\n", "\n").split("--> statement-breakpoint").map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();

      (tag, statements)
    })
    .collect()
}

/// `runLocalMigrations` and `applyMigration` of `localDb.ts` for a database no older build left half done: each file not yet recorded runs in one
/// call with its tag row last, a rebuild file (`PRAGMA foreign_keys` lines, which are taken out) with enforcement off. Returns how many files ran.
async fn migrate(pool: &SqlitePool) -> usize {
  run(pool, &[statement("CREATE TABLE IF NOT EXISTS __local_migrations (tag text PRIMARY KEY NOT NULL, applied_at integer NOT NULL)")], false, &Limits::DEFAULT).await.unwrap();
  let recorded: Vec<String> = rows(pool, "SELECT tag FROM __local_migrations").await.into_iter().map(|row| row[0].as_str().unwrap().to_string()).collect();
  let mut applied = 0;
  for (tag, statements) in migration_files() {
    if recorded.contains(&tag) {
      continue;
    }
    let body: Vec<&String> = statements.iter().filter(|s| !s.to_uppercase().starts_with("PRAGMA FOREIGN_KEYS")).collect();
    let mut batch: Vec<Statement> = body.iter().map(|s| statement(s)).collect();
    batch.push(Statement { query: "INSERT INTO __local_migrations (tag, applied_at) VALUES ($1, $2)".to_string(), values: vec![json!(tag), json!(1_800_000_000_000_i64)] });
    run(pool, &batch, body.len() < statements.len(), &Limits::DEFAULT).await.unwrap_or_else(|error| panic!("{tag}: {error:?}"));
    applied += 1;
  }

  applied
}

/// Everything a reader of the database could tell: the schema as SQLite stores it, and every row of every table, read the way the app reads.
async fn fingerprint(pool: &SqlitePool) -> BTreeMap<String, Vec<Vec<Value>>> {
  let mut all = BTreeMap::new();
  all.insert("<schema>".to_string(), rows(pool, "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").await);
  for table in rows(pool, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").await {
    let table = table[0].as_str().unwrap().to_string();
    let data = rows(pool, &format!("SELECT * FROM \"{table}\" ORDER BY rowid")).await;
    all.insert(table, data);
  }

  all
}

/// The batch refuses `PRAGMA` (that is its gate), so the test reads this one directly.
async fn freelist(pool: &SqlitePool) -> i64 {
  sqlx::query_scalar("PRAGMA freelist_count").fetch_one(pool).await.unwrap()
}

async fn assert_whole(pool: &SqlitePool, what: &str) {
  let integrity: String = sqlx::query_scalar("PRAGMA integrity_check").fetch_one(pool).await.unwrap();
  assert_eq!(integrity, "ok", "{what}: integrity_check");
  let broken = sqlx::query("PRAGMA foreign_key_check").fetch_all(pool).await.unwrap().len();
  assert_eq!(broken, 0, "{what}: rows that point at nothing");
}

#[test]
fn the_fixtures_are_what_they_say_and_the_engine_is_the_new_one() {
  let folder = install("v1.4.1", true);
  block(async {
    let pool = open(&folder.database()).await;
    assert_eq!(sqlx::query_scalar::<_, String>("SELECT sqlite_version()").fetch_one(&pool).await.unwrap(), "3.54.1", "the engine under test is the new one");
    assert_whole(&pool, "v1.4.1").await;
    assert_eq!(number(&pool, "SELECT count(*) FROM users").await, 1);
    assert_eq!(number(&pool, "SELECT count(*) FROM lists").await, 12);
    assert_eq!(number(&pool, "SELECT count(*) FROM list_items").await, 720);
    assert_eq!(number(&pool, "SELECT count(*) FROM dismissed_items").await, 1);
    assert_eq!(number(&pool, "SELECT count(*) FROM __local_migrations").await, MIGRATION_COUNT as i64);
    // Rows that exist only in the log the old engine left: 240 consumed by the data, 3 more by the last session's progress marks.
    assert_eq!(number(&pool, "SELECT count(*) FROM list_items WHERE consumed_at IS NOT NULL").await, 243);
    assert_eq!(rows(&pool, "SELECT consumed_at FROM list_items WHERE id = 'l01-i001'").await, vec![vec![json!(1_767_225_600_000_i64 + 9_000_000)]]);
    // Text the old engine stored comes back whole.
    assert_eq!(rows(&pool, "SELECT title FROM list_items WHERE id = 'l03-i011'").await, vec![vec![json!("Item 11 — Ünïcode 日本語 3")]]);
    pool.close().await;
  });
}

#[test]
fn the_log_beside_the_file_is_what_holds_the_newest_rows() {
  // Without its `-wal` the mid fixture's main file is the empty schema; with it, the data is there. If this ever reads 720 without the log, the
  // fixture no longer tests recovery from a log.
  let bare = install("v1.4.1-mid", false);
  let logged = install("v1.4.1-mid", true);
  block(async {
    let pool = open(&bare.database()).await;
    assert_eq!(number(&pool, "SELECT count(*) FROM list_items").await, 0);
    pool.close().await;
    let pool = open(&logged.database()).await;
    assert_eq!(number(&pool, "SELECT count(*) FROM list_items").await, 720);
    assert_whole(&pool, "v1.4.1-mid").await;
    pool.close().await;
  });
}

#[test]
fn migrations_are_idempotent_on_a_database_that_is_already_current() {
  let folder = install("v1.4.1", true);
  block(async {
    let pool = open(&folder.database()).await;
    let before = fingerprint(&pool).await;

    assert_eq!(migrate(&pool).await, 0, "every file is recorded: none runs again");
    assert_eq!(migrate(&pool).await, 0);
    assert_eq!(fingerprint(&pool).await, before, "nothing changed, not a row, not the schema");
    assert_whole(&pool, "after the second pass").await;
    pool.close().await;
  });
}

#[test]
fn an_older_install_migrates_to_exactly_the_schema_a_fresh_one_gets_and_keeps_its_data() {
  let folder = install("v1.4.1-mid", true);
  let fresh = Folder::new("fresh");
  block(async {
    // A fresh install: an empty file, every migration.
    let created = SqliteConnectOptions::new().filename(fresh.database()).create_if_missing(true).journal_mode(SqliteJournalMode::Wal);
    let fresh_pool = SqlitePoolOptions::new().max_connections(4).connect_with(created).await.unwrap();
    assert_eq!(migrate(&fresh_pool).await, MIGRATION_COUNT);
    let fresh_schema = rows(&fresh_pool, "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").await;
    fresh_pool.close().await;

    let pool = open(&folder.database()).await;
    let items_before = rows(&pool, "SELECT id, list_id, title, order_index, consumed_at FROM list_items ORDER BY id").await;
    assert_eq!(items_before.len(), 720);
    assert_eq!(migrate(&pool).await, MIGRATION_COUNT - 15, "migrations 0015 to 0023 run on the new engine");

    let schema = rows(&pool, "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").await;
    assert_eq!(schema, fresh_schema, "an old install and a fresh one end with the same schema");
    assert_eq!(rows(&pool, "SELECT id, list_id, title, order_index, consumed_at FROM list_items ORDER BY id").await, items_before, "the items are untouched");
    assert_eq!(number(&pool, "SELECT count(*) FROM lists").await, 12);
    assert_eq!(number(&pool, "SELECT count(*) FROM __local_migrations").await, MIGRATION_COUNT as i64);
    assert_whole(&pool, "after the migrations").await;

    let after = fingerprint(&pool).await;
    assert_eq!(migrate(&pool).await, 0);
    assert_eq!(fingerprint(&pool).await, after, "a second start changes nothing");
    pool.close().await;
  });
}

#[test]
fn the_backup_before_a_version_change_is_a_whole_copy_that_includes_the_log() {
  // What the database holds, read from a second copy of the fixture, so that the one the backup is taken from has never been opened by a pool:
  // its newest rows are still only in the log.
  let reference = install("v1.4.1", true);
  let before = block(async {
    let pool = open(&reference.database()).await;
    let print = fingerprint(&pool).await;
    pool.close().await;

    print
  });
  let folder = install("v1.4.1", true);
  // No marker file: a database an older version left, the shape a first run of a new version meets.
  assert!(!folder.0.join(backup::MARKER_FILE).exists());

  let name = match backup::back_up(&folder.0, "2.1.0") {
    backup::Outcome::BackedUp { name, pruned } => {
      assert_eq!(pruned, 0);
      name
    }
    other => panic!("expected a backup, got {other:?}"),
  };
  assert_eq!(backup::back_up(&folder.0, "2.1.0"), backup::Outcome::Unchanged, "the marker now names the version");

  block(async {
    let copy = folder.0.join(backup::BACKUP_FOLDER).join(&name);
    assert!(name.starts_with(backup::PREFIX) && name.ends_with(backup::SUFFIX), "{name}");
    let pool = open(&copy).await;
    assert_whole(&pool, "the backup").await;
    assert_eq!(fingerprint(&pool).await, before, "the copy holds every row of the original, the ones that were only in its log too");
    pool.close().await;
  });
}

#[test]
fn vacuum_gives_space_back_on_a_file_the_old_engine_wrote() {
  let folder = install("v1.4.1", true);
  block(async {
    let pool = open(&folder.database()).await;
    // 14 MB of pages made and dropped by the new engine inside the old file: a database that had a big list and lost it.
    sqlx::query("CREATE TABLE bloat (b blob)").execute(&pool).await.unwrap();
    sqlx::query("WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c WHERE x < 3500) INSERT INTO bloat SELECT zeroblob(4096) FROM c").execute(&pool).await.unwrap();
    sqlx::query("DROP TABLE bloat").execute(&pool).await.unwrap();
    pool.close().await;
  });
  let before = block(async {
    let pool = open(&folder.database()).await;
    let print = fingerprint(&pool).await;
    assert!(freelist(&pool).await > 3000, "the dropped pages are free");
    pool.close().await;

    print
  });
  let size_before = std::fs::metadata(folder.database()).unwrap().len();
  assert!(size_before > 12 * 1024 * 1024, "{size_before}");

  match vacuum::reclaim(&folder.database()) {
    vacuum::Outcome::Vacuumed { before: was, after } => {
      assert_eq!(was, size_before);
      assert!(after < 1024 * 1024, "the file is {after} bytes after, was {was}");
    }
    other => panic!("expected the file to be vacuumed, got {other:?}"),
  }

  block(async {
    let pool = open(&folder.database()).await;
    assert_whole(&pool, "after the vacuum").await;
    assert_eq!(freelist(&pool).await, 0);
    assert_eq!(fingerprint(&pool).await, before, "the vacuum kept every row and the schema");
    pool.close().await;
  });
}

#[test]
fn a_statement_the_page_sends_still_reads_what_the_old_engine_stored() {
  // The page's own reads (`sql_batch::run`, the same code the app runs) over the whole of one list, in the app's order.
  let folder = install("v1.4.1", true);
  block(async {
    let pool = open(&folder.database()).await;
    let list = run(
      &pool,
      &[Statement { query: "SELECT id, title, \"group\", notes, year, time_to_consume_is_estimated FROM list_items WHERE list_id = $1 ORDER BY order_index".to_string(), values: vec![json!("l02")] }],
      false,
      &Limits::DEFAULT,
    )
    .await
    .unwrap()
    .remove(0);

    assert_eq!(list.rows.len(), 60);
    assert_eq!(list.rows[6][0], json!("l02-i007"));
    assert!(list.rows[6][3].as_str().unwrap().contains("日本語"), "{:?}", list.rows[6]);
    assert_eq!(list.rows[4][2], Value::Null, "an item with no group stays null");
    let name: String = sqlx::query("SELECT title FROM lists WHERE id = 'l02'").fetch_one(&pool).await.unwrap().try_get(0).unwrap();
    assert_eq!(name, "Fixture list 02 (game)");
    pool.close().await;
  });
}
