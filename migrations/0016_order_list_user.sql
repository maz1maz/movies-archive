-- فهرست سفارش شخصی: هر ردیف مال یک کاربر است. ردیف‌های قدیمی userId=NULL می‌مانند
-- و فقط مدیر آن‌ها را به‌عنوان «فهرست قدیمی» می‌بیند. هیچ داده‌ای تغییر نمی‌کند.
ALTER TABLE order_list ADD COLUMN userId TEXT;
CREATE INDEX IF NOT EXISTS idx_order_list_user ON order_list(userId, addedAt);
