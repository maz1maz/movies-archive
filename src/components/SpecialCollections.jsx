import { useRef, useEffect, useMemo, useState } from 'react'
import { archiveIndex, compareList, coverage, csvList, gapGroups, normalize, referenceLists } from '../utils/specialCollections.js'
import { addToOrderList } from '../utils/orderList.js'
import { proxyImg } from '../utils/proxyImg.js'
import './specialCollections.css'

const builtIns = referenceLists()
const tabs = { missing: 'Missing Blu-ray', lists: 'List Coverage', directors: 'Director Completion', sets: 'Collection Completion', gaps: 'Collection Gaps' }
const filters = { all:'All titles', missing:'Missing Blu-ray', physical:'Owned on Blu-ray', watched:'Watched', review:'Check match' }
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

function Results({ rows, initial = 'missing', onOpenFilm, canOrder, orders, onAdded, onSource, hideSummary = false }) {
  const [filter, setFilter] = useState(initial)
  const [query,setQuery] = useState('')
  const [limit,setLimit] = useState(30)
  const q = normalize(query)
  const visible = rows.filter(r => matches(r,filter) && (!q || normalize([r.title,r.originalTitle,r.director,r.year].join(' ')).includes(q)))
  const ordered = m => orders?.has(orderKey(m)) || orders?.has(normalize(m.title)+':')
  const shopping = visible.filter(m=>isMissing(m) && !ordered(m))
  return <>
    {!hideSummary && <Summary rows={rows} />}
    <div className="sc-tools">
      <input className="input" type="search" placeholder="Find a film or director" aria-label="Search results" value={query} onChange={e=>{setQuery(e.target.value);setLimit(30)}} />
      <select className="input" aria-label="Ownership" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(30)}}>
        {Object.entries(filters).map(([id,text])=><option key={id} value={id}>{text}</option>)}
      </select>
      {canOrder && shopping.length>0 && <button className="btn btn-ghost" disabled={!orders} onClick={()=>exportOrders(shopping)}>Excel ({shopping.length})</button>}
      {canOrder && !orders && <small>Order list unavailable or loading</small>}
      <small>{visible.length} titles</small>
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
      <div className="sc-grid">{hits.slice(0,limit).map(([id,label])=><button key={id} onClick={()=>choose({id,label})}>{label} <span>→</span></button>)}</div>
      {!hits.length && <p className="sc-note">No matching entries in your Blu-ray archive.</p>}
      {hits.length>limit && <button className="btn btn-ghost" onClick={()=>setLimit(limit+24)}>Show more</button>}
    </> : <>
      <button className="btn btn-ghost" onClick={()=>choose(null)}>← Results</button>
      <h2>{data?.person?.name || data?.name || picked.label}</h2>
      {failed ? <button className="btn btn-ghost" onClick={()=>choose({...picked})}>TMDB unavailable · Retry</button>
        : !data ? <p role="status">Checking TMDB…</p>
        : data.choices?.length ? <div className="sc-grid">{data.choices.map(p=><button key={p.id} onClick={()=>choose({...picked,person:String(p.id)})}>{p.name} · {p.known || p.id}</button>)}</div>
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
      <div className="sc-grid">{index.countries.map(([country,count])=><div key={country}>{country} <span>{count} titles</span></div>)}</div>
    </> : <>
      <p className="sc-note">Lowest coverage first. Only reference films with a known {dimension==='countries'?'country':dimension==='genres'?'genre':'year'} are counted.</p>
      <div className="sc-grid">{groups.map(g=><button key={g.label} aria-pressed={g===current} onClick={()=>setSelected(g.label)}>
        <strong>{g.label}</strong> <span>{g.owned}/{g.total} · {g.percent}%</span>
      </button>)}</div>
      {current && <><h2>{current.label}</h2><Results key={selected} rows={current.items} initial="missing" {...actions} /></>}
    </>}
  </>
}

export default function SpecialCollections({ films, initialTab, onBack, onOpenFilm, canOrder, pending, retry, embedded = false, initialList, onSwitchTab }) {
  const [tab,setTab] = useState(initialTab || 'missing')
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
    if (onSwitchTab) onSwitchTab('sc-lists', label)
    else {setList(label);setTab('lists')}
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
  return <main className="dashboard-panel sc-page"><div className="container">
    {/* embedded: داخل Management → Shopping؛ تب انتخاب‌شده از بیرون میاد و هدر/ناوبری تکراری نیست */}
    {!embedded && <button className="btn btn-ghost" onClick={onBack}>← Back</button>}
    {!embedded && <p className="dashboard-eyebrow">Blu-ray only · {lists.length} reference lists</p>}
    {!embedded && <h1 className="dashboard-title">Special Collections</h1>}
    {!embedded && <nav className="sc-tabs" aria-label="Special Collections">{Object.entries(tabs).map(([id,label])=>
      <button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>}
    {pending ? <p role="status">Loading the archive…</p> : !films.length ?
      <button className="btn btn-ghost" onClick={retry}>Archive unavailable · Retry</button> :
      tab==='directors'||tab==='sets' ? <RemoteList key={tab} director={tab==='directors'} index={index} {...actions}/> : <>
        {tab==='lists' && <div className="sc-tools">
          <select aria-label="Reference list" className="input" value={list} onChange={e=>setList(e.target.value)}>
            <option value="all">All reference lists</option>
            {lists.map(l=><option value={l.group+' · '+l.label} key={l.group+l.label}>{l.group} · {l.label}</option>)}
          </select>
          <label className="btn btn-ghost sc-upload">Import CSV<input type="file" accept=".csv" onChange={importList}/></label>
          {custom && <button className="btn btn-ghost" onClick={()=>{setCustom(null);setList('all')}}>Clear CSV</button>}
        </div>}
        {tab==='lists' && <p className="sc-note">Local comparison only. CSV needs Title or Name and Year. Optional columns include IMDb ID, Director, Genre and Country. Leaving this page clears the file.</p>}
        {fileError && <p role="alert">{fileError}</p>}
        {tab==='gaps' ? <Gaps rows={all} index={index} {...actions}/> : <>
          <p className="sc-note">{tab==='missing' ? 'Ranked by number of lists. Select a list badge to see its coverage. ' : ''}Genre and craft picks are Cinefilm selections. Oscar years refer to ceremonies. Matches use IMDb ID or title and year.</p>
          <Results key={tab+(tab==='lists'?list:'')} rows={tab==='missing'?all:rows} initial='missing' onSource={tab==='missing'?onSource:null} {...actions}/>
        </>}
      </>}
  </div></main>
}
