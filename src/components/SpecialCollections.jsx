import { useRef, useEffect, useMemo, useState } from 'react'
import { archiveIndex, compareList, coverage, csvList, gapGroups, normalize, referenceLists } from '../utils/specialCollections.js'
import { addToOrderList } from '../utils/orderList.js'
import { proxyImg } from '../utils/proxyImg.js'
import FilterMenu from './FilterMenu.jsx'
import './specialCollections.css'

const builtIns = referenceLists()
const tabs = { missing: 'Missing Blu-ray', lists: 'List Coverage', directors: 'Director Completion', sets: 'Collection Completion', gaps: 'Collection Gaps' }
const filters = { missing:'Missing', physical:'Owned', all:'All', review:'Check Match', watched:'Watched' }
// نام مجموعه بدون «Collection» آخرش (فقط نمایش؛ داده دست‌نخورده)
const sorts = { list:'Default order', newest:'Year · newest', oldest:'Year · oldest', title:'Title A–Z', missing:'Missing first' }
const sorters = {
  newest:(a,b)=>(Number(b.year)||0)-(Number(a.year)||0),
  oldest:(a,b)=>(Number(a.year)||9999)-(Number(b.year)||9999),
  title:(a,b)=>normalize(a.title).localeCompare(normalize(b.title)),
  missing:(a,b)=>(isMissing(b)-isMissing(a)),
}
const shortName = n => String(n||'').replace(/\s+Collection$/i,'')
const isMissing = r => !r.film && !r.possible
const matches = (r, filter) => {
  if (filter === 'missing') return isMissing(r)
  if (filter === 'review') return r.possible
  return filter === 'all' || r[filter]
}

function Summary({rows}) {
  const s = coverage(rows)
  return <div className="sc-summary">
    <div><b>{s.percent ?? 0}%</b><span>Blu-ray · {s.owned} of {s.total}</span></div>
    <div><b>{s.missing}</b><span>Missing</span></div>
    <div><b>{s.review}</b><span>Check match</span></div>
    <progress aria-label="Blu-ray coverage" value={s.owned} max={s.total || 1} />
  </div>
}

const orderKey = m => normalize(m.title) + ':' + (m.year || m.releaseDate?.slice(0,4) || '')

function Poster({movie,art}) {
  const ref = useRef(null)
  const [url,setUrl] = useState(null)
  useEffect(()=>{
    if (art || url || !ref.current || movie.sources.has('Your CSV') || [...movie.sources].every(x=>x.startsWith('Your CSV'))) return
    const controller = new AbortController()
    const observer = new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return
      observer.disconnect()
      fetch('/api/title-search?type=movie&q='+encodeURIComponent(movie.title),{signal:controller.signal})
        .then(r=>r.ok?r.json():[])
        .then(items=>setUrl(items.find(x=>x.year===Number(movie.year) && normalize(x.title)===normalize(movie.title))?.poster))
        .catch(()=>{})
    })
    observer.observe(ref.current)
    return ()=>{observer.disconnect();controller.abort()}
  },[movie,art,url])
  const poster = art || url ? <img loading="lazy" src={proxyImg(art || url)} alt="" /> : <div ref={ref} className="sc-year">{movie.year}</div>
  if (!isMissing(movie)) return poster
  const params = new URLSearchParams({title:movie.title,year:String(movie.year)})
  if (movie.tmdbId) params.set('tmdbId',movie.tmdbId)
  const href = /^tt[0-9]+$/.test(movie.imdbId) ? 'https://www.imdb.com/title/'+movie.imdbId+'/' : '/api/imdb-go?type=movie&'+params
  const label = 'Open '+movie.title+' ('+movie.year+') on IMDb'
  return <a className="sc-imdb" href={href} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}>{poster}</a>
}

async function exportOrders(items) {
  const x = await import('xlsx')
  const book=x.utils.book_new()
  const sheet=x.utils.json_to_sheet(items.map(m=>({Format:'Blu-ray',Title:m.title,Year:m.year,Director:m.director || '',Lists:m.sources.size,Sources:[...m.sources].join(' / ')})))
  sheet['!cols']=[12,40,10,28,10,80].map(wch=>({wch}))
  x.utils.book_append_sheet(book,sheet,'Blu-ray')
  x.writeFile(book,'Blu-ray-shopping.xlsx')
}

function Order({movie,onAdded}) {
  const [label, setLabel] = useState('＋ Order')
  async function save() {
    setLabel('Adding…')
    try {
      const result = await addToOrderList({title:movie.title, releaseDate:movie.releaseDate || movie.year + '-01-01',
        source:'Blu-ray / '+[...movie.sources].join(' / '), director:movie.director || null})
      onAdded(movie)
      setLabel(result.alreadyExists ? 'On order list' : 'Added ✓')
    } catch { setLabel('Retry order') }
  }
  return <button type="button" className="btn sc-order" onClick={save} disabled={!['＋ Order','Retry order'].includes(label)}>{label}</button>
}

