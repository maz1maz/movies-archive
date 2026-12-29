-- D1 database schema for the film archive
-- Run: npx wrangler d1 execute movies-archive --file=schema.sql

CREATE TABLE IF NOT EXISTS films (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT 'بدون نام',
  originalTitle TEXT,
  myReview TEXT,
  episodeProgress TEXT,
  posterColor TEXT,
  closet TEXT,
  shelf TEXT,
  row TEXT,
  director TEXT,
  producer TEXT,        -- برای سریال بهتره جای کارگردان (چون هر قسمت کارگردان جدا داره)
  cast TEXT,            -- JSON array
  year INTEGER,
  genre TEXT,           -- JSON array
  rating REAL,
  runtime INTEGER,
  country TEXT,
  synopsis TEXT,
  poster TEXT,
  studio TEXT,
  rated TEXT,
  format TEXT,
  borrowedTo TEXT,
  borrowedDate TEXT,
  watched INTEGER DEFAULT 0,
  imdbId TEXT,
  imdbVotes TEXT,
  metadataEnrichmentAttemptedAt TEXT,
  myRating INTEGER DEFAULT 0,             -- امتیاز شخصی کاربر (۰ تا ۵)
  criterion INTEGER DEFAULT 0,            -- نسخه‌ی کرایتریون هست یا نه
  criterionCopies INTEGER,                -- تعداد نسخه‌های کرایتریون (وقتی criterion=1)
  copies INTEGER DEFAULT 1,               -- تعداد نسخه‌های فیزیکی این عنوان
  mediaType TEXT DEFAULT 'physical',      -- physical | digital
  driveNumber TEXT,                       -- برای آیتم‌های دیجیتال
  resolution TEXT,                        -- کیفیت تصویر نسخه‌ی دیجیتال (مثلاً 1080p، 4K)
  videoFormat TEXT,                       -- فرمت فایل نسخه‌ی دیجیتال (مثلاً MKV، MP4)
  hasSubtitle INTEGER,                    -- زیرنویس داره یا نه (فقط دیجیتال)
  dubbed INTEGER,                         -- دوبله‌شده یا نه (فقط دیجیتال)
  itemType TEXT DEFAULT 'movie',          -- movie | series
  seasonsEpisodes TEXT,                   -- برای سریال‌ها
  seasonDrives TEXT,                       -- JSON: [{seasons:"1-3", drive:"HDD-01"}, ...] فصل‌های سریال روی چه هاردی
  totalSeasonsProduced INTEGER,           -- تعداد کل فصل‌های تولیدشده‌ی سریال (از TVMaze)
  totalSeasonsUpdatedAt TEXT,             -- آخرین بار که totalSeasonsProduced چک شد
  letterboxdRating REAL,                  -- امتیاز Letterboxd (کش‌شده)
  letterboxdVotes INTEGER,                -- تعداد رای Letterboxd (کش‌شده)
  watchlisted INTEGER DEFAULT 0,          -- وضعیت واچ‌لیست (سه‌حالته با watched)
  personalReview TEXT,                    -- متن نقد شخصی (از Letterboxd sync یا دستی)
  personalReviewUrl TEXT,                 -- لینک نقد روی Letterboxd
  personalReviewDate TEXT,                -- تاریخ نقد
  reviews TEXT,                           -- JSON array: نقدهای همگام‌شده از Letterboxd
  cinematicMovement TEXT,                 -- جنبش/مکتب سینمایی (مثلاً نئورئالیسم ایتالیا)
  relatedFilms TEXT,                      -- JSON: [{filmId, title, type, note}] رابطه با فیلم‌های دیگر آرشیو
  trailerWatched INTEGER DEFAULT 0,       -- تریلر دیده شده یا نه
  trailerWatchedDate TEXT,                -- تاریخ دیدن تریلر
  basedOnBook TEXT,                       -- عنوان کتاب مبدأ اقتباس
  bookAuthor TEXT,                        -- نویسنده‌ی کتاب مبدأ
  screenwriter TEXT,                      -- نویسنده فیلمنامه
  cultClassic INTEGER DEFAULT 0,          -- برچسب فیلم کالت
  shootingLocation TEXT,                  -- لوکیشن فیلم‌برداری
  shootingCoords TEXT,
  wikidata TEXT,                          -- JSON: داده‌های اضافه از Wikidata (محل داستان، دوره، موضوع، گیشه، عنوان فارسی، ...)                    -- JSON: [{label,lat,lon}] مختصات لوکیشن‌ها (Wikidata P625)
  editionType TEXT,                       -- Theatrical / Extended / Director's Cut / ...
  festivalAwards TEXT,                    -- JSON: [{festival, award, year}]
  screeningFormat TEXT,                   -- 35mm / 70mm / IMAX / Digital / ...
  pacing TEXT,                            -- slow / medium / fast
  experimental INTEGER DEFAULT 0,         -- برچسب فیلم تجربی/آوانگارد
  myNotes TEXT,                           -- یادداشت شخصی خصوصی (جدا از personalReview لترباکسدی)
  collectionId TEXT,                      -- TMDB collection id؛ NULL=چک‌نشده، ''=چک‌شده بدون مجموعه
  collectionName TEXT,                    -- اسم مجموعه‌ی TMDB (مثلاً "The Godfather Collection")
  collectionPoster TEXT,                  -- پوستر مجموعه (از TMDB)
  originalLanguage TEXT,                  -- زبان اصلی فیلم (از TMDB، خودکار پر می‌شه)
  boxOffice TEXT,                         -- مقدار فروش گیشه (از OMDb، خودکار پر می‌شه)
  tagline TEXT,                           -- شعار تبلیغاتی فیلم (از TMDB، خودکار پر می‌شه)
  budget INTEGER,                         -- بودجه‌ی ساخت فیلم به دلار (از TMDB، خودکار پر می‌شه)
  revenue INTEGER,                        -- فروش جهانی فیلم به دلار (از TMDB، خودکار پر می‌شه)
  metascore INTEGER,                      -- امتیاز Metacritic (از OMDb، خودکار پر می‌شه)
  rottenTomatoes TEXT,                    -- درصد Rotten Tomatoes (از OMDb، خودکار پر می‌شه)
  releaseDate TEXT,                       -- تاریخ دقیق اکران (از OMDb، خودکار پر می‌شه)
  productionCompanies TEXT,               -- JSON آرایه: شرکت‌های تولیدکننده (از TMDB، خودکار پر می‌شه)
  productionCountries TEXT,               -- JSON آرایه: کشورهای تولیدکننده (از TMDB، خودکار پر می‌شه)
  homepage TEXT,                          -- لینک رسمی فیلم (از TMDB، خودکار پر می‌شه)
  spokenLanguages TEXT,                   -- JSON آرایه: زبان‌های فیلم (از TMDB، خودکار پر می‌شه)
  status TEXT,                            -- وضعیت اکران (از TMDB، خودکار پر می‌شه)
  popularity REAL,                        -- شاخص محبوبیت TMDB (خودکار پر می‌شه)
  network TEXT,                           -- شبکه‌ی پخش سریال (از TVMaze، خودکار پر می‌شه)
  seriesStatus TEXT,                      -- وضعیت سریال: در حال پخش/تمام‌شده/لغوشده (از TVMaze، خودکار پر می‌شه)
  schedule TEXT,                          -- روز/ساعت پخش سریال (از TVMaze، خودکار پر می‌شه)
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_films_title ON films(title);
CREATE INDEX IF NOT EXISTS idx_films_shelf ON films(shelf);
CREATE INDEX IF NOT EXISTS idx_films_closet ON films(closet);
CREATE INDEX IF NOT EXISTS idx_films_year ON films(year);
CREATE INDEX IF NOT EXISTS idx_films_watched ON films(watched);
-- migrations/0006_perf-indexes.sql: mediaType+itemType تقریباً هر بار
-- بارگذاری لیست فیلم‌ها با هم فیلتر می‌شن.
CREATE INDEX IF NOT EXISTS idx_films_mediaType_itemType ON films(mediaType, itemType);

-- لیست‌های تماشا (سفارشی، جدا از فیلد watchlisted روی هر فیلم)
CREATE TABLE IF NOT EXISTS watchlists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  items TEXT,             -- JSON array of film ids
  createdAt TEXT DEFAULT (datetime('now'))
);

