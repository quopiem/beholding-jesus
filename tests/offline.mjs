import assert from 'node:assert/strict';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';
const server=await preview({preview:{host:'127.0.0.1',port:4196}});
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--disable-background-networking'],headless:true
});
try {
  const base=server.resolvedUrls.local[0];
  const codes=fs.readdirSync('dist/bible/packs').map(file=>file.split('-')[0]);
  const errors=[];
  let breakDownload=true;
  async function open(offline=false){
    const p=await browser.newPage();
    p.setDefaultTimeout(15000);
    await p.setViewport({width:360,height:720,isMobile:true,hasTouch:true});
    p.on('pageerror',e=>errors.push(e.message));
    await p.setRequestInterception(true);
    p.on('request',r=>{
      if(breakDownload && r.url().startsWith(base+'bible/packs/ADB-')){
        breakDownload=false;
        return r.respond({contentType:'application/json',body:'{}'});
      }
      return r.url().startsWith(base)||r.url().startsWith('data:')?r.continue():r.abort();
    });
    if(offline) await p.setOfflineMode(true);
    return p;
  }
  let page=await open();
  const click=async selector=>{await page.waitForSelector(selector,{visible:true});await page.click(selector);};
  const ready=async text=>page.waitForFunction(t=>document.body.innerText.includes(t),{timeout:70000},text);
  await page.goto(base+'#offline-bible',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await click('main button.underline');
  await ready('Download all');
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText==='Download all').click());
  await ready('Could not save ADB');
  assert.equal(await page.$$eval('[data-edition]',items=>items.filter(e=>e.innerText.includes('Ready offline')).length),codes.length-1);
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText==='Resume downloads').click());
  await ready('editions are ready offline');
  console.log('Verified shell and downloaded',codes);
  assert.equal(await page.$$eval('[data-edition]',items=>items.filter(e=>e.innerText.includes('Ready offline')).length),codes.length);
  const validated=await page.evaluate(async()=>{
    const cache=await caches.open('bjc-bibles-v1');
    const results=[];
    for(const req of await cache.keys()){
      const pack=await (await cache.match(req)).json();
      results.push([Object.keys(pack).length,Object.values(pack).reduce((n,book)=>n+Object.keys(book).length,0)]);
    }
    return results;
  });
  assert.deepEqual(validated,codes.map(()=>[66,1189]));
  await page.close();
  page=await open(true);
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('[aria-label="Bible book"]');
  await page.select('[aria-label="Bible book"]','REV');
  await page.select('[aria-label="Chapter"]','22');
  for(const code of codes) {
    await click('main button.underline');
    await click('[data-edition="'+code+'"]');
    const chapter=JSON.parse(fs.readFileSync('public/bible/'+code.toLowerCase()+'/REV.json','utf8'))[22];
    const expected=Object.values(chapter).map(v=>v.replace(/\s+/g,' ').trim());
    await page.waitForFunction(list=>{
      const verses=[...document.querySelectorAll('article span')];
      return list.length===verses.length && verses.every((v,i)=>v.lastChild.previousSibling?.textContent===list[i] || v.textContent.includes(list[i]));
    },{},expected);
    console.log('Offline Revelation 22 matched',code);
  }
  await page.select('[aria-label="Bible book"]','PSA');
  await page.select('[aria-label="Chapter"]','119');
  await page.waitForFunction(()=>document.querySelectorAll('article sup').length===176);
  await click('main button.underline');
  await click('[data-edition="MBB"]');
  if(!codes.includes('MBB')) await ready('Choose a saved translation');
  const user={id:'offline-test',name:'Test Member',username:'reader',role:'regular_member',ministryIds:[]};
  await page.evaluate(user=>localStorage.setItem('bjc_auth_session_v1',JSON.stringify({userId:user.id,user,expiresAt:new Date(Date.now()+3600000)})),user);
  await page.close();
  page=await open(true);
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await click('nav [aria-label="Bible"]');
  await page.waitForSelector('#verse-1');
  await click('[title="Choose Bible Translation"]');
  await click('[data-edition="ADB"]');
  await ready('ADB · 66 books offline');
  await click('[aria-label="Next Chapter"]');
  await page.waitForSelector('#verse-1');
  await page.waitForFunction(()=>localStorage.getItem('bjc-reader-offline-test')?.includes('"chapter":11'));
  await page.reload({waitUntil:'domcontentloaded'});
  await click('nav [aria-label="Bible"]');
  await ready('Joshua 11');
  await page.waitForSelector('#verse-1');
  await ready('ADB · 66 books offline');
  assert.deepEqual(errors,[]);
  console.log('Guest cold launch, all saved editions, longest chapter and member resume passed offline');
} finally {
  await browser.close();
  await server.close();
}
