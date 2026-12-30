import ArchiveProtection from './ArchiveProtection.jsx'
import { lazy, Suspense, useMemo, useState } from 'react'
import DashboardOverview from './DashboardOverview.jsx'
import FilterMenu from './FilterMenu.jsx'
import { proxyImg } from '../utils/proxyImg.js'
import { IconBarChart, IconTrophy, IconMasks, IconSun, IconMoon, IconSave, IconDice, IconClapper, IconBookshelf, IconLayers, IconHandshake, IconSparkles, IconCheck, IconDocument, IconUser, IconGlobe, IconStar, IconGear, IconDisc, IconSearch, IconCart } from './icons.jsx'
import SureImage from './SureImage.jsx'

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
  // Shopping جدا نیست؛ تب‌هایش بعد از Set In در همین ردیف می‌آیند (فقط برای کاربرهای واردشده)
  insights: { eyebrow: 'Archive', title: 'Archive Insights', tabs: ['overview', 'countries', 'locations', 'setin', 'sc-missing', 'sc-directors', 'sc-sets', 'sc-gaps', 'orderlist'], labels: { countries: 'Countries' }, orderTabs: ['sc-missing', 'sc-directors', 'sc-sets', 'sc-gaps', 'orderlist'] },
  // دنیای سینما (کارت‌های Discover Cinema به یکی از این تب‌ها می‌رن)
  discover: { eyebrow: 'Explore', title: 'Discover Cinema', tabs: ['oscars', 'genretops', 'crafts', 'directors', 'recommend', 'watchlists', 'followed', 'collections', 'themes'], labels: {} },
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
  ['genretops', 'Best by Genre'], ['crafts', 'Best by Craft'],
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

// کارت‌های ورودی Archive Insights: سه پوستر + عنوان و توضیح کوتاه
const HUB_SUB = {
  overview: 'Stats, charts & Wrapped', countries: 'Films by country', locations: 'Where films were shot',
  setin: 'Where stories are set', 'sc-missing': 'Blu-rays still to buy', 'sc-directors': 'Complete a director’s run',
  'sc-sets': 'Finish a collection', 'sc-gaps': 'Missing parts of your sets', orderlist: 'Your personal wish list',
  '@shelves': 'Closets, rows & sections', '@drives': 'Hard drives & folders', duplicates: 'Find double entries',
  loaned: 'Who has what', legacyorders: 'Old shared order list', health: 'Data quality checks',
  discover: 'Data quality & cleanup', trash: 'Restore deleted films', audit: 'Who changed what',
  export: 'Backup & export', apiusage: 'OMDb / TMDB usage', roadmap: 'What’s planned',
}
// بنر اختصاصی هر کارت Archive Insights (public/insights-banners)؛ بقیه‌ی کارت‌ها پوستر/آیکون دارند
const HUB_BANNERS = {
  overview: 'overview', countries: 'countries', locations: 'filming-locations', setin: 'set-in',
  'sc-missing': 'missing-blu-ray', 'sc-directors': 'director-completion', 'sc-sets': 'collection-completion',
  'sc-gaps': 'collection-gaps', orderlist: 'my-order-list',
}
// کارت‌هایی که پوستر مرتبطی ندارند (ابزار/پشتیبان/لاگ): سه کاشی آیکون‌دار
const ICON_ONLY = new Set(['orderlist', 'legacyorders', 'health', 'discover', 'trash', 'audit', 'export', 'apiusage', 'roadmap'])
function InsightsHub({ tabs, sections, films = [], tabInfo, onOpen }) {
  // پوستر مرتبط با هر کارت؛ اگر داده‌ی مرتبط نبود، پوسترهای پر امتیاز آرشیو
  const covers = useMemo(() => {
    const byRating = (a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0)
    const withPoster = films.filter((f) => f.poster).sort(byRating)
    const ranked = withPoster.map((f) => f.poster)
    const uniq = (list) => [...new Set(list.filter(Boolean))]
    const firstCountry = (f) => String(f.country || '').split(',')[0].trim().toLowerCase()
    const pickCountries = () => {
      const seen = new Set(); const out = []
      for (const f of withPoster) {
        const c = firstCountry(f)
        if (!c || seen.has(c) || /usa|united states/.test(c)) continue
        seen.add(c); out.push(f.poster)
        if (out.length >= 3) break
      }
      return out
    }
    const pickDirectors = () => {
      const cnt = new Map()
      withPoster.forEach((f) => String(f.director || '').split(',').map((x) => x.trim()).filter(Boolean).forEach((d) => cnt.set(d, (cnt.get(d) || 0) + 1)))
      const top = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([d]) => d)
      return top.map((d) => withPoster.find((f) => String(f.director || '').includes(d))?.poster)
    }
    const dupes = () => {
      const m = new Map(); films.forEach((f) => f.imdbId && m.set(f.imdbId, [...(m.get(f.imdbId) || []), f]))
      return [...m.values()].filter((v) => v.length > 1).map((v) => v.find((f) => f.poster)?.poster)
    }
    const rules = {
      countries: pickCountries,
      locations: () => withPoster.filter((f) => f.shootingCoords).map((f) => f.poster),
      setin: () => withPoster.filter((f) => f.wikidata?.setIn).map((f) => f.poster),
      'sc-missing': () => withPoster.filter((f) => f.mediaType !== 'physical').map((f) => f.poster),
      'sc-directors': pickDirectors,
      'sc-sets': () => withPoster.filter((f) => f.collectionName).map((f) => f.poster),
      'sc-gaps': () => withPoster.filter((f) => f.collectionName).reverse().map((f) => f.poster),
      '@shelves': () => withPoster.filter((f) => f.mediaType === 'physical').map((f) => f.poster),
      '@drives': () => withPoster.filter((f) => f.mediaType !== 'physical').map((f) => f.poster),
      duplicates: dupes,
      loaned: () => withPoster.filter((f) => f.borrowedTo).map((f) => f.poster),
    }
    return Object.fromEntries(tabs.map((k, idx) => {
      if (ICON_ONLY.has(k)) return [k, []]
      const out = uniq((rules[k]?.() || []).slice(0, 40)).slice(0, 3)
      for (let i = idx * 7; out.length < 3 && i < ranked.length + idx * 7; i += 1) {
        const p = ranked[i % Math.max(ranked.length, 1)]
        if (p && !out.includes(p)) out.push(p)
      }
      return [k, out]
    }))
  }, [films, tabs])
  const card = (k) => {
    const { label, icon: Icon } = tabInfo(k)
    return (
      <button key={k} type="button" className="discover-hub-card" onClick={() => onOpen(k)}>
        <span className="discover-hub-posters">
          {HUB_BANNERS[k] ? (
            <SureImage className="hub-banner" src={`/insights-banners/${HUB_BANNERS[k]}.webp`} alt="" width="1536" height="324" loading="lazy" />
          ) : ICON_ONLY.has(k) ? [0, 1, 2].map((i) => (
            <i key={i} className={`hub-icon-tile hub-icon-tile-${i}`} aria-hidden="true"><Icon width={i === 1 ? 54 : 34} height={i === 1 ? 54 : 34} /></i>
          )) : [0, 1, 2].map((i) => (covers[k] || [])[i]
            ? <img key={i} src={proxyImg(covers[k][i])} alt="" loading="eager" decoding="async" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} />
            : <i key={i} className="discover-hub-ph" aria-hidden="true" />)}
        </span>
        <span className="discover-hub-text">
          <strong><Icon width={14} height={14} style={{ verticalAlign: '-2px', marginInlineEnd: 6 }} />{label}</strong>
          <small>{HUB_SUB[k]}</small>
        </span>
      </button>
    )
  }
  // Management گروه‌بندی دارد (Library / Archive Health / System)؛ Insights یک شبکه‌ی ساده
  if (sections) {
    return (
      <>
        {sections.map((g) => (
          <section key={g.key} className="hub-section">
            <h2 className="hub-section-label">{g.label}</h2>
            <div className="discover-hub-grid">{g.tabs.map(card)}</div>
          </section>
        ))}
      </>
    )
  }
  return <div className="discover-hub-grid">{tabs.map(card)}</div>
}