function Results({ rows, initial = 'missing', onOpenFilm, canOrder, orders, onAdded, onSource, hideSummary = false, filter: filterProp, onFilter, lead }) {
  const [own, setOwn] = useState(initial)
  const filter = filterProp ?? own
  const setFilter = onFilter || setOwn
  const [query,setQuery] = useState('')
  const [limit,setLimit] = useState(30)
  const [sort,setSort] = useState('list')
  const q = normalize(query)
  const filtered = rows.filter(r => matches(r,filter) && (!q || normalize([r.title,r.originalTitle,r.director,r.year].join(' ')).includes(q)))
  // مرتب‌سازی پایدار؛ «Default order» ترتیب فهرست مرجع (یا تعداد فهرست‌ها در All Lists) را نگه می‌دارد
  const visible = sort === 'list' ? filtered : [...filtered].sort(sorters[sort])
  const ordered = m => orders?.has(orderKey(m)) || orders?.has(normalize(m.title)+':')
  const shopping = visible.filter(m=>isMissing(m) && !ordered(m))
  return <>
    {!hideSummary && <Summary rows={rows} />}
    <div className="sc-tools sc-filters">
      {lead}
      <FilterMenu className="sc-menu" label="Status" ariaLabel="Status" value={filter} searchable={false}
        options={Object.entries(filters).map(([id,text])=>({value:id,label:text,count:rows.filter(r=>matches(r,id)).length}))}
        onChange={v=>{setFilter(v);setLimit(30)}} />
      <FilterMenu className="sc-menu" label="Sort" ariaLabel="Sort" value={sort} searchable={false}
        options={Object.entries(sorts).map(([id,text])=>({value:id,label:text}))} onChange={v=>{setSort(v);setLimit(30)}} />
      <input className="input sc-search" type="search" placeholder="Find a film or director" aria-label="Search results" value={query} onChange={e=>{setQuery(e.target.value);setLimit(30)}} />
      {canOrder && shopping.length>0 && <button className="btn btn-ghost" disabled={!orders} onClick={()=>exportOrders(shopping)}>Excel ({shopping.length})</button>}
      {canOrder && !orders && <small>Order list unavailable or loading</small>}
      <small className="sc-count">{visible.length} titles</small>
    </div>
    {filter === 'missing' && <p className="sc-note">No Blu-ray match by title and year. Check alternate titles before ordering.</p>}
    {filter === 'review' && <p className="sc-note">The title matches, but its year differs or is unknown. These titles are excluded from Missing.</p>}
    {!visible.length && <p className="sc-note">No titles in this selection.</p>}
    <div className="sc-results">
      {visible.slice(0,limit).map(r=>{
        const target = r.film || r.possible
        const art = target?.poster || r.poster
        return <article className="sc-film" data-state={r.possible ? "review" : r.physical ? "owned" : "missing"} key={r.id}>
          <Poster key={orderKey(r)} movie={r} art={art} />
          <div className="sc-copy">
            <small>{r.year} {r.director && ' · ' + r.director}</small>
            <h3>{r.title}</h3>
            <div className="sc-badges">{[...r.sources].map(source=>onSource ?
              <button type="button" onClick={()=>onSource(source)} key={source}>{source}</button> :
              <span key={source}>{source}</span>)}</div>
            <small className="sc-status">{r.possible ? 'Possible match · ' + target.title + ' (' + (target.year || '?') + ')' :
              [r.physical && 'Owned on Blu-ray', r.watched && 'Watched'].filter(Boolean).join(' · ') || 'Missing Blu-ray'}</small>
          </div>
          <div className="sc-actions">
            {target && <button className="btn btn-ghost" onClick={()=>onOpenFilm(target)}>{r.possible ? 'Check' : 'Open'}</button>}
            {canOrder && !r.physical && !r.possible && (ordered(r) ? <small>On order list</small> : orders && <Order movie={r} onAdded={onAdded} />)}
          </div>
        </article>
      })}
    </div>
    {visible.length > limit && <button className="btn btn-ghost" onClick={()=>setLimit(limit+30)}>Show more</button>}
  </>
}