-- کش عکس/بیوگرافی بازیگرا (از ویکی‌پدیا/ویکی‌دیتا)، برای جلوگیری از فچ تکراری
CREATE TABLE IF NOT EXISTS people_photos (
  name TEXT PRIMARY KEY,
  photo TEXT,
  bio TEXT,
  birthDate TEXT,
  deathDate TEXT,
  height TEXT,
  spouse TEXT,
  children TEXT,
  imdbId TEXT,
  letterboxdUrl TEXT,
  interviewLinks TEXT     -- JSON: [{title, url}] لینک مصاحبه‌های دستی
);

-- هنرمندهای دنبال‌شده (کارگردان/بازیگر) — برای هشدار فیلم جدید
CREATE TABLE IF NOT EXISTS followed_people (
  name TEXT PRIMARY KEY,
  type TEXT,              -- director | cast
  photo TEXT,
  addedAt TEXT DEFAULT (datetime('now'))
);

-- کش جوایز (از Wikidata) + پیشنهاد فیلم‌های کارگردان که تو آرشیو نیستن ولی
-- امتیاز بالایی دارن (IMDb + Letterboxd) — برای جلوگیری از فچ سنگین تکراری.
CREATE TABLE IF NOT EXISTS director_extras (
  name TEXT PRIMARY KEY,
  awards TEXT,           -- JSON: [{label, count}, ...]
  recommendations TEXT,  -- JSON: [{title, year, imdbRating, letterboxdRating, poster}, ...]
  fetchedAt TEXT DEFAULT (datetime('now'))
);

