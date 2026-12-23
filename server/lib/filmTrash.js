// سابقه‌ی حذف و خود حذف در یک تراکنش ثبت می‌شوند. اگر ثبت شکست بخورد فیلم باقی می‌ماند.
async function filmColumns(db) {
  const { results } = await db.prepare("SELECT name FROM pragma_table_info('films') ORDER BY cid").all()
  const names = results.map(row => row.name)
  if (!names.includes('id') || !names.every(name => /^[A-Za-z_]\w*$/.test(name))) throw new Error('Unexpected film schema')
  return names
}

export async function trashFilm(db, id, username) {
  const columns = await filmColumns(db)
  const groups = []
  // تعداد ورودی‌های هر تابع SQLite محدود است.
  for (let i = 0; i < columns.length; i += 24) {
    const fields = columns.slice(i, i + 24).map(name => `'${name}', "${name}"`)
    groups.push('json_object(' + fields.join(',') + ')')
  }
  const event = crypto.randomUUID()
  const [saved] = await db.batch([
    db.prepare(`INSERT INTO audit_log(id, filmId, filmTitle, action, changes, changedBy)
      SELECT ?, id, title, 'delete', json_object('trashV1', json_array(${groups.join(',')})), ?
      FROM films WHERE id = ?`).bind(event, username, id),
    db.prepare("DELETE FROM films WHERE id = ? AND EXISTS (SELECT 1 FROM audit_log WHERE id = ? AND filmId = films.id)").bind(id, event),
  ])
  return saved.meta.changes === 1
}

export async function restoreTrashedFilm(db, event, username) {
  const entry = await db.prepare("SELECT filmId, changes FROM audit_log WHERE id=? AND action='delete' AND changes IS NOT NULL").bind(event).first()
  if (!entry) return null
  const parts = JSON.parse(entry.changes).trashV1
  if (!Array.isArray(parts)) return null
  const film = Object.assign({}, ...parts)
  const columns = await filmColumns(db)
  const names = Object.keys(film)
  if (film.id !== entry.filmId || names.some(name => !columns.includes(name))) throw new Error('Incompatible trash record')
  const fields = names.map(n => '"' + n + '"').join(',')
  const values = names.map(n => `json_extract(doc,'$.${n}')`).join(',')
  const restoreId = crypto.randomUUID()
  // منبع بازیابی فقط رکورد حذف‌شده‌ی همان رویداد است. شناسه‌ی موجود را جایگزین نمی‌کنیم.
  const [audit] = await db.batch([
    db.prepare(`INSERT INTO audit_log(id,filmId,filmTitle,action,changedBy)
      SELECT ?,filmId,filmTitle,'restore',? FROM audit_log
      WHERE id=? AND action='delete' AND changes=? AND NOT EXISTS(SELECT 1 FROM films WHERE id=filmId)`)
      .bind(restoreId, username, event, entry.changes),
    db.prepare(`INSERT INTO films(${fields}) SELECT ${values} FROM (SELECT json(?) AS doc) WHERE EXISTS(SELECT 1 FROM audit_log WHERE id=?)`)
      .bind(JSON.stringify(film), restoreId),
    db.prepare('UPDATE audit_log SET changes=NULL WHERE id=? AND EXISTS(SELECT 1 FROM audit_log WHERE id=?)').bind(event, restoreId),
  ])
  return audit.meta.changes === 1 ? film.id : null
}

export async function readAudit(db, params) {
  const trash = params.get('trash') === '1'
  const filmId = params.get('filmId')
  const limit = Math.min(Math.max(Number.parseInt(params.get('limit'), 10) || 100, 1), 500)
  const offset = Math.max(Number.parseInt(params.get('offset'), 10) || 0, 0)
  const conditions = []
  const args = []
  if (trash) conditions.push("action='delete' AND changes IS NOT NULL AND json_type(changes, '$.trashV1')='array'")
  const action = params.get('action')
  if (!trash && ['create', 'delete', 'update', 'restore'].includes(action)) {
    conditions.push('action=?')
    args.push(action)
  }
  if (filmId) { conditions.push('filmId=?'); args.push(filmId) }
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  const result = await db.prepare(`SELECT id, filmId, filmTitle, changedBy, changedAt, action,
    CASE WHEN action='update' THEN changes END AS details,
    CASE WHEN action='delete' AND changes IS NOT NULL THEN json_type(changes, '$.trashV1')='array' ELSE 0 END AS restorable
    FROM audit_log ${where} ORDER BY changedAt DESC, rowid DESC LIMIT ? OFFSET ?`).bind(...args, limit, offset).all()
  return result.results.map(({ details, ...row }) => ({ ...row, changes: details ? JSON.parse(details) : null }))
}
