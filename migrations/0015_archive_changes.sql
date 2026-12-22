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
