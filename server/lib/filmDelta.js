// شروع با شماره‌ی فعلی، سپس فقط تغییرهای بعد از آن را می‌خوانیم.
export async function filmDelta(db, since, parse) {
  if (since === null) {
    const { revision } = await db.prepare('SELECT COALESCE(MAX(revision), 0) AS revision FROM archive_changes').first()
    return { revision }
  }
  const from = Number(since)
  if (!Number.isSafeInteger(from) || from < 0) return { reset: true }
  const { results } = await db.prepare(
    'SELECT c.revision AS _rev, c.film_id AS _key, f.rowid AS _rid, f.* FROM archive_changes c LEFT JOIN films f ON f.id=c.film_id WHERE c.revision > ? ORDER BY c.revision LIMIT 251'
  ).bind(from).all()
  const changed = [], removed = []
  let revision = from
  for (const { _rev, _key, ...row } of results.slice(0, 250)) {
    if (row.id == null) removed.push(_key)
    else changed.push(parse(row))
    revision = _rev
  }
  return { revision, changed, removed, more: results.length > 250 }
}
