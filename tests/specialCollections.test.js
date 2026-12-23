import test from 'node:test'
import assert from 'node:assert/strict'
import {archiveIndex,compareList,referenceLists,csvList,coverage} from '../src/utils/specialCollections.js'
test('reference sources and missing films',()=>{
 const lists=referenceLists()
 assert.equal(lists.length,24)
 const rows=compareList(archiveIndex([]),lists)
 assert.ok(rows.some(r=>r.sources.size>1))
 assert.equal(coverage(rows).missing,rows.length)
})
test('CSV matches both formats',()=>{
 const film={title:'Example',year:2000,itemType:'movie'}
 const index=archiveIndex(['physical','digital'].map(mediaType=>({...film,mediaType})))
 const rows=compareList(index,[csvList('Title,Year\nExample,2000','example')])
 assert.equal(coverage(rows).owned,1)
 assert.ok(rows[0].digital && rows[0].physical)
})
