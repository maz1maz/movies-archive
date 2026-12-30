import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readAudit, trashFilm, restoreTrashedFilm } from '../server/lib/filmTrash.js'
import { mergeCopies } from '../server/lib/mergeCopies.js'
import { checkProtection, protectionStatus } from '../server/lib/protection.js'
import { runDailyBackup } from '../server/lib/backup.js'
import worker from '../server/worker.js'

async function database(t) {
  const { DatabaseSync } = await import('node:sqlite')
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  const schema = readFileSync('schema.sql', 'utf8')
  for (const name of ['films', 'audit_log']) {
    const start = schema.indexOf('CREATE TABLE IF NOT EXISTS ' + name + ' (')
    sql.exec(schema.slice(start, schema.indexOf('\n);', start) + 3))
  }
  sql.exec(readFileSync('migrations/0015_archive_changes.sql', 'utf8'))
  sql.exec(`INSERT INTO films(id,title,closet,row,shelf,copies,posterColor,episodeProgress,myReview,cast)
    VALUES('x','آزمایش','1','2','1',2,'red','{"1":2}','private','["Actor"]'),('y','Second',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL)`)
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query)
      const wrap = (...args) => ({
        bind: wrap, first: () => stmt.get(...args), all: () => ({ results: stmt.all(...args) }),
        run: () => ({ meta: stmt.run(...args) }),
      })
      return wrap()
    },
    batch(ops) {
      sql.exec('BEGIN')
      try {
        const result = ops.map(op => op.run())
        sql.exec('COMMIT')
        return result
      } catch (error) {
        sql.exec('ROLLBACK')
        throw error
      }
    },
  }
  return { sql, db }
}

test('بازیابی تنها یک عنوان با تمام فیلدها و نسخه‌ها، بدون نمایش متن خصوصی در تاریخچه', async t => {
  const { sql, db } = await database(t)
  const read = () => sql.prepare('SELECT * FROM films ORDER BY id').all()
  const original = read()
  assert.equal(await trashFilm(db, 'x', 'demo'), true)
  assert.equal(await trashFilm(db, 'x', 'demo'), false)
  assert.deepEqual(read(), [original[1]])
  const trash = () => readAudit(db, new URLSearchParams('trash=1'))
  const [item] = await trash()
  assert.ok(item.restorable)
  assert.ok(!JSON.stringify(item).includes('private'))
  assert.equal(await restoreTrashedFilm(db, item.id, 'admin'), 'x')
  assert.equal(await restoreTrashedFilm(db, item.id, 'admin'), null)
  assert.deepEqual(read(), original)
  assert.deepEqual(await trash(), [])
  const log = await readAudit(db, new URLSearchParams('filmId=x'))
  assert.deepEqual(log.map(r => r.action), ['restore','delete'])
})

test('اگر شناسه از نو استفاده شده باشد، بازیابی رد می‌شود', async t => {
  const { sql, db } = await database(t)
  await trashFilm(db, 'x', 'demo')
  sql.exec("INSERT INTO films(id,title) VALUES ('x','New')")
  const [entry] = await readAudit(db, new URLSearchParams('trash=1'))
  assert.equal(await restoreTrashedFilm(db, entry.id, 'admin'), null)
  assert.equal(sql.prepare("SELECT title FROM films WHERE id='x'").get().title, 'New')
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM audit_log').get().n, 1)
})

test('شکست ثبت سطل بازیافت یا حذف، هیچ تغییر ناقصی نمی‌گذارد', async t => {
  const { sql, db } = await database(t)
  for (const command of ['INSERT ON audit_log', 'DELETE ON films']) {
    sql.exec("CREATE TRIGGER stop BEFORE " + command + " BEGIN SELECT RAISE(ABORT,'reject'); END")
    await assert.rejects(trashFilm(db, 'x', 'demo'), /reject/)
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM films').get().n, 2)
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM audit_log').get().n, 0)
    sql.exec('DROP TRIGGER stop')
  }
})

test('افت غیرعادی هیچ بکاپ قبلی را بازنویسی یا پاک نمی‌کند', async t => {
  const { db } = await database(t)
  const put = t.mock.fn(), remove = t.mock.fn()
  await assert.rejects(runDailyBackup({ DB: db, BACKUPS: { put, delete: remove, list: async () => ({keys: []}) } }), /Backup blocked/)
  assert.equal(put.mock.calls.length + remove.mock.calls.length, 0)
})

