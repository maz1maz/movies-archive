import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const bundle = await build({
  stdin: { contents: `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import Shelf from './src/components/LocationBrowserModal.jsx'
    const films=Array.from({length:42},(_,i)=>({id:String(i+1),title:'Film '+String(i+1).padStart(2,'0'), closet:'1',row:'2',shelf:'1',year:2015,director:'Example Director',rating:7.8,mediaType:'physical',poster:'/poster.svg'}))
    films[30].copies=2
    const root = createRoot(document.getElementById('root'))
    window.show = focus => root.render(<Shelf key={String(focus)} canEdit films={films} onSelectFilm={f=>window.chosen=f.id} onClose={()=>{}} focusFilm={focus ? films[15]:null} />)
    show(false)
  `, resolveDir:process.cwd(),loader:'jsx' },jsx:'automatic',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}
})
const browser = await chromium.launch({...(process.env.CHROME_PATH ? { executablePath:process.env.CHROME_PATH } : {channel:'chrome'}), args:['--disable-gpu']})
try {
  for (const width of [393,320,430,1366]) {
    const p = await browser.newPage({viewport:{width,height:width===320?614:850},hasTouch:width<640})
    p.setDefaultTimeout(4500)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*', r => r.request().resourceType()==='document' ? r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>'}) : r.request().resourceType()==='image' ? r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#643c29"/><text fill="white" x="25" y="130">Cinema Archive</text></svg>'}) : r.abort())
    await p.goto('https://example.test/')
    await p.addStyleTag({content:readFileSync('src/styles.css','utf8')})
    await p.addScriptTag({content:bundle.outputFiles[0].text})
    const see=async name=>{
      await p.waitForTimeout(360)
      const diff=await p.locator('.location-browser-body').evaluate(el=>el.scrollWidth-el.clientWidth)
      console.log(width,name,'overflow',diff,errors)
      if (process.env.SHELF_PREVIEWS && width===393) await p.screenshot({path:'.wrangler/mobile-'+name+'.png'})
      assert.ok(diff<=1)
    }
    await p.locator('.closet-card').first().waitFor()
    if (width<=640) {
      await see('closets')
      assert.equal(await p.locator('.closet-card').count(),8)
      assert.equal(await p.locator('.location-browser-selectors').isVisible(),false)
      await p.locator('.closet-card').first().click()
      await see('rows')
      await p.locator('.cabinet-row').nth(1).locator('.cabinet-section').first().click()
      await see('section')
      assert.equal(await p.locator('.shelf-fill-panel').isVisible(),false)
      assert.equal(await p.locator('.shelf-empty-btn').isVisible(),false)
      await p.locator('.shelf-mobile-tools').click()
      await see('tools')
      assert.ok(await p.locator('.shelf-fill-panel').isVisible())
      await p.locator('.shelf-mobile-tools').click()
      await p.locator('.shelf-view-actions .view-toggle button').last().click()
      await see('list')
      await p.locator('.shelf-view-actions .view-toggle button').nth(1).click()
      await see('spines')
    }
    await p.evaluate(()=>window.show(true))
    if (width<=640) {
      await see('direct')
      assert.match(await p.locator('.mobile-shelf-nav').innerText(),/Slot 16 \/ 43/)
      await p.getByLabel('Next slot').tap()
      await p.waitForFunction(()=>document.querySelector('.mobile-shelf-nav')?.innerText.includes('Slot 17 /'))
      await p.locator('.mobile-shelf-info button').tap()
      assert.equal(await p.evaluate(()=>window.chosen),'17')
      await p.locator('.mobile-shelf-track').evaluate(el=>el.scrollTo(el.scrollWidth,0))
      await p.waitForFunction(()=>document.querySelector('.mobile-shelf-nav')?.innerText.includes('Slot 43 /'))
    } else {
      await p.locator('.shelf-focus-target').waitFor()
      assert.equal(await p.locator('.bluray-case.is-open').count(),5)
    }
    assert.deepEqual(errors,[])
    await p.close()
  }
} finally { await browser.close() }
