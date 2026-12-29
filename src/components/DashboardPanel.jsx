import ArchiveProtection from './ArchiveProtection.jsx'
import { lazy, Suspense, useState } from 'react'
import DashboardOverview from './DashboardOverview.jsx'
import FilterMenu from './FilterMenu.jsx'
import { IconBarChart, IconTrophy, IconMasks, IconSun, IconMoon, IconSave, IconDice, IconClapper, IconBookshelf, IconLayers, IconHandshake, IconSparkles, IconCheck, IconDocument, IconUser, IconGlobe, IconStar, IconGear, IconDisc, IconSearch, IconCart } from './icons.jsx'

// Lazy: می‌کشه d3-geo/topojson-client/world-atlas/i18n-iso-countries رو تو
// باندل که فقط برای رسم نقشه‌ی کشورها لازمن — کدسپلیت می‌کنیم تا این حجم
// اضافه فقط وقتی کاربر واقعاً تب Countries رو باز می‌کنه دانلود بشه.
const CountriesMapPanel = lazy(() => import('./CountriesMapPanel.jsx'))
const DashboardThemesPanel = lazy(() => import('./DashboardThemesPanel.jsx'))

const OscarsPanel = lazy(() => import('./OscarsPanel.jsx'))
const GenreTopsPanel = lazy(() => import('./GenreTopsPanel.jsx'))
const CraftsPanel = lazy(() => import('./CraftsPanel.jsx'))
const DashboardExportPanel = lazy(() => import('./DashboardExportPanel.jsx'))
const DashboardRecommendPanel = lazy(() => import('./DashboardRecommendPanel.jsx'))
const DashboardWatchlistsPanel = lazy(() => import('./DashboardWatchlistsPanel.jsx'))
const DashboardDuplicatesPanel = lazy(() => import('./DashboardDuplicatesPanel.jsx'))
const DashboardLoanedPanel = lazy(() => import('./DashboardLoanedPanel.jsx'))
const DashboardOrderListPanel = lazy(() => import('./DashboardOrderListPanel.jsx'))
const DashboardRoadmapPanel = lazy(() => import('./DashboardRoadmapPanel.jsx'))
const DashboardHealthPanel = lazy(() => import('./DashboardHealthPanel.jsx'))
const DashboardAuditPanel = lazy(() => import('./DashboardAuditPanel.jsx'))
const DashboardApiUsagePanel = lazy(() => import('./DashboardApiUsagePanel.jsx'))
const DashboardFollowedPanel = lazy(() => import('./DashboardFollowedPanel.jsx'))
const DashboardCollectionsPanel = lazy(() => import('./DashboardCollectionsPanel.jsx'))
const DashboardWrappedPanel = lazy(() => import('./DashboardWrappedPanel.jsx'))
const DashboardDiscoverPanel = lazy(() => import('./DashboardDiscoverPanel.jsx'))
const SpecialCollections = lazy(() => import('./SpecialCollections.jsx'))
const DirectorsBrowse = lazy(() => import('./DirectorsBrowse.jsx'))

// همه‌ی تب‌ها (کلید، برچسب پیش‌فرض، آیکون). هر mode زیرمجموعه و برچسب خودش رو داره.
const TAB_DEFS = {
  overview: { label: 'Overview', icon: IconBarChart },
  wrapped: { label: 'Wrapped', icon: IconSparkles },
  oscars: { label: 'Awards & Oscars', icon: IconTrophy },
  genretops: { label: 'Best by Genre', icon: IconMasks },
  countries: { label: 'World Cinema', icon: IconGlobe },
  locations: { label: 'Filming Locations', icon: IconGlobe },
  setin: { label: 'Set In', icon: IconGlobe },
  themes: { label: 'Themes & Eras', icon: IconMasks },
  crafts: { label: 'Best by Craft', icon: IconClapper },
  directors: { label: 'Directors', icon: IconUser },
  watchlists: { label: 'Watchlists', icon: IconBookshelf },
  followed: { label: 'People I Follow', icon: IconUser },
  collections: { label: 'Collections', icon: IconLayers },
  recommend: { label: 'What to Watch', icon: IconDice },
  health: { label: 'DB Health', icon: IconCheck },
  discover: { label: 'Data Quality', icon: IconSparkles },
  trash: { label: 'Trash', icon: IconDocument },
  audit: { label: 'Audit Trail', icon: IconDocument },
  export: { label: 'Backup & Export', icon: IconSave },
  apiusage: { label: 'API Usage', icon: IconBarChart },
  roadmap: { label: 'Roadmap', icon: IconSparkles },
  duplicates: { label: 'Duplicates', icon: IconLayers },
  loaned: { label: 'Loaned Out', icon: IconHandshake },
  orderlist: { label: 'My Order List', icon: IconCart },
  legacyorders: { label: 'Legacy Order List', icon: IconSave },
  'sc-missing': { label: 'Missing Blu-ray', icon: IconDisc },
  'sc-directors': { label: 'Director Completion', icon: IconClapper },
  'sc-sets': { label: 'Collection Completion', icon: IconLayers },
  'sc-gaps': { label: 'Collection Gaps', icon: IconSearch },
}
const SC_TAB = { 'sc-missing': 'missing', 'sc-directors': 'directors', 'sc-sets': 'sets', 'sc-gaps': 'gaps' }