function RemoteList({ index, director, ...actions }) {
  const [query,setQuery] = useState('')
  const [picked,setPicked] = useState(null)
  const [data,setData] = useState(null)
  const [failed,setFailed] = useState(false)
  const [limit,setLimit] = useState(24)
  const choices = useMemo(()=> director ? index.directors.map(name=>[name,name]) : index.sets, [director,index])
  const hits = useMemo(()=>choices.filter(([,name])=>normalize(name).includes(normalize(query))),[query,choices])
  const choose = item => {setPicked(item);setData(null);setFailed(false)}
  useEffect(()=>{
    if (!picked) return
    const controller = new AbortController()
    const params = new URLSearchParams(director ? {name:picked.label} : {id:picked.id})
    if (picked.person) params.set('id',picked.person)
    fetch('/api/special/' + (director ? 'director' : 'collection') + '?' + params, { signal:controller.signal })
      .then(r=>{if (!r.ok) throw new Error(); return r.json()})
      .then(result=>{if (!controller.signal.aborted) setData(result)})
      .catch(()=>{if(!controller.signal.aborted) setFailed(true)})
    return ()=>controller.abort()
  },[picked,director])
  const rows = useMemo(()=>data?.movies ? compareList(index,[{group:'TMDB', label:data.person?.name || data.name || picked.label, movies:data.movies}]) : [],[data,index,picked])
  return <>
    <p className="sc-note">{director ? 'Released TMDB movie credits as Director, including shorts and documentaries. Search the archive or enter a name.' : 'TMDB collections already identified in your Blu-ray archive. Open a film to discover its collection. Only released entries with a date count.'}</p>
    <form className="sc-tools" onSubmit={e=>{e.preventDefault();if (director && query.trim()) choose({label:query.trim()});else if(hits.length) choose({id:hits[0][0],label:hits[0][1]})}}>
      <input className="input" type="search" aria-label={director?'Director':'Collection'} placeholder={director?'Director name':'Search collections'} value={query}
        onChange={e=>{setQuery(e.target.value);setLimit(24);choose(null)}} />
      {director && <button type="submit" className="btn btn-primary" disabled={!query.trim()}>Check credits</button>}
    </form>
    {!picked ? <>
      <div className="sc-grid sc-grid-cards">{hits.slice(0,limit).map(([id,label])=>{const text=director?label:shortName(label);return <button key={id} title={text} onClick={()=>choose({id,label})}><span className="sc-grid-label">{text}</span><span className="sc-grid-arrow" aria-hidden="true">→</span></button>})}</div>
      {!hits.length && <p className="sc-note">No matching entries in your Blu-ray archive.</p>}
      {hits.length>limit && <button className="btn btn-ghost" onClick={()=>setLimit(limit+24)}>Show more</button>}
    </> : <>
      <button className="btn btn-ghost" onClick={()=>choose(null)}>← Results</button>
      <h2 className="sc-heading">{director ? (data?.person?.name || data?.name || picked.label) : shortName(data?.name || picked.label)}</h2>
      {failed ? <button className="btn btn-ghost" onClick={()=>choose({...picked})}>TMDB unavailable · Retry</button>
        : !data ? <p role="status">Checking TMDB…</p>
        : data.choices?.length ? <div className="sc-grid sc-grid-cards">{data.choices.map(p=>{const t=p.name+' · '+(p.known || p.id);return <button key={p.id} title={t} onClick={()=>choose({...picked,person:String(p.id)})}><span className="sc-grid-label">{t}</span><span className="sc-grid-arrow" aria-hidden="true">→</span></button>})}</div>
        : rows.length ? <Results rows={rows} initial="all" {...actions} /> : <p className="sc-note">No released credits found. Coverage unknown.</p>}
    </>}
  </>
}

function Gaps({rows,index,...actions}) {
  const [dimension,setDimension] = useState('genres')
  const [selected,setSelected] = useState('')
  const groups = useMemo(()=>gapGroups(rows,dimension),[rows,dimension])
  const current = groups.find(g=>g.label===selected)
  return <>
    <div className="sc-tools">{Object.entries({genres:'Genre',decade:'Decade',countries:'Country'}).map(([k,v])=>
      <button className="btn btn-ghost" key={k} aria-pressed={dimension===k} onClick={()=>{setDimension(k);setSelected('')}}>{v}</button>)}</div>
    {dimension==='countries' && !groups.length ? <>
      <p className="sc-note">Fewest titles in your Blu-ray archive by production country. Import a CSV with Country in List Coverage to compare against a reference.</p>
      <div className="sc-grid sc-grid-cards">{index.countries.map(([country,count])=><div key={country} title={country}><span className="sc-grid-label">{country}</span><span className="sc-grid-meta">{count} titles</span></div>)}</div>
    </> : <>
      <p className="sc-note">Lowest coverage first. Only reference films with a known {dimension==='countries'?'country':dimension==='genres'?'genre':'year'} are counted.</p>
      <div className="sc-grid sc-grid-cards">{groups.map(g=><button key={g.label} title={g.label} aria-pressed={g===current} onClick={()=>setSelected(g.label)}>
        <span className="sc-grid-label">{g.label}</span><span className="sc-grid-meta">{g.owned}/{g.total} · {g.percent}%</span>
      </button>)}</div>
      {current && <><h2 className="sc-heading">{current.label}</h2><Results key={selected} rows={current.items} initial="missing" {...actions} /></>}
    </>}
  </>
}

