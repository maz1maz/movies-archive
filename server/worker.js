import { servePart } from './lib/parts.js'
import { directorReference } from './lib/directorReference.js'
import { trashFilm, restoreTrashedFilm, readAudit } from './lib/filmTrash.js'
import { imdbYear } from './lib/imdbYear.js'
import { checkProtection, protectionStatus } from './lib/protection.js'
import { filmDelta } from './lib/filmDelta.js'
import { withMetadataCache } from './lib/metadataFetch.js'
// Cloudflare Workers API — replaces the old Express/Netlify server.
// Handles all /api/* routes using D1 for persistent storage.
import { json, rowToFilm, normalizeTitle, EDITABLE, ENRICHABLE_FIELDS, isEmptyMetadata, countSeasonsFromText, decodeHtmlEntities } from './helpers.js'
import { enrichFilm } from './omdb.js'
import { findDuplicates } from './lib/duplicates.js'
import { mergeCopies } from './lib/mergeCopies.js'
import { publicSearch } from './lib/publicSearch.js'
import { words, closeTitles } from '../src/utils/homeSearch.js'
import { viewerDenied, viewerResponse } from './lib/viewer.js'
import { fetchTotalSeasons, enrichSeriesFromTVMazeById, fetchTvMazePersonUpcoming } from './tvmaze.js'
import * as XLSX from 'xlsx'
import { archivePageResponse, browseTotalKey } from './lib/archiveCache.js'
import { revokeAndUpdate, hashPassword, verifyPassword, getSessionUser, createSession, destroySession, sessionCookieHeader, parseCookies } from './auth.js'

import { notifyServerError, runDailyBackup, gunzipToText, gzipText, fullExportGzipStream, fullExportGzipBytes, uploadBackupToDrive } from './lib/backup.js'
import { resolveLetterboxdPersonUrl, syncLetterboxdUserToReviews, parseLetterboxdRss, parseLetterboxdBasic, titleToLetterboxdSlug, fetchLetterboxdRating } from './lib/letterboxd.js'
import { fetchCinemaHeadlines, fetchCinemaHeadlinesFa } from './lib/cinemaNews.js'
import { fetchTodaysBirthdays, findPeopleInCollection, fetchUpcomingFromCollection, fetchTrendingTrailers, fetchGeneralUpcoming, fetchTrendingAndBoxOffice, fetchTrendingPeople, fetchBornTodayGeneral, fetchFestivalCalendar, ageFromBirthDate } from './lib/tmdbFeeds.js'
import { rememberSession, forgetSession, looksLikeD1Failure, staleResponse } from './lib/staleFallback.js'
import { addAwardPosters, needsPosters, findPerson, isBadBio, markSearched, searchedRecently } from './lib/personPage.js'
import { fetchWikidataFacts, resolveWikidataLabels, emptyPersonInfo } from './lib/wikidata.js'
import { tmdbRequest, findVerifiedImdbId, findImdbIdAndDirectorByExactTitle, findTmdbYear, applyTmdbExtras, fetchTmdbExtras, fetchDirectorAwards, fetchDirectorRecommendations } from './lib/tmdbEnrich.js'
import { tmdbFetch } from './lib/tmdb.js'
import { parseFilmRow, parseListRow, mergeCast, fetchCollectionDetails, resolveFilmCollection, resolveBookAdaptation, resolveShootingLocation, resolveShootingCoords, resolveWikidataExtras, fetchPlaceInfo, resolveFestivalAwards, runPosterAuditChunk, repairDeadPosters, fetchAltPosters, backfillImdbIds, backfillFullCast, fetchFullCast, fetchFilmStills, fetchFilmTags, backfillFilmTags, backfillOmdbScores, backfillTmdbExtras, resolveOmdbScores, resolveMubiRating, resolveRtScore, fetchFilmRelations, fetchTmdbPersonPhoto, insertFilm, enrichScopeClause, enrichBatch, updateFilm, syncSharedMetadataToSibling } from './lib/filmsDb.js'

// کش KV برای درخواست کاملاً بدون فیلتر GET /api/films — روی صفحه‌ی اول
// (allFilmsUnfiltered) هر بار کل آرشیو (۱۶هزار+ ردیف) از D1 خونده می‌شد که
// کند بود؛ حالا ۱۸۰ ثانیه کش می‌شه و با هر نوشتن روی films/import باطل می‌شه.
const FILMS_CACHE_KEY = 'filmscache:all'
// نوشتن‌ها (افزودن/ویرایش/حذف) کل کش رو فوراً باطل می‌کنن، پس TTL بلند امنه؛ فقط تغییرات
// کرون (enrich/backfill) تا این‌قدر دیر دیده می‌شن
const FILMS_CACHE_TTL = 1800
// نتیجه‌ی بزرگ (لیست کل آرشیو، ~۴۰ مگابایت) از سقف ۲۵ مگابایتیِ هر مقدار KV رد می‌شد و
// هیچ‌وقت کش نمی‌شد — هر بار باز شدن اپ یه اسکن کامل جدول روی D1 بود (۷۹ بار تو یه روز).
// حالا تکه‌تکه (هر تکه ≤ این تعداد فیلم) تو KV نگه داشته می‌شه.
const FILMS_CACHE_CHUNK = 3000

// کش KV برای GET /api/decades — دهه‌ی فیلم‌ها تقریباً هیچ‌وقت عوض نمی‌شه،
// ولی قبلاً هر بار یه full table scan روی films می‌زد. حالا ۱ ساعت کش
// می‌شه و با هر نوشتن روی films باطل می‌شه (مثل filmscache).
const DECADES_CACHE_KEY = 'decadescache:all'
// فهرست دهه‌ها و ژانرها: فیلم تازه یا ویرایش‌شده مستقیم تو کش ادغام می‌شه، پس کش
// می‌تونه یه روز بمونه (قبلاً ۱ ساعت؛ هر بار بازسازی، اسکن کامل جدول بود)
const DECADES_CACHE_TTL = 86400

// دهه‌ها و ژانرها فقط وقتی فیلم تازه اضافه/ایمپورت می‌شه باطل می‌شن (resetMeta)؛
// ویرایش/enrich/حذف دیگه کششون رو پاک نمی‌کنه — قبلاً هر PATCH و enrich یه
// اسکن کامل جدول (۳۷هزار ردیف) برای هر دو بعد از خودش می‌ساخت. بدترین حالت:
// تا ۱ ساعت تأخیر تو دیده‌شدن یه ژانر/دهه‌ی تازه بعد از ویرایش (TTL).
async function invalidateFilmsCache(env, resetMeta = false, resetCounts = true) {
  if (!env.BACKUPS) return
  try {
    const list = await env.BACKUPS.list({ prefix: FILMS_CACHE_KEY })
    await Promise.all((list.keys || []).map((k) => env.BACKUPS.delete(k.name)))
    if (resetMeta) {
      await env.BACKUPS.delete(DECADES_CACHE_KEY)
      await env.BACKUPS.delete('genrescache:v1')
    }
    // شمارنده‌ی صفحه‌ی اصلی (GROUP BY کل جدول) فقط وقتی عوض می‌شه که فیلم اضافه/حذف/ایمپورت بشه؛
    // ویرایش (PATCH) معمولاً تعداد دسته‌ها رو عوض نمی‌کنه — TTL ۱۵ دقیقه‌ای کافیه
    if (resetCounts) await env.BACKUPS.delete('filmscounts:v1')
    await env.BACKUPS.delete('shelvescache:v1')
    await env.BACKUPS.delete('closetscache:v1')
    await env.BACKUPS.delete('acclaimedcache:v1')
  } catch {}
}

// داده‌های Wikidata (مختصات لوکیشن + محل داستان، دوره، تم، گیشه، عنوان فارسی)
// برای فیلم تازه یا فیلمی که imdbId‌ش عوض شده، بعد از جواب دادن به کاربر.
// بعدش کش لیست فیلم‌ها پاک می‌شه تا داده‌ی تازه دیده بشه.
async function refreshWikidataInBackground(db, env, film) {
  try {
    await Promise.all([resolveShootingCoords(db, film), resolveWikidataExtras(db, film)])
    await invalidateFilmsCache(env, false, false)
  } catch {}
}

// فیلم تازه‌اضافه‌شده: به‌جای پاک‌کردن کش ژانر/دهه (که هر بار یه اسکن کامل جدوله، ۲۷ بار تو
// یه صبح که چند فیلم اضافه می‌شد)، ژانر و دهه‌ی همین فیلم رو مستقیم تو کش ادغام می‌کنیم.
async function mergeFilmIntoMetaCaches(env, film) {
  if (!env.BACKUPS || !film) return
  try {
    const genres = Array.isArray(film.genre) ? film.genre : []
    if (genres.length) {
      const cached = await env.BACKUPS.get('genrescache:v1', 'json')
      if (Array.isArray(cached)) {
        const merged = [...new Set([...cached, ...genres.filter(Boolean)])].sort()
        if (merged.length !== cached.length) await env.BACKUPS.put('genrescache:v1', JSON.stringify(merged), { expirationTtl: DECADES_CACHE_TTL })
      }
    }
    const year = Number(film.year)
    if (Number.isFinite(year) && year > 0) {
      const decade = Math.floor(year / 10) * 10
      const cached = await env.BACKUPS.get(DECADES_CACHE_KEY, 'json')
      if (Array.isArray(cached) && !cached.includes(decade)) {
        await env.BACKUPS.put(DECADES_CACHE_KEY, JSON.stringify([...cached, decade].sort((a, b) => a - b)), { expirationTtl: DECADES_CACHE_TTL })
      }
    }
  } catch {}
}

// فایلِ نسخه‌ی قبلی که دیگه نیست باید ۴۰۴ باشه؛ وگرنه index.html به‌جاش می‌اومد و
// مرورگر همون رو ۷ روز به اسم فایل برنامه نگه می‌داشت.
export async function serveAsset(request, env) {
  const res = await env.ASSETS.fetch(request)
  if (!(res.headers.get('Content-Type') || '').includes('text/html')) return res
  await res.body?.cancel()
  return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}

const site = {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/api/part') {
      return servePart(request, (inner) => /^\/(api|assets)\//.test(new URL(inner.url).pathname) || !env.ASSETS ? site.fetch(inner, env, ctx) : env.ASSETS.fetch(inner))
    }
    if (env.ASSETS && new URL(request.url).pathname.startsWith('/assets/')) return serveAsset(request, env)
    // وقتی سقف روزانه‌ی خواندن D1 پر شد (یا D1 جواب نداد)، برای /api/ به‌جای خطا، آخرین بکاپ
    // فیلم‌ها رو برای خواندن نشون می‌دیم (server/lib/staleFallback.js)
    const reqUrl = new URL(request.url)
    const isApi = reqUrl.pathname.startsWith('/api/')
    const origin = request.headers.get('Origin')
    const staleCors = origin && origin === reqUrl.origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' } : {}
    let response
    try {
      response = await withMetadataCache(() => handleFetch(request, env, ctx))
    } catch (e) {
      if (isApi) console.error(JSON.stringify({ event: 'api_exception', method: request.method }))
      if (isApi && looksLikeD1Failure(e?.message)) return staleResponse(request, env, staleCors, json)
      throw e
    }
    if (isApi && response.status >= 500) {
      console.error(JSON.stringify({ event: 'api_failure', method: request.method, status: response.status, service: reqUrl.pathname.split('/')[2]?.replace(/[^a-z-]/g, '').slice(0, 30) }))
      try {
        const text = await response.clone().text()
        if (looksLikeD1Failure(text)) return staleResponse(request, env, staleCors, json)
      } catch {}
    }
    if (isApi && request.method === 'POST' && reqUrl.pathname === '/api/auth/logout') ctx.waitUntil(forgetSession(env, request))
    try {
      const { pathname } = new URL(request.url)
      if (
        request.method !== 'GET' &&
        env.BACKUPS &&
        response.status < 400 &&
        (pathname.startsWith('/api/films') || pathname === '/api/import' || pathname.startsWith('/api/shelf/')) &&
        // گزارش پوستر خراب از کارت‌های گرید: ممکنه یه صفحه چندتا بفرسته؛ پاک کردن کل کش
        // با هر کدوم سقف روزانه‌ی حذف KV رو می‌خورد. کش خودش بعد از ۳۰ دقیقه تازه می‌شه.
        !pathname.endsWith('/poster-broken')
      ) {
        // افزودن فیلم: ژانر/دهه‌ی فیلم تازه تو کش ادغام می‌شه (بدون اسکن)؛ فقط ایمپورت کامل پاکشون می‌کنه
        ctx.waitUntil(invalidateFilmsCache(env, pathname === '/api/import' || pathname.startsWith('/api/films/restore/'), request.method !== 'PATCH'))
        // افزودن یا ویرایش فیلم: ژانر/دهه‌ی تازه‌اش همون لحظه تو فهرست فیلترها بیاد
        // (کش این فهرست‌ها حالا یه روزه‌ست)
        if ((request.method === 'POST' && pathname === '/api/films') || (request.method === 'PATCH' && /^\/api\/films\/[^/]+$/.test(pathname))) {
          ctx.waitUntil(response.clone().json().then((film) => mergeFilmIntoMetaCaches(env, film)).catch(() => {}))
        }
      }
    } catch {}
    return response
  },

  // هر روز خودکار (بدون این‌که کاربر دکمه رو بزنه) یه دسته از فیلم‌های
  // بی‌اطلاعات رو enrich می‌کنه — تا سهمیه‌ی روزانه‌ی رایگان OMDb (۱۰۰۰
  // درخواست) تموم بشه یا فیلمی برای enrich کردن نمونه، هرکدوم زودتر.
  scheduled(event, env, ctx) {
    return withMetadataCache(() => runScheduled(event, env, ctx))
  },
}

export default site

async function runScheduled(event, env, ctx) {
    // این تابع با دو زمان‌بندی متفاوت صدا زده می‌شه (به wrangler.jsonc نگاه کن)؛
    // event.cron مشخص می‌کنه کدوم کرون بوده تا کار درست انجام بشه.
    if (event.cron === '0 5 * * 7') {
      // هفتگی: sync نقد/رتبه‌ی سعید و علیرضا از لترباکسدشون — روی آرایه‌ی
      // چندنویسنده‌ی reviews[]، نه فیلد مشترک personalReview/myRating.
      const users = [
        { username: 'amosaeed', authorLabel: 'saeed' },
        { username: 'benadriann', authorLabel: 'alireza' },
      ]
      const results = []
      for (const u of users) {
        try {
          const r = await syncLetterboxdUserToReviews(env.DB, u.username, u.authorLabel)
          results.push(r)
        } catch (e) {
          await notifyServerError(env, `Weekly Letterboxd sync failed for ${u.username}: ${e.message}`).catch(() => {})
        }
      }
      console.log('Weekly Letterboxd sync:', results.length)
      return
    }

    if (event.cron === '0 4 * * *') {
      // عکس‌ها دیگه تو KV نگه داشته نمی‌شن؛ روزی ۷۰۰ تا از قدیمی‌ها پاک
      // می‌شه (زیر سقف ۱۰۰۰ حذف روزانه) تا جا برای بکاپ‌ها آزاد بشه
      try {
        const old = await env.BACKUPS.list({ prefix: 'poster:', limit: 700 })
        for (const k of old.keys) await env.BACKUPS.delete(k.name)
      } catch {}
      try {
        await runDailyBackup(env)
      } catch (e) {
        console.error("daily_backup_failed")
        await notifyServerError(env, `Daily backup (cron 0 4 * * *) failed: ${e.message}`).catch(() => {})
        throw e
      }
      return
    }

    if (event.cron === '*/10 * * * *') {
      // یک بار در ساعت؛ خرابی سرویس هشدار روی کارهای دیگر اثر نمی‌گذارد.
      if (new Date(event.scheduledTime).getUTCMinutes() === 10) {
        ctx.waitUntil(checkProtection(env, notifyServerError).catch(() => console.error('archive_health_check_failed')))
      }
      // ۲۰ فیلم × حداکثر ۲ درخواست TMDB — زیر سقف subrequest هر invocation
      // نوبتی: IMDb id / بازیگر کامل / برچسب‌ها (با هم از سقف ۵۰ subrequest رد می‌شن)
      const slot = Math.floor((Date.now() / 600000)) % 6
      // هر اجرای بی‌کار کل جدول films رو اسکن می‌کرد (NOT EXISTS / LIKE / json_*)
      // و سقف ۵ میلیون row-read روزانه‌ی D1 پر می‌شد. حالا اگه کاری نمونده،
      // برای چند ساعت از اسکن بعدی صرف‌نظر می‌شه.
      const idleCheck = (r) => !r || r.error || r.skipped || !(r.processed || r.tried)
      // [نام، ساعت وقفه وقتی کاری نمونده، ساعت حداقل فاصله بین اجراها وقتی کار هست]
      // هر اجرا کل جدول رو برای پیدا کردن ~۲۰ فیلم اسکن می‌کنه (~۳۷هزار ردیف)،
      // پس به‌جای هر ۴۰ دقیقه، هر job حداکثر هر ۸ ساعت اجرا می‌شه.
      // tags و cast حالا با مکان‌نما کار می‌کنن (findPendingByCursor): هر اجرا فقط چند صد
      // ردیف می‌خونه، پس وقتی کار هست هر ساعت اجرا می‌شن. «بی‌کار» فقط وقتیه که یه دور
      // کامل جدول (wrapped) چیزی پیدا نکرده باشه؛ وسط دور، ادامه‌ی اسکن هم ساعتیه.
      const cursorIdle = (r) => !r || r.error || r.skipped || (!r.tried && r.wrapped)
      // نوبت هر job دقیقاً هر ۶۰ دقیقه می‌رسه (۶ نوبت × ۱۰ دقیقه)؛ با «۱ ساعت» چک فاصله
      // چند ثانیه کم می‌آورد و نوبت رد می‌شد (عملاً هر ۲ ساعت). ۰٫۹ ساعت = ۵۴ دقیقه.
      const ACTIVE = 0.9
      const jobs = {
        // posters: با مکان‌نما؛ ۲۰ تا (HEAD + در صورت خرابی یه TMDB) زیر سقف ۵۰ درخواست
        3: ['posters', 24, ACTIVE, () => repairDeadPosters(env.DB, env, 20), cursorIdle],
        2: ['tags', 24, ACTIVE, () => backfillFilmTags(env.DB, env, 20), cursorIdle],
        1: ['cast', 24, ACTIVE, () => backfillFullCast(env.DB, env, 18), cursorIdle],
        // imdb با ایندکس جزئی migration 0013 دیگه کل جدول رو نمی‌خونه
        0: ['imdb', 12, 8, () => backfillImdbIds(env.DB, env, 20), idleCheck],
        // امتیاز RT/Metascore از OMDb (و RT از صفحه‌ی خودش اگه OMDb نداشت)؛ ۲۰ فیلم تا
        // زیر سقف ۵۰ درخواست بیرونی هر اجرا بمونه؛ تدریجی و با سقف روزانه (backfillOmdbScores)؛
        // سقف که پر شد skipped برمی‌گرده و ۶ ساعت بعد دوباره سر می‌زنه
        4: ['scores', 6, ACTIVE, () => backfillOmdbScores(env.DB, env, 20), cursorIdle],
        // جزئیات TMDB برای فیلم‌هایی که ندارن؛ ۱۰ فیلم × حداکثر ۴ درخواست TMDB
        5: ['extras', 24, ACTIVE, () => backfillTmdbExtras(env.DB, env, 10), cursorIdle],
      }
      const [name, idleHours, activeHours, run, isIdle] = jobs[slot]
      const flagKey = `cronidle:${name}`
      const flag = await env.DB
        .prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?')
        .bind(flagKey)
        .first()
        .catch(() => null)
      if (flag) {
        const ageMs = Date.now() - new Date(flag.fetchedAt.replace(' ', 'T') + 'Z').getTime()
        // flag.data: '1' یعنی آخرین اجرا بی‌کار بود، '0' یعنی کار داشت
        const wait = flag.data === '0' ? activeHours : idleHours
        if (ageMs < wait * 3600000) return
      }
      const r = await run().catch((e) => ({ error: e.message }))
      console.log(`Cron ${name} completed`)
      await env.DB
        .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
        .bind(flagKey, isIdle(r) ? '1' : '0')
        .run()
        .catch(() => {})
      return
    }

    if (event.cron === '*/1 * * * *') {
      // فقط وقتی poster-audit «running»ه کاری می‌کنه (خودِ تابع اول چک
      // می‌کنه)، وگرنه هر دقیقه بی‌خودی صدا زده می‌شه ولی سریع return می‌کنه.
      await runPosterAuditChunk(env.DB).catch(() => {})
      return
    }

    try {
      const db = env.DB
      let totalProcessed = 0
      let totalUpdated = 0
      for (let i = 0; i < 65; i++) {
        const result = await enrichBatch(db, env, 15)
        totalProcessed += result.processed
        totalUpdated += result.updated
        if (result.quotaExceeded || result.processed === 0 || result.remaining === 0) break
      }
      console.log(`Daily enrichment: processed ${totalProcessed}, updated ${totalUpdated}`)
    } catch (e) {
      // قبلاً throw می‌کرد و Cloudflare هر بار دوباره retry می‌کرد؛ وقتی
      // خطا از نوع quota (مثل D1 daily limit) بود، retry هم قطعاً همون خطا
      // رو می‌داد و فقط اسپم نوتیف تلگرام هر چند دقیقه تولید می‌کرد. الان
      // فقط لاگ/نوتیف می‌شه و retry نمی‌شه.
      await notifyServerError(env, `Daily enrichment (cron 0 3 * * *) failed: ${e.message}`).catch(() => {})
    }
}

