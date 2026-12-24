use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

mod backup;
mod close_hold;
#[cfg(test)]
mod database_upgrade;
mod fullscreen;
mod isolation_csp;
mod navigation;
mod sql_batch;
mod vacuum;
mod window_fit;
mod window_save;

/// Set at start-up when the window was left in full screen; cleared once re-entered.
static PENDING_FULLSCREEN: AtomicBool = AtomicBool::new(false);

/// Which full-screen changes get recorded (`fullscreen.rs`). Set up in `setup`.
static TRACKER: Mutex<Option<fullscreen::Tracker>> = Mutex::new(None);

fn with_tracker<T>(action: impl FnOnce(&mut fullscreen::Tracker) -> T) -> Option<T> {
  TRACKER.lock().ok()?.as_mut().map(action)
}

/// What the window-state plugin keeps: everything but full screen, which `fullscreen.rs` records itself.
#[cfg(desktop)]
fn window_state_flags() -> tauri_plugin_window_state::StateFlags {
  tauri_plugin_window_state::StateFlags::all() - tauri_plugin_window_state::StateFlags::FULLSCREEN
}

/// Set while a save of the window state is waiting (`window_save.rs`).
#[cfg(desktop)]
static SAVE_PENDING: AtomicBool = AtomicBool::new(false);

/// Writes the window-state file a moment after the window last moved or resized (BL-088: the Windows updater ends the app without
/// the exit events that save it).
///
/// The save itself runs on the main thread, never on the timer's thread. The plugin's `save_window_state` holds its cache lock while
/// it asks the window for its size and state; from another thread that asks the main thread and waits, and the plugin's own
/// resize and move handlers (which run on the main thread) take the same lock: each waits for the other and the window freezes
/// (found in the first `v1.0.1` draft: a hung app, both systems; a process sample showed exactly this). On the main thread the
/// window answers directly and the handlers cannot run at the same time.
#[cfg(desktop)]
fn save_window_state_soon(app: &tauri::AppHandle) {
  use tauri_plugin_window_state::AppHandleExt;

  let app = app.clone();
  window_save::schedule(&SAVE_PENDING, window_save::DELAY, move || {
    let on_main_thread = app.clone();
    let handed_over = app.run_on_main_thread(move || {
      if let Err(error) = on_main_thread.save_window_state(window_state_flags()) {
        log::warn!("could not save the window state: {error}");
      }
    });
    if let Err(error) = handed_over {
      log::warn!("could not save the window state: {error}");
    }
  });
}

/// The window has been shown and focused once (`fit_window_once` may now run). Before that the plugin is still putting it back.
#[cfg(desktop)]
static FIT_STARTED: AtomicBool = AtomicBool::new(false);
/// The restored window has not been checked against its monitor yet.
#[cfg(desktop)]
static FIT_PENDING: AtomicBool = AtomicBool::new(false);

/// Grows the window to its configured minimum (H-049) and brings it inside its monitor's usable area, once per run (BL-095): the
/// window-state plugin restores a saved size below the minimum, and without checking it fits, so a window saved on a bigger monitor or at another scale could come back with its bottom under the
/// taskbar. Waits for the window's normal state: a window restored maximized is checked the first time it is un-maximized, because
/// that is when the saved size takes effect. The decisions are `window_fit::at_least` and `window_fit::fit`; this only asks the window
/// and applies the answer. On a screen too small for the minimum it asks for the usable area (unverified where the system holds a set size to the minimum).
/// Runs on the main thread (window events do) and calls no plugin; the plugin saves the new size by its own resize handler.
#[cfg(desktop)]
fn fit_window_once(window: &tauri::Window) {
  use tauri::{PhysicalPosition, PhysicalSize};

  if !FIT_PENDING.load(Ordering::SeqCst) {
    return;
  }
  if window.is_maximized().unwrap_or(true) || window.is_fullscreen().unwrap_or(true) || window.is_minimized().unwrap_or(true) {
    return;
  }
  FIT_PENDING.store(false, Ordering::SeqCst);

  let (Ok(position), Ok(outer), Ok(inner), Ok(Some(monitor))) =
    (window.outer_position(), window.outer_size(), window.inner_size(), window.current_monitor())
  else {
    return;
  };
  let work = monitor.work_area();
  let area = window_fit::Rect { x: work.position.x, y: work.position.y, width: work.size.width, height: work.size.height };
  let grown = minimum_size(window).map_or((inner.width, inner.height), |minimum| {
    window_fit::at_least((inner.width, inner.height), minimum, window.scale_factor().unwrap_or(1.0))
  });
  // The frame grows with the inside; the monitor check is made on the size the window is about to have.
  let width = outer.width + (grown.0 - inner.width);
  let height = outer.height + (grown.1 - inner.height);
  let fit = window_fit::fit(window_fit::Rect { x: position.x, y: position.y, width, height }, area);

  let (shrink_width, shrink_height) = fit.map_or((0, 0), |fit| (fit.shrink_width, fit.shrink_height));
  let size = PhysicalSize::new(grown.0.saturating_sub(shrink_width), grown.1.saturating_sub(shrink_height));
  if size != inner {
    if let Err(error) = window.set_size(size) {
      log::warn!("could not fit the window to its monitor: {error}");
    }
  }
  if let Some(fit) = fit {
    if let Err(error) = window.set_position(PhysicalPosition::new(fit.x, fit.y)) {
      log::warn!("could not fit the window to its monitor: {error}");
    }
  }
}

