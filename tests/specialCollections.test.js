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
test('CSV counts only Blu-ray',()=>{
 const film={title:'Example',year:2000,itemType:'movie'}
 const index=archiveIndex(['physical','digital'].map(mediaType=>({...film,mediaType})))
 const rows=compareList(index,[csvList('Title,Year\nExample,2000','example')])
 assert.equal(coverage(rows).owned,1)
 assert.ok(!rows[0].digital && rows[0].physical)
})

test('digital copies cannot hide Blu-ray gaps or affect review',()=>{
 const movie={title:'Example',year:2000,mediaType:'digital',country:'Spain',director:'A'}
 const list=csvList('Title,Year\nExample,2000','example')
 const index=archiveIndex([movie])
 assert.equal(coverage(compareList(index,[list])).missing,1)
 assert.deepEqual(index.countries,[])
 assert.deepEqual(index.directors,[])
 const uncertain=archiveIndex([movie,{...movie,mediaType:'physical',year:2001}])
 assert.equal(coverage(compareList(uncertain,[list])).review,1)
})
