-- 0014_films_browse_order_symbols_first
-- ترتیب الفبایی مرور: عنوان‌هایی که با عدد یا علامت شروع می‌شن (مثل $1,000 on the Black، '71،
-- 1987: ...) حالا اول لیست میان (قبلاً عددها آخر و علامت‌ها اول بودن). عبارت ORDER BY تو
-- server/worker.js عوض شد، پس ایندکس مرور هم باید دقیقاً با همون عبارت ساخته بشه.
-- (قدیمی حذف می‌شه تا بی‌دلیل روی نوشتن‌ها هزینه نذاره.)
CREATE INDEX IF NOT EXISTS idx_films_browse_order_v2 ON films(
  mediaType,
  itemType,
  (CASE WHEN SUBSTR((CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END), 1, 1) < 'A' THEN 0 ELSE 1 END),
  (CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END) COLLATE NOCASE
);
DROP INDEX IF EXISTS idx_films_browse_order;