const MODES = {
  // آمار و نمودار آرشیو (برای همه‌ی کاربرها)
  insights: {
    eyebrow: 'Archive',
    title: 'Archive Insights',
    labels: { countries: 'Countries' },
    // Shopping دیگر کارت جدا در صفحه‌ی اصلی نیست؛ یک گروه داخل Insights است (فقط برای کاربرهای واردشده)
    groups: [
      { key: 'archive', label: 'Archive', tabs: ['overview', 'countries', 'locations', 'setin'] },
      { key: 'shopping', label: 'Shopping', needsOrder: true, tabs: ['sc-missing', 'sc-directors', 'sc-sets', 'sc-gaps', 'orderlist'] },
    ],
  },
  // دنیای سینما (کارت‌های Discover Cinema به یکی از این تب‌ها می‌رن)
  discover: { eyebrow: 'Explore', title: 'Discover Cinema', tabs: ['oscars', 'genretops', 'crafts', 'countries', 'directors', 'recommend', 'watchlists', 'followed', 'collections', 'themes'], labels: { countries: 'World Cinema' } },
  // خرید و تکمیل بلوری — برای همه‌ی کاربرهای واردشده؛ هر کاربر فهرست سفارش شخصی خودش رو داره
  shopping: { eyebrow: 'Blu-ray only', title: 'Shopping', tabs: ['sc-missing', 'sc-directors', 'sc-sets', 'sc-gaps', 'orderlist'] },
  // مدیریت آرشیو — فقط مدیر
  management: {
    eyebrow: 'Admin only',
    title: 'Management',
    groups: [
      { key: 'library', label: 'Library', tabs: ['@shelves', '@drives', 'duplicates', 'loaned', 'legacyorders'] },
      { key: 'health', label: 'Archive Health', tabs: ['health', 'discover', 'trash', 'audit', 'export'] },
      { key: 'system', label: 'System', tabs: ['apiusage', 'roadmap'] },
    ],
  },
}
// منوی یکپارچه‌ی Discover Cinema — همه‌ی ۱۲ بخش از هر صفحه‌ی Discover در دسترسه
export const DISCOVER_ITEMS = [
  ['year', 'The Year in Film'], ['movements', 'Movements & Cult'], ['oscars', 'Awards & Oscars'],
  ['genretops', 'Best by Genre'], ['crafts', 'Best by Craft'], ['countries', 'World Cinema'],
  ['directors', 'Directors'], ['recommend', 'What to Watch'], ['watchlists', 'Watchlists'],
  ['followed', 'People I Follow'], ['collections', 'Collections'], ['themes', 'Themes & Eras'],
]
export function DiscoverMenu({ current, onSelect }) {
  return (
    <FilterMenu
      className="discover-menu"
      label="Section"
      ariaLabel="Discover Cinema section"
      value={current}
      searchable={false}
      options={[{ value: 'hub', label: 'Discover Cinema · Overview' }, ...DISCOVER_ITEMS.map(([value, label]) => ({ value, label }))]}
      onChange={onSelect}
    />
  )
}

const ACTION_TABS = { '@shelves': { label: 'Shelves', icon: IconBookshelf }, '@drives': { label: 'Drives', icon: IconSave } }

const LAST_TAB_PREFIX = 'cinefilm-dashboard-last-tab:'

