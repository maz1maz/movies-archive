// بعضی شبکه‌ها (مثلاً ایران بدون VPN) نمی‌تونن مستقیم به image.tmdb.org یا
// upload.wikimedia.org وصل بشن، حتی اگه خودِ سایت باز بشه. این تابع اون
// عکس‌ها رو از یه پراکسیِ خودِ Worker رد می‌کنه (که بهشون دسترسی داره) تا تو
// هر شبکه‌ای لود بشن. برای عکس‌های خودِ آرشیو (که از قبل حل شده) کاری نمی‌کنه.
// m.media-amazon.com (پوسترهای IMDb/OMDb) هم تو بعضی شبکه‌ها باز نمی‌شه —
// پوستر اصلی خیلی از فیلم‌ها از همون‌جاست و تو مودال خالی نشون داده می‌شد.
const PROXIED_HOSTS = ['image.tmdb.org', 'upload.wikimedia.org', 'm.media-amazon.com']

export function proxyImg(url) {
  if (!url) return url
  try {
    const u = new URL(url)
    if (PROXIED_HOSTS.includes(u.hostname)) {
      // نسخه‌ی اصلیِ بعضی پوسترهای IMDb چند مگابایته؛ عرض ۶۰۰ برای همه‌جای سایت کافیه
      const small = u.hostname === 'm.media-amazon.com' ? url.replace(/\._V1_\.jpg$/, '._V1_SX600.jpg') : url
      return `/api/image-proxy?url=${encodeURIComponent(small)}`
    }
  } catch {
    // اگه URL نسبی یا نامعتبر بود، همون‌طوری که هست برگردون
  }
  return url
}
