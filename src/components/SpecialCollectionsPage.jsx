import { IconStar } from './icons.jsx'
import ThemeToggle from './ThemeToggle.jsx'

// «Special Collections» فعلاً خالیه و برای بلوری‌های خاص آینده رزرو شده.
// ابزارهای قبلیش (Missing / List Coverage / Director & Collection Completion / Gaps)
// به Management → Shopping رفتن.
const PLANNED = ['Criterion Collection', 'Arrow Video', 'Masters of Cinema', 'Kino Lorber', 'Shout! Factory', 'Limited Editions', 'Steelbooks', 'Box Sets']

export default function SpecialCollectionsPage({ onBack }) {
  return (
    <main className="dashboard-panel sc-coming">
      <div className="container">
        <div className="dashboard-topbar">
          <button className="btn btn-ghost folder-back" onClick={onBack}>← Back</button>
          <ThemeToggle />
        </div>
        <p className="dashboard-eyebrow">Special Blu-ray editions</p>
        <h1 className="dashboard-title">Special Collections</h1>
        <div className="sc-coming-card">
          <span className="sc-coming-icon"><IconStar width={34} height={34} /></span>
          <h2>Coming soon</h2>
          <p>This shelf is reserved for special Blu-ray editions as they join the archive.</p>
          <div className="sc-coming-chips">
            {PLANNED.map((n) => <span key={n}>{n}</span>)}
          </div>
        </div>
      </div>
    </main>
  )
}
