import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addAwardPosters, findPerson, isBadBio, needsPosters } from '../server/lib/personPage.js'

const reply = (data, ok = true) => new Response(JSON.stringify(data), { status: ok ? 200 : 429 })
function fake(t, routes) {
  const real = globalThis.fetch
  t.after(() => { globalThis.fetch = real })
  globalThis.fetch = async (input) => {
    const url = decodeURIComponent(String(input?.url || input))
    for (const [part, data] of routes) if (url.includes(part)) return data === 429 ? reply({}, false) : reply(data)
    throw new Error('unexpected ' + url)
  }
}
const env = { TMDB_API_KEY: 'k' }
const page = (extract, qid, more = {}) => ({ query: { pages: { 1: { extract, pageprops: { wikibase_item: qid, ...more } } } } })

test('صفحه‌ی درست از روی شناسه پیدا می‌شود، نه هم‌نام', async (t) => {
  fake(t, [
    ['search/person', { results: [{ id: 7, name: 'Sam Reid' }] }],
    ['person/7', { biography: 'x', birthday: '1987-02-19', external_ids: { imdb_id: 'nm1', wikidata_id: 'Q5' } }],
    ['wbgetentities', { entities: { Q5: { sitelinks: { enwiki: { title: 'Sam Reid (actor)' } } } } }],
    ['titles=Sam Reid (actor)', page('Sam Reid is an Australian actor.', 'Q5')],
  ])
  const p = await findPerson(env, 'Sam Reid')
  assert.equal(p.bio, 'Sam Reid is an Australian actor.')
  assert.equal(p.qid, 'Q5')
  assert.equal(p.birthDate, '1987-02-19')
})

test('ابهام‌زدایی و هم‌نام غیرسینمایی قبول نمی‌شود', async (t) => {
  fake(t, [['search/person', { results: [] }], ['titles=A B', page('A B may refer to:', 'Q1', { disambiguation: '' })], ['titles=C D', page('C D was a naval officer.', 'Q2')]])
  for (const name of ['A B', 'C D']) assert.deepEqual([(await findPerson(env, name)).bio, (await findPerson(env, name)).qid], [null, null])
  assert.ok(isBadBio('Patrick Magee may refer to:'))
  assert.ok(!isBadBio('Patrick Magee was an actor.'))
})

test('قطعی سرویس خطا می‌دهد تا نتیجه‌ی خالی ذخیره نشود', async (t) => {
  fake(t, [['search/person', { results: [] }], ['titles=', 429]])
  await assert.rejects(findPerson(env, 'A B'))
})

test('پوستر جایزه از فیلم‌شناسی خود شخص می‌آید', async (t) => {
  fake(t, [
    ['search/person', { results: [{ id: 7, name: 'A B' }] }],
    ['person/7', { combined_credits: {
      cast: [{ title: 'Che: Part One', release_date: '2008-09-05', poster_path: '/che.jpg' }],
      crew: [
        { title: 'Birth', release_date: '1980-01-01', poster_path: '/old.jpg' },
        { title: 'Birth', release_date: '2004-01-01', poster_path: '/new.jpg' },
        { title: 'No Art', release_date: '2004-01-01', poster_path: null },
      ],
    } }],
  ])
  const list = [{ forWork: 'Birth', year: 2005 }, { forWork: 'Che', year: 2008 }, { forWork: 'No Art', year: 2004 }, { forWork: null, year: 2001 }]
  assert.ok(needsPosters(list))
  const done = await addAwardPosters(env, 'A B', list)
  assert.deepEqual(done.map((a) => a.poster?.split('/').pop() ?? a.poster), ['new.jpg', 'che.jpg', null, undefined])
  assert.ok(!needsPosters(done))
})
