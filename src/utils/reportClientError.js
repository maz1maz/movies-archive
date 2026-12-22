// از هر نوع خطا فقط یک بار در طول عمر همین صفحه گزارش می‌دهیم.
const sent = new Set()
export function reportClientError(kind) {
  if (sent.has(kind)) return
  sent.add(kind)
  fetch('/api/client-error', { method: 'POST', headers: { 'X-Archive-Error': kind }, keepalive: true }).catch(() => {})
}