-- کش عمومی برای بخش «اخبار سینما» (تریلرهای تازه، فیلم/سریال‌های در راه‌ی
-- اهالی کالکشن) — یه جدول کلید/مقدار ساده به‌جای چند جدول جدا، چون همه‌ی
-- دیتاها کوچیک و از قبل JSON-friendly هستن.
CREATE TABLE IF NOT EXISTS cinema_news_cache (
  key TEXT PRIMARY KEY,
  data TEXT,
  fetchedAt TEXT DEFAULT (datetime('now'))
);

-- لیست «سفارش» — عناوینی که از دکمه‌ی Order (تو Watchlists یا Coming Soon
-- اخبار سینما) اضافه شدن، برای این‌که بعداً چاپ بشن و خریداری بشن.
CREATE TABLE IF NOT EXISTS order_list (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  releaseDate TEXT,
  source TEXT,
  director TEXT,
  addedAt TEXT DEFAULT (datetime('now')),
  userId TEXT
);

-- کاربران برنامه. مهمان‌ها (بدون سشن) فقط دسترسی مشاهده دارن.
-- role: 'admin' | 'user'
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  passwordHash TEXT NOT NULL,
  passwordSalt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  createdAt TEXT DEFAULT (datetime('now'))
);

-- سشن‌های لاگین (توکن تصادفی سمت سرور؛ نیازی به JWT/secret خارجی نیست)
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  expiresAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_userId ON sessions(userId);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  filmId TEXT,
  filmTitle TEXT,
  action TEXT NOT NULL,
  changes TEXT,
  changedBy TEXT,
  changedAt TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_log_changedAt ON audit_log(changedAt DESC);

CREATE TABLE IF NOT EXISTS api_usage_daily (
  date TEXT NOT NULL,
  service TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (date, service)
);

