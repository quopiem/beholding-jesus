// Run against the production build with simulated public data.
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
import assert from 'node:assert/strict';
const browser = await puppeteer.launch({
  executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,
});
const server = await preview({preview:{host:'127.0.0.1',port:4193}});
try {
  const base = server.resolvedUrls.local[0];
  const page = await browser.newPage();
  const errors=[];
  let configured=false;
  let deliveries=0;
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=> {
    if (r.url().startsWith(base)||r.url().startsWith('data:')) return r.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS','content-type':'application/json'};
    if (r.method()==='OPTIONS')return r.respond({status:200,headers});
    if(configured && r.url().includes('/rest/v1/bjc_website'))return r.respond({headers,body:JSON.stringify([{content:{receive:true}}])});
    if(configured && r.url().includes('/rest/v1/bjc_care') && r.method()==='POST'){
      deliveries++;
      return r.respond({headers,status:deliveries===1?403:201,body:deliveries===1?'{}':''});
    }
    if (r.url().includes('/rest/v1/')) return r.respond({contentType:'application/json',body:'[]',headers:{'access-control-allow-origin':'*'}});
    return r.abort();
  });
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const click=async selector=>{await page.waitForSelector(selector,{visible:true});await page.click(selector)};
  const check=async id=>{
    await page.waitForSelector('.church-site[data-page="'+id+'"] h1',{visible:true});
    await wait(100);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),id+' overflow');
  };
  const shot=async name=>{
    if (process.env.SITE_SCREENSHOTS) await page.screenshot({path:'scratch/site-'+name+'.jpg',quality:87});
  };
  await page.setViewport({width:1366,height:820});
  await page.goto(base,{waitUntil:'load'});
  await check('home');
  await wait(750);
  await shot('desktop');
  await click('[aria-label="Next church photo"]');
  await page.waitForSelector('img.site-scene[src*=pastoral]');
  await click('[aria-label="Previous church photo"]');
  await click('.site-quick button');
  await wait(350);
  await shot('sunday');
  assert.equal(await page.$eval('.site-bar',el=>el.dataset.hide),'true');
  await page.evaluate(()=>scrollBy(0,-10));
  await wait(320);
  assert.equal(await page.$eval('.site-bar',el=>el.dataset.hide),'false');
  await click('.site-pray');
  await page.waitForSelector('.site-prayer-panel[open]');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied')}}}));
  await page.type('.site-prayer-panel textarea','Mock request');
  await click('.site-prayer-panel button.site-primary');
  await page.waitForFunction(()=>document.querySelector('.site-prayer-panel [role=status]').innerText.includes('unavailable'));
  await click('[aria-label="Close prayer"]');
  await click('.site-bar nav button');
  await click('.site-drop a');
  await check('about');
  await shot('about');
  await page.goBack(); await check('home');
  await page.goForward(); await check('about');
  await page.reload(); await check('about');
  await click('[aria-label="Search website"]');
  await page.type('dialog input','parking');
  await click('dialog a');
  await check('first-time');
  const initialDark = await page.evaluate(()=>document.documentElement.classList.contains('dark'));
  await click('[aria-label="Toggle theme"]');
  await page.waitForFunction(initial=>document.documentElement.classList.contains('dark')!==initial,{},initialDark);
  await page.reload(); await check('first-time');
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),!initialDark);
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  await page.goto(base);
  await check('home');
  await shot('mobile');
  await click('[aria-label="Toggle navigation menu"]');
  await shot('menu');
  const links=await page.$$eval('dialog nav a',links=>links.map(a=>a.hash.slice(2)));
  assert.equal(new Set(links).size,11);
  await page.keyboard.press('Escape');
  await click('.site-welcome .site-primary');
  await check('first-time');
  for (const width of [320,390,1280]) {
    await page.setViewport({width,height:width===320?568:844,isMobile:width<500,hasTouch:width<500});
    for (const id of links) {
      if(width<500){
        await click('[aria-label="Toggle navigation menu"]');
        await click('dialog a[href="#/'+id+'"]');
      } else await page.evaluate(id=>location.hash='#/'+id,id);
      await check(id);
      if(id==='sermons'){
        await page.select('[aria-label=Topic]','Christmas');
        await page.select('[aria-label=Speaker]','Pastor John Eric Manjares');
        assert.equal(await page.$eval('article a',el=>el.href),'https://www.facebook.com/share/v/1D24hDLZrR/');
        assert(await page.evaluate(()=>document.body.innerText.includes('Christmas Service and Party')));
      }
      if (width===390) await shot(id);
    }
    await click('[aria-label="Toggle theme"]');
    console.log('All pages fit at',width);
  }
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.mockCopy=value;}}}));
  await page.type('.site-message textarea','Sample question');
  await click('.site-message button.site-primary');
  await page.waitForFunction(()=>window.mockCopy?.includes('Sample question'));
  assert(await page.$eval('.site-message [role=status]',el=>el.innerText.includes('press Send')));
  console.log('Prayer and contact draft checks passed');
  await page.goto(base);
  await check('home');
  await click('.site-moments nav button:nth-child(2)');
  await page.waitForSelector('.site-moments nav button:nth-child(2)[aria-pressed=true]');
  await click('.site-moments div button');
  await click('[aria-label="Close"]');
  await page.evaluate(()=>scrollTo(0,0));
  await wait(330);
  await click('.site-bar .site-app');
  await page.waitForFunction(()=>location.hash==='#login');
  await page.goBack();
  await check('home');
  configured=true;
  await page.goto(base+'#/contact');
  await page.reload();
  await check('contact');
  await page.waitForFunction(()=>document.querySelector('.site-message button.site-primary')?.textContent.includes('Send to pastoral team'));
  await page.type('.site-message textarea','Test request');
  await click('.site-message button.site-primary');
  await page.waitForFunction(()=>document.querySelector('.site-message [role=status]').textContent.includes('not confirmed'));
  assert.equal(await page.$eval('.site-message textarea',el=>el.value),'Test request');
  await click('.site-message button.site-primary');
  await page.waitForFunction(()=>document.querySelector('.site-message [role=status]').textContent.includes('Message received'));
  assert.equal(await page.$eval('.site-message textarea',el=>el.value),'');
  assert.equal(deliveries,2);
  console.log('Mocked pastoral inbox failure, retry and confirmation passed');
  assert.deepEqual(errors,[]);
  console.log('Navigation, search, history, themes, gallery and login passed');
} finally {
  await browser.close();
  await server.close();
}