export default function SpecialCollections({ films, initialTab, onBack, onOpenFilm, canOrder, pending, retry, embedded = false, initialList, onSwitchTab }) {
  const [tab,setTab] = useState(initialTab === 'lists' ? 'missing' : (initialTab || 'missing'))
  const [status,setStatus] = useState('missing')
  const [list,setList] = useState(initialList || 'all')
  const [custom,setCustom] = useState(null)
  const [fileError,setFileError] = useState('')
  const lists = useMemo(()=>custom ? [custom,...builtIns] : builtIns,[custom])
  const index = useMemo(()=>archiveIndex(films),[films])
  const all = useMemo(()=>compareList(index,lists).sort((a,b)=>b.sources.size-a.sources.size || a.title.localeCompare(b.title)),[index,lists])
  const selected = lists.find(l=>l.group+' · '+l.label===list)
  const rows = useMemo(()=>selected ? compareList(index,[selected]) : all,[index,selected,all])
  const [orders,setOrders] = useState(null)
  useEffect(()=>{
    if (!canOrder) return
    const controller=new AbortController()
    fetch('/api/order-list',{signal:controller.signal}).then(r=>r.ok?r.json():null)
      .then(items=>{if(Array.isArray(items)) setOrders(new Set(items.map(orderKey)))})
      .catch(()=>{})
    return ()=>controller.abort()
  },[canOrder])
  const actions = {onOpenFilm,canOrder,orders,onAdded:m=>setOrders(prev=>new Set(prev).add(orderKey(m)))}
  const onSource = label => {
    // داخل Shopping تب بیرونی هم باید List Coverage بشه، نه فقط state داخلی
    setList(label);setTab('missing')
    window.scrollTo(0,0)
  }
  const importList = async e => {
    const file = e.target.files[0]
    if (!file) return
    e.target.value = ''
    try {
      if (file.size > 2000000) throw new Error('Choose a CSV smaller than 2 MB.')
      const next = csvList(await file.text(),file.name)
      setCustom(next); setList(next.group+' · '+next.label); setFileError('')
    } catch(error) { setFileError(error.message) }
  }
  const body = <>
    {/* embedded: داخل Shopping؛ تب انتخاب‌شده از بیرون میاد و هدر/ناوبری تکراری نیست */}
    {!embedded && <button className="btn btn-ghost" onClick={onBack}>← Back</button>}
    {!embedded && <p className="dashboard-eyebrow">Blu-ray only · {lists.length} reference lists</p>}
    {!embedded && <h1 className="dashboard-title">Special Collections</h1>}
    {!embedded && <nav className="sc-tabs" aria-label="Special Collections">{Object.entries(tabs).map(([id,label])=>
      <button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>}
    {pending ? <p role="status">Loading the archive…</p> : !films.length ?
      <button className="btn btn-ghost" onClick={retry}>Archive unavailable · Retry</button> :
      tab==='directors'||tab==='sets' ? <RemoteList key={tab} director={tab==='directors'} index={index} {...actions}/> : <>
        {fileError && <p role="alert">{fileError}</p>}
        {tab==='gaps' ? <Gaps rows={all} index={index} {...actions}/> : <>
          <Results key={tab+list} rows={rows} initial='missing' filter={status} onFilter={setStatus} onSource={onSource} {...actions}
            lead={<>
              <FilterMenu className="sc-menu sc-menu-list" label="List" ariaLabel="Reference list" value={list} searchable align="left" onChange={setList}
                options={[{value:'all',label:'All Lists'},...lists.map(l=>({value:l.group+' · '+l.label,label:l.group+' · '+l.label}))]} />
              <label className="btn btn-ghost sc-upload">Import CSV<input type="file" accept=".csv" onChange={importList}/></label>
              {custom && <button className="btn btn-ghost" onClick={()=>{setCustom(null);setList('all')}}>Clear CSV</button>}
            </>} />
          <p className="sc-note">Ranked by number of lists. Pick a list badge to filter by it. CSV import is local only (Title or Name and Year; optional IMDb ID, Director, Genre, Country). Matches use IMDb ID or title and year.</p>
        </>}
      </>}
  </>
  return embedded ? <div className="sc-page sc-embedded">{body}</div> : <main className="dashboard-panel sc-page"><div className="container">{body}</div></main>
}