/// The minimum size the config gives this window, in logical pixels.
#[cfg(desktop)]
fn minimum_size(window: &tauri::Window) -> Option<(f64, f64)> {
  use tauri::Manager;

  let config = window.app_handle().config().app.windows.iter().find(|config| config.label == window.label())?;

  Some((config.min_width?, config.min_height?))
}

#[cfg(desktop)]
fn config_dir(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
  use tauri::Manager;

  app.path().app_config_dir().ok()
}

/// Restarts the app after an update was installed (macOS: Windows restarts through its installer). Goes through the exit events
/// (`request_restart`), not `restart()`: on the main thread `restart()` skips them, and the window's size and the full-screen
/// state are saved on them. Takes nothing from the page: the only parameter is the app handle Tauri supplies. Not run by a test
/// (it replaces the process); `tauriCapabilities.guard.test.ts` reads this source, and a built app is the proof.
#[tauri::command]
fn relaunch(app: tauri::AppHandle) {
  app.request_restart();
}

/// The page says whether a whole-list run holds the window's close (H-015, `close_hold.rs`). The only parameter is the flag; a hold lapses
/// by itself after 20 seconds unless it is renewed, so a page that hangs cannot make the app impossible to close.
#[tauri::command]
fn hold_close(held: bool) {
  close_hold::hold(held);
}

/// The page asks, when the lists will not load, whether a copy of the database exists and where (52.3, `backup.rs`). Takes nothing and
/// only reads: it gives back a folder and a count, never a way to open, read or delete a copy. `None` says nothing to show.
#[tauri::command]
fn backups_info(app: tauri::AppHandle) -> Option<backup::Info> {
  use tauri::Manager;

  app.path().app_config_dir().ok().and_then(|dir| backup::existing(&dir))
}