-- از این به بعد تغییرات ساختاری از طریق migrations/ اعمال می‌شن، نه مستقیم اینجا.
-- schema.sql فقط snapshot خواناییه؛ منبع حقیقت migrations/*.sql + جدول
-- schema_migrations هست (npm run migrate).
CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  appliedAt TEXT DEFAULT (datetime('now'))
);

-- ============================================================================
-- MIGRATION for an EXISTING production database (D1) that predates the
-- columns/table above. NOT run automatically by `npm run db:init` — that
-- only executes the CREATE TABLE/INDEX statements above, and CREATE TABLE
-- IF NOT EXISTS is a no-op against a table that already exists, so it will
-- NOT retroactively add these columns.
--
-- Each ALTER TABLE ... ADD COLUMN below only adds a new, nullable column —
-- it does not read, modify, or delete any existing row or data. Still,
-- review before running, and run manually and deliberately, e.g.:
--   npx wrangler d1 execute movies-archive --command "ALTER TABLE films ADD COLUMN closet TEXT;"
-- one statement at a time (D1 currently only supports one statement per
-- --command call). Do not run via `npm run db:init` — that would replay the
-- CREATE TABLE statements above too, which is harmless (IF NOT EXISTS) but
-- unnecessary.
-- ============================================================================
-- ALTER TABLE films ADD COLUMN closet TEXT;
-- ALTER TABLE films ADD COLUMN criterionCopies INTEGER;
-- ALTER TABLE films ADD COLUMN totalSeasonsProduced INTEGER;
-- ALTER TABLE films ADD COLUMN totalSeasonsUpdatedAt TEXT;
-- ALTER TABLE films ADD COLUMN personalReview TEXT;
-- ALTER TABLE films ADD COLUMN personalReviewUrl TEXT;
-- ALTER TABLE films ADD COLUMN personalReviewDate TEXT;
-- ALTER TABLE films ADD COLUMN reviews TEXT;
-- ALTER TABLE people_photos ADD COLUMN letterboxdUrl TEXT;
-- ALTER TABLE order_list ADD COLUMN director TEXT;
-- CREATE INDEX IF NOT EXISTS idx_films_closet ON films(closet);
-- CREATE TABLE IF NOT EXISTS watchlists (
--   id TEXT PRIMARY KEY,
--   name TEXT NOT NULL,
--   items TEXT,
--   createdAt TEXT DEFAULT (datetime('now'))
-- );


-- ---- 0008_films_fts: جست‌وجوی سریع (FTS5 trigram) روی films ----
CREATE VIRTUAL TABLE IF NOT EXISTS films_fts USING fts5(
  title, originalTitle, director, producer, "cast",
  content='films', content_rowid='rowid', tokenize='trigram'
);

CREATE TRIGGER IF NOT EXISTS films_fts_ai AFTER INSERT ON films BEGIN
  INSERT INTO films_fts(rowid, title, originalTitle, director, producer, "cast")
  VALUES (new.rowid, new.title, new.originalTitle, new.director, new.producer, new."cast");
END;

CREATE TRIGGER IF NOT EXISTS films_fts_ad AFTER DELETE ON films BEGIN
  INSERT INTO films_fts(films_fts, rowid, title, originalTitle, director, producer, "cast")
  VALUES ('delete', old.rowid, old.title, old.originalTitle, old.director, old.producer, old."cast");
END;

CREATE TRIGGER IF NOT EXISTS films_fts_au AFTER UPDATE OF title, originalTitle, director, producer, "cast" ON films BEGIN
  INSERT INTO films_fts(films_fts, rowid, title, originalTitle, director, producer, "cast")
  VALUES ('delete', old.rowid, old.title, old.originalTitle, old.director, old.producer, old."cast");
  INSERT INTO films_fts(rowid, title, originalTitle, director, producer, "cast")
  VALUES (new.rowid, new.title, new.originalTitle, new.director, new.producer, new."cast");
END;


-- 0009: ایندکس عنوان نرمال‌شده برای syncSharedMetadataToSibling
CREATE INDEX IF NOT EXISTS idx_films_media_titlenorm
  ON films(mediaType, LOWER(TRIM(REPLACE(title, char(8217), char(39)))));

-- 0010: ایندکس مرور بخش‌ها با مرتب‌سازی الفبایی
CREATE INDEX IF NOT EXISTS idx_films_browse_order_v2 ON films(
  mediaType,
  itemType,
  (CASE WHEN SUBSTR((CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END), 1, 1) < 'A' THEN 0 ELSE 1 END),
  (CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END) COLLATE NOCASE
);

-- 0013: ایندکس‌های جزئی برای کوئری‌های «چند ردیف از کل جدول» (کم کردن ردیف‌های خوانده‌شده‌ی D1)
CREATE INDEX IF NOT EXISTS idx_films_enrich_pending ON films(id) WHERE metadataEnrichmentAttemptedAt IS NULL;
CREATE INDEX IF NOT EXISTS idx_films_imdb_missing ON films(id) WHERE imdbId IS NULL OR imdbId = '';

-- فقط آخرین شماره‌ی تغییر هر شناسه؛ حذف فیلم هم قابل پیگیری است.
CREATE TABLE IF NOT EXISTS archive_changes (
  revision INTEGER PRIMARY KEY,
  film_id TEXT NOT NULL UNIQUE
);
CREATE TRIGGER IF NOT EXISTS archive_changes_insert AFTER INSERT ON films BEGIN
  INSERT INTO archive_changes(revision, film_id)
  VALUES ((SELECT COALESCE(MAX(revision), 0) + 1 FROM archive_changes), NEW.id)
  ON CONFLICT(film_id) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS archive_changes_update AFTER UPDATE ON films BEGIN
  INSERT INTO archive_changes(revision, film_id)
  VALUES ((SELECT COALESCE(MAX(revision), 0) + 1 FROM archive_changes), NEW.id)
  ON CONFLICT(film_id) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS archive_changes_delete AFTER DELETE ON films BEGIN
  INSERT INTO archive_changes(revision, film_id)
  VALUES ((SELECT COALESCE(MAX(revision), 0) + 1 FROM archive_changes), OLD.id)
  ON CONFLICT(film_id) DO UPDATE SET revision=excluded.revision;
END;

-- جمع ظرفیت قفسه با خواندن ایندکس همان قفسه محاسبه می‌شود.
CREATE INDEX IF NOT EXISTS idx_films_location_copies ON films(closet, row, shelf, copies);