export default function DashboardPanel({ mode = 'insights', initialTab, films, onBack, onOpenFilm, onOpenPerson, theme, setTheme, onFilmsChanged, isAdmin, canOrder, archivePending, retryArchive, onOpenShelves, onOpenDrives, onDiscoverNav }) {
  const [scList, setScList] = useState(null) // لیست مرجع انتخاب‌شده وقتی از Missing روی اسم لیست کلیک می‌شه
  const cfg = MODES[mode] || MODES.insights
  const allTabs = cfg.groups ? cfg.groups.flatMap((g) => g.tabs) : cfg.tabs
  const realTabs = allTabs.filter((t) => !t.startsWith('@'))
  const [tab, setTab] = useState(() => {
    if (initialTab && realTabs.includes(initialTab)) return initialTab
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(LAST_TAB_PREFIX + mode) : null
    return realTabs.includes(saved) ? saved : realTabs[0]
  })
  const groups = cfg.groups ? cfg.groups.filter((g) => !g.needsOrder || canOrder) : null
  const group = groups ? groups.find((g) => g.tabs.includes(tab)) || groups[0] : null
  const visibleTabs = group ? group.tabs : cfg.tabs
  const tabInfo = (k) => (ACTION_TABS[k] ? ACTION_TABS[k] : { label: cfg.labels?.[k] || TAB_DEFS[k].label, icon: TAB_DEFS[k].icon })

  const changeTab = (key) => {
    if (key === '@shelves') return onOpenShelves?.()
    if (key === '@drives') return onOpenDrives?.()
    setTab(key)
    if (key !== 'sc-lists') setScList(null)
    try {
      window.localStorage.setItem(LAST_TAB_PREFIX + mode, key)
    } catch {
      // ذخیره‌سازی محلی در دسترس نبود؛ مشکلی نیست، فقط تب پیش‌فرض می‌مونه
    }
  }
  const changeGroup = (g) => changeTab(g.tabs.find((t) => !t.startsWith('@')))

  if (mode === 'management' && !isAdmin) {
    return (
      <div className="dashboard-panel">
        <div className="container">
          <button className="btn btn-ghost folder-back" onClick={onBack}>← Back</button>
          <h1 className="dashboard-title">Management</h1>
          <p className="dashboard-panel-loading">This section is for the archive owner only.</p>
        </div>
      </div>
    )
  }

  return (
    <div className={`dashboard-panel dashboard-mode-${mode}`}>
      <div className="container">
        <div className="dashboard-topbar">
          <button className="btn btn-ghost folder-back" onClick={onBack}>
            ← Back
          </button>
          {setTheme && (
            <button
              className="btn btn-ghost theme-toggle"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title="Toggle dark / light"
            >
              {theme === 'dark' ? <IconSun width={16} height={16} /> : <IconMoon width={16} height={16} />}
            </button>
          )}
        </div>
        <p className="dashboard-eyebrow">{cfg.eyebrow}</p>
        <h1 className="dashboard-title">{cfg.title}</h1>
        {isAdmin && mode === 'management' && <ArchiveProtection detailed={['health', 'export'].includes(tab)} />}
        {group && groups.length > 1 && (
          <nav className="dashboard-groups" aria-label={`${cfg.title} groups`}>
            {groups.map((g) => (
              <button key={g.key} className={g.key === group.key ? 'active' : ''} onClick={() => changeGroup(g)}>
                {g.label}
              </button>
            ))}
          </nav>
        )}
        {mode === 'discover' ? (
          <div className="discover-menu-bar">
            <DiscoverMenu current={tab} onSelect={(k) => (k === 'year' || k === 'movements' || k === 'hub' ? onDiscoverNav?.(k) : changeTab(k))} />
          </div>
        ) : (
        <nav className="dashboard-subnav">
          {visibleTabs.map((k) => {
            const { label, icon: Icon } = tabInfo(k)
            return (
              <button key={k} className={`${tab === k ? 'active' : ''}${k === 'orderlist' ? ' tab-order' : ''}`} onClick={() => changeTab(k)} title={label}>
                <Icon width={14} height={14} />
                <span className="dashboard-tab-label">{label}</span>
              </button>
            )
          })}
        </nav>
        )}
        {!films?.length && tab !== 'audit' && tab !== 'trash' ? (
          // لیست کل آرشیو هنوز نرسیده (چند ثانیه اول بعد از بازکردن اپ) — به‌جای صفر نشون بده در حال لود
          <p className="dashboard-panel-loading">Loading the archive… (numbers appear in a few seconds)</p>
        ) : (
          <>
        {tab === 'overview' && (
          <>
            <DashboardOverview films={films} onOpenFilm={onOpenFilm} onOpenPerson={onOpenPerson} isAdmin={isAdmin} onFilmsChanged={onFilmsChanged} />
            {/* Wrapped دیگر تب جدا نیست؛ زیر Overview می‌آید */}
            <Suspense fallback={null}>
              <DashboardWrappedPanel films={films} onOpenPerson={onOpenPerson} />
            </Suspense>
          </>
        )}
        <Suspense fallback={<div className="dashboard-panel-loading">Loading…</div>}>
                    {tab === 'oscars' && <OscarsPanel films={films} onOpenFilm={onOpenFilm} onOpenPerson={onOpenPerson} />}
          {tab === 'genretops' && <GenreTopsPanel films={films} onOpenFilm={onOpenFilm} />}
          {tab === 'countries' && <CountriesMapPanel films={films} onOpenFilm={onOpenFilm} onFilmsChanged={onFilmsChanged} fixedMode={mode === 'insights' ? 'countries' : null} />}
          {tab === 'locations' && <CountriesMapPanel films={films} onOpenFilm={onOpenFilm} onFilmsChanged={onFilmsChanged} fixedMode="locations" />}
          {tab === 'setin' && <CountriesMapPanel films={films} onOpenFilm={onOpenFilm} onFilmsChanged={onFilmsChanged} fixedMode="setin" />}
          {tab === 'themes' && <DashboardThemesPanel films={films} onOpenFilm={onOpenFilm} />}
          {tab === 'crafts' && <CraftsPanel films={films} onOpenFilm={onOpenFilm} />}
          {tab === 'watchlists' && <DashboardWatchlistsPanel films={films} onOpenFilm={onOpenFilm} onFilmsChanged={onFilmsChanged} />}
          {tab === 'followed' && <DashboardFollowedPanel onOpenPerson={onOpenPerson} />}
          {tab === 'collections' && <DashboardCollectionsPanel films={films} onOpenFilm={onOpenFilm} />}
          {tab === 'health' && <DashboardHealthPanel films={films} onOpenFilm={onOpenFilm} onFilmsChanged={onFilmsChanged} />}
          {tab === 'audit' && <DashboardAuditPanel isAdmin={isAdmin} onFilmsChanged={onFilmsChanged} films={films} onOpenFilm={onOpenFilm} />}
          {tab === 'trash' && <DashboardAuditPanel key="trash" initialFilter="trash" isAdmin={isAdmin} onFilmsChanged={onFilmsChanged} films={films} onOpenFilm={onOpenFilm} />}
          {tab === 'directors' && <DirectorsBrowse films={films} onOpenPerson={onOpenPerson} />}
          {SC_TAB[tab] && (
            <SpecialCollections key={tab + (scList || '')} embedded films={films} initialTab={SC_TAB[tab]} initialList={tab === 'sc-lists' ? scList : null} onSwitchTab={(k, label) => { setScList(label || null); changeTab(k); if (label) setScList(label) }} onOpenFilm={onOpenFilm} canOrder={canOrder} pending={archivePending && !films?.length} retry={retryArchive} />
          )}
          {tab === 'apiusage' && <DashboardApiUsagePanel />}
          {tab === 'duplicates' && <DashboardDuplicatesPanel films={films} onOpenFilm={onOpenFilm} onFilmsChanged={onFilmsChanged} />}
          {tab === 'loaned' && <DashboardLoanedPanel films={films} onOpenFilm={onOpenFilm} />}
          {(tab === 'orderlist' || tab === 'legacyorders') && <DashboardOrderListPanel key={tab} legacy={tab === 'legacyorders'} />}
          {tab === 'recommend' && <DashboardRecommendPanel films={films} onOpenFilm={onOpenFilm} />}
          {tab === 'discover' && <DashboardDiscoverPanel films={films} onOpenFilm={onOpenFilm} onFilmsChanged={onFilmsChanged} />}
          {tab === 'export' && <DashboardExportPanel films={films} />}
          {tab === 'roadmap' && <DashboardRoadmapPanel />}
        </Suspense>
          </>
        )}
      </div>
    </div>
  )
}