/// The app's configuration and permissions, compiled in. `generate_context!` can be used once per crate, so the tests that run the SQL
/// plugin's own commands in a mock app (`sql_batch.rs`) take the context from here too, with the capability file that lets them through.
fn app_context<R: tauri::Runtime>() -> tauri::Context<R> {
  tauri::generate_context!()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  // The page's CSP must allow this build's own isolation frame, whose scheme is made at compile time: see `isolation_csp`.
  let mut context = app_context::<tauri::Wry>();
  let isolation_scheme = isolation_csp::allow_isolation_frame(&mut context);

  let builder = tauri::Builder::default();
  // Restores the window as it was left: size, position, maximized (F13). Full screen is
  // left out: the plugin records it at quit, which saved `false` whenever a quit landed
  // while the window was briefly windowed (fullscreen.rs); this file records it instead.
  // On the builder, not in `setup`: registered there it arrives after the window
  // is created, never tracks it, and saves an empty state.
  #[cfg(desktop)]
  let builder = builder.plugin(
    tauri_plugin_window_state::Builder::default()
      .with_state_flags(window_state_flags())
      .build(),
  );
  // Checks for a release and installs one signed with the owner's key; the key, the address and `requireSignedVersion` are in
  // `tauri.conf.json` (task 20.10a, docs/security-review.md section 13). Nothing runs until the page asks, and the hook admits
  // only the calls the client makes.
  #[cfg(desktop)]
  let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
  // macOS ignores the plugin's full-screen restore: it runs before the window is on
  // screen, so the window only gets the screen's size. When it was left in full
  // screen, enter it again the first time the (now visible) window takes focus.
  #[cfg(desktop)]
  let builder = builder.on_window_event(|window, event| match event {
    tauri::WindowEvent::Focused(true) => {
      if PENDING_FULLSCREEN.swap(false, Ordering::SeqCst) {
        let _ = window.set_fullscreen(true);
      }
      if !FIT_STARTED.swap(true, Ordering::SeqCst) {
        FIT_PENDING.store(true, Ordering::SeqCst);
      }
      fit_window_once(window);
    }
    // Entering or leaving full screen resizes the window: record the change, if it is one.
    tauri::WindowEvent::Resized(_) => {
      use tauri::Manager;

      fit_window_once(window);
      save_window_state_soon(window.app_handle());
      let Ok(now) = window.is_fullscreen() else { return };
      if let Some(change) = with_tracker(|tracker| tracker.observe(now)).flatten() {
        if let Some(dir) = config_dir(window.app_handle()) {
          if let Err(error) = fullscreen::write(&dir, change) {
            log::warn!("could not record full screen: {error}");
          }
        }
      }
    }
    tauri::WindowEvent::Moved(_) => {
      use tauri::Manager;

      fit_window_once(window);
      save_window_state_soon(window.app_handle());
    }
    // The window's own close (its button, Alt+F4) while a run holds it: not carried out, and the page asks (H-015). Only a close that goes
    // ahead is recorded as one.
    tauri::WindowEvent::CloseRequested { api, .. } => {
      use tauri::Manager;

      if close_hold::is_held() {
        api.prevent_close();
        close_hold::ask(window.app_handle());
      } else {
        with_tracker(fullscreen::Tracker::closing);
      }
    }
    tauri::WindowEvent::Destroyed => {
      with_tracker(fullscreen::Tracker::closing);
    }
    _ => {}
  });

  builder
    .invoke_handler(tauri::generate_handler![relaunch, hold_close, backups_info, sql_batch::sql_batch])
    // Keeps the window on the app's own page: nothing else may be navigated to (SR-015, navigation.rs).
    .plugin(navigation::guard(isolation_scheme))
    .plugin(tauri_plugin_sql::Builder::default().build())
    .plugin(tauri_plugin_store::Builder::default().build())
    .plugin(tauri_plugin_http::init())
    // Opens the About page's links in the system browser, never in the app's own window (task 11.21).
    .plugin(tauri_plugin_opener::init())
    .setup(|app| {
      #[cfg(desktop)]
      let left_in_fullscreen = config_dir(app.handle())
        .map(|dir| fullscreen::left_in_fullscreen(&dir, tauri_plugin_window_state::DEFAULT_FILENAME))
        .unwrap_or(false);
      #[cfg(desktop)]
      if let Ok(mut tracker) = TRACKER.lock() {
        *tracker = Some(fullscreen::Tracker::new(left_in_fullscreen));
      }
      #[cfg(desktop)]
      if left_in_fullscreen {
        use tauri::Manager;

        PENDING_FULLSCREEN.store(true, Ordering::SeqCst);
        // Don't wait for a click: an app started from a background process (a
        // terminal, `tauri dev`) is not brought to the front by macOS, so the first
        // focus may never come. Bring the window forward and enter full screen, then
        // check: macOS ignores the request while the window is not on screen yet (a
        // slow launch), so a single attempt at a fixed delay could silently miss.
        // Each check waits out the ~1 s full-screen animation before asking again,
        // so a transition in progress is never toggled back. The focus hook stays
        // as the fallback.
        if let Some(window) = app.get_webview_window("main") {
          std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(300));
            for attempt in 1..=5 {
              if window.is_fullscreen().unwrap_or(false) {
                PENDING_FULLSCREEN.store(false, Ordering::SeqCst);
                log::info!("full screen restored after {} request(s)", attempt - 1);
                return;
              }
              let _ = window.set_focus();
              let _ = window.set_fullscreen(true);
              std::thread::sleep(std::time::Duration::from_millis(1500));
            }
            with_tracker(fullscreen::Tracker::restore_gave_up);
            log::warn!("full screen not restored after 5 attempts");
          });
        }
      }
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      // Phase 52: the first start of a new version keeps a copy of the database as the last one left it, before anything can migrate it.
      // First, so the copy is of that file and not of a vacuumed one; never stops the start (backup.rs).
      #[cfg(desktop)]
      if let Some(dir) = config_dir(app.handle()) {
        match backup::back_up(&dir, &app.package_info().version.to_string()) {
          backup::Outcome::BackedUp { name, pruned } => log::info!("database copied to backups/{name}, {pruned} older removed"),
          backup::Outcome::FirstInstall => log::info!("first start: no database to copy yet"),
          backup::Outcome::Skipped(reason) => log::warn!("database not copied: {reason}"),
          backup::Outcome::Unchanged => {}
        }
      }
      // BL-151: a database that is mostly the free pages of deleted lists is rewritten. Here, in `setup`, because the page cannot reach
      // the database until `setup` returns (vacuum.rs says why); it never stops the start.
      #[cfg(desktop)]
      if let Some(dir) = config_dir(app.handle()) {
        match vacuum::reclaim(&dir.join(vacuum::DATABASE_FILE)) {
          vacuum::Outcome::Vacuumed { before, after } => log::info!("database vacuumed: {before} -> {after} bytes"),
          vacuum::Outcome::Skipped(reason) => log::warn!("database not vacuumed: {reason}"),
          vacuum::Outcome::NotWorthIt => {}
        }
      }
      Ok(())
    })
    .build(context)
    .expect("error while building tauri application")
    .run(|_app, event| {
      // Cmd+Q: the app is quitting, and whatever the window does from here is not a choice. (An exit request with no code also comes when the
      // last window is already gone: preventing that would leave an app with no window, so a held close is only ever held at the window, H-015.)
      if let tauri::RunEvent::ExitRequested { .. } = event {
        with_tracker(fullscreen::Tracker::closing);
      }
    });
}
