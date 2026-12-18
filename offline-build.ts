import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { BIBLE_BOOKS, BIBLE_TRANSLATIONS } from './src/features/bible/bibleBooks.ts'

const sha = (data:string) => createHash('sha256').update(data).digest('hex')

// One immutable file per translation instead of 528 individual phone requests.
export function offlineBuild(root:string):Plugin {
  const files = new Map<string,string>()
  const catalog: Record<string,{url:string;size:number;hash:string}> = {}
  for (const edition of BIBLE_TRANSLATIONS) {
    const dir = resolve(root,'public/bible',edition.code.toLowerCase())
    if (!existsSync(dir) && !edition.isAvailableOffline) continue
    const books: Record<string,unknown> = {}
    for (const {id,chaptersCount} of BIBLE_BOOKS) {
      const data = JSON.parse(readFileSync(resolve(dir,id+'.json'),'utf8'))
      for (let i=1;i<=chaptersCount;i++) {
        const chapter=data[i]
        if (!chapter || !Object.keys(chapter).length ||
            Object.entries(chapter).some(([number,text])=> !/^\d+$/.test(number) || typeof text!=='string' || !text.trim())) {
          throw Error('Missing or invalid chapter in '+edition.code+' '+id+' '+i)
        }
      }
      books[id]=data
    }
    const source=JSON.stringify(books)
    const hash=sha(source)
    const url='/bible/packs/'+edition.code+'-'+hash.slice(0,16)+'.json'
    catalog[edition.code]={url,size:Buffer.byteLength(source),hash}
    files.set(url,source)
  }
  return {
    name:'church-offline',
    config(){return {define:{__BIBLE_PACKS__:JSON.stringify(catalog)}}},
    configureServer(server){
      server.middlewares.use((req,res,next)=>{
        const body=files.get(req.url||'')
        if (!body) return next()
        res.setHeader('Content-Type','application/json')
        res.end(body)
      })
    },
    generateBundle(){
      for (const [name,source] of files) this.emitFile({type:'asset',fileName:name.slice(1),source})
    },
    writeBundle(){
      const dist=resolve(root,'dist')
      const html=readFileSync(resolve(dist,'index.html'),'utf8')
      const worker=readFileSync(resolve(root,'public/sw.js'),'utf8')
      const assets=Array.from(html.matchAll(/(?:href|src)="(\/assets\/[^"]+\.(?:js|css))"/g),m=>m[1])
      if (!assets.some(a=>a.endsWith('.js'))) throw Error('No app shell assets found')
      const paths=['/',...assets,'/icons/icon-192.png','/icons/church-logo.png','/icons/hero-cross-perfect.jpg','/manifest.json']
      const manifest={name:'bjc-shell-'+sha(html+worker).slice(0,16),paths:[...new Set(paths)]}
      writeFileSync(resolve(dist,'sw.js'),'self.bjcShell='+JSON.stringify(manifest)+';\n'+worker)
    }
  }
}
