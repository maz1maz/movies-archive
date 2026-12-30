// حساب «فقط تماشا»: همه‌ی آرشیو رو می‌بینه ولی هیچ‌چیز رو عوض نمی‌کنه. امتیاز هم نه، چون هر
// فیلم فقط یک myRating داره و امتیاز این حساب، امتیاز صاحب آرشیو رو پاک می‌کرد.
const PRIVATE_PATHS = /^\/api\/(backups|export|audit-log|usage-stats)(\/|$)/
const WRITE_OK = ['/api/auth/login', '/api/auth/logout', '/api/client-error']

export const viewerDenied = (method, pathname) =>
  (!['GET', 'HEAD'].includes(method) && !WRITE_OK.includes(pathname)) || PRIVATE_PATHS.test(pathname)

// اسم امانت‌گیرنده و یادداشت‌های شخصی
export const hideFromViewer = (film) => ({ ...film, borrowedTo: null, borrowedDate: null, myNotes: null })

// روی متن JSON کار می‌کنیم تا پاسخ‌های چندمگابایتی دوباره parse نشن. نقل‌قول داخل متن‌ها
// همیشه \" هست، پس این الگو فقط به کلید واقعی می‌خوره.
const PRIVATE_FIELDS = /(?<!\\)"(borrowedTo|borrowedDate|myNotes)":"(?:[^"\\]|\\.)*"/g
export async function viewerResponse(res) {
  if (!/json/.test(res.headers.get('Content-Type') || '')) return res
  const headers = new Headers(res.headers)
  headers.delete('ETag')
  headers.delete('Content-Length')
  headers.set('Cache-Control', 'private, no-store')
  return new Response((await res.text()).replace(PRIVATE_FIELDS, '"$1":null'), { status: res.status, headers })
}