test('هشدار ۲۵ ساعته و افت پنج درصد با محدودیت تکرار', async t => {
  const now = Date.now()
  const savedAt = new Date(now - 25 * 3600000).toISOString()
  const data = new Map()
  const env = {
    TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_CHAT_ID: 'demo',
    DB: { prepare: () => ({ first: async () => ({ count: 19000 }) }) },
    BACKUPS: {
      list: async () => ({keys:[{name:'backup:latest', metadata:{count:20000, savedAt}}]}),
      get: async k => data.get(k), put: async (k,v) => data.set(k,v)
    }
  }
  const status = await protectionStatus(env, 19001, now)
  assert.equal(status.drop, false)
  assert.equal(status.stale, false)
  const warning = await protectionStatus(env, 19000, now+1)
  assert.equal(warning.drop && warning.stale, true)
  const notify = t.mock.fn(async () => true)
  t.mock.method(console, 'warn', () => {})
  await checkProtection(env, notify, now+1)
  await checkProtection(env, notify, now+2)
  assert.equal(notify.mock.calls.length, 1)
})

test('بازیابی و وضعیت بکاپ برای حساب غیرمدیر مجاز نیست', async () => {
  const ctx = { waitUntil() {} }
  for (const role of ['viewer','user']) {
    const DB = { prepare: () => ({ bind: () => ({ first: async () => ({ id: '1', role, username: 'demo', expiresAt:'2099-01-01' }) }) }) }
    for (const [method, path] of [['GET','backups/health'],['POST','films/restore/' + crypto.randomUUID()]]) {
      const response = await worker.fetch(new Request('https://example.test/api/' + path,{method, headers:{ Cookie:'cf_session=test' }}), { DB }, ctx)
      assert.equal(response.status, 403)
    }
  }
})

test('ادغام دو ثبت دیجیتال: درایوها جمع می‌شوند، چیزی گم نمی‌شود و کارت دیگر قابل بازیابی است', async t => {
  const { sql, db } = await database(t)
  const add = (id, title, drive, more = {}) => {
    const f = { id, title, year: 2016, imdbId: 'tt9', mediaType: 'digital', itemType: 'movie', driveNumber: drive, ...more }
    sql.prepare(`INSERT INTO films(${Object.keys(f).join(',')}) VALUES(${Object.keys(f).map(() => '?').join(',')})`).run(...Object.values(f))
  }
  add('a', '100 Meters', '8, Drive 2', { myNotes: 'one' })
  add('b', '100 metros', 'Drive 12,8', { watched: 1, myRating: 4, myNotes: 'two', studio: 'Filmax' })
  add('p', '100 Meters', null, { mediaType: 'physical' })
  add('s', '100 Meters', 'Drive 1', { itemType: 'series' })
  add('z', 'Alien 3', 'Drive 1', { year: 1992 })
  add('l', 'The 100 Meters', 'Drive 1', { imdbId: 'tt10' })
  const get = id => sql.prepare('SELECT * FROM films WHERE id=?').get(id)
  for (const other of ['p', 's', 'z', 'l', 'none']) assert.notEqual((await mergeCopies(db, 'a', [other], 'u')).status, 200)
  assert.equal(get('a').driveNumber, '8, Drive 2')
  const result = await mergeCopies(db, 'a', ['b'], 'u')
  assert.equal(result.status, 200)
  const a = get('a')
  assert.deepEqual([a.title, a.driveNumber, a.watched, a.myRating, a.myNotes, a.studio], ['100 Meters', 'Drive 2, Drive 8, Drive 12', 1, 4, 'one\ntwo', 'Filmax'])
  assert.equal(get('b'), undefined)
  const audit = await readAudit(db, new URLSearchParams())
  assert.ok(!JSON.stringify(audit).includes('two'))
  const [item] = await readAudit(db, new URLSearchParams('trash=1'))
  assert.equal(await restoreTrashedFilm(db, item.id, 'u'), 'b')
  assert.equal(get('b').driveNumber, 'Drive 12,8')
})
