// از ۲۰۲۷ به بعد سال خودش جلو می‌ره
const YEAR = Math.max(2027, new Date().getFullYear())

export default function Copyright() {
  return (
    <div className="copyright">
      <strong>Cinefilm Archive</strong>
      <span>© {YEAR} @1hamid. All rights reserved.</span>
      <small>
        Posters, titles and trademarks belong to their respective owners.
        This product uses the TMDB API but is not endorsed or certified by TMDB.
      </small>
    </div>
  )
}