export default function DashboardPanel({ mode = 'insights', initialTab, films, onBack, onOpenFilm, onOpenPerson, theme, setTheme, onFilmsChanged, isAdmin, canOrder, archivePending, retryArchive, onOpenShelves, onOpenDrives, onDiscoverNav }) {
  const [scList, setScList] = useState(null) // لیست مرجع انتخاب‌شده وقتی از Missing روی اسم لیست کلیک می‌شه
  const cfg = MODES[mode] || MODES.insights
  const allTabs = cfg.groups ? cfg.groups.flatMap((g) => g.tabs) : cfg.tabs
  const realTabs = allTabs.filter((t) => !t.startsWith('@'))
  // Archive Insights مثل Discover و Cinema News با منوی کارت‌های تصویری شروع می‌شود (tab = null)
  const hubMode = mode === 'insights' || mode === 'management'
  const [tab, setTab] = useState(() => {
    if (initialTab && realTabs.includes(initialTab)) return initialTab
    if (hubMode) return null
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(LAST_TAB_PREFIX + mode) : null
    return realTabs.includes(saved) ? saved : realTabs[0]
  })
  const groups = cfg.groups ? cfg.groups.filter((g) => !g.needsOrder || canOrder) : null
  const group = groups ? groups.find((g) => g.tabs.includes(tab)) || groups[0] : null
  const visibleTabs = (group ? group.tabs : cfg.tabs).filter((k) => canOrder || !cfg.orderTabs?.includes(k))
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
          <button className="btn btn-ghost folder-back" data-inner-back={hubMode && tab ? '' : undefined} onClick={() => (hubMode && tab ? setTab(null) : onBack())}>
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
        {group && groups.length > 1 && !hubMode && (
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
        ) : hubMode ? (
          !tab && (
            <InsightsHub tabs={mode === 'management' ? allTabs : visibleTabs} sections={mode === 'management' ? groups : null} films={films} tabInfo={tabInfo} onOpen={changeTab} />
          )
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
        {!tab ? null : !films?.length && tab !== 'audit' && tab !== 'trash' ? (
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
