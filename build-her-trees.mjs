import fs from 'node:fs'
import {gunzipSync} from 'node:zlib'
const items=fs.readdirSync('her-trees-assets').filter(x=>/^assets-\d{3}\.pack$/.test(x)).sort()
const data=gunzipSync(Buffer.concat(items.map(x=>fs.readFileSync('her-trees-assets/'+x))))
fs.mkdirSync('public/her-trees/media',{recursive:true})
let offset=0,n=0
while(offset<data.length){
 const len=data.readUInt32LE(offset),size=data.readUInt32LE(offset+4);offset+=8
 const name=data.toString('utf8',offset,offset+len);offset+=len
 if(!/^(world\.json|media\/\d+\.(webp|mp3))$/.test(name)||offset+size>data.length)throw Error('Invalid asset')
 fs.writeFileSync('public/her-trees/'+name,data.subarray(offset,offset+size))
 offset+=size;n++
}
if(n!==839)throw Error('Missing assets')
console.log(n+' web assets ready')