async function handleFetch(request, env, ctx, viewer = null) {
    const url = new URL(request.url)
    const { pathname } = url
    const method = request.method

    // CORS headers for the frontend. Cookie-based auth requires the exact
    // origin (not '*') plus Allow-Credentials so the browser sends/accepts
    // the HttpOnly session cookie on cross-origin fetches (e.g. local dev).
    // نکته‌ی امنیتی: قبلاً هر Origin دلخواه عیناً echo می‌شد — با
    // Allow-Credentials:true این یعنی هر سایت مخربی می‌تونست با کوکی
    // نشست کاربر لاگین‌شده به API درخواست بزنه و جوابش رو بخونه. الان فقط
    // دامنه‌ی خودِ اپ + پورت‌های dev محلی مجازن.
    const ALLOWED_ORIGINS = [
      'https://cinearchive.ir', // دامنه‌ی اصلی، از راه واسط باوریک
      'https://movies-archive.hamidreza-mazlaghani.workers.dev', // آدرس مستقیم Worker
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]
    const origin = request.headers.get('Origin')
    const allowedOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
    const corsHeaders = {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
    }
    if (method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders })
    }

    const db = env.DB // D1 binding

    // کاربر لاگین‌شده‌ی فعلی (از روی کوکی سشن) — مهمان‌ها null می‌گیرن.
    let currentUser = viewer || await getSessionUser(db, request)
    if (currentUser?.role === 'viewer' && !viewer) {
      if (viewerDenied(method, pathname)) return json({ error: 'This account is view-only' }, 403, corsHeaders)
      // بدون If-None-Match: وگرنه 304 نسخه‌ی کامل حساب دیگه‌ی همین مرورگر رو نشون می‌داد
      const plain = new Request(request)
      plain.headers.delete('If-None-Match')
      return viewerResponse(await handleFetch(plain, env, ctx, currentUser))
    }
    // سشن رو تو KV هم یادداشت می‌کنیم تا وقتی D1 بلاک بود هنوز بشه لاگین‌شده فیلم‌ها رو دید
    if (currentUser && ctx?.waitUntil) ctx.waitUntil(rememberSession(env, request, currentUser))
    // اپ تلویزیون (فقط خواندنی): کوکی cf_app با توکن سرور، بدون لاگین.
    // توکن فقط تو secret سرور و داخل اپ هست؛ سایت معمولی هیچ‌وقت این کوکی رو نداره.
    const appReadOnly =
      !currentUser && !!env.APP_READ_TOKEN && parseCookies(request)['cf_app'] === env.APP_READ_TOKEN
    if (appReadOnly) currentUser = { id: 'tv-app', username: 'tv-app', role: 'viewer', readonly: true }
    if (appReadOnly && method !== 'GET') {
      if (pathname !== '/api/auth/logout') return json({ error: 'The TV app is read-only' }, 403, corsHeaders)
    }
    const requireAuth = () => (currentUser ? null : json({ error: 'You need to log in for this action' }, 401, corsHeaders))

    // ---- Audit Trail — ثبت اینکه کی چی رو تغییر داد، با مقدار قبل/بعد ----
    const logAudit = async ({ filmId, filmTitle, action, changes }) => {
      try {
        await db
          .prepare('INSERT INTO audit_log (id, filmId, filmTitle, action, changes, changedBy) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(
            crypto.randomUUID(),
            filmId || null,
            filmTitle || null,
            action,
            changes ? JSON.stringify(changes) : null,
            currentUser?.username || 'guest'
          )
          .run()
      } catch {
        // لاگ‌نشدن یه تغییر نباید کل عملیات رو خراب کنه
      }
    }

    // ---- ظرفیت بخش‌ها: طبق کمدهای فیزیکی (مثل src/utils/sectionCapacity.js) ----
    //   C1–C4: S1 ۵۵ · S2/S3 هر کدام ۳۵ | C5–C6: S1 ۵۵ · S2 ۴۵ | C7–C8: S1 ۴۰ · S2 ۳۰
    // (S3 فقط تو C1–C4 هست.) قبلاً یه عدد برای همه‌ی کمدها تو KV بود (حداکثر ۶۵).
    // فعلاً محدودیت ظرفیت خاموشه (موقع چیدن قفسه‌ها بخش‌ها عمداً کمی پُر می‌شن و فیلم تازه نباید
    // بلاک بشه). برای روشن‌کردن دوباره: true. جدول ظرفیت‌ها برای نمایش تو اپ می‌مونه.
    const ENFORCE_SECTION_CAPACITY = false
    const capacityFor = async (closet, shelf) => {
      if (!ENFORCE_SECTION_CAPACITY) return Number.MAX_SAFE_INTEGER
      const c = Number(closet) || 1
      const s = String(shelf)
      if (c <= 4) return s === '1' ? 55 : 35
      if (c <= 6) return s === '1' ? 55 : s === '2' ? 45 : 0
      return s === '1' ? 40 : s === '2' ? 30 : 0
    }

    // ---- حروفی که قفسه‌هاشون چیده شده: فیلم فیزیکی این حروف بدون جا (کمد/ردیف/سکشن) ذخیره نمی‌شه ----
    // همه‌ی حروف چیده شدن (# و A تا Z)؛ پس هر فیلم فیزیکی باید جا داشته باشه.
    const SHELVED_LETTERS = new Set(['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'])
    const shelfLetterOf = (title) => {
      const k = String(title || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/^the\s+/, '')
      const ch = k.charAt(0).toUpperCase()
      return ch >= 'A' && ch <= 'Z' ? ch : '#'
    }
    const needsLocation = (film) => {
      if (!film || film.mediaType === 'digital') return false
      // سریال بلوری کمدهای جدای خودش رو داره (بعداً تعریف می‌شه) — جا اجباری نیست
      if (film.itemType === 'series') return false
      if (!SHELVED_LETTERS.has(shelfLetterOf(film.title))) return false
      return !(film.closet && film.row && film.shelf)
    }
    const locationRequiredError = (film) =>
      json(
        {
          error: `Location required: films starting with "${shelfLetterOf(film.title)}" are already shelved. Choose closet, row and section before saving "${film.title}".`,
        },
        400,
        corsHeaders
      )

    // ---- API usage counter (برای هشدار نزدیک شدن به quota روزانه‌ی OMDb) ----
    const bumpApiUsage = async (service) => {
      try {
        const today = new Date().toISOString().slice(0, 10)
        await db
          .prepare(
            `INSERT INTO api_usage_daily (date, service, count) VALUES (?, ?, 1)
             ON CONFLICT(date, service) DO UPDATE SET count = count + 1`
          )
          .bind(today, service)
          .run()
      } catch {
        // شمارش نشدن یه درخواست نباید کل عملیات رو خراب کنه
      }
    }

    const requireAdmin = () =>
      !currentUser
        ? json({ error: 'You need to log in for this action' }, 401, corsHeaders)
        : currentUser.role !== 'admin'
        ? json({ error: 'This action is admin-only' }, 403, corsHeaders)
        : null

    // مثل requireAuth، ولی نقش «viewer» (کاربرهای Google که فقط اجازه‌ی
    // تماشا+امتیاز/ریویوی شخصی دارن) رو هم بلاک می‌کنه. برای هر endpoint
    // تغییردهنده (اضافه/ویرایش/حذف/امانت/جابه‌جایی قفسه و...) از این
    // استفاده کن، نه requireAuth ساده — به‌جز ذخیره‌ی امتیاز/ریویوی شخصی
    // که viewer هم باید بتونه انجامش بده.
    const requireEditAccess = () =>
      !currentUser
        ? json({ error: 'You need to log in for this action' }, 401, corsHeaders)
        : currentUser.role === 'viewer'
        ? json({ error: 'Viewer accounts can browse and rate/review only' }, 403, corsHeaders)
        : null

    // ---- گیت کلی: بدون لاگین هیچ‌چیزی از سایت در دسترس نیست — نه مرور،
    // هیچی. استثنا: /api/public/search (چند فیلد عمومی، بدون جای فیلم). فقط خود مسیرهای auth (لاگین/گوگل/خروج/وضعیت فعلی)
    // بدون لاگین قابل‌دسترسن، وگرنه هیچ‌کس نمی‌تونه اصلاً وارد بشه. ----
    const PUBLIC_AUTH_PATHS = ['/api/auth/login', '/api/auth/logout', '/api/auth/me', '/api/films/counts', '/api/image-proxy', '/api/decades', '/api/cinema-news', '/api/imdb-go', '/api/public/search']
    if (!currentUser && pathname.startsWith('/api/') && !PUBLIC_AUTH_PATHS.includes(pathname)) {
      return json({ error: 'You need to log in to use the archive' }, 401, corsHeaders)
    }

    // فقط دسته‌ی خطا را ثبت می‌کنیم؛ متن جست‌وجو، نشانی و جزئیات فیلم فرستاده نمی‌شوند.
    if (method === 'POST' && pathname === '/api/client-error') {
      const kind = request.headers.get('X-Archive-Error')
      if (!['render', 'script', 'promise'].includes(kind)) return new Response(null, { status: 400 })
      console.warn(JSON.stringify({ event: 'client_error', kind }))
      return new Response(null, { status: 204 })
    }

    // ---- Rate Limiting برای درخواست‌های مهمان (لاگین‌نشده) ----
    // فقط guestها محدود می‌شن؛ کاربر لاگین‌شده (owner) هیچ محدودیتی نداره.
    // شمارنده‌ی sliding-window یک‌دقیقه‌ای رو IP، تو یه KV جدا (RATE_LIMIT) نگه‌داری می‌شه.
    if (!currentUser && env.RATE_LIMIT && pathname.startsWith('/api/')) {
      // سطل پوسترها و جست‌وجوی عمومی جداست: همه‌ی مهمان‌های پشت واسط یک IP دارن و
      // چند جست‌وجو با پوسترهاش نباید ورود بقیه رو ببنده. هر پوستر تا ۴ تکه گرفته می‌شه.
      const [bucket, GUEST_LIMIT_PER_MINUTE] =
        pathname === '/api/image-proxy' ? ['img:', 2400] : pathname === '/api/public/search' ? ['search:', 60] : ['', 60]
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
      const minuteBucket = Math.floor(Date.now() / 60000)
      const rlKey = `rl:${bucket}${ip}:${minuteBucket}`
      try {
        const current = parseInt((await env.RATE_LIMIT.get(rlKey)) || '0', 10)
        if (current >= GUEST_LIMIT_PER_MINUTE) {
          return json(
            { error: 'Too many requests — please slow down and try again in a moment.' },
            429,
            { ...corsHeaders, 'Retry-After': '60' }
          )
        }
        // نوشتن شمارنده منتظر نمی‌مونیم — این فقط برای درخواست بعدی لازمه، نه پاسخ فعلی.
        // await کردنش یه round-trip کامل به KV رو جلوی هر درخواست guest می‌ذاشت.
        // فقط ۱ از هر ۴ درخواست واقعاً می‌نویسیم (و هر بار ۴ تا اضافه می‌کنیم) —
        // شمارش تقریبیه ولی مصرف KV put رو ~۷۵٪ کم می‌کنه (سقف رایگان روزانه‌ی
        // Cloudflare ۱۰۰۰ تاست و با ترافیک تست/توسعه زود پر می‌شد).
        if (Math.random() < 0.25) {
          const putPromise = env.RATE_LIMIT.put(rlKey, String(current + 4), { expirationTtl: 70 }).catch(() => {})
          if (ctx?.waitUntil) ctx.waitUntil(putPromise)
        }
      } catch {
        // اگه خود KV مشکل داشت، درخواست رو بلاک نکن — فقط rate limiting رد می‌شه
      }
    }

    try {
      // ---- Auth: login / logout / me ----
      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await request.json().catch(() => ({}))
        const username = (body.username || '').trim().toLowerCase()
        const password = body.password || ''
        if (!username || !password) return json({ error: 'Username and password are required' }, 400, corsHeaders)

        // محدودیت تلاش لاگین (brute-force): بعد از ۵ تلاش ناموفق پشت‌سرهم
        // رو یه یوزرنیم، ۱۵ دقیقه قفل می‌شه.
        const loginKey = `login-fail:${username}`
        if (env.RATE_LIMIT) {
          try {
            const fails = parseInt((await env.RATE_LIMIT.get(loginKey)) || '0', 10)
            if (fails >= 5) {
              return json({ error: 'Too many failed attempts. Try again in a few minutes.' }, 429, corsHeaders)
            }
          } catch {}
        }

        const user = await db.prepare('SELECT * FROM users WHERE lower(username) = ?').bind(username).first()
        const ok = user ? await verifyPassword(password, user.passwordSalt, user.passwordHash) : false
        if (!user || !ok) {
          if (env.RATE_LIMIT) {
            try {
              const fails = parseInt((await env.RATE_LIMIT.get(loginKey)) || '0', 10)
              await env.RATE_LIMIT.put(loginKey, String(fails + 1), { expirationTtl: 900 })
            } catch {}
          }
          return json({ error: 'Incorrect username or password' }, 401, corsHeaders)
        }
        if (env.RATE_LIMIT) {
          try {
            await env.RATE_LIMIT.delete(loginKey)
          } catch {}
        }
        const token = await createSession(db, user.id)
        return json(
          { id: user.id, username: user.username, role: user.role },
          200,
          { ...corsHeaders, 'Set-Cookie': sessionCookieHeader(token) }
        )
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const cookies = request.headers.get('Cookie') || ''
        const match = cookies.match(/cf_session=([^;]+)/)
        if (match) await destroySession(db, match[1])
        return json({ ok: true }, 200, { ...corsHeaders, 'Set-Cookie': sessionCookieHeader('', { clear: true }) })
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        return json({ user: currentUser }, 200, { ...corsHeaders, 'Cache-Control': 'private, no-store' })
      }

      // ---- Admin: user management ----
      if (method === 'GET' && pathname === '/api/auth/users') {
        const denied = requireAdmin()
        if (denied) return denied
        const result = await db.prepare('SELECT id, username, role, createdAt FROM users ORDER BY createdAt ASC').all()
        return json(result.results || [], 200, corsHeaders)
      }

      if (method === 'POST' && pathname === '/api/auth/users') {
        const denied = requireAdmin()
        if (denied) return denied
        const body = await request.json().catch(() => ({}))
        const username = (body.username || '').trim()
        const password = body.password || ''
        const role = body.role === 'admin' ? 'admin' : body.role === 'viewer' ? 'viewer' : 'user'
        if (!username || !password) return json({ error: 'Username and password are required' }, 400, corsHeaders)
        if (password.length < 6) return json({ error: 'Password must be at least 6 characters' }, 400, corsHeaders)
        const exists = await db.prepare('SELECT id FROM users WHERE lower(username) = ?').bind(username.toLowerCase()).first()
        if (exists) return json({ error: 'This username is already taken' }, 409, corsHeaders)
        const { hash, salt } = await hashPassword(password)
        const id = crypto.randomUUID()
        await db
          .prepare('INSERT INTO users (id, username, passwordHash, passwordSalt, role, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(id, username, hash, salt, role, new Date().toISOString())
          .run()
        return json({ id, username, role }, 201, corsHeaders)
      }

      const userMatch = pathname.match(/^\/api\/auth\/users\/([^/]+)$/)
      if (userMatch) {
        const denied = requireAdmin()
        if (denied) return denied
        const id = userMatch[1]
        if (method === 'DELETE') {
          if (id === currentUser.id) return json({ error: 'You cannot delete yourself' }, 400, corsHeaders)
          await revokeAndUpdate(db, env.BACKUPS, id, [db.prepare('DELETE FROM users WHERE id = ?').bind(id)])
          return json({ ok: true }, 200, corsHeaders)
        }
        if (method === 'PATCH') {
          const body = await request.json().catch(() => ({}))
          const changes = []
          if (body.password) {
            if (body.password.length < 6) return json({ error: 'Password must be at least 6 characters' }, 400, corsHeaders)
            const { hash, salt } = await hashPassword(body.password)
            changes.push(db.prepare('UPDATE users SET passwordHash = ?, passwordSalt = ? WHERE id = ?').bind(hash, salt, id))
          }
          if (body.role === 'admin' || body.role === 'user' || body.role === 'viewer') {
            changes.push(db.prepare('UPDATE users SET role = ? WHERE id = ?').bind(body.role, id))
          }
          if (changes.length) await revokeAndUpdate(db, env.BACKUPS, id, changes)
          return json({ ok: true }, 200, corsHeaders)
        }
      }

      // ---- GET /api/image-proxy?url=... (same-origin passthrough for external
      // poster images, so <canvas> can draw them without a CORS-tainted canvas —
      // used by the Share-to-Instagram feature) ----
      if (method === 'GET' && pathname === '/api/image-proxy') {
        const target = url.searchParams.get('url') || ''
        if (!/^https?:\/\//i.test(target)) {
          return new Response('Invalid url', { status: 400, headers: corsHeaders })
        }
        let targetUrl
        try {
          targetUrl = new URL(target)
        } catch {
          return new Response('Invalid url', { status: 400, headers: corsHeaders })
        }
        // این proxy عمومیه (بدون auth)، برای همین فقط اجازه‌ی چند دامنه‌ی
        // شناخته‌شده‌ی عکس (TMDB/Wikimedia) رو می‌ده — قبلاً هیچ allowlist
        // نداشت و هرکسی می‌تونست از سرور به‌عنوان proxy باز برای هر URL
        // دلخواه استفاده کنه.
        const allowedHosts = ['image.tmdb.org', 'upload.wikimedia.org', 'upload.wikimedia.beta.wmflabs.org', 'm.media-amazon.com']
        if (!allowedHosts.includes(targetUrl.hostname)) {
          return new Response('Host not allowed', { status: 403, headers: corsHeaders })
        }
        try {
          // اول KV رو چک کن (ذخیره‌ی دائمی) — اگه قبلاً گرفته شده، مستقیم
          // از همونجا سرو می‌شه، بدون درخواست دوباره به TMDB. این برخلاف
          // Cache API واقعاً دائمیه (Cloudflare می‌تونه هر از گاهی edge
          // cache رو خودش خالی کنه، ولی KV تا وقتی حذف نشه می‌مونه).
          const kvKey = 'poster:' + targetUrl.toString()
          const imgHeaders = (ct) => ({ ...corsHeaders, 'Content-Type': ct, 'Cache-Control': 'public, max-age=604800, immutable' })
          // همه‌ی عکس‌ها فقط تو edge cache (رایگان و بی‌سقف) نگه داشته می‌شن.
          const useKv = false // فقط edge cache؛ KV دیگه برای عکس پر نمی‌شه (سقف ۱ گیگ برای بکاپ‌هاست)
          const edgeCache = caches.default
          const edgeKey = new Request(`https://img-cache.local/${encodeURIComponent(targetUrl.toString())}`)
          const edgeHit = await edgeCache.match(edgeKey)
          if (edgeHit) return new Response(edgeHit.body, { status: 200, headers: imgHeaders(edgeHit.headers.get('Content-Type') || 'image/jpeg') })
          if (env.BACKUPS) {
            try {
              // ردیف‌های قدیمی (base64 داخل JSON) هنوز خونده می‌شن
              const cachedRecord = await env.BACKUPS.get(kvKey, 'json')
              if (cachedRecord) {
                const bytes = Uint8Array.from(atob(cachedRecord.data), (c) => c.charCodeAt(0))
                return new Response(bytes, { status: 200, headers: imgHeaders(cachedRecord.contentType) })
              }
            } catch {}
          }

          const upstream = await fetch(targetUrl.toString(), {
            headers: { 'User-Agent': 'CinefilmArchive/1.0 (personal film archive app)' },
          })
          if (!upstream.ok) return new Response('Upstream error', { status: 502, headers: corsHeaders })
          const contentType = upstream.headers.get('content-type') || 'image/jpeg'
          const bodyBuffer = await upstream.arrayBuffer()

          ctx.waitUntil(edgeCache.put(edgeKey, new Response(bodyBuffer.slice(0), { headers: imgHeaders(contentType) })))
          if (useKv && bodyBuffer.byteLength < 1_000_000) {
            try {
              const bytes = new Uint8Array(bodyBuffer)
              let binary = ''
              const CHUNK = 8192
              for (let i = 0; i < bytes.length; i += CHUNK) {
                binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
              }
              // ۱۸۰ روزه منقضی می‌شه تا KV دوباره پر نشه
              ctx.waitUntil(
                env.BACKUPS.put(kvKey, JSON.stringify({ data: btoa(binary), contentType }), { expirationTtl: 180 * 86400 })
              )
            } catch {}
          }

          return new Response(bodyBuffer, {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': contentType, 'Cache-Control': 'public, max-age=604800, immutable' },
          })
        } catch {
          return new Response('Fetch failed', { status: 502, headers: corsHeaders })
        }
      }

      // ---- Watchlists (custom named lists, e.g. imported from Letterboxd) ----
      if (method === 'GET' && pathname === '/api/watchlists') {
        const result = await db.prepare('SELECT * FROM watchlists ORDER BY createdAt DESC').all()
        const lists = (result.results || []).map((r) => ({ ...r, items: JSON.parse(r.items || '[]') }))
        return json(lists, 200, corsHeaders)
      }

      if (method === 'POST' && pathname === '/api/watchlists') {
        const denied = requireEditAccess()
        if (denied) return denied
        const body = await request.json()
        const name = (body.name || '').trim()
        if (!name) return json({ error: 'name is required' }, 400, corsHeaders)
        const id = crypto.randomUUID()
        const createdAt = new Date().toISOString()
        await db
          .prepare('INSERT INTO watchlists (id, name, items, createdAt) VALUES (?, ?, ?, ?)')
          .bind(id, name, JSON.stringify(body.items || []), createdAt)
          .run()
        return json({ id, name, items: body.items || [], createdAt }, 201, corsHeaders)
      }

      const watchlistMatch = pathname.match(/^\/api\/watchlists\/([^/]+)$/)
      if (watchlistMatch) {
        const id = watchlistMatch[1]

        if (method === 'PATCH') {
          const denied = requireEditAccess()
          if (denied) return denied
          const body = await request.json()
          const existing = await db.prepare('SELECT * FROM watchlists WHERE id = ?').bind(id).first()
          if (!existing) return json({ error: 'not found' }, 404, corsHeaders)
          const nextName = body.name !== undefined ? body.name : existing.name
          const nextItems = body.items !== undefined ? body.items : JSON.parse(existing.items || '[]')
          await db
            .prepare('UPDATE watchlists SET name = ?, items = ? WHERE id = ?')
            .bind(nextName, JSON.stringify(nextItems), id)
            .run()
          return json({ id, name: nextName, items: nextItems }, 200, corsHeaders)
        }

        if (method === 'DELETE') {
          const denied = requireEditAccess()
          if (denied) return denied
          await db.prepare('DELETE FROM watchlists WHERE id = ?').bind(id).run()
          return json({ ok: true }, 200, corsHeaders)
        }
      }

      // ---- POST /api/letterboxd-watchlist (scrape a public Letterboxd watchlist,
      // list, OR reviews page by URL/username — Letterboxd doesn't offer an
      // RSS/API for these, only a CSV export, so this reads the public HTML
      // pages directly) ----
      if (method === 'POST' && pathname === '/api/letterboxd-watchlist') {
        const denied = requireEditAccess()
        if (denied) return denied
        const body = await request.json()
        let input = (body.username || '').trim().replace(/^@/, '')
        const isReviews = /\/reviews\/?/i.test(input)

        // ورودی می‌تونه لینک کامل واچ‌لیست/لیست/نقدها باشه، یا فقط یوزرنیم
        // (که پیش‌فرض واچ‌لیست خودش رو برمی‌داریم).
        let basePath
        const fullUrlMatch = input.match(/letterboxd\.com\/([^?#]+?)\/?(?:page\/\d+\/?)?\/?$/i)
        if (fullUrlMatch) {
          basePath = fullUrlMatch[1].replace(/\/page$/, '')
        } else if (input) {
          basePath = `${input}/watchlist`
        }
        if (!basePath) return json({ error: 'username or a watchlist/list/reviews URL is required' }, 400, corsHeaders)

        // صفحه‌ی اول «نقدها» همون آدرس ساده‌ی .../reviews/ هست (بدون films یا
        // شماره صفحه)؛ فقط از صفحه‌ی دوم به بعد مسیر به .../reviews/films/page/N/
        // تغییر می‌کنه — این یه رفتار خاص لتربوکسه. اگه کاربر خودش یه لینک
        // عمیق‌تر (با /films/page/N/ از قبل توش) پیست کرده باشه، این رو به
        // شکل ساده‌ی username/reviews برمی‌گردونیم.
        const reviewsUserMatch = basePath.match(/^(.+?)\/reviews\b/i)
        const reviewsBase = isReviews ? (reviewsUserMatch ? `${reviewsUserMatch[1]}/reviews` : basePath) : null

        const entries = []
        const seen = new Set()
        const MAX_PAGES = 40
        let previousPageUrl = null
        for (let page = 1; page <= MAX_PAGES; page++) {
          const pageUrl = isReviews
            ? page === 1
              ? `https://letterboxd.com/${reviewsBase}/`
              : `https://letterboxd.com/${reviewsBase}/films/page/${page}/`
            : `https://letterboxd.com/${basePath}/page/${page}/`

          // بعد از صفحه‌ی اول کمی صبر می‌کنیم و رفرر رو هم می‌فرستیم — شبیه‌تر
          // به یه کاربر واقعی که رو دکمه‌ی «صفحه‌ی بعد» کلیک می‌کنه، تا کمتر
          // به‌عنوان بات تشخیص داده بشه.
          if (page > 1) await new Promise((r) => setTimeout(r, 500))

          const fetchHeaders = {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          }
          if (previousPageUrl) fetchHeaders.Referer = previousPageUrl

          let res = await fetch(pageUrl, { headers: fetchHeaders })
          if (res.status === 403 && page > 1) {
            // یه بار دیگه با یه مکث بیشتر امتحان می‌کنیم؛ شاید موقتی
            // (rate limit) بوده، نه یه مسدودسازی قطعی
            await new Promise((r) => setTimeout(r, 1500))
            res = await fetch(pageUrl, { headers: fetchHeaders })
          }
          previousPageUrl = pageUrl
          if (!res.ok) {
            if (page === 1) return json({ error: `Couldn't reach that page (${res.status}). Check the username/URL.` }, 400, corsHeaders)
            break
          }
          const html = await res.text()
          let foundOnPage = 0

          if (isReviews) {
            // به‌جای تکیه به یه اسم کلاس حدسی، رو الگوی href لینک عنوان فیلم
            // تکیه می‌کنیم (/username/film/slug/) که مطمئناً همیشه هست.
            const chunks = html.split(/href="\/[^/"]+\/film\/[^"]+\/?"/).slice(1)
            for (const chunk of chunks) {
              const titleMatch = chunk.match(/^[^<]*>([^<]{1,150})<\/a>/)
              if (!titleMatch) continue
              const title = decodeHtmlEntities(titleMatch[1]).trim()
              if (!title || /^(re)?watched$/i.test(title)) continue
              const chunkWindow = chunk.slice(0, 2000)
              const yearMatch = chunkWindow.match(/\/films\/year\/(\d{4})\//)
              const starMatch = chunkWindow.match(/(★{1,5}½?|½)/)
              const myRating = starMatch
                ? starMatch[1].split('★').length - 1 + (starMatch[1].includes('½') ? 0.5 : 0)
                : null
              const bodyMatch = chunkWindow.match(/class="[^"]*body-text[^"]*"[^>]*>([\s\S]*?)<\/div>/)
              const reviewText = bodyMatch
                ? decodeHtmlEntities(bodyMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim().slice(0, 500)
                : null
              const key = `${title}|${yearMatch ? yearMatch[1] : ''}`
              if (seen.has(key)) continue
              seen.add(key)
              entries.push({
                title,
                year: yearMatch ? parseInt(yearMatch[1], 10) : null,
                myRating: myRating || null,
                reviewText,
              })
              foundOnPage++
            }
          } else {
            // شبکه‌ی پوسترها معمولاً تو یه <ul class="poster-list ...">...</ul>
            // هست؛ هر پوستر یه alt متنی با اسم فیلم داره — این قابل‌اعتمادترین
            // چیزیه که همیشه هست (برخلاف اسم دقیق data-attributeها که ممکنه
            // عوض بشه). سال معمولاً تو همین شبکه نیست، فقط تو صفحه‌ی خودِ فیلم.
            const listMatch = html.match(/<ul class="poster-list[\s\S]*?<\/ul>/)
            const scope = listMatch ? listMatch[0] : html
            const altRe = /alt="([^"]{2,200})"/g
            let match
            while ((match = altRe.exec(scope))) {
              const name = decodeHtmlEntities(match[1]).trim()
              if (!name || seen.has(name)) continue
              seen.add(name)
              entries.push({ title: name, year: null })
              foundOnPage++
            }
          }
          if (foundOnPage === 0) break
        }

        if (entries.length === 0) {
          return json({ error: 'Nothing found — that page may be private, empty, or the URL is wrong.' }, 400, corsHeaders)
        }
        return json({ source: basePath, entries }, 200, corsHeaders)
      }

      // ---- GET /api/duplicates (possible accidental duplicate entries — same
      // title+year or same imdbId within one media type/item type, not intentional
      // multi-copy tracking which uses the "copies" counter instead) ----
      if (method === 'GET' && pathname === '/api/duplicates') {
        // قبلاً هیچ auth ای نداشت (حتی مهمون هم می‌تونست صداش بزنه) و کل
        // جدول رو بدون کش می‌خوند. الان هم ادمین‌محرمانه‌ست، هم برای
        // جلوگیری از اجرای تصادفی (مثلاً فقط با باز کردن تب Duplicates)
        // رمز عبور رو دوباره می‌خواد.
        const denied = requireAdmin()
        if (denied) return denied
        const confirmPassword = request.headers.get('X-Confirm-Password') || ''
        // getSessionUser فقط id/username/role رو می‌خونه (عمداً، تا هش رمز
        // بی‌دلیل تو currentUser نچرخه)، پس برای تأیید دوباره‌ی رمز اینجا
        // باید صریحاً از دیتابیس بخونیمش — وگرنه passwordSalt/passwordHash
        // همیشه undefined بودن و verifyPassword قبل از هر مقایسه‌ای با
        // خطای "Cannot read properties of undefined (reading 'length')" کرش می‌کرد.
        const authRow = await db.prepare('SELECT passwordSalt, passwordHash FROM users WHERE id = ?').bind(currentUser.id).first()
        const passOk = confirmPassword && authRow && (await verifyPassword(confirmPassword, authRow.passwordSalt, authRow.passwordHash))
        if (!passOk) return json({ error: 'Incorrect password' }, 403, corsHeaders)

        const scope = url.searchParams.get('scope') || 'all'

        // scope=both: نه دوبله‌ی اشتباهی، بلکه فیلم‌هایی که واقعاً هم نسخه‌ی
        // فیزیکال هم دیجیتال داری — یه‌جا نشونش می‌دیم (گروه‌بندی بدون در
        // نظر گرفتن mediaType، فقط گروه‌هایی که هر دو نوع توشونه نگه داشته می‌شن).
        if (scope === 'both') {
          const result = await db
            .prepare('SELECT id, title, year, mediaType, itemType, closet, shelf, row, driveNumber, poster, format, copies FROM films')
            .all()
          const rows = result.results || []
          const groups = new Map()
          rows.forEach((f) => {
            const key = `${normalizeTitle(f.title)}|${f.year || ''}|${f.itemType}`
            if (!groups.has(key)) groups.set(key, [])
            groups.get(key).push(f)
          })
          const both = Array.from(groups.values()).filter(
            (g) => g.some((f) => f.mediaType === 'digital') && g.some((f) => f.mediaType !== 'digital')
          )
          return json(both, 200, corsHeaders)
        }

        let sql = 'SELECT id, title, year, director, imdbId, mediaType, itemType, closet, shelf, row, driveNumber, resolution, videoFormat, createdAt, poster, format, copies FROM films WHERE 1=1'
        if (scope === 'physical') sql += " AND (mediaType IS NULL OR mediaType != 'digital')"
        else if (scope === 'digital') sql += " AND mediaType = 'digital'"
        else if (scope === 'series') sql += " AND itemType = 'series'"
        else if (scope === 'movies') sql += " AND (itemType IS NULL OR itemType != 'series')"

        const result = await db.prepare(sql).all()
        const duplicates = findDuplicates(result.results || [])
        return json(duplicates, 200, corsHeaders)
      }

      // ---- GET /api/films/by-person?name=... (search server-side instead of
      // relying on the client having the ENTIRE films table loaded — with the
      // archive at 9000+ rows, the full unfiltered fetch could silently fail
      // or be stale, making a person's own filmography wrongly show 0 films) ----
      if (method === 'GET' && pathname === '/api/films/by-person') {
        const name = (url.searchParams.get('name') || '').trim()
        if (!name) return json([], 200, corsHeaders)
        // بدون کش بود — کلیک روی هر اسم کارگردان/بازیگر یه full table scan
        // جداگونه بود، دقیقاً همون کلاس مشکلی که سهمیه‌ی D1 رو می‌ترکونه.
        const byPersonCacheKey = `${FILMS_CACHE_KEY}:by-person:${name.toLowerCase()}`
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(byPersonCacheKey, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const s = `%${name.toLowerCase()}%`
        const result = await db
          .prepare(
            `SELECT * FROM films WHERE
             LOWER(director) LIKE ? OR LOWER(producer) LIKE ? OR LOWER("cast") LIKE ? OR LOWER(screenwriter) LIKE ?
             ORDER BY (CASE WHEN SUBSTR((CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END), 1, 1) < 'A' THEN 0 ELSE 1 END), (CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END) COLLATE NOCASE ASC
             LIMIT 500`
          )
          .bind(s, s, s, s)
          .all()
        const films = (result.results || []).map(parseFilmRow)
        if (env.BACKUPS) {
          ctx.waitUntil(env.BACKUPS.put(byPersonCacheKey, JSON.stringify(films), { expirationTtl: FILMS_CACHE_TTL }).catch(() => {}))
        }
        return json(films, 200, corsHeaders)
      }

      // ---- GET /api/films ----
      if (method === 'GET' && pathname === '/api/films') {
        const { q, genre, theme, shelf, closet, sort, alpha, decade, drive, loaned, watched, minRating, mediaType, itemType, limit, offset, criterion } = Object.fromEntries(url.searchParams)
        // قبلاً فقط حالت «بدون هیچ فیلتری» (یا فقط mediaType/itemType/sort)
        // کش می‌شد — یعنی genre، decade، shelf/closet، alpha (A-Z)، minRating،
        // loaned/watched، q (سرچ) و pagination (limit/offset) هر کدوم روی هر
        // درخواست یه full table scan جداگونه (۱۷هزار+ ردیف) بودن. برای
        // آرشیوی به این بزرگی، همین مرور عادی (چند کلیک روی genre/decade/
        // pagination) به‌تنهایی سهمیه‌ی روزانه‌ی رایگان D1 (۵ میلیون ردیف) رو
        // تموم می‌کنه. حالا کل querystring (هر ترکیبی از فیلترها) کش می‌شه —
        // چون این یه آرشیو شخصیه (تک‌کاربره)، بازگرداندن نتیجه‌ی حداکثر
        // ۳ دقیقه‌ای قدیمی مشکلی نداره، و هر نوشتن (افزودن/ویرایش/حذف فیلم)
        // کل این پیشوند رو فوراً invalidate می‌کنه (پایین‌تر توی invalidateFilmsCache).
        const filmsCacheKey = `${FILMS_CACHE_KEY}:${url.search || '?'}`
        if (env.BACKUPS) {
          try {
            let cached = await env.BACKUPS.get(filmsCacheKey, 'json')
            if (cached && cached.chunks) {
              const parts = await Promise.all(
                Array.from({ length: cached.chunks }, (_, i) => env.BACKUPS.get(`filmschunk:${cached.ver}:${i}`, 'json'))
              )
              // اگه یه تکه منقضی/حذف شده بود، کش ناقصه → از D1 دوباره بخون
              cached = parts.every(Array.isArray) ? { films: parts.flat(), totalCount: cached.totalCount } : null
            }
            if (cached) {
              const headers = cached.totalCount != null ? { ...corsHeaders, 'X-Total-Count': String(cached.totalCount) } : corsHeaders
              return json(cached.films, 200, headers)
            }
          } catch {}
        }
        let sql = 'SELECT * FROM films WHERE 1=1'
        const params = []
        let ftsClause = null
        let ftsParamIdx = -1

        if (mediaType) { sql += ' AND mediaType = ?'; params.push(mediaType) }
        if (itemType) { sql += ' AND itemType = ?'; params.push(itemType) }
        if (loaned === '1') { sql += ' AND borrowedTo IS NOT NULL AND borrowedTo != \'\'' }
        if (criterion === '1') { sql += ' AND criterion = 1' }
        if (watched === '1') { sql += ' AND watched = 1' }
        if (watched === '0') { sql += ' AND (watched IS NULL OR watched = 0)' }
        if (minRating) { sql += ' AND rating >= ?'; params.push(Number(minRating)) }
        if (shelf) { sql += ' AND shelf = ?'; params.push(shelf) }
        if (closet) { sql += ' AND closet = ?'; params.push(closet) }
        if (drive) {
          // driveNumber ممکنه «7» یا «Drive 7» ذخیره شده باشه، comma-separated
          // هم باشه؛ برای سریال‌ها ممکنه فقط تو seasonDrives (فصل‌های
          // جداگونه) ثبت شده باشه، نه فیلد کلی driveNumber.
          // برای seasonDrives از json_each استفاده می‌کنیم (نه LIKE رو کل
          // رشته‌ی JSON) تا فقط فیلد drive چک بشه، نه seasons — وگرنه یه
          // سریال با seasons «9, 10» اشتباهی جزو drive=10 حساب می‌شد.
          sql += ` AND (
            driveNumber = ? OR driveNumber = ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            (seasonDrives IS NOT NULL AND EXISTS (
              SELECT 1 FROM json_each(seasonDrives) je WHERE
                je.value ->> 'drive' LIKE ?
            ))
          )`
          params.push(
            drive, `Drive ${drive}`,
            `${drive},%`, `Drive ${drive},%`,
            `%, ${drive}`, `%, Drive ${drive}`,
            `%, ${drive},%`, `%, Drive ${drive},%`,
            `%${drive}%`
          )
        }
        if (genre) { sql += ' AND genre LIKE ?'; params.push(`%"${genre}"%`) }
        // تم = موضوع اصلی از Wikidata (P921)، تطابق دقیق روی آرایه‌ی wikidata.subjects
        if (theme) { sql += " AND EXISTS (SELECT 1 FROM json_each(films.wikidata, '$.subjects') WHERE value = ?)"; params.push(theme) }
        const searchIn = url.searchParams.get('searchIn') // 'people' یعنی صریحاً بازیگر/کارگردان/تهیه‌کننده هم جست‌وجو بشه
        if (q) {
          const ql = q.toLowerCase()
          const s = `%${ql}%`
          // پیش‌فیلتر FTS5 (trigram، جدول films_fts — migration 0008): فقط ردیف‌هایی
          // که عبارت کامل رو دارن می‌مونن؛ LIKEهای پایین همون معنی قبلی رو
          // دقیق نگه می‌دارن. برای کمتر از ۳ حرف trigram کار نمی‌کنه → همون اسکن قبلی.
          if (ql.length >= 3) {
            const cols = searchIn === 'people'
              ? 'director producer "cast"'
              : !ql.trim().includes(' ') ? 'title originalTitle' : 'title originalTitle director "cast"'
            ftsClause = ' AND films.rowid IN (SELECT rowid FROM films_fts WHERE films_fts MATCH ?)'
            sql += ftsClause
            ftsParamIdx = params.length
            params.push(`{${cols}} : "${ql.replace(/"/g, '""')}"`)
          }
          if (searchIn === 'people') {
            // کاربر صریحاً خواسته بازیگر/کارگردان/تهیه‌کننده هم چک بشه —
            // اینجا برخلاف حالت پیش‌فرض، substring ساده کافیه، چون همینو خواسته.
            sql += ` AND (LOWER(director) LIKE ? OR LOWER(producer) LIKE ? OR LOWER("cast") LIKE ?)`
            params.push(s, s, s)
          } else if (!ql.trim().includes(' ')) {
            // یه کلمه‌ی تنها (بدون فاصله، مثل "joe")، فقط تو عنوان بگرد —
            // وگرنه هر فیلمی که یه بازیگر به همون اسم کوچیک توش باشه
            // (مثلاً هر فیلم Joe Pesci برای سرچ "joe") هم میومد، که ربطی به
            // چیزی که کاربر دنبالشه نداره.
            sql += ` AND (LOWER(title) LIKE ? OR LOWER(originalTitle) LIKE ?)`
            params.push(s, s)
          } else {
            // اسم کامل (با فاصله، مثل "joe pesci") — کست/کارگردان هم بررسی می‌شه.
            const startsWord = `${ql}%`
            const afterSpace = `% ${ql}%`
            const afterQuote = `%"${ql}%`
            sql += ` AND (
              LOWER(title) LIKE ? OR LOWER(originalTitle) LIKE ? OR
              LOWER(director) LIKE ? OR LOWER(director) LIKE ? OR
              LOWER("cast") LIKE ? OR LOWER("cast") LIKE ? OR LOWER("cast") LIKE ?
            )`
            params.push(s, s, startsWord, afterSpace, startsWord, afterSpace, afterQuote)
          }
        }
        if (alpha) {
          // نادیده گرفتن «The» ابتدای عنوان موقع تعیین حرف الفبا، مثل مرتب‌سازی
          // (مثلاً "The Apartment" باید زیر A بره نه T)
          const alphaExpr = `(CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END)`
          if (alpha === '0-9') { sql += ` AND ${alphaExpr} GLOB '[0-9]*'` }
          else if (alpha === '#') { sql += ` AND ${alphaExpr} GLOB '[^a-zA-Z]*'` } // عدد + علامت + حرف لهجه‌دار
          else { sql += ` AND LOWER(${alphaExpr}) LIKE ?`; params.push(`${alpha.toLowerCase()}%`) }
        }
        if (decade) {
          const d = parseInt(decade, 10)
          if (!isNaN(d)) { sql += ' AND year >= ? AND year < ?'; params.push(d, d + 10) }
        }

        // Sorting — با pagination، sort=random رو نگه نمی‌داریم چون هر صفحه
        // ORDER BY RANDOM() جدا اجرا می‌شه و باعث تکرار/جاافتادن آیتم بین
        // صفحه‌ها می‌شه؛ به‌جاش می‌فته رو همون ترتیب الفبایی پیش‌فرض.
        const isPaginated = limit != null && limit !== ''
        const effectiveSort = isPaginated && sort === 'random' ? 'title_az' : sort
        // ?order=none (فقط بارگذاری کل آرشیو از وب‌اپ، بدون هیچ فیلتر دیگه): بدون
        // ORDER BY. مرتب‌سازی الفبایی سمت مرورگر انجام می‌شه؛ اینجا مرتب‌سازی کل
        // جدول یه دور خوندن اضافه داشت (۳۷ هزار ردیف به‌جای ۱۸٫۷ هزار برای هر بار).
        // پیش‌فرض عوض نشده تا اپ اندروید و بقیه همون ترتیب قبلی رو بگیرن.
        const unordered = url.searchParams.get('order') === 'none' && [...url.searchParams.keys()].every((k) => k === 'order')
        if (unordered) {
          // بدون ORDER BY
        } else if (effectiveSort === 'year_desc') sql += ' ORDER BY year DESC'
        else if (effectiveSort === 'year_asc') sql += ' ORDER BY year ASC'
        else if (effectiveSort === 'rating') sql += ' ORDER BY rating DESC'
        else if (effectiveSort === 'shelf') sql += ' ORDER BY shelf ASC'
        else if (effectiveSort === 'random') sql += ' ORDER BY RANDOM()'
        else if (effectiveSort === 'relevance' && q && !parseInt(offset, 10)) {
          // جست‌وجوی خانه: عنوان دقیق، بعد شروع‌شونده، بعد شروع کلمه — وگرنه با LIMIT،
          // «Me» فقط الفبایی‌ها (100 Meters، 12 Angry Men) رو می‌داد
          const ql = q.toLowerCase()
          sql += ` ORDER BY CASE WHEN ? IN (LOWER(title), LOWER(originalTitle)) THEN 0
            WHEN LOWER(title) LIKE ? OR LOWER(originalTitle) LIKE ? THEN 1
            WHEN LOWER(title) LIKE ? THEN 2 ELSE 3 END, title COLLATE NOCASE ASC`
          params.push(ql, `${ql}%`, `${ql}%`, `% ${ql}%`)
        }
        else if (effectiveSort === 'title_az') {
          // مرتب‌سازی الفبایی، نادیده گرفتن «The» ابتدای عنوان (مثلاً
          // "The Godfather" باید زیر G بره نه T)
          sql += ` ORDER BY (CASE WHEN SUBSTR((CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END), 1, 1) < 'A' THEN 0 ELSE 1 END), (CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END) COLLATE NOCASE ASC`
        } else sql += ` ORDER BY (CASE WHEN SUBSTR((CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END), 1, 1) < 'A' THEN 0 ELSE 1 END), (CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END) COLLATE NOCASE ASC`

        // برای pagination، شمارش کل (بدون LIMIT) رو با همون WHERE می‌گیریم تا
        // فرانت‌اند بدونه چند صفحه هست — قبل از اضافه‌کردن LIMIT/OFFSET به sql.
        // شمارش کل با window function (COUNT(*) OVER()) تو همون کوئری اصلی —
        // قبلاً یه کوئری COUNT جدا هم اجرا می‌شد و هر سرچ/فیلتر دو اسکن کامل
        // جدول (۱۷هزار+ ردیف) روی D1 بود؛ الان فقط یکی.
        let totalCount = null
        let offsetNum = 0
        // مرور ساده‌ی یه بخش (فقط mediaType+itemType، مرتب‌سازی الفبایی): با ایندکس
        // idx_films_browse_order (migration 0010) فقط offset+limit ردیف خونده می‌شه —
        // به شرط این‌که COUNT(*) OVER() تو همون کوئری نباشه (اون کل بخش رو می‌خونه). پس کل بخش
        // یه بار شمرده و تو KV نگه داشته می‌شه (زیر پیشوند filmscache تا با هر نوشتن پاک بشه).
        const totalKey = browseTotalKey(FILMS_CACHE_KEY, url.searchParams, effectiveSort, isPaginated)
        let knownTotal = null
        if (totalKey && env.BACKUPS) {
          try { knownTotal = await env.BACKUPS.get(totalKey, 'json') } catch {}
          if (typeof knownTotal !== 'number') knownTotal = null
        }
        if (isPaginated) {
          const limitNum = Math.min(Math.max(parseInt(limit, 10) || 48, 1), 500)
          offsetNum = Math.max(parseInt(offset, 10) || 0, 0)
          if (knownTotal === null) {
            sql = sql.replace('SELECT * FROM films WHERE 1=1', 'SELECT *, COUNT(*) OVER() AS __total FROM films WHERE 1=1')
          }
          sql += ' LIMIT ? OFFSET ?'
          params.push(limitNum, offsetNum)
        }

        let result
        try {
          result = await db.prepare(sql).bind(...params).all()
        } catch (e) {
          // اگه migration 0008 هنوز اعمال نشده (جدول films_fts نیست)، بدون پیش‌فیلتر
          if (!ftsClause || !/films_fts|fts5|MATCH/i.test(String(e.message || e))) throw e
          sql = sql.replace(ftsClause, '')
          params.splice(ftsParamIdx, 1)
          ftsClause = null
          result = await db.prepare(sql).bind(...params).all()
        }
        if (isPaginated && knownTotal !== null) {
          totalCount = knownTotal
        } else if (isPaginated) {
          const rows0 = result.results || []
          if (rows0.length) {
            totalCount = rows0[0].__total
            for (const r of rows0) delete r.__total
            if (totalKey && env.BACKUPS) {
              ctx.waitUntil(env.BACKUPS.put(totalKey, JSON.stringify(totalCount), { expirationTtl: FILMS_CACHE_TTL }).catch(() => {}))
            }
          } else if (offsetNum > 0) {
            // صفحه‌ی خالی (offset بعد از آخر) — total رو جدا می‌گیریم
            const countSql = 'SELECT COUNT(*) as cnt FROM films WHERE 1=1' + sql.slice(sql.indexOf('WHERE 1=1') + 'WHERE 1=1'.length, sql.indexOf(' ORDER BY'))
            const countRow = await db.prepare(countSql).bind(...params.slice(0, -2)).first()
            totalCount = countRow ? countRow.cnt : 0
          } else {
            totalCount = 0
          }
        }
        // Parse JSON string fields
        const films = (result.results || []).map(parseFilmRow)
        if (env.BACKUPS) {
          ctx.waitUntil(
            (async () => {
              if (films.length <= FILMS_CACHE_CHUNK) {
                await env.BACKUPS.put(filmsCacheKey, JSON.stringify({ films, totalCount }), { expirationTtl: FILMS_CACHE_TTL })
                return
              }
              const n = Math.ceil(films.length / FILMS_CACHE_CHUNK)
              // تکه‌ها با کلید نسخه‌دار (پیشوند جدا از filmscache) — باطل‌کردن فقط متا رو
              // پاک می‌کنه و تکه‌های یتیم با TTL می‌میرن (سقف حذف روزانه‌ی KV رو نمی‌خوره)
              const ver = Math.random().toString(36).slice(2, 10)
              // اول تکه‌ها، آخر متا — تا خواننده هیچ‌وقت متای بدون تکه نبینه
              for (let i = 0; i < n; i++) {
                await env.BACKUPS.put(`filmschunk:${ver}:${i}`, JSON.stringify(films.slice(i * FILMS_CACHE_CHUNK, (i + 1) * FILMS_CACHE_CHUNK)), { expirationTtl: FILMS_CACHE_TTL })
              }
              await env.BACKUPS.put(filmsCacheKey, JSON.stringify({ chunks: n, ver, totalCount }), { expirationTtl: FILMS_CACHE_TTL })
            })().catch(() => {})
          )
        }
        const headers = totalCount != null ? { ...corsHeaders, 'X-Total-Count': String(totalCount) } : corsHeaders
        return json(films, 200, headers)
      }

      if (method === 'GET' && pathname === '/api/films/delta') {
        const delta = await filmDelta(db, url.searchParams.get('since'), parseListRow)
        return json(delta, 200, { ...corsHeaders, 'Cache-Control': 'private, no-store' })
      }

      // ---- GET /api/public/search?q= — جست‌وجوی صفحه‌ی ورود، بدون لاگین ----
      if (method === 'GET' && pathname === '/api/public/search') {
        const term = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 60)
        const headers = { ...corsHeaders, 'Cache-Control': 'public, max-age=600' }
        const edge = globalThis.caches?.default
        const key = new Request(`https://public-search.local/v2?${new URLSearchParams({ q: term })}`)
        const hit = await edge?.match(key)
        if (hit) return json(await hit.json(), 200, headers)
        const found = await publicSearch(db, term)
        if (edge) ctx.waitUntil(edge.put(key, json(found, 200, headers)))
        return json(found, 200, headers)
      }

      // ---- GET /api/films/similar?q= — عنوان‌های نزدیک به یه املای غلط (Momento → Memento) ----
      // کاندیدها از ایندکس trigram میان (نه اسکن کل جدول)، بعد فاصله‌ی املایی سنجیده می‌شه.
      if (method === 'GET' && pathname === '/api/films/similar') {
        const term = (url.searchParams.get('q') || '').slice(0, 60)
        const grams = [...new Set(words(term).flatMap((w) => Array.from({ length: Math.max(0, w.length - 2) }, (_, i) => w.slice(i, i + 3))))]
        if (!grams.length) return json([], 200, corsHeaders)
        const match = `{title originalTitle} : (${grams.map((g) => `"${g}"`).join(' OR ')})`
        const near = await db
          .prepare('SELECT f.id, f.title, f.originalTitle FROM films_fts JOIN films f ON f.rowid = films_fts.rowid WHERE films_fts MATCH ? ORDER BY rank LIMIT 300')
          .bind(match)
          .all()
        const ids = closeTitles(near.results || [], term).map((f) => f.id)
        if (!ids.length) return json([], 200, corsHeaders)
        const rows = await db.prepare(`SELECT * FROM films WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()
        const byId = new Map((rows.results || []).map((r) => [r.id, r]))
        return json(ids.filter((id) => byId.has(id)).map((id) => parseFilmRow(byId.get(id))), 200, { ...corsHeaders, 'Cache-Control': 'private, no-store' })
      }

      // ---- GET /api/films/chunk?after=<rowid>&limit=N ----
      // بارگذاری کل آرشیو تکه‌تکه (به‌جای یک پاسخ ~۴۰ مگابایتی که روی Worker با
      // exceededMemory می‌شکست و داشبورد/قفسه‌ها صفر می‌موند). بدون ORDER BY غیر از rowid.
      if (method === 'GET' && pathname === '/api/films/chunk') {
        const after = Math.max(0, parseInt(url.searchParams.get('after') || '0', 10) || 0)
        const lim = Math.min(3000, Math.max(1, parseInt(url.searchParams.get('limit') || '2000', 10) || 2000))
        const rows = await db.prepare('SELECT rowid AS _rid, * FROM films WHERE rowid > ? ORDER BY rowid LIMIT ?').bind(after, lim).all()
        return archivePageResponse(request, (rows.results || []).map(parseListRow), corsHeaders)
      }

      // ---- GET /api/films/wikidata-list ----
      // تب Themes داشبورد فقط فیلم‌های دارای داده‌ی Wikidata رو لازم داره. قبلاً از
      // فچ کل آرشیو (۱۸ هزار ردیف، دهه‌ها مگابایت) می‌ساخت و روی گوشی خالی (۰) می‌موند
      // وقتی اون فچ با خطای حافظه می‌شکست. این‌جا فقط ستون‌های لازم برای کارت پوستر.
      if (method === 'GET' && pathname === '/api/films/wikidata-list') {
        const rows = await db
          .prepare(
            `SELECT id, title, year, poster, imdbId, mediaType, itemType, rating, genre, criterion,
                    copies, closet, row, shelf, wikidata
             FROM films
             WHERE wikidata IS NOT NULL AND wikidata != '{}'`
          )
          .all()
        return json((rows.results || []).map(parseFilmRow), 200, corsHeaders)
      }

      // ---- GET /api/films/counts ----
      // فقط شمارش هر دسته (فیزیکی/دیجیتال، فیلم/سریال) — برای صفحه‌ی اصلی
      // (کارت‌های Blu-ray Movies, Digital Series, ...). قبلاً این عددها از
      // روی کل آرشیو (allFilmsUnfiltered، فچ کامل ~۴۲ مگابایت با ۱۷٬۰۰۰+
      // ردیف) محاسبه می‌شد که هم کند بود هم گاهی fail می‌شد (سقف کش KV هم
      // ۲۵ مگابایته) و صفحه‌ی اصلی صفر نشون می‌داد. این endpoint فقط
      // COUNT(*) گروه‌بندی‌شده برمی‌گردونه — چند بایت به‌جای چند مگابایت.
      if (method === 'GET' && pathname === '/api/films/counts') {
        const COUNTS_CACHE_KEY = 'filmscounts:v1'
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(COUNTS_CACHE_KEY, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const rows = await db
          .prepare('SELECT mediaType, itemType, COUNT(*) as cnt FROM films GROUP BY mediaType, itemType')
          .all()
        const counts = { physical: 0, physicalSeries: 0, digital: 0, digitalMovies: 0, digitalSeries: 0 }
        for (const r of rows.results || []) {
          const isDigital = r.mediaType === 'digital'
          const isSeries = r.itemType === 'series'
          if (isDigital) {
            counts.digital += r.cnt
            if (isSeries) counts.digitalSeries += r.cnt
            else counts.digitalMovies += r.cnt
          } else {
            if (isSeries) counts.physicalSeries += r.cnt
            else counts.physical += r.cnt
          }
        }
        const minYearRow = await db
          .prepare("SELECT MIN(year) as minYear FROM films WHERE year IS NOT NULL AND year > 1880")
          .first()
        counts.minYear = minYearRow && minYearRow.minYear ? minYearRow.minYear : null
        if (env.BACKUPS) {
          try { await env.BACKUPS.put(COUNTS_CACHE_KEY, JSON.stringify(counts), { expirationTtl: 900 }) } catch {}
        }
        return json(counts, 200, corsHeaders)
      }

      // ---- GET /api/films/poster-color-batch (films with a poster but no
      // extracted dominant color yet — must come BEFORE the generic
      // /api/films/:id route below, which would otherwise treat
      // "poster-color-batch" as a film id and 404 first) ----
      if (method === 'GET' && pathname === '/api/films/poster-color-batch') {
        const limit = Math.min(parseInt(url.searchParams.get('limit') || '40', 10) || 40, 100)
        const { results } = await db
          .prepare(
            `SELECT id, poster FROM films
             WHERE poster IS NOT NULL AND poster != '' AND posterColor IS NULL
             LIMIT ?`
          )
          .bind(limit)
          .all()
        return json(results, 200, corsHeaders)
      }

      // ---- GET /api/films/enrich-status (just the remaining count, no
      // processing) — must come BEFORE the generic /api/films/:id route
      // below, which would otherwise treat "enrich-status" as a film id
      // and 404 first. ----
      if (method === 'GET' && pathname === '/api/films/enrich-status') {
        // کش ۶۰ ثانیه‌ای (کمینه‌ی TTL تو KV) — این شمارش اسکن کامل جدوله و
        // فرانت هر چند ثانیه صداش می‌زنه
        const statusKey = `enrichstatus:${url.search || '?'}`
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(statusKey, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const remaining = await db
          .prepare(
            `SELECT COUNT(*) as count FROM films WHERE metadataEnrichmentAttemptedAt IS NULL${enrichScopeClause(url.searchParams)}`
          )
          .first()
        const statusBody = { remaining: remaining?.count || 0 }
        if (env.BACKUPS) {
          try { await env.BACKUPS.put(statusKey, JSON.stringify(statusBody), { expirationTtl: 60 }) } catch {}
        }
        return json(statusBody, 200, corsHeaders)
      }

      // ---- GET /api/films/:id ----
      const detailMatch = pathname.match(/^\/api\/films\/([^/]+)$/)
      if (method === 'GET' && detailMatch) {
        const film = await db.prepare('SELECT * FROM films WHERE id = ?').bind(detailMatch[1]).first()
        if (!film) return json({ error: 'Not found' }, 404, corsHeaders)
        return json(parseFilmRow(film), 200, corsHeaders)
      }

      // ---- POST /api/films (create) ----
      if (method === 'POST' && pathname === '/api/films') {
        const denied = requireEditAccess()
        if (denied) return denied
        const body = await request.json()
        if (!String(body.title || '').trim()) {
          return json({ error: 'title is required' }, 400, corsHeaders)
        }
        const key = env.OMDB_API_KEY
        let film = {
          ...body,
          id: `f${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          title: String(body.title).trim(),
          closet: body.closet || '',
          shelf: body.shelf || '',
          row: body.row || '',
          cast: Array.isArray(body.cast) ? body.cast : (body.cast ? [body.cast] : []),
          genre: Array.isArray(body.genre) ? body.genre : (body.genre ? [body.genre] : []),
          watched: body.watched ? 1 : 0,
          rating: body.rating ? parseFloat(body.rating) : null,
          year: body.year ? parseInt(body.year, 10) : null,
          runtime: body.runtime ? parseInt(body.runtime, 10) : null,
        }
        if (needsLocation(film)) return locationRequiredError(film)
        try {
          film = await enrichFilm(film, key, () => bumpApiUsage('omdb'))
        } catch {}
        try {
          const { extras } = await fetchTmdbExtras(film.imdbId, film.itemType, env)
          applyTmdbExtras(film, extras)
        } catch {}
        if (film.closet && film.row && film.shelf && film.mediaType !== 'digital') {
          const resCap = await db
            .prepare(
              'SELECT SUM(CASE WHEN COALESCE(copies, 1) <= 0 THEN 1 ELSE COALESCE(copies, 1) END) as total FROM films WHERE closet = ? AND row = ? AND shelf = ?'
            )
            .bind(String(film.closet), String(film.row), String(film.shelf))
            .first()
          const existingCopies = Number(resCap?.total || 0)
          const newCopies = Number(film.copies || 1)
          const cap = await capacityFor(film.closet, film.shelf)
          if (existingCopies + newCopies > cap) {
            return json(
              {
                error: `Section capacity exceeded (max ${cap} copies). C${film.closet} R${film.row} S${film.shelf} already has ${existingCopies} copies; this film has ${newCopies} copies.`,
              },
              400,
              corsHeaders
            )
          }
        }
        await insertFilm(db, film)
        try {
          await syncSharedMetadataToSibling(db, film)
        } catch {}
        await logAudit({ filmId: film.id, filmTitle: film.title, action: 'create' })
        if (film.imdbId) ctx.waitUntil(refreshWikidataInBackground(db, env, film))
        return json(film, 201, corsHeaders)
      }

      // ---- PATCH /api/films/:id (update) ----
      const patchMatch = pathname.match(/^\/api\/films\/([^/]+)$/)
      if (method === 'PATCH' && patchMatch) {
        const denied = requireAuth()
        if (denied) return denied
        const body = await request.json()
        const existing = await db.prepare('SELECT * FROM films WHERE id = ?').bind(patchMatch[1]).first()
        if (!existing) return json({ error: 'not found' }, 404, corsHeaders)
        const updated = { ...parseFilmRow(existing) }
        for (const k of EDITABLE) {
          if (k in body) {
            if ((k === 'cast' || k === 'genre' || k === 'seasonDrives' || k === 'reviews' || k === 'productionCompanies' || k === 'productionCountries' || k === 'spokenLanguages') && Array.isArray(body[k])) {
              updated[k] = JSON.stringify(k === 'cast' ? mergeCast(body[k], updated.cast) : body[k])
            } else if (k === 'watched' || k === 'watchlisted') {
              updated[k] = body[k] ? 1 : 0
            } else if (k === 'rating') {
              updated[k] = body[k] != null ? parseFloat(body[k]) : null
            } else if (k === 'year' || k === 'runtime') {
              updated[k] = body[k] != null ? parseInt(body[k], 10) : null
            } else {
              updated[k] = body[k]
            }
          }
        }
        if (needsLocation(updated)) return locationRequiredError(updated)
        // سقف ظرفیت فقط وقتی چک می‌شه که فیلم به این بخش بره یا تعداد نسخه‌هاش زیاد بشه؛
        // ویرایش بقیه‌ی فیلد‌ها (امتیاز، عنوان، ...) تو بخشی که از قبل پُره نباید بلاک بشه.
        const locationChanged =
          String(updated.closet ?? '') !== String(existing.closet ?? '') ||
          String(updated.row ?? '') !== String(existing.row ?? '') ||
          String(updated.shelf ?? '') !== String(existing.shelf ?? '')
        const copiesGrew = Number(updated.copies || 1) > Number(existing.copies || 1)
        if (updated.closet && updated.row && updated.shelf && updated.mediaType !== 'digital' && (locationChanged || copiesGrew)) {
          const resCap = await db
            .prepare(
              'SELECT SUM(CASE WHEN COALESCE(copies, 1) <= 0 THEN 1 ELSE COALESCE(copies, 1) END) as total FROM films WHERE closet = ? AND row = ? AND shelf = ? AND id != ?'
            )
            .bind(String(updated.closet), String(updated.row), String(updated.shelf), String(existing.id))
            .first()
          const existingCopies = Number(resCap?.total || 0)
          const newCopies = Number(updated.copies || 1)
          const cap = await capacityFor(updated.closet, updated.shelf)
          if (existingCopies + newCopies > cap) {
            return json(
              {
                error: `Section capacity exceeded (max ${cap} copies). C${updated.closet} R${updated.row} S${updated.shelf} already has ${existingCopies} copies; this film has ${newCopies} copies.`,
              },
              400,
              corsHeaders
            )
          }
        }
        await updateFilm(db, updated)
        try {
          await syncSharedMetadataToSibling(db, updated)
        } catch {}
        const changed = {}
        for (const k of EDITABLE) {
          const before = existing[k]
          const after = updated[k]
          if (String(before ?? '') !== String(after ?? '')) {
            changed[k] = [before ?? null, after ?? null]
          }
        }
        if (Object.keys(changed).length > 0) {
          await logAudit({ filmId: updated.id, filmTitle: updated.title, action: 'update', changes: changed })
        }
        // اگه imdbId یا پوستر عوض شد، کش پوسترهای جایگزین (که تا ۳۰ روز
        // معتبره) دیگه معتبر نیست — وگرنه بعد از فیکس یه match اشتباه،
        // همچنان پوستر فیلم قبلی/اشتباه چند هفته نشون داده می‌شه.
        if ('imdbId' in changed || 'poster' in changed) {
          try {
            await db.prepare("DELETE FROM cinema_news_cache WHERE key = ?").bind(`posters:${updated.id}`).run()
          } catch {}
        }
        // فیلم دیگه‌ای شد (imdbId عوض شد): داده‌ی Wikidata قبلی مال فیلم قبلیه
        if ('imdbId' in changed && updated.imdbId) {
          try {
            await db.prepare('UPDATE films SET wikidata = NULL, shootingCoords = NULL, shootingLocation = NULL WHERE id = ?').bind(updated.id).run()
            ctx.waitUntil(refreshWikidataInBackground(db, env, { ...updated, shootingLocation: null }))
          } catch {}
        }
        return json(parseFilmRow(updated), 200, corsHeaders)
      }

      // ---- POST /api/films/reset-locations (admin) ----
      // محل (closet/row/shelf) همه فیلم‌های فیزیکی را خالی می‌کند.
      // قبل از ریست، یک بکاپ از کل جدول در KV ذخیره می‌شود (backup:reset-locations-<ts>)
      // تا بتوان در صورت لزوم بازگردانی کرد. برگشت‌ناپذیر — نیاز به تأیید دارد.
      if (method === 'POST' && pathname === '/api/films/reset-locations') {
        const denied = requireAdmin()
        if (denied) return denied

        const result = await db.prepare('SELECT * FROM films').all()
        const films = (result.results || []).map(parseFilmRow)
        const physical = films.filter((f) => f.mediaType !== 'digital')
        const hadLocation = physical.filter((f) => f.closet || f.row || f.shelf).length

        // بکاپ قبل از تغییر (برای بازگردانی احتمالی)
        if (env.BACKUPS) {
          const ts = new Date().toISOString().replace(/[:.]/g, '-')
          const payload = JSON.stringify({ backedUpAt: new Date().toISOString(), count: films.length, films })
          await env.BACKUPS.put(`backup:reset-locations-${ts}`, payload).catch(() => {})
        }

        // خالی کردن مکان فیلم‌های فیزیکی
        const updated = await db
          .prepare("UPDATE films SET closet = '', row = '', shelf = '', updatedAt = datetime('now') WHERE mediaType != 'digital'")
          .run()

        return json({ reset: updated?.meta?.changes ?? physical.length, physicalCount: physical.length, hadLocation }, 200, corsHeaders)
      }

      // ---- GET /api/settings/section-capacities — ظرفیت‌ها حالا ثابتِ هر کمدن (قابل‌تنظیم نیستن) ----
      if (pathname === '/api/settings/section-capacities') {
        return json({ 1: 55, 2: 35, 3: 35 }, 200, corsHeaders)
      }

      // ---- POST /api/films/bulk-unassign (خالی کردن یه بخش یا یه ردیف کامل —
      // مکان همه‌ی فیلم‌ها پاک می‌شه و به موجودیِ بی‌آدرس برمی‌گردن) ----
      if (method === 'POST' && pathname === '/api/films/bulk-unassign') {
        const denied = requireEditAccess()
        if (denied) return denied
        const body = await request.json().catch(() => ({}))
        const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x)).filter(Boolean) : []
        if (!ids.length) return json({ error: 'ids are required' }, 400, corsHeaders)
        const stmt = db.prepare("UPDATE films SET closet = '', row = '', shelf = '', updatedAt = datetime('now') WHERE id = ?")
        await db.batch(ids.map((id) => stmt.bind(id)))
        return json({ unassigned: ids.length }, 200, corsHeaders)
      }

      // ---- POST /api/films/bulk-move (assign the same location to many films) ----
      if (method === 'POST' && pathname === '/api/films/bulk-move') {
        const denied = requireEditAccess()
        if (denied) return denied
        const body = await request.json().catch(() => ({}))
        const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x)).filter(Boolean) : []
        if (!ids.length) return json({ error: 'ids are required' }, 400, corsHeaders)
        const closet = String(body.closet || '').trim()
        const row = String(body.row || '').trim()
        const shelf = String(body.shelf || '').trim()
        if (!closet || !row || !shelf) {
          return json({ error: 'closet, row and shelf are required' }, 400, corsHeaders)
        }
        const placeholders = ids.map(() => '?').join(',')
        const existingRes = await db
          .prepare(`SELECT SUM(CASE WHEN COALESCE(copies, 1) <= 0 THEN 1 ELSE COALESCE(copies, 1) END) as total FROM films WHERE closet = ? AND row = ? AND shelf = ? AND id NOT IN (${placeholders})`)
          .bind(closet, row, shelf, ...ids)
          .first()
        const existingCopies = Number(existingRes?.total || 0)
        const movingRes = await db
          .prepare(`SELECT SUM(CASE WHEN COALESCE(copies, 1) <= 0 THEN 1 ELSE COALESCE(copies, 1) END) as total FROM films WHERE id IN (${placeholders})`)
          .bind(...ids)
          .first()
        const movingCopies = Number(movingRes?.total || 0)
        const cap = await capacityFor(closet, shelf)
        if (existingCopies + movingCopies > cap) {
          return json(
            {
              error: `Section capacity exceeded (max ${cap} copies). C${closet} R${row} S${shelf} currently has ${existingCopies} copies; moving ${movingCopies} would exceed ${cap}.`,
            },
            400,
            corsHeaders
          )
        }
        const stmt = db.prepare(
          "UPDATE films SET closet = ?, row = ?, shelf = ?, updatedAt = datetime('now') WHERE id = ?"
        )
        const batch = ids.map((id) => stmt.bind(closet, row, shelf, id))
        await db.batch(batch)
        return json({ moved: ids.length }, 200, corsHeaders)
      }

      // ---- POST /api/films/bulk-set-drive (assign the same hard drive to
      // many digital items at once) — برخلاف bulk-move (کمد فیزیکی)، محدودیت
      // ظرفیتی نداره چون حجم هاردها تو دیتابیس ثبت نمی‌شه ----
      if (method === 'POST' && pathname === '/api/films/bulk-set-drive') {
        const denied = requireEditAccess()
        if (denied) return denied
        const body = await request.json().catch(() => ({}))
        const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x)).filter(Boolean) : []
        if (!ids.length) return json({ error: 'ids are required' }, 400, corsHeaders)
        const driveNumber = String(body.driveNumber || '').trim()
        if (!driveNumber) return json({ error: 'driveNumber is required' }, 400, corsHeaders)
        const placeholders = ids.map(() => '?').join(',')
        const stmt = db.prepare("UPDATE films SET driveNumber = ?, updatedAt = datetime('now') WHERE id = ?")
        const batch = ids.map((id) => stmt.bind(driveNumber, id))
        await db.batch(batch)
        return json({ moved: ids.length }, 200, corsHeaders)
      }

      // ---- POST /api/films/merge — چند ثبت دیجیتالِ یک فیلم را یک کارت می‌کند ----
      if (method === 'POST' && pathname === '/api/films/merge') {
        const denied = requireEditAccess()
        if (denied) return denied
        const body = await request.json().catch(() => ({}))
        const removeIds = Array.isArray(body.removeIds) ? body.removeIds.map(String) : []
        const { status, ...result } = await mergeCopies(db, String(body.keepId || ''), removeIds, currentUser.username)
        return json(result, status, corsHeaders)
      }

      const restoreMatch = pathname.match(/^\/api\/films\/restore\/([a-f0-9-]{36})$/i)
      if (method === 'POST' && restoreMatch) {
        const denied = requireAdmin()
        if (denied) return denied
        const id = await restoreTrashedFilm(db, restoreMatch[1], currentUser.username)
        if (!id) return json({ error: 'Film already exists or recovery is unavailable' }, 409, corsHeaders)
        return json({ restored: true, id }, 200, corsHeaders)
      }

      // حذف بدون ثبت نسخه‌ی قابل بازیابی مجاز نیست.
      const deleteMatch = pathname.match(/^\/api\/films\/([^/]+)$/)
      if (method === 'DELETE' && deleteMatch) {
        const denied = requireEditAccess()
        if (denied) return denied
        const deleted = await trashFilm(db, deleteMatch[1], currentUser.username)
        if (!deleted) return json({ error: 'not found' }, 404, corsHeaders)
        return json({ deleted: true, id: deleteMatch[1] }, 200, corsHeaders)
      }

      // ---- POST /api/films/:id ("Auto-fill missing details" preview on one existing film) ----
      // این دیگه خودش ذخیره نمی‌کنه — فقط پیش‌نمایش داده‌ی جدید رو برمی‌گردونه
      // تا تو فرم ویرایش نشون داده بشه و کاربر با زدن دکمه‌ی Save صریحاً تأییدش
      // کنه. ذخیره‌ی واقعی از همون مسیر همیشگی PATCH /api/films/:id انجام می‌شه.
      const enrichOneMatch = pathname.match(/^\/api\/films\/([^/]+)$/)
      const RESERVED_FILM_SUBPATHS = ['enrich', 'scan-photo', 'season-counts', 'poster-color-batch', 'reset-locations', 'bulk-move', 'bulk-set-drive', 'merge', 'by-person', 'counts', 'enrich-status', 'backfill-imdb', 'fill-missing-year', 'undo-fill']
      if (method === 'POST' && enrichOneMatch && !RESERVED_FILM_SUBPATHS.includes(enrichOneMatch[1])) {
        const denied = requireEditAccess()
        if (denied) return denied
        const existing = await db.prepare('SELECT * FROM films WHERE id = ?').bind(enrichOneMatch[1]).first()
        if (!existing) return json({ error: 'not found' }, 404, corsHeaders)
        const parsed = parseFilmRow(existing)
        const before = { ...parsed }
        const key = env.OMDB_API_KEY
        let fields = []
        let enriched = parsed
        let tmdbDebug = null
        let verifiedDebug = null
        try {
          // قبل از OMDb: اگه imdbId هنوز معلوم نیست ولی کارگردان معلومه، دقیقاً
          // مثل جستجوی دستی کاربر — با عنوان+سال رو TMDB جستجو می‌کنیم و بین
          // نتایج، اونی که کارگردانش با کارگردان شناخته‌شده یکی هست رو تأیید
          // می‌کنیم.
          if (!parsed.imdbId && parsed.title) {
            try {
              const verifiedImdbId = await findVerifiedImdbId(parsed.title, parsed.year, parsed.director, parsed.itemType, env)
              if (verifiedImdbId) { parsed.imdbId = verifiedImdbId; verifiedDebug = `verified imdbId=${verifiedImdbId}` }
              else verifiedDebug = 'no verified match'
            } catch (e) { verifiedDebug = 'error: ' + String(e) }
          }
          enriched = await enrichFilm(parsed, key, () => bumpApiUsage('omdb'))
          try {
            const { extras, debug } = await fetchTmdbExtras(enriched.imdbId, enriched.itemType, env)
            tmdbDebug = debug
            applyTmdbExtras(enriched, extras)
          } catch (e) {
            tmdbDebug = 'threw: ' + String(e)
          }
          fields = ENRICHABLE_FIELDS.filter(
            (f) => isEmptyMetadata(before[f]) && !isEmptyMetadata(enriched[f])
          )
          // توجه: اینجا دیگه updateFilm/syncSharedMetadataToSibling صدا زده نمی‌شه —
          // فقط پیش‌نمایش برمی‌گردونه، ذخیره‌ی واقعی با دکمه‌ی Save کاربره.
        } catch {
          return json({ ...parsed, _enrichment: { enabled: Boolean(key), fields: [] } }, 200, corsHeaders)
        }
        return json({ ...enriched, _enrichment: { enabled: true, fields, preview: true, tmdbDebug, verifiedDebug } }, 200, corsHeaders)
      }

      // ---- POST /api/films/enrich ----
      // Optional ?mediaType=physical|digital and ?itemType=movie|series scope
      // the batch to whichever section the user currently has open, so the
      // "Fill missing details" button only touches that section's films.
      if (method === 'POST' && pathname === '/api/films/enrich') {
        const denied = requireEditAccess()
        if (denied) return denied
        const requestedLimit = parseInt(url.searchParams.get('limit') || '10', 10)
        const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 15) : 10
        const result = await enrichBatch(db, env, limit, enrichScopeClause(url.searchParams))
        return json(result, 200, corsHeaders)
      }

      // ---- POST /api/films/backfill-imdb?limit=N&after=<id> (شناسه‌ی IMDb برای
      // فیلم‌های قدیمی که ندارن — با همون تأیید کارگردانِ findVerifiedImdbId.
      // با cursor روی id جلو می‌ره تا فیلمی که پیدا نشد دوباره امتحان نشه) ----
      if (method === 'POST' && pathname === '/api/films/backfill-imdb') {
        const denied = requireEditAccess()
        if (denied) return denied
        if (!env.TMDB_API_KEY) return json({ error: 'TMDB_API_KEY is not set' }, 400, corsHeaders)
        const requestedLimit = parseInt(url.searchParams.get('limit') || '4', 10)
        // هر فیلم تا ~۷ درخواست TMDB می‌زنه؛ سقف subrequest ورکر رو رد نکنیم
        const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 6) : 4
        const after = url.searchParams.get('after') || ''
        const missingClause = "(imdbId IS NULL OR imdbId = '') AND title IS NOT NULL AND title != ''"
        // ?ids=a,b,c: فقط همین فیلم‌ها (مثلاً تازه از اکسل اومده‌ها)، نه کل آرشیو
        const ids = (url.searchParams.get('ids') || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, limit)
        const batch = ids.length
          ? await db
              .prepare(`SELECT id, title, year, director, itemType FROM films WHERE ${missingClause} AND id IN (${ids.map(() => '?').join(',')})`)
              .bind(...ids)
              .all()
          : await db
              .prepare(`SELECT id, title, year, director, itemType FROM films WHERE ${missingClause} AND id > ? ORDER BY id ASC LIMIT ?`)
              .bind(after, limit)
              .all()
        const candidates = batch.results || []
        let found = 0
        let directorsAdded = 0
        for (const f of candidates) {
          try {
            if (f.director) {
              const imdbId = await findVerifiedImdbId(f.title, f.year, f.director, f.itemType, env)
              if (imdbId) {
                await db.prepare('UPDATE films SET imdbId = ? WHERE id = ?').bind(imdbId, f.id).run()
                found++
              }
            } else {
              // بی‌کارگردان: فقط تطبیق دقیق عنوان+سال، و کارگردان هم همون‌جا ثبت می‌شه.
              // بدون سال، حدس زیادی خطرناکه — ردش می‌کنیم.
              const hit = await findImdbIdAndDirectorByExactTitle(f.title, f.year, f.itemType, env)
              if (hit) {
                await db
                  .prepare("UPDATE films SET imdbId = ?, director = COALESCE(NULLIF(director, ''), ?) WHERE id = ?")
                  .bind(hit.imdbId, hit.director, f.id)
                  .run()
                found++
                if (hit.director) directorsAdded++
              }
            }
          } catch {}
        }
        const remainingAfter = ids.length
          ? { count: 0 }
          : candidates.length
          ? await db
              .prepare(`SELECT COUNT(*) AS count FROM films WHERE ${missingClause} AND id > ?`)
              .bind(candidates[candidates.length - 1].id)
              .first()
          : { count: 0 }
        return json(
          {
            processed: candidates.length,
            found,
            directorsAdded,
            nextCursor: candidates.length ? candidates[candidates.length - 1].id : null,
            remaining: remainingAfter?.count || 0,
          },
          200,
          corsHeaders
        )
      }

      // ---- POST /api/films/fill-missing-year?limit=N&after=<id> (همون کاری که
      // کاربر دستی می‌کنه — لینک IMDb → Fetch → Apply → Save — برای فیلم‌های
      // بی‌سال، خودکار). اگه imdbId نداره، اول پیداش می‌کنیم: با تأیید کارگردان،
      // یا اگه کارگردان هم نداره فقط وقتی عنوان دقیق بین نتایج TMDB یکتاست.
      // فقط فیلدهای خالی پر می‌شن؛ changes تو جواب برای Undo برمی‌گرده. ----
      if (method === 'POST' && pathname === '/api/films/fill-missing-year') {
        const denied = requireEditAccess()
        if (denied) return denied
        const requestedLimit = parseInt(url.searchParams.get('limit') || '3', 10)
        // هر فیلم تا ~۱۲ درخواست بیرونی؛ زیر سقف subrequest ورکر می‌مونیم
        const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 3) : 3
        const after = url.searchParams.get('after') || ''
        const missingClause = "(year IS NULL OR year = '' OR year = 0) AND title IS NOT NULL AND title != ''"
        const batch = await db
          .prepare(`SELECT * FROM films WHERE ${missingClause} AND id > ? ORDER BY id ASC LIMIT ?`)
          .bind(after, limit)
          .all()
        const candidates = batch.results || []
        const changes = []
        let fixed = 0
        let quotaExceeded = false
        for (const row of candidates) {
          const parsed = parseFilmRow(row)
          const before = { ...parsed }
          let matchedBy = parsed.imdbId ? 'imdb' : null
          try {
            if (!parsed.imdbId) {
              if (parsed.director) {
                const id = await findVerifiedImdbId(parsed.title, null, parsed.director, parsed.itemType, env)
                if (id) { parsed.imdbId = id; matchedBy = 'director' }
              } else {
                const hit = await findImdbIdAndDirectorByExactTitle(parsed.title, null, parsed.itemType, env, true)
                if (hit) {
                  parsed.imdbId = hit.imdbId
                  if (hit.director) parsed.director = hit.director
                  if (hit.year) parsed.year = hit.year
                  matchedBy = 'title'
                }
              }
            }
            if (!parsed.imdbId) continue
            let enriched = parsed
            try {
              enriched = await enrichFilm(parsed, env.OMDB_API_KEY, () => bumpApiUsage('omdb'), { force: true })
            } catch (e) {
              if (e.code === 'OMDB_QUOTA_EXCEEDED') quotaExceeded = true
              enriched = parsed
            }
            try {
              const { extras } = await fetchTmdbExtras(enriched.imdbId, enriched.itemType, env)
              applyTmdbExtras(enriched, extras)
            } catch {}
            if (isEmptyMetadata(enriched.year)) {
              try {
                const y = await findTmdbYear(enriched.imdbId, enriched.itemType, env)
                if (y) enriched.year = y
              } catch {}
            }
            const fields = ENRICHABLE_FIELDS.filter((f) => isEmptyMetadata(before[f]) && !isEmptyMetadata(enriched[f]))
            if (!fields.length) continue
            // فقط همون فیلدهای خالی رو از نتیجه برمی‌داریم، بقیه دست‌نخورده
            const merged = { ...before }
            for (const f of fields) merged[f] = enriched[f]
            await updateFilm(db, merged)
            try { await syncSharedMetadataToSibling(db, merged) } catch {}
            if (!isEmptyMetadata(merged.year)) fixed++
            changes.push({ id: row.id, title: merged.title, year: merged.year || null, imdbId: merged.imdbId, matchedBy, fields })
          } catch {}
          if (quotaExceeded) break
        }
        const last = candidates[candidates.length - 1]
        const remainingAfter = last
          ? await db.prepare(`SELECT COUNT(*) AS count FROM films WHERE ${missingClause} AND id > ?`).bind(last.id).first()
          : { count: 0 }
        return json(
          {
            processed: candidates.length,
            fixed,
            changes,
            quotaExceeded,
            nextCursor: last ? last.id : null,
            remaining: remainingAfter?.count || 0,
          },
          200,
          corsHeaders
        )
      }

      // ---- POST /api/films/undo-fill  body: { changes: [{id, fields}] } —
      // برگردوندن fill-missing-year: همون فیلدهایی که پر شده بودن دوباره خالی می‌شن
      // (چون قبلش خالی بودن). فقط ستون‌های ENRICHABLE_FIELDS مجازن. ----
      if (method === 'POST' && pathname === '/api/films/undo-fill') {
        const denied = requireEditAccess()
        if (denied) return denied
        const body = await request.json().catch(() => ({}))
        const list = Array.isArray(body.changes) ? body.changes.slice(0, 2000) : []
        const stmts = []
        for (const c of list) {
          const fields = (Array.isArray(c.fields) ? c.fields : []).filter((f) => ENRICHABLE_FIELDS.includes(f))
          if (!c.id || !fields.length) continue
          stmts.push(db.prepare(`UPDATE films SET ${fields.map((f) => `${f} = NULL`).join(', ')} WHERE id = ?`).bind(String(c.id)))
        }
        for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50))
        return json({ reverted: stmts.length }, 200, corsHeaders)
      }

      // ---- POST /api/films/season-counts (fetch "total seasons produced so
      // far" from TVMaze for series that don't have it yet) ----
      if (method === 'POST' && pathname === '/api/films/season-counts') {
        const denied = requireEditAccess()
        if (denied) return denied
        const requestedLimit = parseInt(url.searchParams.get('limit') || '10', 10)
        const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 15) : 10

        const all = await db
          .prepare(
            `SELECT * FROM films
             WHERE itemType = 'series' AND totalSeasonsProduced IS NULL
             ORDER BY totalSeasonsUpdatedAt IS NOT NULL, title
             LIMIT ?`
          )
          .bind(limit)
          .all()
        const candidates = all.results || []

        let updated = 0
        for (const film of candidates) {
          let total = null
          try {
            total = await fetchTotalSeasons(film)
          } catch {
            total = null
          }
          const now = new Date().toISOString()
          if (total != null) {
            await db
              .prepare('UPDATE films SET totalSeasonsProduced = ?, totalSeasonsUpdatedAt = ? WHERE id = ?')
              .bind(total, now, film.id)
              .run()
            updated++
          } else {
            // پیدا نشد؛ تاریخ رو می‌زنیم که این ردیف همیشه اولِ صف نمونه، ولی
            // خودِ عدد رو NULL نگه می‌داریم تا دفعه‌ی بعد دوباره امتحان بشه.
            await db
              .prepare('UPDATE films SET totalSeasonsUpdatedAt = ? WHERE id = ?')
              .bind(now, film.id)
              .run()
          }
        }

        const remaining = await db
          .prepare("SELECT COUNT(*) as count FROM films WHERE itemType = 'series' AND totalSeasonsProduced IS NULL")
          .first()
        return json({ processed: candidates.length, updated, remaining: remaining?.count || 0 }, 200, corsHeaders)
      }

      // ---- POST /api/films/shooting-coords — پر کردن مختصات لوکیشن‌ها از Wikidata، دسته‌ای ----
      if (method === 'POST' && pathname === '/api/films/shooting-coords') {
        const denied = requireEditAccess()
        if (denied) return denied
        const requestedLimit = parseInt(url.searchParams.get('limit') || '10', 10)
        const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 15) : 10
        const where = "shootingCoords IS NULL AND imdbId IS NOT NULL AND imdbId != ''"
        const batch = await db.prepare(`SELECT id, imdbId, shootingLocation FROM films WHERE ${where} LIMIT ?`).bind(limit).all()
        let updated = 0
        for (const film of batch.results || []) {
          const coords = await resolveShootingCoords(db, film)
          if (coords && coords.length) updated++
        }
        const remaining = await db.prepare(`SELECT COUNT(*) as count FROM films WHERE ${where}`).first()
        return json({ processed: (batch.results || []).length, updated, remaining: remaining?.count || 0 }, 200, corsHeaders)
      }

      // ---- POST /api/films/wikidata — پر کردن دسته‌ای داده‌های Wikidata
      // (مختصات لوکیشن + محل داستان، دوره، موضوع، گیشه، عنوان فارسی، ...) ----
      // هر فیلم تا ۳ درخواست به Wikidata می‌زنه؛ سقف ۱۰ تا زیر حد subrequest بمونه.
      if (method === 'POST' && pathname === '/api/films/wikidata') {
        const denied = requireEditAccess()
        if (denied) return denied
        const requestedLimit = parseInt(url.searchParams.get('limit') || '8', 10)
        const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 10) : 8
        const where = "(shootingCoords IS NULL OR wikidata IS NULL) AND imdbId IS NOT NULL AND imdbId != ''"
        const batch = await db.prepare(`SELECT id, imdbId, shootingLocation, shootingCoords, wikidata FROM films WHERE ${where} LIMIT ?`).bind(limit).all()
        let failed = 0
        for (const film of batch.results || []) {
          const [coords, extras] = await Promise.all([
            film.shootingCoords == null ? resolveShootingCoords(db, film) : true,
            film.wikidata == null ? resolveWikidataExtras(db, film) : true,
          ])
          if (coords == null || extras == null) failed++
        }
        const remaining = await db.prepare(`SELECT COUNT(*) as count FROM films WHERE ${where}`).first()
        return json({ processed: (batch.results || []).length, failed, remaining: remaining?.count || 0 }, 200, corsHeaders)
      }

      // ---- GET /api/films/:id/scores — امتیاز Rotten Tomatoes و Metascore از OMDb ----
      // فقط وقتی یکی‌شون خالیه. بعد از هر تلاش، ۳۰ روز دوباره پرسیده نمی‌شه
      // (کلید scores:<id>) تا سهمیه‌ی روزانه‌ی OMDb هدر نره. نتیجه تو خود فیلم ذخیره می‌شه.
      const scoresMatch = pathname.match(/^\/api\/films\/([^/]+)\/scores$/)
      if (method === 'GET' && scoresMatch) {
        try {
          const film = await db.prepare('SELECT id, imdbId, rottenTomatoes, metascore, wikidata FROM films WHERE id = ?').bind(scoresMatch[1]).first()
          if (!film) return json({}, 200, corsHeaders)
          const out = { rottenTomatoes: film.rottenTomatoes || null, metascore: film.metascore ?? null }
          let changed = false
          // OMDb: فقط اگه یکی از دو امتیاز خالیه و این ماه پرسیده نشده
          const needOmdb = !(out.rottenTomatoes && out.metascore != null) && /^tt\d+$/.test(film.imdbId || '') && env.OMDB_API_KEY
          if (needOmdb) {
            const mark = await db.prepare('SELECT fetchedAt FROM cinema_news_cache WHERE key = ?').bind(`scores:${film.id}`).first()
            if (!mark || Date.now() - Date.parse(mark.fetchedAt.replace(' ', 'T') + 'Z') >= 30 * 86400000) {
              const r = await resolveOmdbScores(db, env, film)
              out.rottenTomatoes = r.rottenTomatoes
              out.metascore = r.metascore
              changed = changed || r.updated
            }
          }
          // RT: اگه OMDb نداشت، از خود صفحه‌ی Rotten Tomatoes
          if (!out.rottenTomatoes) {
            const rt = await resolveRtScore(db, film).catch(() => null)
            if (rt) {
              out.rottenTomatoes = rt
              changed = true
            }
          }
          // MUBI: از لینک MUBI که Wikidata داده
          const mubi = await resolveMubiRating(db, film).catch(() => null)
          if (mubi) {
            out.mubiRating = mubi.rating
            out.mubiVotes = mubi.votes
            if (mubi.fetched && mubi.rating != null) changed = true
          }
          if (changed) ctx.waitUntil(invalidateFilmsCache(env, false, false))
          return json(out, 200, corsHeaders)
        } catch (e) {
          return json({ error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/place?label=&lat=&lon= — کارت مکان روی نقشه (Wikidata)، کش ۳۰ روزه در KV ----
      if (method === 'GET' && pathname === '/api/place') {
        const label = (url.searchParams.get('label') || '').slice(0, 200)
        const lat = Number(url.searchParams.get('lat'))
        const lon = Number(url.searchParams.get('lon'))
        if (!label || !Number.isFinite(lat) || !Number.isFinite(lon)) return json({ error: 'label, lat, lon required' }, 400, corsHeaders)
        const cacheKey = `place:v1:${label}|${lat.toFixed(3)}|${lon.toFixed(3)}`
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(cacheKey, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const info = await fetchPlaceInfo(label, lat, lon)
        // null = Wikidata جواب نداد؛ کش نمی‌شه تا دفعه‌ی بعد دوباره امتحان بشه
        if (info && env.BACKUPS) {
          ctx.waitUntil(env.BACKUPS.put(cacheKey, JSON.stringify(info), { expirationTtl: 30 * 86400 }).catch(() => {}))
        }
        return json(info || {}, 200, corsHeaders)
      }

      // ---- GET /api/films/:id/wikidata — داده‌های Wikidata یک فیلم، با کش در ستون wikidata ----
      const wikidataMatch = pathname.match(/^\/api\/films\/([^/]+)\/wikidata$/)
      if (method === 'GET' && wikidataMatch) {
        try {
          const film = await db.prepare('SELECT id, imdbId, wikidata, shootingCoords, shootingLocation FROM films WHERE id = ?').bind(wikidataMatch[1]).first()
          if (!film) return json({ wikidata: null }, 200, corsHeaders)
          // مختصات مکان فیلم‌برداری (برای نقطه‌ی نقشه) هم اگه هنوز گرفته نشده،
          // همین‌جا؛ وگرنه فیلمی که پر شدن پس‌زمینه‌اش ناموفق بوده، روی نقشه نمیومد.
          // پاک کردن کش لیست فیلم‌ها بعد از جواب، تا نقطه روی نقشه دیده بشه.
          const fillCoords = film.shootingCoords == null && film.imdbId
          const coordsTask = fillCoords ? resolveShootingCoords(db, film) : null
          let wikidata
          if (film.wikidata != null) {
            wikidata = JSON.parse(film.wikidata || '{}')
          } else {
            wikidata = await resolveWikidataExtras(db, film)
          }
          if (coordsTask || film.wikidata == null) {
            ctx.waitUntil(Promise.resolve(coordsTask).then(() => invalidateFilmsCache(env, false, false)).catch(() => {}))
          }
          return json({ wikidata }, 200, corsHeaders)
        } catch (e) {
          return json({ wikidata: null, error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/genres ----
      if (method === 'GET' && pathname === '/api/genres') {
        const GENRES_CACHE_KEY = 'genrescache:v1'
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(GENRES_CACHE_KEY, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const result = await db.prepare('SELECT genre FROM films').all()
        const set = new Set()
        for (const row of result.results || []) {
          if (row.genre) {
            try { JSON.parse(row.genre).forEach((g) => set.add(g)) } catch {}
          }
        }
        const genres = [...set].sort()
        if (env.BACKUPS) {
          try { await env.BACKUPS.put(GENRES_CACHE_KEY, JSON.stringify(genres), { expirationTtl: DECADES_CACHE_TTL }) } catch {}
        }
        return json(genres, 200, corsHeaders)
      }

      // ---- GET /api/themes — فهرست تم‌ها (Wikidata P921) با تعداد عنوان ----
      // بلوری و دیجیتالِ یه فیلم یکی حساب می‌شن (COUNT DISTINCT imdbId).
      if (method === 'GET' && pathname === '/api/themes') {
        const THEMES_CACHE_KEY = 'themescache:v1'
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(THEMES_CACHE_KEY, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const result = await db
          .prepare(
            `SELECT j.value AS label, COUNT(DISTINCT f.imdbId) AS count
             FROM films f, json_each(f.wikidata, '$.subjects') j
             WHERE f.wikidata IS NOT NULL AND f.wikidata != '{}'
             GROUP BY j.value ORDER BY count DESC, label`
          )
          .all()
        const themes = (result.results || []).map((r) => ({ label: r.label, count: r.count }))
        if (env.BACKUPS) {
          try { await env.BACKUPS.put(THEMES_CACHE_KEY, JSON.stringify(themes), { expirationTtl: 21600 }) } catch {}
        }
        return json(themes, 200, corsHeaders)
      }

      // ---- GET /api/shelf/films?closet=&row=&shelf= — فقط یک بخش، تا قفسه منتظر کل آرشیو نمونه ----
      if (method === 'GET' && pathname === '/api/shelf/films') {
        const spot = ['closet', 'row', 'shelf'].map((k) => url.searchParams.get(k) || '')
        if (spot.some((v) => !v)) return json({ error: 'closet, row and shelf are required' }, 400, corsHeaders)
        const rows = await db
          .prepare("SELECT * FROM films WHERE closet = ? AND row = ? AND shelf = ? AND (mediaType IS NULL OR mediaType != 'digital')")
          .bind(...spot)
          .all()
        return json((rows.results || []).map(parseFilmRow), 200, { ...corsHeaders, 'Cache-Control': 'private, no-store' })
      }

      // ---- GET /api/shelves ----
      if (method === 'GET' && pathname === '/api/shelves') {
        const SHELVES_CACHE_KEY = 'shelvescache:v1'
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(SHELVES_CACHE_KEY, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const result = await db.prepare('SELECT DISTINCT shelf FROM films WHERE shelf IS NOT NULL AND shelf != \'\' ORDER BY shelf').all()
        const shelves = (result.results || []).map((r) => r.shelf)
        if (env.BACKUPS) {
          try { await env.BACKUPS.put(SHELVES_CACHE_KEY, JSON.stringify(shelves), { expirationTtl: 3600 }) } catch {}
        }
        return json(shelves, 200, corsHeaders)
      }

      // ---- GET /api/closets ----
      if (method === 'GET' && pathname === '/api/closets') {
        const CLOSETS_CACHE_KEY = 'closetscache:v1'
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(CLOSETS_CACHE_KEY, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const result = await db.prepare('SELECT DISTINCT closet FROM films WHERE closet IS NOT NULL AND closet != \'\' ORDER BY CAST(closet AS INTEGER)').all()
        const closets = (result.results || []).map((r) => r.closet)
        if (env.BACKUPS) {
          try { await env.BACKUPS.put(CLOSETS_CACHE_KEY, JSON.stringify(closets), { expirationTtl: 3600 }) } catch {}
        }
        return json(closets, 200, corsHeaders)
      }

      // ---- GET /api/decades ----
      if (method === 'GET' && pathname === '/api/decades') {
        if (env.BACKUPS) {
          try {
            const cached = await env.BACKUPS.get(DECADES_CACHE_KEY, 'json')
            if (cached) return json(cached, 200, corsHeaders)
          } catch {}
        }
        const result = await db.prepare('SELECT DISTINCT CAST(ROUND(year / 10) * 10 AS INTEGER) as decade FROM films WHERE year IS NOT NULL ORDER BY decade').all()
        const decades = (result.results || []).map((r) => r.decade)
        if (env.BACKUPS) {
          try { await env.BACKUPS.put(DECADES_CACHE_KEY, JSON.stringify(decades), { expirationTtl: DECADES_CACHE_TTL }) } catch {}
        }
        return json(decades, 200, corsHeaders)
      }

      // ---- GET /api/title-search?q=X&type=movie|series (پیشنهاد زنده‌ی عنوان موقع تایپ
      // تو فرم «Add Film» — از TMDB می‌گیریم چون سرچِ پیشوندی/فازی داره) ----
      if (method === 'GET' && pathname === '/api/title-search') {
        const q = (url.searchParams.get('q') || '').trim()
        if (q.length < 2) return json([], 200, corsHeaders)
        const isSeries = url.searchParams.get('type') === 'series'
        const tmdbType = isSeries ? 'tv' : 'movie'
        // کش لبه‌ی Cloudflare (یک روز) — فقط نتیجه‌ی غیرخالی کش می‌شه
        const cache = typeof caches !== 'undefined' ? caches.default : null
        const cacheKey = new Request(`https://title-search.cache/v3/${tmdbType}?q=${encodeURIComponent(q.toLowerCase())}`)
        if (cache) {
          try {
            const hit = await cache.match(cacheKey)
            if (hit) return json(await hit.json(), 200, corsHeaders)
          } catch {}
        }
        const errors = []
        let results = []
        if (env.TMDB_API_KEY) {
          try {
            const { data, status } = await tmdbRequest(`/search/${tmdbType}`, { query: q, include_adult: 'false' }, env.TMDB_API_KEY)
            if (!data) throw new Error(`HTTP ${status}`)
            results = (data.results || []).slice(0, 8).map((m) => {
              const date = m.release_date || m.first_air_date || ''
              return {
                key: `tmdb-${m.id}`,
                tmdbId: m.id,
                title: m.title || m.name,
                originalTitle: m.original_title || m.original_name || null,
                year: date ? Number(date.slice(0, 4)) : null,
                poster: m.poster_path ? `https://image.tmdb.org/t/p/w92${m.poster_path}` : null,
              }
            })
          } catch (e) {
            errors.push(`TMDB: ${e.message || e}`)
          }
          // کارگردان هر پیشنهاد (سریال: سازنده)، تا بین هم‌نام‌ها درست انتخاب بشه.
          // موازی و با سقف زمان؛ اگه نیومد، پیشنهاد بدون کارگردان نشون داده می‌شه.
          await Promise.all(
            results.map(async (r) => {
              try {
                if (isSeries) {
                  const { data } = await tmdbRequest(`/tv/${r.tmdbId}`, {}, env.TMDB_API_KEY)
                  const names = (data?.created_by || []).map((c) => c.name).filter(Boolean)
                  if (names.length) r.director = names.slice(0, 2).join(', ')
                } else {
                  const { data } = await tmdbRequest(`/movie/${r.tmdbId}/credits`, {}, env.TMDB_API_KEY)
                  const names = (data?.crew || []).filter((c) => c.job === 'Director').map((c) => c.name)
                  if (names.length) r.director = [...new Set(names)].slice(0, 2).join(', ')
                }
              } catch {}
            })
          )
        } else {
          errors.push('TMDB: key not set')
        }
        // TMDB در دسترس نبود یا چیزی پیدا نکرد — از سرچ OMDb استفاده می‌کنیم که
        // شناسه‌ی IMDb رو مستقیم می‌ده
        if (!results.length && env.OMDB_API_KEY) {
          try {
            const res = await fetch(
              `https://www.omdbapi.com/?apikey=${env.OMDB_API_KEY}&s=${encodeURIComponent(q)}&type=${isSeries ? 'series' : 'movie'}`,
              { signal: AbortSignal.timeout(8000) }
            )
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            bumpApiUsage('omdb')
            const data = await res.json()
            if (data.Response === 'False' && data.Error && !/not found/i.test(data.Error)) throw new Error(data.Error)
            results = (data.Search || []).slice(0, 8).map((m) => ({
              key: `imdb-${m.imdbID}`,
              imdbId: m.imdbID,
              title: m.Title,
              originalTitle: null,
              year: parseInt(m.Year, 10) || null,
              poster: m.Poster && m.Poster !== 'N/A' ? m.Poster : null,
            }))
          } catch (e) {
            errors.push(`OMDb: ${e.message || e}`)
          }
        }
        if (!results.length && errors.length) {
          console.error('title_search_failed')
          return json({ error: errors.join(' · ') }, 502, corsHeaders)
        }
        if (cache && results.length) {
          ctx?.waitUntil?.(
            cache.put(cacheKey, new Response(JSON.stringify(results), { headers: { 'Cache-Control': 'max-age=86400' } })).catch(() => {})
          )
        }
        return json(results, 200, corsHeaders)
      }

      // ---- GET /api/title-search/imdb-id?tmdbId=X&type=movie|series (بعد از انتخاب
      // پیشنهاد، شناسه‌ی IMDb رو می‌گیریم تا همون مسیر link-lookup پرش کنه) ----
      if (method === 'GET' && pathname === '/api/title-search/imdb-id') {
        const tmdbId = parseInt(url.searchParams.get('tmdbId') || '', 10)
        if (!tmdbId || !env.TMDB_API_KEY) return json({ imdbId: null }, 200, corsHeaders)
        const tmdbType = url.searchParams.get('type') === 'series' ? 'tv' : 'movie'
        try {
          const data = (await tmdbRequest(`/${tmdbType}/${tmdbId}/external_ids`, {}, env.TMDB_API_KEY)).data || {}
          return json({ imdbId: data.imdb_id || null }, 200, corsHeaders)
        } catch (e) {
          return json({ imdbId: null }, 200, corsHeaders)
        }
      }

      // ---- GET /api/omdb-lookup (single-title search for the "Add Film" autofill) ----
      if (method === 'GET' && pathname === '/api/omdb-lookup') {
        const key = env.OMDB_API_KEY
        if (!key) return json({ error: 'OMDB_API_KEY is not set — automatic IMDb lookup unavailable' }, 400, corsHeaders)
        const title = (url.searchParams.get('title') || '').trim()
        if (!title) return json({ error: 'Enter the film title' }, 400, corsHeaders)
        const yearParam = url.searchParams.get('year')
        const before = { title, year: yearParam ? parseInt(yearParam, 10) : undefined }
        try {
          const found = await enrichFilm(before, key, () => bumpApiUsage('omdb'))
          try {
            const { extras } = await fetchTmdbExtras(found.imdbId, found.itemType, env)
            applyTmdbExtras(found, extras)
          } catch {}
          const gotNewData = Object.keys(found).some((k) => !(k in before) || found[k] !== before[k])
          if (!gotNewData) return json({ error: 'No film with this title found on IMDb' }, 404, corsHeaders)
          return json(found, 200, corsHeaders)
        } catch (e) {
          if (e.code === 'OMDB_API_ERROR' || e.code === 'OMDB_HTTP_ERROR') return json({ error: `OMDb error: ${e.message}` }, 502, corsHeaders)
          return json({ error: `Error connecting to OMDb: ${e.message || e}` }, 502, corsHeaders)
        }
      }

      // ---- GET /api/link-lookup (paste an IMDb or Letterboxd URL for the "Add Film"
      // autofill — extracts the IMDb id (directly, or by scraping the Letterboxd page
      // for its IMDb link) and pulls full metadata from OMDb. For very new releases
      // OMDb often has no record yet, so for Letterboxd links we also scrape basic
      // metadata (title/year/director/cast/synopsis/poster) straight off the page as
      // a fallback/base, and let OMDb fill in whatever it can on top of that.) ----
      if (method === 'GET' && pathname === '/api/link-lookup') {
        const key = env.OMDB_API_KEY
        let link = (url.searchParams.get('url') || '').trim()
        if (!link) return json({ error: 'Paste an IMDb or Letterboxd link' }, 400, corsHeaders)

        // لینک‌های کوتاه‌شده‌ی موبایلِ Letterboxd (boxd.it/xxxx) رو باز می‌کنیم تا
        // به آدرس کامل letterboxd.com/film/slug/ برسیم.
        if (/boxd\.it\//i.test(link)) {
          try {
            const shortRes = await fetch(link, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CinefilioArchive/1.0; personal film archive app)' }, signal: AbortSignal.timeout(8000) })
            if (shortRes.url) link = shortRes.url
          } catch (e) {
            return json({ error: 'Short link could not be opened' }, 502, corsHeaders)
          }
        }

        // لینک مستقیم TVMaze (tvmaze.com/shows/{id}/...) — مخصوص سریال‌ها،
        // مسیر جدایی از IMDb/Letterboxd داره چون شناسه‌ی TVMaze نیازی به
        // OMDb/TMDB نداره؛ مستقیم از خودِ TVMaze همه‌چیز رو می‌گیریم.
        const tvmazeMatch = link.match(/tvmaze\.com\/shows\/(\d+)/i)
        if (tvmazeMatch) {
          const tvResult = await enrichSeriesFromTVMazeById(tvmazeMatch[1], {})
          if (!tvResult || !tvResult.title) {
            return json({ error: 'Could not find this show on TVMaze' }, 404, corsHeaders)
          }
          tvResult.itemType = 'series'
          return json(tvResult, 200, corsHeaders)
        }

        let imdbId = null
        let base = {}
        // اگه از همون اول لینک Letterboxd باشه، اسلاگش رو نگه می‌داریم تا لازم
        // نباشه بعداً دوباره از روی عنوان حدس بزنیم.
        let letterboxdSlug = null
        const directMatch = link.match(/imdb\.com\/title\/(tt\d+)/i)
        if (directMatch) {
          imdbId = directMatch[1]
          base = { imdbId }
        } else if (/letterboxd\.com/i.test(link)) {
          // اسلاگ فیلم رو از هر شکلی از لینک Letterboxd می‌گیره — چه صفحه‌ی
          // مستقیم فیلم (letterboxd.com/film/slug/) چه لینک دایری/لاگ شخصی
          // یک کاربر (letterboxd.com/username/film/slug/) که پیشوند یوزرنیم داره
          // و گاهی هم یه عدد تعداد بازبینی در آخرش (.../film/slug/2/).
          const slugMatch = link.match(/\/film\/([^/?#]+)/i)
          if (!slugMatch) return json({ error: 'Letterboxd link must be a film page (containing film/...)' }, 400, corsHeaders)
          letterboxdSlug = slugMatch[1]
          try {
            const pageRes = await fetch(`https://letterboxd.com/film/${letterboxdSlug}/`, {
              headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CinefilioArchive/1.0; personal film archive app)' },
              signal: AbortSignal.timeout(8000),
            })
            if (!pageRes.ok) return json({ error: 'Letterboxd page not found' }, 404, corsHeaders)
            const html = await pageRes.text()
            const imdbMatch = html.match(/imdb\.com\/title\/(tt\d+)/i)
            imdbId = imdbMatch ? imdbMatch[1] : null
            base = parseLetterboxdBasic(html)
            if (imdbId) base.imdbId = imdbId
            if (!base.title) return json({ error: 'Could not extract data from this Letterboxd page' }, 404, corsHeaders)
          } catch (e) {
            return json({ error: 'Error connecting to Letterboxd' }, 502, corsHeaders)
          }
        } else {
          return json({ error: 'Link must be from IMDb or Letterboxd' }, 400, corsHeaders)
        }
        delete base._letterboxdImageFallback

        async function tmdbFind(imdbId) {
          if (!imdbId || !env.TMDB_API_KEY) return null
          const tmdbKey = env.TMDB_API_KEY
          // پشتیبانی از هر دو نوع کلید TMDB: کلید کلاسیک v3 (پارامتر api_key توی URL)
          // و توکن جدید v4 Read Access (هدر Authorization: Bearer) — از اونجا که
          // نمی‌دونیم کاربر کدومش رو گرفته، هر دو رو امتحان می‌کنیم.
          const attempts = [
            { url: `https://api.themoviedb.org/3/find/${imdbId}?external_source=imdb_id&api_key=${encodeURIComponent(tmdbKey)}`, headers: { accept: 'application/json' } },
            { url: `https://api.themoviedb.org/3/find/${imdbId}?external_source=imdb_id`, headers: { Authorization: `Bearer ${tmdbKey}`, accept: 'application/json' } },
          ]
          for (const attempt of attempts) {
            try {
              const tmdbRes = await fetch(attempt.url, { headers: attempt.headers, signal: AbortSignal.timeout(8000) })
              if (tmdbRes.ok) {
                const tmdbData = await tmdbRes.json()
                const movieHit = (tmdbData.movie_results || [])[0]
                const tvHit = (tmdbData.tv_results || [])[0]
                if (movieHit) return { hit: movieHit, itemType: 'movie' }
                if (tvHit) return { hit: tvHit, itemType: 'series' }
              }
            } catch {
              // این روش جواب نداد؛ روش بعدی رو امتحان می‌کنیم
            }
          }
          return null
        }

        const addTmdbPosterFallback = async (film) => {
          if (!film.imdbId) return film
          const sameAsTitle = (o) => String(o || '').trim().toLowerCase() === String(film.title || '').trim().toLowerCase()
          const needPoster = !film.poster
          const needOriginal = !film.originalTitle || sameAsTitle(film.originalTitle)
          if (!needPoster && !needOriginal) return film
          const result = await tmdbFind(film.imdbId)
          const hit = result?.hit
          if (needPoster && hit?.poster_path) film.poster = `https://image.tmdb.org/t/p/w500${hit.poster_path}`
          // عنوان اصلی واقعی از TMDB؛ اگه با عنوان فرق نداشت اصلاً پر نمی‌شه
          const orig = hit?.original_title || hit?.original_name
          if (needOriginal) film.originalTitle = orig && !sameAsTitle(orig) ? orig : ''
          return film
        }

        // وقتی OMDb هیچی برای این imdbId نداره (رایج برای فیلم‌های کوچیک/مستقل که
        // OMDb پوشش نمی‌ده)، از TMDB به عنوان منبع کامل جایگزین استفاده می‌کنیم —
        // عنوان، سال، خلاصه و پوستر رو از همونجا می‌گیریم تا فیلم اصلاً اضافه بشه.
        const tmdbAsFullFallback = async (imdbId) => {
          const result = await tmdbFind(imdbId)
          if (!result?.hit?.title && !result?.hit?.name) return null
          const hit = result.hit
          const releaseDate = hit.release_date || hit.first_air_date || ''
          return {
            imdbId,
            title: hit.title || hit.name,
            originalTitle: (hit.original_title || hit.original_name) && (hit.original_title || hit.original_name) !== (hit.title || hit.name) ? hit.original_title || hit.original_name : undefined,
            year: releaseDate ? parseInt(releaseDate.slice(0, 4), 10) : undefined,
            synopsis: hit.overview || undefined,
            poster: hit.poster_path ? `https://image.tmdb.org/t/p/w500${hit.poster_path}` : undefined,
            itemType: result.itemType,
          }
        }

        // آخرین مرحله، صرف‌نظر از اینکه اطلاعات از کدوم منبع اومده (OMDb یا TMDB):
        // اگه director/cast هنوز خالیه، همون کاری که برای امتیاز Letterboxd
        // می‌کنیم رو تکرار می‌کنیم — از روی عنوان+سال اسلاگ Letterboxd رو حدس
        // می‌زنیم (یا اگه از همون اول لینک Letterboxd بود، مستقیم همون صفحه رو)
        // و هر فیلد خالی رو از اونجا پر می‌کنیم. فقط جای‌خالی‌ها رو پر می‌کنه،
        // چیزی که از OMDb/TMDB اومده رو دست نمی‌زنه.
        const fillMissingFromLetterboxd = async (film) => {
          const needsMore = !film.director || !Array.isArray(film.cast) || film.cast.length === 0 || !film.synopsis
          if (!needsMore) return film
          const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; CinefilioArchive/1.0; personal film archive app)' }
          const slugCandidates = letterboxdSlug
            ? [letterboxdSlug]
            : (() => {
                const guessed = titleToLetterboxdSlug(film.title)
                if (!guessed) return []
                return film.year ? [guessed, `${guessed}-${film.year}`] : [guessed]
              })()
          for (const slug of slugCandidates) {
            try {
              const pageRes = await fetch(`https://letterboxd.com/film/${slug}/`, { headers, signal: AbortSignal.timeout(8000) })
              if (!pageRes.ok) continue
              const html = await pageRes.text()
              const scraped = parseLetterboxdBasic(html)
              if (!scraped.title) continue
              if (!film.director && scraped.director) film.director = scraped.director
              if ((!Array.isArray(film.cast) || film.cast.length === 0) && scraped.cast) film.cast = scraped.cast
              if (!film.synopsis && scraped.synopsis) film.synopsis = scraped.synopsis
              if (!film.year && scraped.year) film.year = scraped.year
              break
            } catch {
              // این اسلاگ جواب نداد؛ اسلاگ بعدی رو امتحان می‌کنیم
            }
          }
          return film
        }

        let result = null
        let errorResponse = null

        if (!key) {
          if (base.title) {
            result = base
          } else {
            const tmdbFallback = await tmdbAsFullFallback(base.imdbId)
            if (tmdbFallback) result = tmdbFallback
            else errorResponse = json({ error: 'OMDB_API_KEY is not set — automatic lookup from IMDb link unavailable' }, 400, corsHeaders)
          }
        } else {
          try {
            const found = await enrichFilm(base, key, () => bumpApiUsage('omdb'))
            if (found.title) {
              result = found
            } else {
              const tmdbFallback = await tmdbAsFullFallback(base.imdbId)
              if (tmdbFallback) result = tmdbFallback
              else errorResponse = json({ error: 'This film isn\'t in OMDb or TMDB yet — enter title/year manually' }, 404, corsHeaders)
            }
          } catch (e) {
            if (base.title) {
              result = base
            } else {
              const tmdbFallback = await tmdbAsFullFallback(base.imdbId)
              if (tmdbFallback) result = tmdbFallback
              else if (e.code === 'OMDB_QUOTA_EXCEEDED') errorResponse = json({ error: 'OMDb daily quota reached — try again tomorrow' }, 429, corsHeaders)
              else if (e.code === 'OMDB_API_ERROR' || e.code === 'OMDB_HTTP_ERROR') errorResponse = json({ error: `OMDb error: ${e.message}` }, 502, corsHeaders)
              else errorResponse = json({ error: `Error connecting to OMDb: ${e.message || e}` }, 502, corsHeaders)
            }
          }
        }

        if (errorResponse) return errorResponse
        // این دو مرحله مستقل از همدیگه‌ن (یکی پوستر رو از TMDB می‌گیره، اون یکی
        // director/cast/synopsis رو از Letterboxd) — موازی اجراشون می‌کنیم تا
        // زمان کل درخواست کمتر بشه و به سقف زمانی Worker نخوریم.
        const imdbOfficialYear = imdbYear(result.imdbId)
        await Promise.all([addTmdbPosterFallback(result), fillMissingFromLetterboxd(result)])
        // ملاک سال IMDb است (OMDb گاهی سال اکران محلی می‌دهد؛ مثلاً The Pianist ۲۰۰۳ به‌جای ۲۰۰۲).
        // اگر فیلم موجود باشه، پنل «تفاوت‌ها» به کاربر اجازه‌ی تأیید می‌ده.
        const officialYear = await imdbOfficialYear
        if (officialYear) result.year = officialYear
        return json(result, 200, corsHeaders)
      }

      // ---- GET /api/actor-photo (photo + bio + age/height/spouse/children, cached in D1) ----
      if (method === 'GET' && pathname === '/api/actor-photo') {
        const name = (url.searchParams.get('name') || '').trim()
        if (!name) return json(emptyPersonInfo(), 200, corsHeaders)
        const cacheKey = name.toLowerCase()

        try {
          const cached = await db
            .prepare('SELECT photo, bio, birthDate, deathDate, height, spouse, children, imdbId, letterboxdUrl, interviewLinks FROM people_photos WHERE name = ?')
            .bind(cacheKey)
            .first()
          // اگه ردیف وجود داره ولی هیچ دیتای واقعی‌ای نداره (مثلاً فقط از مسیر
          // ثبت لینک مصاحبه ساخته شده)، کش معتبر نیست — باید دوباره fetch بشه؛
          // وگرنه این آدم برای همیشه بدون عکس/بیو می‌مونه.
          const cacheHasData = cached && (cached.photo || cached.bio || cached.birthDate)
          // بدون زندگی‌نامه، یا متن صفحه‌ی ابهام‌زدایی («may refer to»): دوباره بگرد
          const badBio = cached && isBadBio(cached.bio)
          if (badBio) cached.bio = null
          const bioKey = `personbio:${cacheKey}`
          if (cacheHasData && (!badBio || (await searchedRecently(db, bioKey)))) {
            // ویکی‌پدیا بیو داشت ولی عکس نه: یه‌بار از TMDB امتحان کن و ذخیره کن
            if (!cached.photo) {
              const tmdbPhoto = await fetchTmdbPersonPhoto(db, env, name)
              if (tmdbPhoto) {
                cached.photo = tmdbPhoto
                await db.prepare('UPDATE people_photos SET photo = ? WHERE name = ?').bind(tmdbPhoto, cacheKey).run()
              }
            }
            return json(
              { ...cached, age: cached.deathDate ? null : ageFromBirthDate(cached.birthDate) },
              200,
              corsHeaders
            )
          }

          const info = emptyPersonInfo()
          try {
            const person = await findPerson(env, name)
            Object.assign(info, { photo: cached?.photo || person.photo, bio: person.bio, birthDate: person.birthDate, deathDate: person.deathDate, imdbId: person.imdbId })
            if (person.qid) {
              const wd = await fetchWikidataFacts(person.qid)
              info.birthDate = wd.birthDate || info.birthDate
              info.deathDate = wd.deathDate || info.deathDate
              info.height = wd.height
              info.imdbId = wd.imdbId || info.imdbId
              const labels = await resolveWikidataLabels([...wd.spouseIds, ...wd.childrenIds])
              info.spouse = wd.spouseIds.map((id) => labels[id]).filter(Boolean).join(', ') || null
              info.children = wd.childrenIds.map((id) => labels[id]).filter(Boolean).join(', ') || null
            }
          } catch {
            // شبکه/ویکی‌پدیا در دسترس نبود؛ چیزی رو کش نمی‌کنیم
            return json(cached ? { ...cached, age: null } : emptyPersonInfo(), 200, corsHeaders)
          }

          if (!info.photo) info.photo = await fetchTmdbPersonPhoto(db, env, name)
          info.letterboxdUrl = cached?.letterboxdUrl || (await resolveLetterboxdPersonUrl(name))
          if (!info.bio) await markSearched(db, bioKey)

          // اگه ویکی‌پدیا هیچی برنگردوند (نه عکس نه بیو نه تاریخ تولد) احتمالاً
          // یه مشکل موقتی بوده (نه این‌که واقعاً صفحه‌ای نداره) — کش نکن، دفعه‌ی
          // بعد که PersonModal باز شد دوباره امتحان می‌کنیم به‌جای این‌که برای
          // همیشه یه نتیجه‌ی خالی رو نگه داریم.
          const gotAnyData = info.photo || info.bio || info.birthDate
          if (!gotAnyData) {
            return json({ ...info, age: null }, 200, corsHeaders)
          }

          await db
            .prepare(
              'INSERT OR REPLACE INTO people_photos (name, photo, bio, birthDate, deathDate, height, spouse, children, imdbId, letterboxdUrl, interviewLinks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
            .bind(
              cacheKey,
              info.photo,
              info.bio,
              info.birthDate,
              info.deathDate,
              info.height,
              info.spouse,
              info.children,
              info.imdbId,
              info.letterboxdUrl,
              cached?.interviewLinks ?? null // INSERT OR REPLACE کل ردیف رو عوض می‌کنه؛ اگه لینک مصاحبه‌ای قبلاً ثبت شده بود، اینجا حفظش می‌کنیم
            )
            .run()
          return json(
            { ...info, age: info.deathDate ? null : ageFromBirthDate(info.birthDate) },
            200,
            corsHeaders
          )
        } catch (e) {
          return json(emptyPersonInfo(), 200, corsHeaders)
        }
      }

      // ---- GET /api/director-extras (awards + high-rated films missing from
      // the archive, for the director info panel). Cached 30 days in D1 —
      // both Wikidata (awards) and TMDB+OMDb+Letterboxd (recommendations)
      // lookups are heavy, so we don't want to redo them on every open. ----
      if (method === 'GET' && pathname === '/api/director-extras') {
        const name = (url.searchParams.get('name') || '').trim()
        if (!name) return json({ awards: [], recommendations: [] }, 200, corsHeaders)
        const cacheKey = name.toLowerCase()

        try {
          const cached = await db
            .prepare('SELECT awards, recommendations, fetchedAt FROM director_extras WHERE name = ?')
            .bind(cacheKey)
            .first()
          // اگه recommendations خالی باشه، احتمالاً یه fetch (مثلاً به‌خاطر
          // quota تموم‌شده‌ی OMDb) شکست خورده — به‌جای TTL کامل ۳۰ روزه، فقط
          // ۱ روز نگهش می‌داریم تا خودش دوباره امتحان کنه. (قبلاً فقط وقتی
          // awards هم خالی بود؛ کارگردانی که جایزه داشت ولی پیشنهادهاش به‌خاطر
          // کوتا خالی برگشته بود، ۳۰ روز بدون باکس پیشنهاد می‌موند.)
          const isEmpty = JSON.parse(cached?.recommendations || '[]').length === 0
          const ttl = isEmpty ? 1 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000
          const cacheFresh = cached?.fetchedAt && Date.now() - new Date(cached.fetchedAt).getTime() < ttl
          const oldAwards = JSON.parse(cached?.awards || '[]')
          const oldRecs = JSON.parse(cached?.recommendations || '[]')
          // جایزه‌ی خالیِ قدیمی ممکنه از پیدا نشدن صفحه‌ی شخص باشه؛ هفته‌ای یک بار دوباره بگرد
          const awardsKey = `personawards:${cacheKey}`
          const awardsDone = cacheFresh && (oldAwards.length > 0 || (await searchedRecently(db, awardsKey)))
          // قطعی TMDB نباید خود جایزه‌ها رو پنهان کنه؛ دفعه‌ی بعد دوباره امتحان می‌شه
          const withPosters = (list) => addAwardPosters(env, name, list).catch(() => list)
          if (awardsDone) {
            const awards = await withPosters(oldAwards)
            if (needsPosters(oldAwards) && !needsPosters(awards)) {
              await db.prepare('UPDATE director_extras SET awards = ? WHERE name = ?').bind(JSON.stringify(awards), cacheKey).run()
            }
            return json({ awards, recommendations: oldRecs }, 200, corsHeaders)
          }

          const [fetchedAwards, fetchedRecs] = await Promise.all([
            fetchDirectorAwards(env, name),
            cacheFresh ? oldRecs : fetchDirectorRecommendations(db, name, env),
          ])
          // null یعنی سرویس جواب نداد — لیست قبلی (اگه بود) رو نگه می‌داریم.
          const awards = await withPosters(fetchedAwards ?? oldAwards)
          const recommendations = fetchedRecs ?? oldRecs
          if (fetchedAwards?.length === 0) await markSearched(db, awardsKey)

          await db
            .prepare(
              "INSERT OR REPLACE INTO director_extras (name, awards, recommendations, fetchedAt) VALUES (?, ?, ?, datetime('now'))"
            )
            .bind(cacheKey, JSON.stringify(awards), JSON.stringify(recommendations))
            .run()

          return json({ awards, recommendations }, 200, corsHeaders)
        } catch (e) {
          return json({ awards: [], recommendations: [] }, 200, corsHeaders)
        }
      }

      // فهرست مرجع مستقل از مالکیت است؛ تطبیق با آرشیو در مرورگر انجام می‌شود.
      if (method === 'GET' && pathname === '/api/special/director') {
        const name = (url.searchParams.get('name') || '').trim()
        const id = url.searchParams.get('id')
        if (!name || name.length > 150 || (id && !/^\d+$/.test(id))) return json({ error: 'Invalid director' }, 400, corsHeaders)
        try {
          return json(await directorReference(db, env, name, id), 200, corsHeaders)
        } catch {
          return json({ error: 'Director credits are unavailable.' }, 502, corsHeaders)
        }
      }
      if (method === 'GET' && pathname === '/api/special/collection') {
        const id = url.searchParams.get('id') || ''
        if (!/^\d+$/.test(id)) return json({ error: 'Invalid collection' }, 400, corsHeaders)
        const details = await fetchCollectionDetails(db, env, id)
        if (!details?.parts) return json({ error: 'Collection data is unavailable.' }, 502, corsHeaders)
        const today = new Date().toISOString().slice(0, 10)
        const movies = details.parts.filter(f => f.releaseDate ? f.releaseDate <= today : f.year < Number(today.slice(0, 4)))
        return json({ name: details.name, movies }, 200, corsHeaders)
      }

      // ---- GET /api/films/:id/collection — مجموعه‌ی TMDB این فیلم (اگه عضو یکی باشه) + کدوماشون تو آرشیو هست ----
      const collectionMatch = pathname.match(/^\/api\/films\/([^/]+)\/collection$/)
      if (method === 'GET' && collectionMatch) {
        try {
          const film = await db.prepare('SELECT * FROM films WHERE id = ?').bind(collectionMatch[1]).first()
          if (!film) return json({ collection: null }, 200, corsHeaders)

          const resolved = await resolveFilmCollection(db, env, film)
          if (!resolved) return json({ collection: null }, 200, corsHeaders)

          const details = await fetchCollectionDetails(db, env, resolved.collectionId)
          if (!details) return json({ collection: null }, 200, corsHeaders)

          // چک کن کدوم فیلم‌های مجموعه از قبل تو آرشیو هستن (بر اساس عنوان+سال،
          // نادیده گرفتن "The" مثل بقیه‌ی جاهای اپ؛ فاصله‌های تکراری/کوتیشن‌های
          // فرقی هم نادیده گرفته می‌شن تا یه ویرایش جزئی عنوان match رو خراب نکنه)
          // نرمال‌سازی قوی: حرکات/لهجه‌ها و هر چیزی جز حرف/عدد (!، ؟، ?، :، خط تیره، کوتیشن) حذف می‌شه —
          // وگرنه «Diabolik: Ginko Attacks!» (TMDB) با «Diabolik: Ginko Attacks» (آرشیو) یکی حساب نمی‌شد
          // و فیلمی که تو آرشیو بود «Missing» می‌خورد.
          const normTitle = (t) =>
            (t || '')
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
              .replace(/^the\s+/, '')
              .trim()
          const allTitlesRes = await db.prepare('SELECT id, title, originalTitle, year FROM films').all()
          const archiveIndex = new Map()
          for (const f of allTitlesRes.results || []) {
            for (const t of [f.title, f.originalTitle]) {
              const k = `${normTitle(t)}::${f.year || ''}`
              if (normTitle(t) && !archiveIndex.has(k)) archiveIndex.set(k, f.id)
            }
          }
          const parts = details.parts.map((p) => {
            const archiveFilmId = archiveIndex.get(`${normTitle(p.title)}::${p.year || ''}`) || null
            return { ...p, inArchive: !!archiveFilmId, archiveFilmId }
          })

          return json({ collection: { ...details, parts } }, 200, corsHeaders)
        } catch (e) {
          return json({ collection: null, error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/films/:id/full-cast — بازیگران کامل (TMDB) یه‌بار، ذخیره تو cast ----
      const fullCastMatch = pathname.match(/^\/api\/films\/([^/]+)\/full-cast$/)
      if (method === 'GET' && fullCastMatch) {
        try {
          const row = await db.prepare('SELECT id, title, year, imdbId, itemType, "cast" FROM films WHERE id = ?').bind(fullCastMatch[1]).first()
          if (!row) return json({ cast: null }, 200, corsHeaders)
          const film = parseFilmRow(row)
          const cast = await fetchFullCast(db, env, film)
          return json({ cast }, 200, corsHeaders)
        } catch (e) {
          return json({ cast: null, error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/films/:id/relations — ادامه/ریمیک/اقتباس + فرمت اکران از Wikidata ----
      const relMatch = pathname.match(/^\/api\/films\/([^/]+)\/relations$/)
      if (method === 'GET' && relMatch) {
        try {
          const row = await db.prepare('SELECT id, imdbId FROM films WHERE id = ?').bind(relMatch[1]).first()
          if (!row) return json({ related: [], formats: [] }, 200, corsHeaders)
          return json(await fetchFilmRelations(db, row, env), 200, corsHeaders)
        } catch (e) {
          return json({ related: [], formats: [], error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/films/:id/tags — برچسب‌های خودکار (کالت/تجربی/جنبش) ----
      const tagsMatch = pathname.match(/^\/api\/films\/([^/]+)\/tags$/)
      if (method === 'GET' && tagsMatch) {
        try {
          const row = await db.prepare('SELECT id, title, year, imdbId, itemType FROM films WHERE id = ?').bind(tagsMatch[1]).first()
          if (!row) return json({ tags: [] }, 200, corsHeaders)
          return json({ tags: await fetchFilmTags(db, env, row) }, 200, corsHeaders)
        } catch (e) {
          return json({ tags: [], error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/release-year?title=&years=1964,1967&type=movie — کدوم سال درسته؟
      // از TMDB: بین سال‌های کاندید، اونی که با سالِ اکران یه نتیجه‌ی هم‌نام می‌خونه. کش ۹۰ روزه. ----
      if (method === 'GET' && pathname === '/api/release-year') {
        const title = (url.searchParams.get('title') || '').trim()
        const years = (url.searchParams.get('years') || '').split(',').map(Number).filter(Boolean)
        const isTv = url.searchParams.get('type') === 'series'
        if (!title || !years.length) return json({ year: null }, 200, corsHeaders)
        const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
        const cacheKey = `relyear:${isTv ? 'tv' : 'movie'}:${norm(title)}:${years.sort().join(',')}`
        const cached = await db.prepare('SELECT data FROM cinema_news_cache WHERE key = ?').bind(cacheKey).first()
        if (cached) return json({ year: cached.data === 'null' ? null : Number(cached.data) }, 200, corsHeaders)
        if (!env.TMDB_API_KEY) return json({ year: null }, 200, corsHeaders)
        const kind = isTv ? 'tv' : 'movie'
        const r = await tmdbFetch(`https://api.themoviedb.org/3/search/${kind}?api_key=${env.TMDB_API_KEY}&query=${encodeURIComponent(title.replace(/\s*\([^)]*\)\s*$/, ''))}`, env)
        if (!r.ok) return json({ year: null }, 200, corsHeaders)
        const d = await r.json()
        const want = norm(title)
        let found = null
        for (const m of d.results || []) {
          if (norm(m.title || m.name) !== want && norm(m.original_title || m.original_name) !== want) continue
          const y = Number(String(m.release_date || m.first_air_date || '').slice(0, 4))
          if (years.includes(y)) { found = y; break }
        }
        await db
          .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
          .bind(cacheKey, String(found))
          .run()
        return json({ year: found }, 200, corsHeaders)
      }

      // ---- GET /api/person-credits?name= — فیلم‌شناسی کامل بازیگر از TMDB (کش ۳۰ روزه)
      // تا «چند فیلمِ آرشیو» دقیق حساب بشه، نه فقط از روی ۳ بازیگرِ ذخیره‌شده‌ی هر فیلم. ----
      if (method === 'GET' && pathname === '/api/person-credits') {
        const name = (url.searchParams.get('name') || '').trim()
        if (!name) return json({ credits: [] }, 200, corsHeaders)
        const cacheKey = `pcredits:${name.toLowerCase()}`
        const cached = await db.prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?').bind(cacheKey).first()
        if (cached && Date.now() - Date.parse(cached.fetchedAt.replace(' ', 'T') + 'Z') < 30 * 86400000) {
          return json({ credits: JSON.parse(cached.data) }, 200, { ...corsHeaders, 'Cache-Control': 'private, max-age=3600' })
        }
        if (!env.TMDB_API_KEY) return json({ credits: [] }, 200, corsHeaders)
        const sr = await tmdbFetch(`https://api.themoviedb.org/3/search/person?api_key=${env.TMDB_API_KEY}&query=${encodeURIComponent(name)}`, env)
        if (!sr.ok) return json({ credits: [] }, 200, corsHeaders)
        const person = ((await sr.json()).results || [])[0]
        let credits = []
        if (person?.id) {
          const cr = await tmdbFetch(`https://api.themoviedb.org/3/person/${person.id}/combined_credits?api_key=${env.TMDB_API_KEY}`, env)
          if (!cr.ok) return json({ credits: [] }, 200, corsHeaders)
          const cd = await cr.json()
          const seen = new Set()
          for (const c of [...(cd.cast || []), ...(cd.crew || [])]) {
            const t = c.title || c.name
            const y = Number(String(c.release_date || c.first_air_date || '').slice(0, 4)) || null
            const k = `${t}|${y}`
            if (!t || seen.has(k)) continue
            seen.add(k)
            credits.push({ t, o: c.original_title || c.original_name || null, y })
          }
        }
        await db
          .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
          .bind(cacheKey, JSON.stringify(credits))
          .run()
        return json({ credits }, 200, corsHeaders)
      }

      // ---- GET /api/top-of-year?year= — بهترین فیلم‌های هر سال از TMDB (کش ۳۰ روزه) ----
      // ---- GET /api/imdb-go?title=&year=&type=movie|tv  یا  ?name=  (لینک IMDb
      // برای جاهایی که شناسه‌ی IMDb نداریم): از TMDB شناسه رو پیدا می‌کنه و
      // مستقیم به صفحه‌ی فیلم/آدم ریدایرکت می‌کنه، نه صفحه‌ی جست‌وجوی IMDb.
      // بدون لاگین هم باز می‌شه، چون لینک تو مرورگر بیرونی باز می‌شه. ----
      if (method === 'GET' && pathname === '/api/imdb-go') {
        const name = (url.searchParams.get('name') || '').trim()
        const title = (url.searchParams.get('title') || '').trim()
        const year = parseInt(url.searchParams.get('year') || '', 10) || null
        const type = url.searchParams.get('type') === 'tv' ? 'tv' : url.searchParams.get('type') === 'movie' ? 'movie' : null
        const fallback = name
          ? `https://www.imdb.com/find/?q=${encodeURIComponent(name)}&s=nm`
          : `https://www.imdb.com/find/?q=${encodeURIComponent(`${title} ${year || ''}`.trim())}&s=tt`
        const go = (to) => new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'private, max-age=3600' } })
        if ((!name && !title) || !env.TMDB_API_KEY) return go(fallback)
        const movieId = url.searchParams.get('tmdbId')
        if (!name && type === 'movie' && /^[1-9][0-9]{0,9}$/.test(movieId)) {
          try {
            const {data} = await tmdbRequest('/movie/'+movieId+'/external_ids',{},env.TMDB_API_KEY)
            if (/^tt[0-9]+$/.test(data?.imdb_id)) return go('https://www.imdb.com/title/'+data.imdb_id+'/')
          } catch {}
          return go(fallback)
        }
        const cacheKey = `imdbgo:${name ? `nm:${name.toLowerCase()}` : `tt:${title.toLowerCase()}|${year || ''}|${type || ''}`}`
        try {
          const hit = env.BACKUPS ? await env.BACKUPS.get(cacheKey) : null
          if (hit) return go(hit)
        } catch {}
        const key = env.TMDB_API_KEY
        let target = null
        try {
          if (name) {
            const { data } = await tmdbRequest('/search/person', { query: name }, key)
            const p = (data?.results || [])[0]
            if (p) {
              const ext = (await tmdbRequest(`/person/${p.id}/external_ids`, {}, key)).data
              if (ext?.imdb_id) target = `https://www.imdb.com/name/${ext.imdb_id}/`
            }
          } else {
            const norm = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
            const want = norm(title)
            for (const kind of type ? [type] : ['movie', 'tv']) {
              const params = { query: title }
              if (year) params[kind === 'tv' ? 'first_air_date_year' : 'year'] = String(year)
              let results = (await tmdbRequest(`/search/${kind}`, params, key)).data?.results || []
              // سال گاهی یکی‌دو سال فرق داره (اکران‌های مختلف)؛ بدون سال هم یه بار امتحان
              if (!results.length && year) results = (await tmdbRequest(`/search/${kind}`, { query: title }, key)).data?.results || []
              if (!results.length) continue
              const yr = (r) => parseInt(String(r.release_date || r.first_air_date || '').slice(0, 4), 10)
              const exact = (r) => [r.title, r.name, r.original_title, r.original_name].some((n) => norm(n) === want)
              const pick =
                results.find((r) => exact(r) && (!year || Math.abs(yr(r) - year) <= 1)) ||
                results.find((r) => exact(r)) ||
                results[0]
              const ext = (await tmdbRequest(`/${kind}/${pick.id}/external_ids`, {}, key)).data
              if (ext?.imdb_id) { target = `https://www.imdb.com/title/${ext.imdb_id}/`; break }
            }
          }
        } catch {}
        if (target && env.BACKUPS) {
          try { await env.BACKUPS.put(cacheKey, target, { expirationTtl: 30 * 86400 }) } catch {}
        }
        return go(target || fallback)
      }

      if (method === 'GET' && pathname === '/api/top-of-year') {
        const year = Number(url.searchParams.get('year'))
        if (!year || year < 1890 || year > 2100) return json({ films: [] }, 200, corsHeaders)
        // v2: شناسه‌ی IMDb هم داره تا کارت مستقیم به صفحه‌ی فیلم بره، نه سرچ IMDb
        const cacheKey = `topyear:v2:${year}`
        const cached = await db.prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?').bind(cacheKey).first()
        if (cached && Date.now() - Date.parse(cached.fetchedAt.replace(' ', 'T') + 'Z') < 30 * 86400000) {
          return json({ films: JSON.parse(cached.data) }, 200, corsHeaders)
        }
        if (!env.TMDB_API_KEY) return json({ films: [] }, 200, corsHeaders)
        // سال‌های قدیمی رأی کمتری دارن؛ حداقلِ رأی رو با سال پایین میاریم
        const minVotes = year >= 2000 ? 1500 : year >= 1980 ? 600 : year >= 1960 ? 300 : 120
        const r = await tmdbFetch(
          `https://api.themoviedb.org/3/discover/movie?api_key=${env.TMDB_API_KEY}&primary_release_year=${year}&sort_by=vote_average.desc&vote_count.gte=${minVotes}&without_genres=99,10770&page=1`,
          env
        )
        if (!r.ok) return json({ films: [] }, 200, corsHeaders)
        const d = await r.json()
        const films = (d.results || []).slice(0, 15).map((m) => ({
          title: m.title,
          originalTitle: m.original_title,
          year,
          rating: m.vote_average ? Math.round(m.vote_average * 10) / 10 : null,
          poster: m.poster_path ? `https://image.tmdb.org/t/p/w342${m.poster_path}` : null,
          tmdbId: m.id,
        }))
        await Promise.all(
          films.map(async (f) => {
            try {
              const { data } = await tmdbRequest(`/movie/${f.tmdbId}/external_ids`, {}, env.TMDB_API_KEY)
              if (data?.imdb_id) f.imdbId = data.imdb_id
            } catch {}
          })
        )
        await db
          .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
          .bind(cacheKey, JSON.stringify(films))
          .run()
        return json({ films }, 200, corsHeaders)
      }

      // ---- GET /api/tags — همه‌ی برچسب‌ها: { tag: [filmId, ...] } ----
      if (method === 'GET' && pathname === '/api/tags') {
        const { results } = await db
          .prepare("SELECT key, data FROM cinema_news_cache WHERE key LIKE 'tags:%' AND data != '[]'")
          .all()
        const byTag = {}
        for (const r of results) {
          let tags = []
          try { tags = JSON.parse(r.data) } catch {}
          for (const t of tags) (byTag[t] ||= []).push(r.key.slice(5))
        }
        // private: فقط مرورگر خودِ کاربر کش کند، نه واسط‌های بین راه (مثل Netlify)
        return json({ tags: byTag }, 200, { ...corsHeaders, 'Cache-Control': 'private, max-age=600' })
      }

      // ---- GET /api/films/:id/stills — عکس‌های صحنه از TMDB (کش ۹۰ روزه) ----
      const stillsMatch = pathname.match(/^\/api\/films\/([^/]+)\/stills$/)
      if (method === 'GET' && stillsMatch) {
        try {
          const row = await db.prepare('SELECT id, title, year, imdbId, itemType FROM films WHERE id = ?').bind(stillsMatch[1]).first()
          if (!row) return json({ stills: [] }, 200, corsHeaders)
          return json({ stills: await fetchFilmStills(db, env, row) }, 200, corsHeaders)
        } catch (e) {
          return json({ stills: [], error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- POST /api/films/:id/poster-broken — کارت گرید پوستر رو نتونست لود کنه ----
      // سرور خودش چک می‌کنه پوستر واقعاً خرابه (۴۰۴/۴۱۰)، و اگه هست با اولین پوستر
      // جایگزین TMDB عوضش می‌کنه (همیشگی). چون فقط بعد از تأیید خرابی چیزی عوض می‌شه،
      // دسترسی ویرایش لازم نیست. خروجی: { poster } جدید یا { poster: null }.
      const posterBrokenMatch = pathname.match(/^\/api\/films\/([^/]+)\/poster-broken$/)
      if (method === 'POST' && posterBrokenMatch) {
        try {
          const film = await db.prepare('SELECT id, imdbId, itemType, title, year, poster FROM films WHERE id = ?').bind(posterBrokenMatch[1]).first()
          if (!film?.poster || !/^https:\/\//.test(film.poster)) return json({ poster: null }, 200, corsHeaders)
          const head = await fetch(film.poster, { method: 'HEAD', signal: AbortSignal.timeout(8000) }).catch(() => null)
          // فقط خرابی قطعی؛ خطای موقت شبکه یا ۵xx پوستر رو عوض نمی‌کنه
          if (!head || ![403, 404, 410].includes(head.status)) return json({ poster: null }, 200, corsHeaders)
          const alts = (await fetchAltPosters(db, env, film)).filter((p) => p && p !== film.poster)
          if (!alts.length) return json({ poster: null }, 200, corsHeaders)
          await db.prepare('UPDATE films SET poster = ? WHERE id = ? AND poster = ?').bind(alts[0], film.id, film.poster).run()
          await logAudit({ filmId: film.id, filmTitle: film.title, action: 'update', changes: { poster: [film.poster, alts[0]] } }).catch(() => {})
          return json({ poster: alts[0] }, 200, corsHeaders)
        } catch (e) {
          return json({ poster: null, error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/films/:id/alt-posters — پوسترهای جایگزین از TMDB برای اسلایدشوی گرید ----
      const altPostersMatch = pathname.match(/^\/api\/films\/([^/]+)\/alt-posters$/)
      if (method === 'GET' && altPostersMatch) {
        try {
          const film = await db.prepare('SELECT id, imdbId, itemType, title, year FROM films WHERE id = ?').bind(altPostersMatch[1]).first()
          if (!film) return json({ posters: [] }, 200, corsHeaders)
          const posters = await fetchAltPosters(db, env, film)
          return json({ posters }, 200, corsHeaders)
        } catch (e) {
          return json({ posters: [], error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- POST/GET /api/admin/poster-audit?start=1 — اسکن کل آرشیو برای
      // لینک پوستر خراب. Cloudflare Workers سقف subrequest به‌ازای هر
      // invocation داره — قبلاً کل ۱۷هزار+ فیلم تو یه invocation پیوسته چک
      // می‌شد و به محض رد شدن از سقف، همه‌ی بقیه‌ش با خطای «Too many
      // subrequests» به‌اشتباه «خراب» ثبت می‌شد. الان تکه‌تکه پیش می‌ره: این
      // فقط اولین تکه رو پردازش می‌کنه و وضعیت رو «running» می‌ذاره؛ یه
      // کرون هر-۱-دقیقه (wrangler.jsonc) بقیه‌ی تکه‌ها رو خودکار ادامه
      // می‌ده تا تموم بشه (هر تیک کرون = یه invocation جدید و مستقل).
      // بدون query param start، همون GET فقط وضعیت/نتیجه‌ی فعلی رو می‌ده.
      if (pathname === '/api/admin/poster-audit') {
        if (url.searchParams.get('start') === '1') {
          const authErr = requireEditAccess()
          if (authErr) return authErr
          await db
            .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES ('poster_audit', ?, datetime('now'))")
            .bind(JSON.stringify({ status: 'running', total: 0, checked: 0, broken: [], _offset: 0 }))
            .run()
          ctx.waitUntil(runPosterAuditChunk(db))
          return json({ started: true }, 200, corsHeaders)
        }
        try {
          const row = await db.prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?').bind('poster_audit').first()
          if (!row) return json({ status: 'not_started' }, 200, corsHeaders)
          const { _offset, ...publicData } = JSON.parse(row.data)
          return json({ ...publicData, updatedAt: row.fetchedAt }, 200, corsHeaders)
        } catch (e) {
          return json({ status: 'error', error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/films/:id/festival-awards — جوایز جشنواره‌ای، خودکار از Wikidata ----
      const awardsMatch = pathname.match(/^\/api\/films\/([^/]+)\/festival-awards$/)
      if (method === 'GET' && awardsMatch) {
        try {
          const film = await db.prepare('SELECT * FROM films WHERE id = ?').bind(awardsMatch[1]).first()
          if (!film) return json({ awards: [] }, 200, corsHeaders)
          const awards = await resolveFestivalAwards(db, env, film)
          return json({ awards }, 200, corsHeaders)
        } catch (e) {
          return json({ awards: [], error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/films/:id/shooting-location — لوکیشن فیلم‌برداری، خودکار از Wikidata ----
      const locationMatch = pathname.match(/^\/api\/films\/([^/]+)\/shooting-location$/)
      if (method === 'GET' && locationMatch) {
        try {
          const film = await db.prepare('SELECT * FROM films WHERE id = ?').bind(locationMatch[1]).first()
          if (!film) return json({ shootingLocation: null }, 200, corsHeaders)
          const shootingLocation = await resolveShootingLocation(db, env, film)
          return json({ shootingLocation }, 200, corsHeaders)
        } catch (e) {
          return json({ shootingLocation: null, error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/films/:id/book-adaptation — اقتباس از کتاب، خودکار از Wikidata ----
      const bookMatch = pathname.match(/^\/api\/films\/([^/]+)\/book-adaptation$/)
      if (method === 'GET' && bookMatch) {
        try {
          const film = await db.prepare('SELECT * FROM films WHERE id = ?').bind(bookMatch[1]).first()
          if (!film) return json({ basedOnBook: null, bookAuthor: null }, 200, corsHeaders)
          const resolved = await resolveBookAdaptation(db, env, film)
          return json(resolved || { basedOnBook: null, bookAuthor: null }, 200, corsHeaders)
        } catch (e) {
          return json({ basedOnBook: null, bookAuthor: null, error: String(e) }, 200, corsHeaders)
        }
      }

      // ---- GET /api/collections — همه‌ی مجموعه‌هایی که حداقل یه فیلمشون تو آرشیو هست ----
      if (method === 'GET' && pathname === '/api/collections') {
        try {
          const result = await db
            .prepare(
              `SELECT collectionId, collectionName, collectionPoster, COUNT(*) as ownedCount
               FROM films WHERE collectionId IS NOT NULL AND collectionId != ''
               GROUP BY collectionId ORDER BY ownedCount DESC, collectionName ASC`
            )
            .all()
          return json(result.results || [], 200, corsHeaders)
        } catch (e) {
          return json([], 200, corsHeaders)
        }
      }

      // ---- GET /api/cinema-news (بخش «اخبار سینما» توی صفحه‌ی اصلی: تولدهای
      // امروزِ اهالی کالکشن + فیلم/سریال‌های در راهِ اونا + تریلرهای تازه‌ی
      // هالیوود. سه بخش موازی fetch می‌شن، هرکدوم جدا کش می‌شن. ----
      // ---- GET /api/tmdb-director?id=X&type=movie|tv (فقط برای دکمه‌ی Order وقتی
      // خودِ آیتم کارگردان رو از قبل نداره — یه lookup سبک و لحظه‌ای) ----
      if (method === 'GET' && pathname === '/api/tmdb-director') {
        const tmdbId = url.searchParams.get('id')
        const mediaType = url.searchParams.get('type') === 'tv' ? 'tv' : 'movie'
        if (!tmdbId || !env.TMDB_API_KEY) return json({ director: null }, 200, corsHeaders)
        try {
          const tmdbKey = env.TMDB_API_KEY
          async function tmdbGet(path) {
            const attempts = [
              { url: `https://api.themoviedb.org/3${path}?api_key=${encodeURIComponent(tmdbKey)}`, headers: { accept: 'application/json' } },
              { url: `https://api.themoviedb.org/3${path}`, headers: { Authorization: `Bearer ${tmdbKey}`, accept: 'application/json' } },
            ]
            for (const a of attempts) {
              try {
                const res = await fetch(a.url, { headers: a.headers })
                if (res.ok) return await res.json()
              } catch {}
            }
            return null
          }
          const credits = await tmdbGet(`/${mediaType}/${tmdbId}/credits`)
          const crew = credits?.crew || []
          const director =
            crew.find((c) => c.job === 'Director')?.name ||
            (mediaType === 'tv' ? crew.find((c) => c.job === 'Series Director' || c.department === 'Directing')?.name : null) ||
            null
          return json({ director }, 200, corsHeaders)
        } catch (e) {
          return json({ director: null }, 200, corsHeaders)
        }
      }

      // ---- لیست سفارش (Order List) — عناوینی که از دکمه‌ی Order اضافه شدن ----
      // ---- GET /api/debug/checks — تست سریع سلامت هرکدوم از سرویس‌های بیرونی
      // (OMDb, TMDB, Letterboxd) که پیشنهادهای کارگردان بهشون وابسته‌ست. فقط
      // برای لاگین‌شده‌ها، صرفاً تشخیصیه و بعد از رفع مشکل قابل حذفه. ----
      // ---- GET /api/image-proxy?url=... — تصاویری که مستقیم رو مرورگر کاربر
      // بلوکه (مثلاً image.tmdb.org که از بعضی شبکه‌ها/ایران بدون VPN باز نمی‌شه)
      // رو از سمت Worker می‌گیره و برمی‌گردونه، چون خودِ Workers بهشون دسترسی داره.
      // فقط دامنه‌های شناخته‌شده و امن (TMDB, Wikipedia/Wikimedia) مجازن.
      // ---- GET /api/usage-stats (admin) — تاریخچه‌ی ۳۰ روز اخیر مصرف API ----
      if (method === 'GET' && pathname === '/api/usage-stats') {
        const denied = requireAdmin()
        if (denied) return denied
        const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        const result = await db
          .prepare('SELECT date, service, count FROM api_usage_daily WHERE date >= ? ORDER BY date ASC')
          .bind(cutoff)
          .all()
        return json({ rows: result.results || [], omdbDailyLimit: 1000 }, 200, corsHeaders)
      }

      if (method === 'GET' && pathname === '/api/debug/checks') {
        const denied = requireEditAccess()
        if (denied) return denied

        const out = { omdb: null, tmdb: null, letterboxd: null, usage: null }

        try {
          const today = new Date().toISOString().slice(0, 10)
          const usageRes = await db.prepare('SELECT service, count FROM api_usage_daily WHERE date = ?').bind(today).all()
          const OMDB_DAILY_LIMIT = 1000
          const rows = usageRes.results || []
          const omdbCount = rows.find((r) => r.service === 'omdb')?.count || 0
          out.usage = {
            date: today,
            omdb: {
              count: omdbCount,
              limit: OMDB_DAILY_LIMIT,
              remaining: Math.max(0, OMDB_DAILY_LIMIT - omdbCount),
              warning: omdbCount >= OMDB_DAILY_LIMIT * 0.8,
            },
          }
        } catch (e) {
          out.usage = { error: String(e) }
        }

        try {
          const res = await fetch(`https://www.omdbapi.com/?apikey=${env.OMDB_API_KEY}&t=Mean%20Streets&y=1973&type=movie`, {
            signal: AbortSignal.timeout(8000),
          })
          const data = await res.json().catch(() => null)
          out.omdb = { httpStatus: res.status, keyPresent: !!env.OMDB_API_KEY, body: data }
        } catch (e) {
          out.omdb = { error: String(e), keyPresent: !!env.OMDB_API_KEY }
        }

        try {
          const tmdbKey = env.TMDB_API_KEY
          // مثل tmdbFind تو /api/link-lookup، هر دو نوع کلید TMDB رو امتحان می‌کنیم —
          // کلید کلاسیک v3 (api_key تو URL) و توکن جدید v4 Read Access (هدر Bearer).
          // قبلاً فقط v3 تست می‌شد، برای همین یه توکن معتبر v4 اشتباهی «نامعتبر» نشون می‌داد.
          const attempts = [
            { url: `https://api.themoviedb.org/3/search/person?query=Martin%20Scorsese&api_key=${encodeURIComponent(tmdbKey || '')}`, headers: { accept: 'application/json' } },
            { url: 'https://api.themoviedb.org/3/search/person?query=Martin%20Scorsese', headers: { Authorization: `Bearer ${tmdbKey}`, accept: 'application/json' } },
          ]
          let best = null
          for (const attempt of attempts) {
            const res = await fetch(attempt.url, { headers: attempt.headers, signal: AbortSignal.timeout(8000) })
            const data = await res.json().catch(() => null)
            const attemptResult = { httpStatus: res.status, resultCount: data?.results?.length ?? null, error: data?.status_message || null }
            if (res.ok) { best = attemptResult; break }
            if (!best) best = attemptResult
          }
          out.tmdb = { keyPresent: !!tmdbKey, ...best }
        } catch (e) {
          out.tmdb = { error: String(e), keyPresent: !!env.TMDB_API_KEY }
        }

        try {
          const res = await fetch('https://letterboxd.com/film/mean-streets/', {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CinefilioArchive/1.0; personal film archive app)' },
          })
          const html = res.ok ? await res.text() : ''
          const match = html.match(/name="twitter:data2"\s+content="([\d.]+)\s+out of 5"/)
          out.letterboxd = { httpStatus: res.status, ratingFound: match ? parseFloat(match[1]) : null }
        } catch (e) {
          out.letterboxd = { error: String(e) }
        }

        return json(out, 200, corsHeaders)
      }

      // ---- GET /api/audit-log — تاریخچه‌ی تغییرات (کی چی رو کی تغییر داد) ----
      if (method === 'GET' && pathname === '/api/audit-log') {
        const denied = requireAdmin()
        if (denied) return denied
        const rows = await readAudit(db, url.searchParams)
        return json(rows, 200, { ...corsHeaders, 'Cache-Control': 'private, no-store' })
      }

      // ---- فهرست سفارش: هر کاربر فقط فهرست شخصی خودش (userId) رو می‌بینه/می‌سازه/پاک می‌کنه.
      // ردیف‌های قدیمی (userId=NULL) فقط با scope=legacy و فقط برای مدیر در دسترسن. ----
      if (pathname === '/api/order-list' || pathname.startsWith('/api/order-list/')) {
        const denied = requireAuth()
        if (denied) return denied
        const legacy = url.searchParams.get('scope') === 'legacy'
        if (legacy) {
          const adminDenied = requireAdmin()
          if (adminDenied) return adminDenied
        }
        const noStore = { ...corsHeaders, 'Cache-Control': 'private, no-store' }
        const ownerClause = legacy ? 'userId IS NULL' : 'userId = ?'
        const ownerArgs = legacy ? [] : [currentUser.id]

        if (method === 'GET' && pathname === '/api/order-list') {
          try {
            const result = await db
              .prepare(`SELECT * FROM order_list WHERE ${ownerClause} ORDER BY addedAt DESC`)
              .bind(...ownerArgs)
              .all()
            return json(result.results || [], 200, noStore)
          } catch (e) {
            return json([], 200, noStore)
          }
        }

        if (method === 'POST' && pathname === '/api/order-list') {
          if (legacy) return json({ error: 'The legacy list is read-only' }, 405, corsHeaders)
          try {
            const body = await request.json()
            const title = (body.title || '').trim()
            if (!title) return json({ error: 'title is required' }, 400, corsHeaders)
            // اگه از قبل تو فهرست همین کاربر هست دوباره اضافه نکن
            const existing = await db
              .prepare('SELECT id FROM order_list WHERE userId = ? AND LOWER(title) = ?')
              .bind(currentUser.id, title.toLowerCase())
              .first()
            if (existing) return json({ id: existing.id, alreadyExists: true }, 200, noStore)
            const id = crypto.randomUUID()
            await db
              .prepare('INSERT INTO order_list (id, title, releaseDate, source, director, userId) VALUES (?, ?, ?, ?, ?, ?)')
              .bind(id, title, body.releaseDate || null, body.source || null, body.director || null, currentUser.id)
              .run()
            return json({ id, alreadyExists: false }, 200, noStore)
          } catch (e) {
            return json({ error: 'Failed to add to order list' }, 500, corsHeaders)
          }
        }

        if (method === 'DELETE' && pathname.startsWith('/api/order-list/')) {
          // فهرست شخصی: فقط ردیف‌های خود کاربر. فهرست قدیمی: فقط مدیر (بالا چک شده) و فقط ردیف‌های userId=NULL
          const id = pathname.split('/').pop()
          try {
            await db.prepare(`DELETE FROM order_list WHERE id = ? AND ${ownerClause}`).bind(id, ...ownerArgs).run()
            return json({ ok: true }, 200, noStore)
          } catch (e) {
            return json({ error: 'Failed to remove' }, 500, corsHeaders)
          }
        }
      }

      // ---- هنرمندهای دنبال‌شده (کارگردان/بازیگر) ----
      if (method === 'GET' && pathname === '/api/followed') {
        try {
          const result = await db.prepare('SELECT * FROM followed_people ORDER BY addedAt DESC').all()
          return json(result.results || [], 200, corsHeaders)
        } catch (e) {
          return json([], 200, corsHeaders)
        }
      }

      if (method === 'POST' && pathname === '/api/followed') {
        const denied = requireEditAccess()
        if (denied) return denied
        try {
          const body = await request.json()
          const name = (body.name || '').trim()
          if (!name) return json({ error: 'name is required' }, 400, corsHeaders)
          await db
            .prepare('INSERT INTO followed_people (name, type, photo) VALUES (?, ?, ?) ON CONFLICT(name) DO NOTHING')
            .bind(name, body.type || null, body.photo || null)
            .run()
          return json({ ok: true }, 200, corsHeaders)
        } catch (e) {
          return json({ error: 'Failed to follow' }, 500, corsHeaders)
        }
      }

      if (method === 'DELETE' && pathname.startsWith('/api/followed/')) {
        const denied = requireEditAccess()
        if (denied) return denied
        const name = decodeURIComponent(pathname.split('/').pop())
        try {
          await db.prepare('DELETE FROM followed_people WHERE name = ?').bind(name).run()
          return json({ ok: true }, 200, corsHeaders)
        } catch (e) {
          return json({ error: 'Failed to unfollow' }, 500, corsHeaders)
        }
      }

      // ---- لینک‌های مصاحبه‌ی دستی برای هر هنرمند (ذخیره روی people_photos) ----
      if (method === 'POST' && pathname === '/api/interview-links') {
        const denied = requireEditAccess()
        if (denied) return denied
        try {
          const body = await request.json()
          const name = (body.name || '').trim()
          if (!name) return json({ error: 'name is required' }, 400, corsHeaders)
          const links = Array.isArray(body.links) ? body.links : []
          const existing = await db.prepare('SELECT name FROM people_photos WHERE name = ?').bind(name).first()
          if (existing) {
            await db.prepare('UPDATE people_photos SET interviewLinks = ? WHERE name = ?').bind(JSON.stringify(links), name).run()
          } else {
            await db.prepare('INSERT INTO people_photos (name, interviewLinks) VALUES (?, ?)').bind(name, JSON.stringify(links)).run()
          }
          return json({ ok: true }, 200, corsHeaders)
        } catch (e) {
          return json({ error: 'Failed to save interview links' }, 500, corsHeaders)
        }
      }

      // ---- GET /api/acclaimed-unseen (فیلم‌های پرامتیاز TMDB که تو آرشیو نیستن) ----
      if (method === 'GET' && pathname === '/api/acclaimed-unseen') {
        try {
          if (!env.TMDB_API_KEY) return json([], 200, corsHeaders)
          const ACCLAIMED_CACHE_KEY = 'acclaimedcache:v1'
          if (env.BACKUPS) {
            try {
              const cached = await env.BACKUPS.get(ACCLAIMED_CACHE_KEY, 'json')
              if (cached) return json(cached, 200, corsHeaders)
            } catch {}
          }
          const tmdbKey = env.TMDB_API_KEY
          const existingRows = await db.prepare('SELECT LOWER(TRIM(REPLACE(title, char(8217), char(39)))) AS t, year FROM films').all()
          const existingKeys = new Set((existingRows.results || []).map((r) => `${r.t}::${r.year || ''}`))
          const acclaimed = []
          for (let page = 1; page <= 2 && acclaimed.length < 20; page++) {
            const res = await tmdbFetch(`https://api.themoviedb.org/3/movie/top_rated?api_key=${tmdbKey}&page=${page}`, env)
            if (!res.ok) break
            const data = await res.json()
            for (const m of data.results || []) {
              const title = (m.title || '').toLowerCase().trim().replace(/\u2019/g, "'")
              const year = m.release_date ? Number(m.release_date.slice(0, 4)) : null
              if (existingKeys.has(`${title}::${year || ''}`)) continue
              acclaimed.push({
                tmdbId: m.id,
                title: m.title,
                year,
                rating: m.vote_average,
                votes: m.vote_count,
                poster: m.poster_path ? `https://image.tmdb.org/t/p/w300${m.poster_path}` : null,
              })
              if (acclaimed.length >= 20) break
            }
          }
          if (env.BACKUPS) {
            try { await env.BACKUPS.put(ACCLAIMED_CACHE_KEY, JSON.stringify(acclaimed), { expirationTtl: 21600 }) } catch {}
          }
          return json(acclaimed, 200, corsHeaders)
        } catch (e) {
          return json([], 200, corsHeaders)
        }
      }

      // ---- GET /api/tmdb-backdrops?title=X&year=Y&type=movie|tv (عکس‌های پشت‌صحنه/استیل) ----
      if (method === 'GET' && pathname === '/api/tmdb-backdrops') {
        try {
          if (!env.TMDB_API_KEY) return json({ backdrops: [] }, 200, corsHeaders)
          const tmdbKey = env.TMDB_API_KEY
          const title = url.searchParams.get('title')
          const year = url.searchParams.get('year')
          const type = url.searchParams.get('type') === 'series' || url.searchParams.get('type') === 'tv' ? 'tv' : 'movie'
          if (!title) return json({ backdrops: [] }, 200, corsHeaders)
          const searchUrl = `https://api.themoviedb.org/3/search/${type}?api_key=${tmdbKey}&query=${encodeURIComponent(title)}${year ? `&year=${year}` : ''}`
          const searchRes = await tmdbFetch(searchUrl, env)
          if (!searchRes.ok) return json({ backdrops: [] }, 200, corsHeaders)
          const searchData = await searchRes.json()
          const hit = (searchData.results || [])[0]
          if (!hit) return json({ backdrops: [] }, 200, corsHeaders)
          const res = await tmdbFetch(`https://api.themoviedb.org/3/${type}/${hit.id}/images?api_key=${tmdbKey}`, env)
          if (!res.ok) return json({ backdrops: [] }, 200, corsHeaders)
          const data = await res.json()
          const backdrops = (data.backdrops || [])
            .slice(0, 12)
            .map((b) => `https://image.tmdb.org/t/p/w780${b.file_path}`)
          return json({ backdrops }, 200, corsHeaders)
        } catch (e) {
          return json({ backdrops: [] }, 200, corsHeaders)
        }
      }

      if (method === 'GET' && pathname === '/api/cinema-news') {
        // لندینگ فقط شش فیلم و نام متولدین امروز را لازم دارد؛ منتظر ترجمه و تقویم جشنواره‌ها نمی‌مانیم.
        if (url.searchParams.get('preview') === '1') {
          // متولدین روزی یک بار از ویکی‌دیتا میان و کنده؛ اگه تو کش نبود صفحه بیشتر از ۲ ثانیه معطل نمی‌شه
          const bornReady = fetchBornTodayGeneral(db).catch(() => [])
          ctx?.waitUntil?.(bornReady)
          const [upcoming, born] = await Promise.all([
            fetchGeneralUpcoming(db, env),
            Promise.race([bornReady, new Promise((done) => setTimeout(done, 2000, []))]),
          ])
          const movies = Array.isArray(upcoming?.movies) ? upcoming.movies.slice(0, 6) : []
          return json({ generalUpcoming: { movies }, bornTodayGeneral: (Array.isArray(born) ? born : []).slice(0, 12).map((p) => ({ name: p.name })) }, 200, corsHeaders)
        }
        try {
          // مهمون‌ها (لندینگ پیش از لاگین) فقط بخش‌های عمومی (TMDB/RSS) رو
          // می‌بینن — تولدهای «کالکشن شما» و «در راه (کالکشن شما)» چون از
          // جدول films خودِ کاربر میان، فقط برای کاربر لاگین‌شده حساب می‌شن.
          const [birthdays, upcoming, trailers, headlines, headlinesFa, generalUpcoming, trending, trendingPeople, bornTodayGeneralRaw, festivals] =
            await Promise.all([
              currentUser ? fetchTodaysBirthdays(db) : Promise.resolve([]),
              currentUser ? fetchUpcomingFromCollection(db, env) : Promise.resolve([]),
              fetchTrendingTrailers(db, env),
              fetchCinemaHeadlines(db),
              fetchCinemaHeadlinesFa(db),
              fetchGeneralUpcoming(db, env),
              fetchTrendingAndBoxOffice(db, env),
              fetchTrendingPeople(db, env),
              fetchBornTodayGeneral(db),
              fetchFestivalCalendar(db),
            ])
          // اونایی که تو «تولدهای امروزِ کالکشن» هستن رو از لیست عمومی حذف کن که یه
          // آدم دوبار نیاد. birthdays فقط از people_photos (کشِ PersonModal) میاد،
          // پس ممکنه یه نفر تو آرشیو باشه ولی صفحه‌ش هنوز باز نشده و اونجا نباشه —
          // برای همین برای بقیه‌ی لیست عمومی هم مستقیم تو films چک می‌کنیم که واقعاً
          // تو آرشیو نیستن، نه فقط تو کشِ عکس.
          const collectionNames = new Set(birthdays.map((b) => b.name.toLowerCase()))
          const bornTodayGeneral = []
          // مهمون‌ها به films خودِ کاربر دسترسی ندارن، پس این چک اصلاً براشون
          // اجرا نمی‌شه — همه‌ی bornTodayGeneralRaw همون‌طوری برمی‌گرده.
          let inCollection = {}
          if (currentUser) {
            try {
              inCollection = await findPeopleInCollection(db, bornTodayGeneralRaw.map((p) => p.name))
            } catch {}
          }
          for (const p of bornTodayGeneralRaw) {
            const nameLower = p.name.toLowerCase()
            if (collectionNames.has(nameLower)) continue
            const hit = inCollection[nameLower]
            if (hit) {
              birthdays.push({ name: p.name, photo: p.photo || null, age: p.age, films: hit.films })
              collectionNames.add(nameLower)
            } else {
              bornTodayGeneral.push(p)
            }
          }

          // برای نمایش «آخرین بروزرسانی» بالای بخش اخبار
          let newsUpdatedAt = null
          try {
            const newsMeta = await db
              .prepare("SELECT fetchedAt FROM cinema_news_cache WHERE key IN ('headlines','headlines_fa') ORDER BY fetchedAt DESC LIMIT 1")
              .first()
            newsUpdatedAt = newsMeta?.fetchedAt || null
          } catch {}

          return json(
            { birthdays, upcoming, trailers, headlines, headlinesFa, generalUpcoming, trending, trendingPeople, bornTodayGeneral, newsUpdatedAt, festivals },
            200,
            corsHeaders
          )
        } catch (e) {
          return json(
            {
              birthdays: [],
              upcoming: [],
              trailers: [],
              headlines: [],
              headlinesFa: [],
              generalUpcoming: { movies: [], series: [] },
              trending: { trendingMoviesWeek: [], trendingSeriesWeek: [], popularMonth: [], boxOffice: [] },
              trendingPeople: [],
              bornTodayGeneral: [],
              festivals: [],
            },
            200,
            corsHeaders
          )
        }
      }

      // ---- GET /api/letterboxd-rating (fetch Letterboxd average rating + votes, cached on the film row) ----
      if (method === 'GET' && pathname === '/api/letterboxd-rating') {
        const filmId = (url.searchParams.get('filmId') || '').trim()
        if (!filmId) return json({ letterboxdRating: null, letterboxdVotes: null }, 200, corsHeaders)

        try {
          const row = await db.prepare('SELECT id, title, year, letterboxdRating, letterboxdVotes FROM films WHERE id = ?').bind(filmId).first()
          if (!row) return json({ letterboxdRating: null, letterboxdVotes: null }, 200, corsHeaders)
          if (row.letterboxdRating != null) {
            return json({ letterboxdRating: row.letterboxdRating, letterboxdVotes: row.letterboxdVotes }, 200, corsHeaders)
          }

          const result = await fetchLetterboxdRating(row.title, row.year)
          if (result != null) {
            await db.prepare('UPDATE films SET letterboxdRating = ?, letterboxdVotes = ? WHERE id = ?')
              .bind(result.rating, result.count, filmId).run()
          }
          return json(
            { letterboxdRating: result?.rating ?? null, letterboxdVotes: result?.count ?? null },
            200,
            corsHeaders
          )
        } catch (e) {
          return json({ letterboxdRating: null, letterboxdVotes: null }, 200, corsHeaders)
        }
      }

      // ---- POST /api/films/poster-color-batch — { colors: [{id, color}] } ----
      if (method === 'POST' && pathname === '/api/films/poster-color-batch') {
        const denied = requireEditAccess()
        if (denied) return denied
        let body = {}
        try {
          body = await request.json()
        } catch {
          return json({ error: 'Invalid request body' }, 400, corsHeaders)
        }
        const colors = Array.isArray(body.colors) ? body.colors : []
        let updated = 0
        for (const c of colors) {
          if (!c || !c.id) continue
          // color=='' یعنی این پوستر قابل خوندن نبود (CORS یا خطای لود) —
          // بازم ثبتش می‌کنیم (رشته‌ی خالی، نه NULL) که دیگه هر دفعه دوباره
          // امتحانش نکنیم؛ getSpineColor خودش رشته‌ی خالی رو نادیده می‌گیره.
          await db.prepare('UPDATE films SET posterColor = ? WHERE id = ?').bind(c.color || '', c.id).run()
          updated++
        }
        return json({ success: true, updated }, 200, corsHeaders)
      }

      // ---- POST /api/shelf/fill (assign the next N alphabetically-sorted,
      // not-yet-shelved physical films — starting at/after startTitle — to a
      // given closet/row/shelf). Sorting ignores a leading "The", matching
      // the same convention used by the bookshelf display itself. ----
      // ---- POST /api/shelf/fill {closet,row,shelf,startTitle,count,dryRun}
      // فیلم‌های فیزیکیِ بی‌آدرس رو به ترتیب الفبا از startTitle (یه اسم، یه حرف
      // مثل «B»، یا «#» یعنی از اول) برمی‌داره و تا count جای قفسه (هر نسخه یه
      // جا) تو اون بخش می‌ذاره — بدون رد شدن از ظرفیت باقی‌مونده‌ی بخش. dryRun
      // فقط پیش‌نمایش برمی‌گردونه. ----
      if (method === 'POST' && pathname === '/api/shelf/fill') {
        const denied = requireEditAccess()
        if (denied) return denied
        let body = {}
        try {
          body = await request.json()
        } catch {
          return json({ error: 'Invalid request body' }, 400, corsHeaders)
        }
        const closet = (body.closet ?? '').toString().trim()
        const row = (body.row ?? '').toString().trim()
        const shelf = (body.shelf ?? '').toString().trim()
        const startTitle = (body.startTitle ?? '').toString().trim()
        const count = parseInt(body.count, 10)
        const dryRun = body.dryRun === true
        if (!closet || !row || !shelf) return json({ error: 'closet, row and shelf are required' }, 400, corsHeaders)
        if (!startTitle) return json({ error: 'startTitle is required' }, 400, corsHeaders)
        if (!Number.isFinite(count) || count < 1) return json({ error: 'count must be a positive number' }, 400, corsHeaders)

        // همون کلید/ترتیب سمت مرورگر (src/utils/shelfOrder.js): بدون accent و «The»، مقایسه‌ی کاراکتری
        const sortKey = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the\s+/, '')
        const cmpKey = (x, y) => (x < y ? -1 : x > y ? 1 : 0)
        const byTitle = (a, b) => cmpKey(sortKey(a.title), sortKey(b.title))

        const { results: unassigned } = await db
          .prepare(
            `SELECT id, title, copies FROM films
             WHERE mediaType != 'digital'
               AND COALESCE(itemType, '') != 'series' -- سریال‌ها جای جدا دارن
               AND (closet IS NULL OR closet = '')`
          )
          .all()

        unassigned.sort(byTitle)
        // «#» یعنی از اولِ لیست (عنوان‌های عددی/علامت‌دار قبل از A میان)
        const startIdx =
          startTitle === '#'
            ? unassigned.length
              ? 0
              : -1
            : unassigned.findIndex((f) => cmpKey(sortKey(f.title), sortKey(startTitle)) >= 0)
        if (startIdx === -1) {
          return json({ error: `No unassigned film found alphabetically at or after "${startTitle}"` }, 404, corsHeaders)
        }

        const copiesOf = (f) => (Number(f.copies) > 0 ? Number(f.copies) : 1)
        const capRes = await db
          .prepare(
            'SELECT SUM(CASE WHEN COALESCE(copies, 1) <= 0 THEN 1 ELSE COALESCE(copies, 1) END) as total FROM films WHERE closet = ? AND row = ? AND shelf = ?'
          )
          .bind(closet, row, shelf)
          .first()
        const existingCopies = Number(capRes?.total || 0)
        const capacity = await capacityFor(closet, shelf)
        const free = Math.max(0, capacity - existingCopies)
        const slots = Math.min(count, free)
        if (!slots) {
          return json({ error: `C${closet} R${row} S${shelf} is full (${existingCopies}/${capacity} copies)` }, 400, corsHeaders)
        }

        // count یعنی تعداد جای خالیِ فیزیکی روی قفسه (اسپاین‌ها)، نه تعداد
        // عنوان — یه فیلم با copies=3 سه تا اسپاین اشغال می‌کنه. یه فیلم هیچ‌وقت
        // نصفه تو یه بخش و نصفه تو بخش بعد نمی‌ره.
        const batch = []
        let slotsUsed = 0
        for (let i = startIdx; i < unassigned.length; i++) {
          const copies = copiesOf(unassigned[i])
          if (slotsUsed + copies > slots) break
          batch.push({ ...unassigned[i], copies })
          slotsUsed += copies
        }
        if (!batch.length) {
          return json({ error: 'The next film has more copies than the space left in this section' }, 400, corsHeaders)
        }

        if (!dryRun) {
          // D1 حداکثر ۱۰۰ پارامتر در هر کوئری قبول می‌کنه
          const stmts = []
          for (let k = 0; k < batch.length; k += 90) {
            const chunk = batch.slice(k, k + 90).map((f) => f.id)
            stmts.push(
              db
                .prepare(`UPDATE films SET closet = ?, row = ?, shelf = ?, updatedAt = datetime('now') WHERE id IN (${chunk.map(() => '?').join(',')})`)
                .bind(closet, row, shelf, ...chunk)
            )
          }
          await db.batch(stmts)
        }

        const next = unassigned[startIdx + batch.length] || null
        return json(
          {
            success: true,
            dryRun,
            assigned: batch.length,
            slotsUsed,
            capacity,
            existingCopies,
            cappedByCapacity: count > free,
            firstTitle: batch[0].title,
            lastTitle: batch[batch.length - 1].title,
            titles: batch.map((f) => ({ id: f.id, title: f.title, copies: f.copies })),
            nextTitle: next ? next.title : null,
            remainingAfter: unassigned.length - (startIdx + batch.length),
          },
          200,
          corsHeaders
        )
      }

      // ---- POST /api/letterboxd-sync (pull the user's own diary entries/reviews
      // from their public Letterboxd RSS feed and attach them to matching films) ----
      // محدودیت مهم: فید RSS لترباکس فقط ~۵۰ ورودی آخر دیاری رو می‌ده، نه کل
      // تاریخچه؛ هر بار sync فقط همین اواخر رو چک می‌کنه.
      if (method === 'POST' && pathname === '/api/letterboxd-sync') {
        const denied = requireEditAccess()
        if (denied) return denied
        let body = {}
        try {
          body = await request.json()
        } catch {
          return json({ error: 'Invalid request body' }, 400, corsHeaders)
        }
        const username = (body.username || '').trim().replace(/^@/, '')
        if (!username) return json({ error: 'Letterboxd username is required' }, 400, corsHeaders)

        let xml
        try {
          const res = await fetch(`https://letterboxd.com/${encodeURIComponent(username)}/rss/`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CinefilioArchive/1.0)' },
          })
          if (!res.ok) return json({ error: `Letterboxd username not found or feed unavailable (${res.status})` }, 400, corsHeaders)
          xml = await res.text()
        } catch {
          return json({ error: 'Failed to connect to Letterboxd' }, 502, corsHeaders)
        }

        const entries = parseLetterboxdRss(xml)
        let matched = 0
        let unmatched = 0
        for (const entry of entries) {
          if (!entry.filmTitle) continue
          const row = await db
            .prepare(
              `SELECT id, myRating, personalReview FROM films
               WHERE mediaType != 'digital' AND itemType != 'series' AND LOWER(title) = ?
               AND (year IS ? OR year = ?)`
            )
            .bind(entry.filmTitle.trim().toLowerCase(), entry.filmYear ?? null, entry.filmYear ?? null)
            .first()
          if (!row) {
            unmatched++
            continue
          }
          matched++
          const updates = []
          const values = []
          if (entry.reviewText) {
            updates.push('personalReview = ?')
            values.push(entry.reviewText)
          }
          if (entry.link) {
            updates.push('personalReviewUrl = ?')
            values.push(entry.link)
          }
          if (entry.watchedDate) {
            updates.push('personalReviewDate = ?')
            values.push(entry.watchedDate)
          }
          if (entry.memberRating != null && (row.myRating == null || row.myRating === 0)) {
            updates.push('myRating = ?')
            values.push(Math.round(entry.memberRating))
          }
          if (!updates.length) continue
          values.push(row.id)
          await db.prepare(`UPDATE films SET ${updates.join(', ')} WHERE id = ?`).bind(...values).run()
        }

        return json({ processed: entries.length, matched, unmatched }, 200, corsHeaders)
      }

      // ---- GET /api/template (downloadable Excel template) ----
      if (method === 'GET' && pathname === '/api/template') {
        const ws = XLSX.utils.aoa_to_sheet([
          ['Title', 'Shelf', 'Row', 'Director', 'Cast', 'Year', 'Genre', 'Rating', 'Runtime', 'Country', 'Synopsis', 'Poster URL', 'Original Title'],
          ['Example: The Godfather', 'A', '3', 'Francis Ford Coppola', 'Marlon Brando, Al Pacino', '1972', 'Crime, Drama', '9.2', '175', 'USA', 'Story of the Corleone crime family', 'https://example.com/poster.jpg', 'The Godfather'],
        ])
        const wb = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(wb, ws, 'Films')
        const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: false })
        return new Response(buf, {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': 'attachment; filename="film-archive-template.xlsx"',
          },
        })
      }

      // ---- POST /api/films/scan-photo (عکس از قفسه/جلد بلوری‌ها، تشخیص
      // عنوان‌ها با Cloudflare Workers AI — مستقیم روی زیرساخت خود Cloudflare
      // اجرا می‌شه (نه یه fetch بیرونی به یه شرکت دیگه)، پس محدودیت جغرافیایی
      // ندارد. فقط لیست {title, year} برمی‌گردونه؛ افزودن واقعی فیلم‌ها با
      // POST /api/films معمولی (که خودش enrich می‌کنه) انجام می‌شه ----
      if (method === 'POST' && pathname === '/api/films/scan-photo') {
        const denied = requireEditAccess()
        if (denied) return denied
        if (!env.AI) {
          return json({ error: 'AI binding not configured on the Worker' }, 400, corsHeaders)
        }
        const body = await request.json().catch(() => ({}))
        const { image, mediaType: imgMediaType } = body
        if (!image || typeof image !== 'string') {
          return json({ error: 'image (base64) is required' }, 400, corsHeaders)
        }
        // ورودی ممکنه data URL کامل باشه (data:image/jpeg;base64,....) یا فقط
        // خود base64؛ هر دو رو پشتیبانی می‌کنیم.
        let mediaType = imgMediaType || 'image/jpeg'
        let base64Data = image
        const dataUrlMatch = image.match(/^data:([^;]+);base64,(.*)$/s)
        if (dataUrlMatch) {
          mediaType = dataUrlMatch[1]
          base64Data = dataUrlMatch[2]
        }
        const dataUrl = `data:${mediaType};base64,${base64Data}`
        const prompt = `این عکسی از چند تا جلد یا لبه‌ی بلوری/دی‌وی‌دی روی هم یا کنار همه.
فقط عنوان‌هایی که واقعاً و به‌وضوح تو همین عکس می‌بینی رو لیست کن — هرگز عنوانی رو از خودت نساز یا حدس نزن،
و هیچ عنوانی رو بیشتر از یه‌بار تکرار نکن. تعداد آیتم‌های لیست باید دقیقاً برابر با تعداد جلد/باکسی باشه که تو عکس می‌بینی، نه بیشتر.
فقط یه آبجکت JSON خالص برگردون، بدون هیچ توضیح یا Markdown، دقیقاً به این فرمت:
{"films":[{"title":"Original English Title","year":1999}]}
اگه سال رو مطمئن نیستی، year رو null بذار. عنوان رو به همون زبان اصلی/انگلیسی روی جلد بنویس، نه ترجمه.
اگه یه عنوان کامل خونا نیست یا نامشخصه، از لیست حذفش کن.`

        let aiData
        try {
          aiData = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: prompt },
                  { type: 'image_url', image_url: { url: dataUrl } },
                ],
              },
            ],
            max_tokens: 3000,
            temperature: 0.2,
          })
        } catch (e) {
          return json({ error: `Workers AI error: ${e.message}` }, 502, corsHeaders)
        }
        // aiData.response معمولاً رشته است، ولی گاهی مدل یه object/array
        // برمی‌گردونه (بسته به نسخه‌ی مدل) — این حالت رو هم پوشش می‌دیم
        let rawResponse = aiData.response
        if (typeof rawResponse !== 'string') {
          rawResponse = rawResponse == null ? '' : JSON.stringify(rawResponse)
        }
        const raw = rawResponse.trim().replace(/^```json\s*|\s*```$/g, '')
        let parsed
        try {
          parsed = JSON.parse(raw)
        } catch {
          // مدل گاهی متن اضافه دور JSON می‌ذاره؛ سعی می‌کنیم فقط بخش {...} رو دربیاریم
          const match = raw.match(/\{[\s\S]*\}/)
          if (match) {
            try {
              parsed = JSON.parse(match[0])
            } catch {
              // ممکنه به‌خاطر محدودیت max_tokens وسط آرایه بریده شده باشه — سعی
              // می‌کنیم تا آخرین آبجکت کامل رو نگه داریم و JSON رو ببندیم
              const lastComplete = match[0].lastIndexOf('},')
              if (lastComplete > -1) {
                try {
                  parsed = JSON.parse(match[0].slice(0, lastComplete + 1) + ']}')
                } catch {}
              }
            }
          }
        }
        if (!parsed) {
          return json({ error: 'Could not parse titles from the photo — try a clearer/closer shot, or fewer covers per photo' }, 502, corsHeaders)
        }
        const detected = Array.isArray(parsed) ? parsed : parsed.films
        if (!Array.isArray(detected)) {
          return json({ error: 'Unexpected response format from Workers AI' }, 502, corsHeaders)
        }
        const cleaned = detected
          .map((d) => ({
            title: String(d.title || '').trim(),
            year: d.year ? parseInt(d.year, 10) || null : null,
          }))
          .filter((d) => d.title)
        // dedupe (case-insensitive عنوان+سال) و سقف منطقی — اگه مدل توهم زده
        // باشه و صدها ردیف ساخته باشه، بیش از این تعداد قابل قبول برای یه
        // عکس نیست
        const seen = new Set()
        const deduped = []
        for (const f of cleaned) {
          const key = `${f.title.toLowerCase()}::${f.year || ''}`
          if (seen.has(key)) continue
          seen.add(key)
          deduped.push(f)
          if (deduped.length >= 60) break
        }
        return json({ films: deduped }, 200, corsHeaders)
      }

      // ---- POST /api/import (Excel import) ----
      if (method === 'POST' && pathname === '/api/import') {
        const denied = requireEditAccess()
        if (denied) return denied
        const form = await request.formData()
        const file = form.get('file')
        if (!file || typeof file.arrayBuffer !== 'function') {
          return json({ error: 'No file uploaded' }, 400, corsHeaders)
        }
        const buffer = await file.arrayBuffer()
        if (!buffer || buffer.byteLength === 0) {
          return json({ error: 'No file uploaded' }, 400, corsHeaders)
        }

        const wb = XLSX.read(buffer, { type: 'array' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' })
        if (!rows.length) return json({ error: 'File is empty' }, 400, corsHeaders)

        const imported = rows.map((r, i) => rowToFilm(r, i))

        // کل آرشیو رو یه بار می‌خونیم و تطبیق رو تو JS انجام می‌دیم — این‌طوری
        // «The» اول عنوان از هر دو طرف حذف می‌شه (قبلاً فقط از سمت اکسل حذف
        // می‌شد و «The Godfather» تو دیتابیس با اکسل جور نمی‌شد) و برای هر
        // ردیف یه کوئری جدا لازم نیست.
        const archiveRows = (await db.prepare('SELECT * FROM films').all()).results || []
        const archive = archiveRows.map((r) => ({ row: r, film: parseFilmRow(r) }))
        const titleKeys = (f) => [f.title, f.originalTitle].map(normalizeTitle).filter(Boolean)
        const kindOf = (f) => (f.itemType === 'series' ? 'series' : 'movie')
        const exactMatchFor = (f) =>
          archive.find(({ film: a }) =>
            normalizeTitle(a.title) === normalizeTitle(f.title) &&
            (a.year ?? null) === (f.year ?? null) &&
            (a.mediaType || 'physical') === (f.mediaType || 'physical')
          )
        // تطبیق شل‌تر برای پیش‌نمایش: هم‌عنوان (یا عنوان اصلی)، هم‌نوع، هر سال/فرمتی
        const looseMatchesFor = (f) => {
          const keys = titleKeys(f)
          return archive.filter(({ film: a }) => {
            if (kindOf(a) !== kindOf(f)) return false
            if (f.imdbId && a.imdbId) return f.imdbId === a.imdbId
            return titleKeys(a).some((k) => keys.includes(k))
          })
        }

        // جای الفبایی پیشنهادی برای فیلم فیزیکی حرف‌های چیده‌شده: بخشِ همسایه‌ی الفبایی (از فیلم‌های قفسه‌دار آرشیو)
        const sortKeyOf = (t) =>
          String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the\s+/, '')
        const shelvedSorted = archive
          .map(({ film: a }) => a)
          .filter((a) => a.mediaType !== 'digital' && a.closet && a.row && a.shelf && SHELVED_LETTERS.has(shelfLetterOf(a.title)))
          .sort((a, b) => (sortKeyOf(a.title) < sortKeyOf(b.title) ? -1 : sortKeyOf(a.title) > sortKeyOf(b.title) ? 1 : 0))
        const spotFor = (title) => {
          if (!shelvedSorted.length) return null
          const k = sortKeyOf(title)
          let idx = shelvedSorted.findIndex((a) => sortKeyOf(a.title) > k)
          const prev = idx === -1 ? shelvedSorted[shelvedSorted.length - 1] : idx > 0 ? shelvedSorted[idx - 1] : null
          const next = idx === -1 ? null : shelvedSorted[idx]
          const same = [prev, next].filter((x) => x && shelfLetterOf(x.title) === shelfLetterOf(title))
          const anchor = same[0] || prev || next
          const loc = { closet: String(anchor.closet), row: String(anchor.row), shelf: String(anchor.shelf) }
          const slot =
            shelvedSorted
              .filter((a) => String(a.closet) === loc.closet && String(a.row) === loc.row && String(a.shelf) === loc.shelf && sortKeyOf(a.title) <= k)
              .reduce((n, a) => n + Math.max(1, Number(a.copies) || 1), 0) + 1
          return { ...loc, slot }
        }

        // ---- ?preview=1: هیچی ذخیره نمی‌شه؛ ردیف‌هایی که شبیه فیلمی تو آرشیو
        // هستن با مشابه‌هاشون برمی‌گردن تا کاربر قبل از ایمپورت تصمیم بگیره ----
        if (url.searchParams.get('preview') === '1') {
          const flagged = []
          imported.forEach((f, index) => {
            const loose = looseMatchesFor(f)
            if (!loose.length) return
            const exact = exactMatchFor(f)
            flagged.push({
              index,
              title: f.title,
              originalTitle: f.originalTitle || null,
              year: f.year ?? null,
              director: f.director || null,
              mediaType: f.mediaType || 'physical',
              itemType: kindOf(f),
              defaultAction: exact ? 'merge' : 'new',
              defaultTargetId: exact ? exact.row.id : null,
              matches: loose.map(({ film: a }) => ({
                id: a.id,
                title: a.title,
                year: a.year ?? null,
                director: a.director || null,
                poster: a.poster || null,
                mediaType: a.mediaType || 'physical',
                closet: a.closet || null,
                shelf: a.shelf || null,
                row: a.row || null,
                driveNumber: a.driveNumber || null,
                copies: Number(a.copies) || 1,
              })),
            })
          })
          const placements = []
          imported.forEach((f, index) => {
            if (!needsLocation(f)) return
            const exact = exactMatchFor(f)
            if (exact) return // با رکورد موجود ادغام می‌شه
            const spot = spotFor(f.title)
            if (spot) placements.push({ index, title: f.title, ...spot })
          })
          return json({ count: imported.length, flagged, newCount: imported.length - flagged.length, placements }, 200, corsHeaders)
        }

        // تصمیم‌های کاربر از پنجره‌ی پیش‌نمایش: { [index]: {action:'merge',targetId} | {action:'new'} | {action:'skip'} }
        let decisions = {}
        try {
          const raw = form.get('decisions')
          if (raw) decisions = JSON.parse(raw) || {}
        } catch {}

        // نکته‌ی مهم (باگ قبلی): قبلاً همه‌ی ردیف‌ها اول با OMDb غنی‌سازی
        // می‌شدن (Promise.all رو کل فایل) و فقط بعدش نوبت INSERT می‌رسید. تو
        // فایل‌های بزرگ (صدها ردیف)، این فاز غنی‌سازی به سقف زمان اجرا/تعداد
        // درخواست Cloudflare Workers می‌خورد و کل ریکوئست fail می‌شد — یعنی
        // هیچ ردیفی، حتی اونایی که غنی‌سازی‌شون لازم نبود، ذخیره نمی‌شد، بدون
        // خطای واضح به کاربر. الان اول INSERT/UPDATE (که فقط دیتابیسه، سریع و
        // بدون تماس بیرونی) انجام می‌شه؛ غنی‌سازی OMDb فقط best-effort و بعد
        // از ذخیره‌شدن موفقِ همه‌چیز، و فقط برای فایل‌های کوچیک انجام می‌شه.
        let added = 0
        let updated = 0
        let skipped = 0
        const skippedNoLocation = [] // فیلم‌های حرف‌های چیده‌شده که جا نداشتن
        const newlyAddedIds = []
        for (const [index, f] of imported.entries()) {
          // تطبیق فقط با عنوان کافی نیست: باعث می‌شد فیلم دیجیتال هم‌نامِ یه
          // فیلم فیزیکی (یا نسخه‌ی دیگه) به‌جای اضافه‌شدن، رکورد اون یکی رو
          // overwrite کنه. سال و mediaType هم باید مچ بشن — مگه این‌که کاربر
          // تو پیش‌نمایش خودش گفته باشه با کدوم ادغام بشه.
          const decision = decisions[index]
          if (decision?.action === 'skip') {
            skipped++
            continue
          }
          if (decision?.action !== 'merge' && needsLocation(f)) {
            // با تأیید کاربر (autoPlace) جای الفبایی پیشنهادی ثبت می‌شه؛ وگرنه ردیف وارد نمی‌شه
            const spot = form.get('autoPlace') === '1' ? spotFor(f.title) : null
            if (spot) {
              f.closet = spot.closet
              f.row = spot.row
              f.shelf = spot.shelf
            } else {
              skipped++
              skippedNoLocation.push(f.title)
              continue
            }
          }
          let existing = null
          if (decision?.action === 'merge' && decision.targetId) {
            existing = archive.find(({ row }) => row.id === decision.targetId)?.row || null
          } else if (decision?.action !== 'new') {
            existing = exactMatchFor(f)?.row || null
          }
          if (existing) {
            // فقط فیلدهایی که توی رکورد موجود خالی هستن از اکسل پر می‌شن؛
            // چیزی که از قبل مقدار داره (مثلاً بازیگر یا زمان فیلم) دست‌نخورده
            // می‌مونه، حتی اگه اکسل مقدار متفاوتی براش داشته باشه.
            const parsedExisting = parseFilmRow(existing)
            const merged = { ...parsedExisting, id: existing.id }
            for (const [key, value] of Object.entries(f)) {
              if (key === 'id') continue
              // seasonDrives استثناست: باید فصل‌های جدید به همون سریال (مثلاً
              // موقع اضافه‌شدن فصل بعدی روی یه هارد جدید) به آرایه‌ی موجود
              // اضافه بشن، نه اینکه چون آرایه از قبل خالی نیست کلاً نادیده گرفته بشه.
              if (key === 'seasonDrives' && Array.isArray(value) && value.length) {
                const existingList = Array.isArray(parsedExisting.seasonDrives) ? parsedExisting.seasonDrives : []
                const combined = [...existingList]
                for (const item of value) {
                  const alreadyThere = combined.some(
                    (e) => e.drive === item.drive && e.seasons === item.seasons
                  )
                  if (!alreadyThere) combined.push(item)
                }
                merged.seasonDrives = combined
                continue
              }
              if (isEmptyMetadata(parsedExisting[key])) merged[key] = value
            }
            await updateFilm(db, merged)
            updated++
          } else {
            await insertFilm(db, f)
            // ردیف تکراری بعدی تو همین فایل باید با همین رکورد ادغام بشه
            archive.push({ row: f, film: f })
            newlyAddedIds.push(f.id)
            added++
          }
        }

        // غنی‌سازی OMDb: فقط best-effort، فقط برای فایل‌های کوچیک (≤15 ردیف)
        // که مطمئنیم تو سقف subrequest جا می‌شن. فایل‌های بزرگ‌تر رو کاربر
        // می‌تونه بعداً از دکمه‌ی «Enrich» به‌صورت دسته‌ای پر کنه.
        let enriched = 0
        if (imported.length <= 15 && env.OMDB_API_KEY) {
          const key = env.OMDB_API_KEY
          for (const id of newlyAddedIds) {
            try {
              const row = await db.prepare('SELECT * FROM films WHERE id = ?').bind(id).first()
              if (!row) continue
              const parsed = parseFilmRow(row)
              const enrichedFilm = await enrichFilm(parsed, key, () => bumpApiUsage('omdb'))
              await updateFilm(db, { ...enrichedFilm, id })
              enriched++
            } catch {}
          }
        }

        // شکست شمارش نباید نتیجه‌ی ثبت موفق را تغییر دهد.
        const total = await db.prepare('SELECT COUNT(*) AS total FROM films').first('total').catch(() => null)
        return json({ count: imported.length, added, updated, total, skipped, skippedNoLocation, enriched, addedIds: newlyAddedIds }, 200, corsHeaders)
      }

      // ---- GET /api/export/full (admin) — کل دیتابیس (همه‌ی جدول‌ها) برای مهاجرت.
      // سشن‌ها و کش‌ها حذف می‌شن؛ هشِ رمز کاربرها هم بیرون نمی‌ره. gzip‌شده. ----
      if (method === 'GET' && pathname === '/api/export/full') {
        const denied = requireAdmin()
        if (denied) return denied
        const gz = fullExportGzipStream(db)
        const day = new Date().toISOString().slice(0, 10)
        return new Response(gz, {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/gzip',
            'Content-Disposition': `attachment; filename="movies-archive-full-${day}.json.gz"`,
          },
        })
      }

      // ---- POST /api/backups/drive-now (admin) — تست فوریِ بکاپ Google Drive ----
      if (method === 'POST' && pathname === '/api/backups/drive-now') {
        const denied = requireAdmin()
        if (denied) return denied
        try {
          const gz = await fullExportGzipBytes(db)
          const day = new Date().toISOString().slice(0, 10)
          const ok = await uploadBackupToDrive(env, gz, `movies-archive-full-${day}.json.gz`)
          return json(ok ? { ok: true } : { ok: false, error: 'Google Drive secrets are not set' }, ok ? 200 : 400, corsHeaders)
        } catch (e) {
          return json({ ok: false, error: e.message }, 500, corsHeaders)
        }
      }

      // ---- GET /api/export/json (optional ?mediaType=&itemType= to scope the backup) ----
      if (method === 'GET' && pathname === '/api/export/json') {
        const denied = requireEditAccess()
        if (denied) return denied
        const mediaType = url.searchParams.get('mediaType')
        const itemType = url.searchParams.get('itemType')
        const driveParam = url.searchParams.get('drive')
        const letterParam = (url.searchParams.get('letter') || '').toUpperCase()
        let sql = 'SELECT * FROM films'
        const conditions = []
        const params = []
        if (mediaType) { conditions.push('mediaType = ?'); params.push(mediaType) }
        if (itemType === 'series') { conditions.push("itemType = 'series'") }
        else if (itemType === 'movie') { conditions.push("(itemType IS NULL OR itemType != 'series')") }
        if (driveParam) {
          // driveNumber ممکنه «7» یا «Drive 7» ذخیره شده باشه، comma-separated
          // هم باشه؛ برای سریال‌ها ممکنه فقط تو seasonDrives (فصل‌های
          // جداگونه) ثبت شده باشه، نه فیلد کلی driveNumber. از json_each
          // استفاده می‌کنیم تا فقط فیلد drive چک بشه، نه seasons.
          conditions.push(`(
            driveNumber = ? OR driveNumber = ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            (seasonDrives IS NOT NULL AND EXISTS (
              SELECT 1 FROM json_each(seasonDrives) je WHERE
                je.value ->> 'drive' LIKE ?
            ))
          )`)
          params.push(
            driveParam, `Drive ${driveParam}`,
            `${driveParam},%`, `Drive ${driveParam},%`,
            `%, ${driveParam}`, `%, Drive ${driveParam}`,
            `%, ${driveParam},%`, `%, Drive ${driveParam},%`,
            `%${driveParam}%`
          )
        }
        if (letterParam) {
          // مرتب‌سازی/فیلتر الفبایی حرف اول عنوان، با نادیده گرفتن "The " ابتدای عنوان
          const sortableTitle = `CASE WHEN title LIKE 'The %' THEN substr(title,5) ELSE title END`
          if (letterParam === '#') {
            conditions.push(`UPPER(SUBSTR(${sortableTitle}, 1, 1)) NOT BETWEEN 'A' AND 'Z'`)
          } else {
            conditions.push(`UPPER(SUBSTR(${sortableTitle}, 1, 1)) = ?`)
            params.push(letterParam)
          }
        }
        if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ')
        sql += ` ORDER BY (CASE WHEN SUBSTR((CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END), 1, 1) < 'A' THEN 0 ELSE 1 END), (CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END) COLLATE NOCASE ASC`
        const result = await db.prepare(sql).bind(...params).all()
        const films = (result.results || []).map(parseFilmRow)
        const filenameScope = itemType === 'series' ? 'series-' : mediaType ? `${mediaType}-` : ''
        return json(films, 200, {
          ...corsHeaders,
          'Content-Disposition': `attachment; filename="${filenameScope}films-backup.json"`,
        })
      }

      // ---- GET /api/export/excel (optional ?mediaType=&itemType=&closet=&row=&shelf=&drive=&letter= to scope the backup) ----
      if (method === 'GET' && pathname === '/api/export/excel') {
        const denied = requireEditAccess()
        if (denied) return denied
        const mediaType = url.searchParams.get('mediaType')
        const itemType = url.searchParams.get('itemType')
        const closetParam = url.searchParams.get('closet')
        const rowParam = url.searchParams.get('row')
        const shelfParam = url.searchParams.get('shelf')
        const driveParam = url.searchParams.get('drive')
        const letterParam = (url.searchParams.get('letter') || '').toUpperCase()
        let sql = 'SELECT * FROM films'
        const conditions = []
        const params = []
        if (mediaType) { conditions.push('mediaType = ?'); params.push(mediaType) }
        if (itemType === 'series') { conditions.push("itemType = 'series'") }
        else if (itemType === 'movie') { conditions.push("(itemType IS NULL OR itemType != 'series')") }
        if (closetParam) { conditions.push('closet = ?'); params.push(closetParam) }
        if (rowParam) { conditions.push('row = ?'); params.push(rowParam) }
        if (shelfParam) { conditions.push('shelf = ?'); params.push(shelfParam) }
        if (driveParam) {
          // driveNumber ممکنه «7» یا «Drive 7» ذخیره شده باشه، comma-separated
          // هم باشه؛ برای سریال‌ها ممکنه فقط تو seasonDrives (فصل‌های
          // جداگونه) ثبت شده باشه، نه فیلد کلی driveNumber. از json_each
          // استفاده می‌کنیم تا فقط فیلد drive چک بشه، نه seasons.
          conditions.push(`(
            driveNumber = ? OR driveNumber = ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            driveNumber LIKE ? OR driveNumber LIKE ? OR
            (seasonDrives IS NOT NULL AND EXISTS (
              SELECT 1 FROM json_each(seasonDrives) je WHERE
                je.value ->> 'drive' LIKE ?
            ))
          )`)
          params.push(
            driveParam, `Drive ${driveParam}`,
            `${driveParam},%`, `Drive ${driveParam},%`,
            `%, ${driveParam}`, `%, Drive ${driveParam}`,
            `%, ${driveParam},%`, `%, Drive ${driveParam},%`,
            `%${driveParam}%`
          )
        }
        if (letterParam) {
          // مرتب‌سازی/فیلتر الفبایی حرف اول عنوان، با نادیده گرفتن "The " ابتدای عنوان
          const sortableTitle = `CASE WHEN title LIKE 'The %' THEN substr(title,5) ELSE title END`
          if (letterParam === '#') {
            conditions.push(`UPPER(SUBSTR(${sortableTitle}, 1, 1)) NOT BETWEEN 'A' AND 'Z'`)
          } else {
            conditions.push(`UPPER(SUBSTR(${sortableTitle}, 1, 1)) = ?`)
            params.push(letterParam)
          }
        }
        if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ')
        sql += ` ORDER BY (CASE WHEN SUBSTR((CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END), 1, 1) < 'A' THEN 0 ELSE 1 END), (CASE WHEN LOWER(title) LIKE 'the %' THEN SUBSTR(title, 5) ELSE title END) COLLATE NOCASE ASC`
        const result = await db.prepare(sql).bind(...params).all()
        const films = (result.results || []).map(parseFilmRow)
        const isSeriesExport = itemType === 'series'
        const rows = films.map((f, idx) =>
          isSeriesExport
            ? {
                '#': idx + 1,
                Title: f.title || '',
                Format: f.format || '',
                Watched: f.watched === true ? 'Yes' : 'No',
                Producer: f.producer || '',
                Director: f.director || '',
                Cast: Array.isArray(f.cast) ? f.cast.map((x) => (typeof x === 'object' ? x.name : x)).join(', ') : f.cast || '',
                Year: f.year || '',
                Genre: Array.isArray(f.genre) ? f.genre.join(', ') : f.genre || '',
                Rating: f.rating || '',
                Runtime: f.runtime || '',
                Country: f.country || '',
                Studio: f.studio || '',
                Synopsis: f.synopsis || '',
                'Poster URL': f.poster || '',
                'Media Type': f.mediaType || '',
                'Content Type': f.itemType || '',
                'Drive Number': f.driveNumber || '',
                Seasons: countSeasonsFromText(f.seasonsEpisodes) ?? (Array.isArray(f.seasonDrives) ? f.seasonDrives.length : ''),
                'Seasons on Drive': Array.isArray(f.seasonDrives)
                  ? f.seasonDrives.map((sd) => `${sd.seasons} → ${sd.drive}`).join(' | ')
                  : '',
              }
            : {
                '#': idx + 1,
                Title: f.title || '',
                'Original Title': f.originalTitle || '',
                Closet: f.closet || '',
                Shelf: f.shelf || '',
                Row: f.row || '',
                Format: f.format || '',
                Criterion: f.criterion ? `Yes${f.criterionCopies > 1 ? ` ×${f.criterionCopies}` : ''}` : 'No',
                Copies: f.copies || 1,
                Watched: f.watched === true ? 'Yes' : 'No',
                'Borrowed To': f.borrowedTo || '',
                'Borrowed Date': f.borrowedDate || '',
                Director: f.director || '',
                Cast: Array.isArray(f.cast) ? f.cast.map((x) => (typeof x === 'object' ? x.name : x)).join(', ') : f.cast || '',
                Year: f.year || '',
                Genre: Array.isArray(f.genre) ? f.genre.join(', ') : f.genre || '',
                Rating: f.rating || '',
                Runtime: f.runtime || '',
                Country: f.country || '',
                Studio: f.studio || '',
                'MPA Rating': f.rated || '',
                Synopsis: f.synopsis || '',
                'Poster URL': f.poster || '',
                'Media Type': f.mediaType || '',
                'Content Type': f.itemType || '',
                'Drive Number': f.driveNumber || '',
                Seasons: f.seasonsEpisodes || '',
                'Seasons on Drive': Array.isArray(f.seasonDrives)
                  ? f.seasonDrives.map((sd) => `${sd.seasons} → ${sd.drive}`).join(' | ')
                  : '',
              }
        )
        const ws = XLSX.utils.json_to_sheet(rows)
        const wb = XLSX.utils.book_new()

        // برگه‌ی خلاصه: تعداد کل و تعداد نسخه‌های کرایتریون، اول از همه.
        const criterionCount = films.filter((f) => f.criterion).length
        const summaryRows = [
          { Metric: 'Total items', Value: films.length },
          { Metric: 'Criterion Collection editions', Value: criterionCount },
          { Metric: 'Generated', Value: new Date().toLocaleString() },
        ]
        const summaryWs = XLSX.utils.json_to_sheet(summaryRows, { skipHeader: true })
        XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary')
        XLSX.utils.book_append_sheet(wb, ws, 'Film Archive')
        const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: false })
        const locationScope = [closetParam ? `C${closetParam}` : '', rowParam ? `R${rowParam}` : '', shelfParam ? `S${shelfParam}` : ''].join('')
        const letterScope = letterParam ? `${letterParam}-` : ''
        const excelFilenameScope = locationScope || letterScope || (itemType === 'series' ? 'series-' : mediaType ? `${mediaType}-` : '')
        return new Response(buf, {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${excelFilenameScope}movies-archive-export.xlsx"`,
          },
        })
      }

      if (method === 'GET' && pathname === '/api/backups/health') {
        const denied = requireAdmin()
        if (denied) return denied
        const status = await protectionStatus(env)
        return json(status, 200, { ...corsHeaders, 'Cache-Control': 'private, no-store' })
      }

      // ---- GET /api/backups (list automatic daily backups stored in KV) ----
      if (method === 'GET' && pathname === '/api/backups') {
        const denied = requireAdmin()
        if (denied) return denied
        const list = await env.BACKUPS.list({ prefix: 'backup:' })
        const dates = list.keys
          .map((k) => k.name)
          .filter((name) => name !== 'backup:latest')
          .map((name) => name.replace('backup:', ''))
          .sort()
          .reverse()
        return json({ backups: dates }, 200, corsHeaders)
      }

      // ---- GET /api/backups/:date (download a specific daily backup, or "latest") ----
      if (method === 'GET' && pathname.startsWith('/api/backups/')) {
        const denied = requireAdmin()
        if (denied) return denied
        const dateParam = pathname.replace('/api/backups/', '')
        const key = dateParam === 'latest' ? 'backup:latest' : `backup:${dateParam}`
        const raw = await env.BACKUPS.get(key, 'arrayBuffer')
        if (!raw) return json({ error: 'Backup not found' }, 404, corsHeaders)
        // بکاپ‌های جدید gzip‌شده‌ن (magic bytes 1f 8b)؛ بکاپ‌های قدیمی‌تر که قبل از
        // این تغییر ذخیره شدن، متن خام JSON بودن — هر دو رو پشتیبانی می‌کنیم.
        const bytes = new Uint8Array(raw)
        const isGzip = bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
        if (isGzip && url.searchParams.get('compressed') === '1') {
          return new Response(bytes, { headers: { ...corsHeaders, 'Content-Type': 'application/gzip',
            'Cache-Control': 'private, no-store', 'Content-Disposition': 'attachment; filename="cinefilm-backup.json.gz"' } })
        }
        const value = isGzip ? await gunzipToText(bytes) : new TextDecoder().decode(bytes)
        return new Response(value, {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'Content-Disposition': `attachment; filename="films-backup-${dateParam}.json"`,
          },
        })
      }

      // ---- POST /api/backups/run-now (admin) — اجرای فوری بکاپ روزانه (KV + GitHub)
      // بدون نیاز به صبر تا کرون ساعت ۴ بامداد؛ برای تست تنظیمات GitHub مفیده. ----
      if (method === 'POST' && pathname === '/api/backups/run-now') {
        const denied = requireAdmin()
        if (denied) return denied
        try {
          await runDailyBackup(env)
          return json({ ok: true, githubConfigured: !!env.GITHUB_BACKUP_TOKEN }, 200, corsHeaders)
        } catch (e) {
          return json({ ok: false, error: String(e) }, 500, corsHeaders)
        }
      }

      // ---- SPA fallback ----
      // Static assets are handled by wrangler's asset system; this Worker only
      // deals with /api/* routes. Return 404 for anything else.
      return new Response('Not Found', { status: 404, headers: corsHeaders })

    } catch (err) {
      // خطای غیرمنتظره‌ی هر endpoint — هم به کاربر جواب می‌ده، هم (اگه تنظیم شده باشه) به تلگرام هشدار می‌فرسته
      try {
        await notifyServerError(env, `API error on ${method} ${pathname}: ${err.message}`)
      } catch {}
      return json({ error: err.message }, 500, corsHeaders)
    }
  }
