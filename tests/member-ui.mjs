// Run after npm run build. Set CHROME_PATH if Chrome is installed elsewhere.
import { createHash, randomUUID } from 'node:crypto';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';
import assert from 'node:assert/strict';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--disable-background-networking']
});
const server = await preview({preview:{host:'127.0.0.1', port:4189}});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e=>{console.log(e.message); errors.push(e.message)});
  const base = server.resolvedUrls.local[0];
  const owner = {id:'usr-owner-001', name:'Owner', username:'johnmiko', email:'owner@example.test', role:'super_admin', role_title:'Owner'};
  const member = {id:'test-id', name:'Test Member', username:'example', email:'test@example.test', role:'regular_member', role_title:'Church Member'};
  const users = [owner, member];
  let failWrite = false;
  let failRead = false;
  let application = null;
  const chat = Array.from({length:28},(_,i)=>({
    id:'chat-'+i,room_id:'fellowship',sender_id:owner.id,sender_name:'Church Team',
    created_at:new Date(Date.now()-(29-i)*60000).toISOString(),
    content:'Fellowship message '+i+' for the group',reactions:[]
  }));
  const attempts = [];
  // Hold only the first app bundle so we can inspect the HTML first paint.
  let launchScript;
  let inspectLaunch = true;
  await page.setRequestInterception(true);
  page.on('request', async req=>{
    const url = new URL(req.url());
    if (inspectLaunch && req.url().startsWith(base) && url.pathname.startsWith('/assets/main-') && req.resourceType()==='script') {
      inspectLaunch = false;
      launchScript = req;
      return;
    }
    if (req.url().startsWith(base) || url.protocol==='data:') return req.continue();
    if (!url.pathname.startsWith('/rest/v1/')) return req.abort();
    const headers = {'access-control-allow-origin':'*','access-control-allow-methods':'GET, HEAD, PATCH, POST, DELETE, OPTIONS','access-control-allow-headers':'*','access-control-expose-headers':'content-range','content-type':'application/json'};
    if (req.method()==='OPTIONS') return req.respond({status:200,headers});
    let data = [], status = 200;
    if (url.pathname.endsWith('/church_chat_rooms')) {
      data = [{id:'dm_test-id_usr-owner-001',title:'Direct Message',type:'direct',created_at:chat[0].created_at}];
    }
    if (url.pathname.endsWith('/church_chat_messages')) {
      const room = url.searchParams.get('room_id')?.slice(3);
      if (req.method()==='POST') {
        const row = JSON.parse(req.postData());
        if (row.room_id === 'fellowship') {
          attempts.push(row.id);
          if (failWrite) status = 403;
          else chat.push({...row,created_at:new Date().toISOString()});
        }
      } else if (!url.searchParams.has('or') && (!room || room==='fellowship') && !url.searchParams.has('like')) {
        data = [...chat].reverse().slice(0,Number(url.searchParams.get('limit')||50));
      }
    }
    if (url.pathname.endsWith('/church_community_posts')) {
      data = Array.from({length: 5},(_,i)=>({
        id:'test-post-'+i,user_id:'test-id',author_name:'Test Member',
        content:i % 2 ? 'We enjoyed spending Sunday together.' : 'Thank you for praying with us this week. We are grateful for our church family.',
        image_url:i % 2 ? '/images/bjc-family-fellowship.jpg' : null,
        created_at:new Date(Date.now()-60000*(i+1)).toISOString()
      }));
    }
    if (url.pathname.endsWith('/church_events')) {
      data = [
        {id:'past', title:'Past gathering', date:'2000-01-01', start_time:'09:00', location:'Sanctuary'},
        {id:'future', title:'Sunday Gathering', date:'2099-11-08', start_time:'09:00', location:'Sanctuary'}
      ];
    }
    if (url.pathname.endsWith('/church_prayer_requests') && req.method() === 'POST') {
      const record = JSON.parse(req.postData());
      if (record.category === 'sys_admin_access_request') {
        if (failWrite) status = 403;
        else application = record;
      }
    }
    if (url.searchParams.get('category') === 'eq.sys_admin_access_request' && application) {
      if (req.method()==='PATCH') {
        if (application.is_answered || url.searchParams.get('id') !== 'eq.'+application.id) status=409;
        else Object.assign(application,JSON.parse(req.postData()));
      }
      data = req.headers().accept?.includes('object') ? application : [application];
    }
    if (url.pathname.endsWith('/church_members_auth')) {
      const id = url.searchParams.get('id')?.slice(3);
      const username = url.searchParams.get('username')?.slice(3);
      const row = users.find(u=>id ? u.id===id : u.username===username);
      if (req.method()==='POST') {
        const newUser = JSON.parse(req.postData());
        if (users.some(u=>u.username===newUser.username)) status=409;
        else users.push(newUser);
      }
      if (req.method()==='PATCH') {
        const update = JSON.parse(req.postData());
        if (failWrite || !row || (row === owner && update.role) || (update.role && url.searchParams.get('role') !== 'eq.'+row.role)) status=403;
        else Object.assign(row, update);
      } else if (failRead) status=403;
      data = id || username ? (row ? [row] : []) : users;
      headers['content-range']='0-'+(data.length-1)+'/'+data.length;
      if (req.headers().accept?.includes('object')) data=data[0];
    }
    return req.respond({status,headers,body:JSON.stringify(status===200 ? data : {message:'denied'})});
  });
  await page.evaluateOnNewDocument((owner,member)=>{
    if (location.hostname !== '127.0.0.1') return;
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', 'yes');
    localStorage.setItem('bjc_auth_session_v1',JSON.stringify({userId:member.id,username:member.username,user:{...member,ministryIds:[]},expiresAt:new Date(Date.now()+86400000)}));
    localStorage.setItem('bjc_super_admin_session_v1',JSON.stringify(owner));
    localStorage.setItem('bjc_notifications_v4',JSON.stringify(Array.from({length:31},(_,i)=>({
      id:'example-'+i,title:'Alert '+i,message:'Example notification',userId:i ? member.id : owner.id,isRead:false,linkRoute:'events'
    }))));
  },owner,member);
  const mobile = {width:320,height:540,isMobile:true,hasTouch:true};
  await page.setViewport(mobile);
  const click = async selector=>{const el=await page.waitForSelector(selector,{visible:true}); await el.tap()};
  const hasText = async text=>{
    try {
      await page.waitForFunction(t=>document.body.innerText.includes(t),{},text);
    } catch (err) {
      console.error('Missing',text,await page.evaluate(()=>document.body.innerText.slice(0,700)));
      throw err;
    }
  };
  const button = async text=>{
    console.log('Checking', text);
    await hasText(text);
    const el=await page.evaluateHandle(t=>[...document.querySelectorAll('button')].find(b=>b.offsetWidth && b.innerText.includes(t)),text);
    await page.waitForFunction(b=>!b.disabled,{},el);
    await el.asElement().click();
  };
  const checkWidth = async name => {
    const bounds = await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
    if (process.env.ADMIN_SCREENSHOTS) await page.screenshot({path:'scratch/admin-'+name+'.png'});
    assert(bounds[0]<=bounds[1]+1, name+' overflows '+bounds.join('/'));
  };
  const checkPanel = async ()=>{
    await page.waitForSelector('dialog[open]');
    const bounds=await page.$eval('dialog > div',el=>{
      const r=el.getBoundingClientRect();
      const list=el.querySelector('.overflow-y-auto');
      list.scrollTop=9999;
      return [r.top,r.bottom,innerHeight,list.scrollTop,list.clientHeight];
    });
    console.log('Panel bounds, viewport, scroll offset, scroll area',bounds);
    assert(bounds[0]>=0 && bounds[1]<=bounds[2] && bounds[3]>0 && bounds[4]>0);
  };
  const launching = page.goto(base,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#bjc-launch',{visible:true});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  assert.equal(await page.$eval('#bjc-launch i',el=>getComputedStyle(el,'::before').animationName),'none');
  await page.emulateMediaFeatures([]);
  await checkWidth('launch');
  assert(launchScript);
  await launchScript.continue();
  await launching;
  const nav = 'nav[aria-label="Mobile Navigation"]';
  const checkHome = async () => {
    await page.waitForSelector('.home-today',{visible:true});
    assert.equal(await page.$eval(nav+' [aria-current="page"]',el=>el.getAttribute('aria-label')),'Home');
    assert.equal(await page.$('#bjc-launch'),null);
  };
  await checkHome();
  await click(nav+' button[aria-label="Feed"]');
  await page.waitForSelector('.feed-heading',{visible:true});
  await page.reload({waitUntil:'domcontentloaded'});
  await checkHome();
  await page.goto(base+'?tab=feed&postId=test-post-1',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.feed-heading',{visible:true});
  await page.waitForSelector('#post-test-post-1',{visible:true});
  assert.equal(new URL(page.url()).search,'');
  await page.reload({waitUntil:'domcontentloaded'});
  await checkHome();
  await click('.community-logo');
  await click('[aria-label="Toggle navigation menu"]');
  await click('dialog .site-app');
  await checkHome();
  console.log('First paint, Home on launch and reload, website return and post links passed');
  const checkScrollControls = async (tab, scroller, extraButton) => {
    await click(nav+' button[aria-label="'+tab+'"]');
    const buttons = [nav+' button', 'button[aria-label^="BJC AI Assistant"]'];
    if (extraButton) buttons.push(extraButton);
    const waitForButtons = () => page.waitForFunction(selectors=>selectors.every(selector=>{
      const el = document.querySelector(selector);
      const wrapper = el?.closest('.bjc-bottom-control');
      return el?.offsetWidth && wrapper && getComputedStyle(wrapper).opacity === '1'
        && getComputedStyle(el).visibility === 'visible' && getComputedStyle(el).pointerEvents !== 'none';
    }),{},buttons);
    await waitForButtons();
    await page.waitForSelector(scroller,{visible:true});
    await page.$eval(scroller,el=>{
      // Offline fixtures can have too little content for a full gesture.
      if (el.scrollHeight - el.clientHeight < 200) el.style.paddingBottom = '450px';
      el.scrollTop = 0;
    });
    await new Promise(resolve=>setTimeout(resolve,380));
    await checkWidth('member-'+tab);
    if (tab==='Feed') {
      await hasText('Thank you for praying');
      assert(await page.evaluate(()=>{
        const plus = document.querySelector('button[aria-label="Create new post"]').getBoundingClientRect();
        const ai = document.querySelector('.community-assistant').getBoundingClientRect();
        return plus.bottom < ai.top && plus.top > 0;
      }),'Floating post and assistant buttons must be separate');
    }
    const hidden = await page.$eval(scroller,async (el,selectors)=>{
      for (let i=0;i<10;i++) {
        el.scrollTop += 3;
        await new Promise(resolve=>setTimeout(resolve,35));
      }
      await new Promise(resolve=>setTimeout(resolve,550));
      return selectors.every(selector=>{
        const button = document.querySelector(selector);
        return getComputedStyle(button.closest('.bjc-bottom-control')).opacity === '0'
          && getComputedStyle(button).pointerEvents === 'none';
      });
    },buttons);
    assert(hidden,tab+' controls should stay hidden when paused after scrolling down');
    await page.$eval(scroller,el=>{el.scrollTop -= 6;});
    await waitForButtons();
    assert(await page.$eval(scroller,el=>el.scrollTop>0));
    await page.$eval(scroller,el=>{el.scrollTop=0;el.style.removeProperty('padding-bottom')});
    console.log(tab,'controls stay hidden until a small upward scroll');
  };
  if (process.env.ADMIN_SCREENSHOTS) {
    await page.setViewport({...mobile,width:390,height:844});
    await click(nav+' button[aria-label="Home"]');
    await hasText('Sunday Gathering');
    await new Promise(resolve=>setTimeout(resolve,420));
    await checkWidth('home-large');
    await page.setViewport({width:1366,height:860});
    await page.waitForSelector('.community-shell aside',{visible:true});
    await page.click('.community-shell > aside nav button');
    await page.waitForSelector('.home-today',{visible:true});
    await new Promise(resolve=>setTimeout(resolve,400));
    await checkWidth('home-wide');
    await page.setViewport(mobile);
  }
  await checkScrollControls('Home','#bjc-main-scroll');
  await click('.home-reading summary');
  await button('Mark complete');
  await hasText('1 / 7 complete');
  await button('Undo last day');
  await click('.home-reading summary');
  await page.$eval('#bjc-main-scroll',el=>el.scrollTop=0);
  await hasText('Sunday Gathering');
  await button('How are you today?');
  await button('Need Prayer');
  await page.waitForSelector('textarea[aria-label="Share a check-in"]',{visible:true});
  await checkWidth('member-checkin');
  await click('[aria-label="Close check-in"]');
  await click('[aria-label="Verse options"]');
  const nextVerse = await page.waitForSelector('[aria-label="Next verse"]',{visible:true});
  await page.waitForFunction(el=>{
    const b=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
  },{},nextVerse);
  await nextVerse.tap();
  await page.waitForSelector('[aria-label="Verse options"][aria-expanded=true]');
  await click('[aria-label="Verse options"]');
  await page.waitForSelector('[aria-label="Verse options"][aria-expanded=false]');
  const ref = await page.$eval('.home-verse > button',el=>el.innerText.split(':')[0].replace('Psalm ', 'Psalms '));
  await click('.home-verse > button');
  try {
    await page.waitForFunction(expected=>document.querySelector('#bjc-bible-header button')?.textContent.trim()===expected.trim(),{},ref);
  } catch (error) {
    console.error('Expected verse',ref,'got',await page.evaluate(()=>document.body.innerText.slice(0,230)));
    throw error;
  }
  await checkScrollControls('Feed','#bjc-main-scroll','button[aria-label="Create new post"]');
  if (process.env.ADMIN_SCREENSHOTS) {
    await page.setViewport({...mobile,width:390,height:844});
    await new Promise(resolve=>setTimeout(resolve,450));
    await checkWidth('feed-large');
    await page.setViewport(mobile);
  }
  await page.waitForSelector('.feed-list img[alt="Post attachment"]');
  for (const width of [320,390,430]) {
    await page.setViewport({...mobile,width});
    assert(await page.evaluate(()=>[...document.querySelectorAll('.feed-list article,.feed-list img[alt="Post attachment"]')].every(el=>{
      const rect=el.getBoundingClientRect();
      return Math.abs(rect.left)<1 && Math.abs(rect.right-document.documentElement.clientWidth)<1;
    })), 'Feed must fill the viewport at '+width);
  }
  await page.setViewport(mobile);
  await click('.feed-list img[alt="Post attachment"]');
  await page.waitForSelector('dialog[aria-label="Full screen media"]',{visible:true});
  await click('[aria-label="Close media"]');
  await page.$eval('#bjc-main-scroll',el=>el.scrollTop=0);
  await button('Filters');
  await button('Saved');
  await button('For you');
  await click('[aria-label="Search feed"]');
  await page.type('[aria-label="Search posts and people"]','nobody');
  await hasText('No posts matching');
  await button('Clear');
  await click('[aria-label="Search feed"]');
  await click(nav+' button[aria-label="Fellowship"]');
  await page.waitForSelector('.community-inbox',{visible:true});
  await new Promise(resolve=>setTimeout(resolve,450));
  await checkWidth('member-inbox');
  const fellowship = '[data-room="fellowship"]';
  const timeline = '#bjc-fellowship-chat-messages';
  const composer = 'textarea[aria-label="Write a message"]';
  await click(fellowship+' .room-options');
  await button('Pin conversation');
  await click(fellowship+' .room-options');
  await button('Mute in-app alerts');
  await click(fellowship+' .room-options');
  await button('Archive conversation');
  await button('Archived');
  await click(fellowship+' .room-options');
  await button('Restore to inbox');
  await click('.inbox-tabs button:first-child');
  await click(fellowship);
  await page.waitForSelector(timeline+' .chat-unread',{visible:true});
  await page.waitForSelector('.chat-jump',{visible:true});
  await checkWidth('chat-top');
  await click('[aria-label="Find messages"]');
  await page.type('[aria-label="Search this chat"]','message 14');
  await hasText('1 matches in');
  await button('Shared media');
  await hasText('0 matches in');
  await click('[aria-label="Close search"]');
  await click('[aria-label="Conversation settings"]');
  await page.waitForSelector('[role="dialog"][aria-label="Conversation options"]',{visible:true});
  await checkWidth('chat-settings');
  await button('Unmute in-app alerts');
  await page.click('#msg-chat-1 .chat-in',{button:'right'});
  await page.waitForSelector('dialog[aria-label="Message actions"]',{visible:true});
  await button('Pin for me');
  await hasText('Pinned for you');
  await click('[aria-label="Unpin message"]');
  await page.click('#msg-chat-1 .chat-in',{button:'right'});
  await button('Reply');
  await click('[title="Cancel reply"]');
  const before = await page.$eval(timeline, el=>el.scrollTop);
  chat.push({...chat[0],id:'new-chat',content:'Update while reading',created_at:new Date().toISOString()});
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await hasText('1 new message');
  assert(Math.abs(before - await page.$eval(timeline,el=>el.scrollTop))<3);
  await click('.chat-jump');
  await page.waitForSelector('.chat-jump',{hidden:true});
  await page.type(composer,'See you on Sunday');
  await click('[aria-label="Back to conversations"]');
  await click('[data-room^="dm_"]');
  assert.equal(await page.$eval(composer,el=>el.value),'');
  await click('[aria-label="Back to conversations"]');
  await click(fellowship);
  assert.equal(await page.$eval(composer,el=>el.value),'See you on Sunday');
  failWrite=true;
  await click('button[title="Send Message"]');
  await hasText('Not sent');
  await checkWidth('chat-retry');
  failWrite=false;
  await click('.message-time button');
  await page.waitForSelector('.message-time.outgoing span');
  await page.waitForFunction(()=>document.querySelector('.message-time.outgoing span')?.textContent==='Sent');
  assert.equal(attempts.length,2);
  assert.equal(attempts[0], attempts[1]);
  assert.equal(chat.filter(msg=>msg.id===attempts[0]).length,1);
  await page.evaluate(()=>{
    // Generate a test tone entirely in the browser. Never request microphone access.
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
      const ctx = new AudioContext();
      const oscillator = ctx.createOscillator();
      const output = ctx.createMediaStreamDestination();
      oscillator.connect(output);
      oscillator.start();
      await ctx.resume();
      return output.stream;
    }});
  });
  await click('button[title="Send Voice Note"]');
  await page.waitForSelector('dialog[aria-label="Voice note"]',{visible:true});
  await button('Start recording');
  await hasText('Stop ·');
  await new Promise(resolve=>setTimeout(resolve,600));
  await button('Stop ·');
  await page.waitForSelector('dialog audio',{visible:true});
  await button('Send voice note');
  await page.waitForSelector('.voice-player',{visible:true});
  await page.waitForFunction(()=>document.querySelector('.voice-player')?.src.startsWith('data:audio/'));
  const attach = 'button[title^="Attach photo"]';
  await click(attach);
  await button('Share church event');
  await button('Sunday Gathering');
  assert((await page.$eval(composer,el=>el.value)).includes('Sunday Gathering'));
  await click('button[title="Send Message"]');
  await click(attach);
  await button('Share Bible verse');
  await click('dialog .share-row');
  assert((await page.$eval(composer,el=>el.value)).includes('John 3:'));
  await click('button[title="Send Message"]');
  await click(attach);
  await button('Create group poll');
  await page.type('input[aria-label="Question"]','What day?');
  await page.type('input[aria-label="Option 1"]','Tuesday');
  await page.type('input[aria-label="Option 2"]','Friday');
  await button('Add poll to message');
  await click('button[title="Send Message"]');
  await page.waitForSelector('.chat-votes button:not(:disabled)');
  await click('.chat-votes button');
  await page.waitForSelector('.chat-votes button[aria-pressed=true]');
  await checkWidth('chat-poll');
  await page.setViewport({...mobile,width:1366,height:850});
  await page.waitForSelector('.community-inbox',{visible:true});
  await new Promise(resolve=>setTimeout(resolve,450));
  await checkWidth('chat-desktop');
  await page.setViewport(mobile);
  await page.waitForSelector('button[title="Back to conversations"]',{visible:true});
  await click('[aria-label="Back to conversations"]');
  console.log('Chat reading position, drafts and failed send retry passed');
  await checkScrollControls('Bible','#bjc-bible-scroll','button[title="Next Chapter"]');
  await click(nav+' button[aria-label="Home"]');
  await click(nav+' button[aria-label="More"]');
  await hasText('Dark mode');
  await checkWidth('member-more');
  await button('Dark mode');
  await page.waitForSelector('html.dark');
  await click('.community-more [aria-label="Close"]');
  await checkWidth('member-dark');
  await click(nav+' button[aria-label="More"]');
  await button('Light mode');
  await button('Profile & Account Settings');
  await page.waitForSelector('.profile-cover',{visible:true});
  await new Promise(resolve=>setTimeout(resolve,400));
  await checkWidth('member-profile');
  await button('Dark mode');
  await page.waitForSelector('html.dark');
  assert.equal(await page.evaluate(()=>localStorage.getItem('bjc_theme')),'dark');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('html.dark');
  await checkHome();
  await click(nav+' button[aria-label="More"]');
  await button('Light mode');
  await click('.community-more [aria-label="Close"]');
  await page.waitForSelector('html:not(.dark)');
  await click(nav+' button[aria-label="Home"]');
  await click('[aria-label="Toggle Navigation"]');
  await checkPanel();
  await click('[aria-label="Close navigation menu"]');
  await click('button[title="Notifications"]');
  await checkPanel();
  assert(!await page.$eval('dialog',d=>d.innerText.includes('Alert 0')));
  await button('Mark all read');
  await button('Clear');
  await hasText('No notifications right now.');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bjc_notifications_v4')).length),1);
  await click('[aria-label="Close notifications"]');
  await click('[aria-label="Toggle Navigation"]');
  await button('Events & Calendar');
  await page.waitForSelector('dialog',{hidden:true});
  console.log('Mobile panels passed');
  const testPassword = 'TestSignIn123';
  member.salt = 'member-test-salt';
  member.password_hash = createHash('sha256').update(member.salt+testPassword+'bjc_salt_key_2026').digest('hex');
  await page.evaluate(()=>{
    localStorage.removeItem('bjc_auth_session_v1');
    localStorage.removeItem('bjc_current_user_id_v2');
  });
  await page.goto(base+'#login',{waitUntil:'domcontentloaded'});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('input[placeholder="Username"]',{visible:true});
  await page.type('input[placeholder="Username"]',member.username);
  await page.type('input[placeholder="Password"]',testPassword);
  await page.keyboard.press('Enter');
  await checkHome();
  console.log('Member sign-in opens Home');
  await page.goto(base+'admin.html',{waitUntil:'domcontentloaded'});
  await hasText('Manage Members');
  await hasText('Sunday Gathering');
  assert(!await page.evaluate(()=>document.body.innerText.includes('Past gathering')));
  await checkWidth('mobile');
  await button('Drafts');
  await page.waitForFunction(()=>[...document.querySelectorAll('button[aria-pressed=true]')].some(el=>el.textContent.startsWith('draft')));
  await checkWidth('drafts');
  assert(await page.$$eval('button[aria-pressed]',buttons=>buttons.some(b=>
    b.textContent.startsWith('scheduled') && b.getBoundingClientRect().right <= innerWidth
  )));
  await click('[aria-label="Open menu"]');
  await button('Overview');
  await hasText('Manage Members');
  await button('New Announcement');
  await hasText('Create New Announcement');
  await checkWidth('new-post');
  await click('[aria-label="Close announcement"]');
  for (const label of ['Activity Log','Account Recovery','Ministry Approvals','Events','Site Setup','Church Members']) {
    await click('[aria-label="Open menu"]');
    await page.waitForSelector('dialog[open] .admin-nav-item');
    const item = await page.evaluateHandle(text=>[...document.querySelectorAll('dialog .admin-nav-item')].find(el=>el.innerText.includes(text)),label);
    await item.asElement().click();
    await page.waitForFunction(text=>document.title.startsWith(text),{},label);
    await checkWidth(label.replaceAll(' ','-'));
  }
  await hasText('2 Registered');
  await page.type('[aria-label="Search church members"]', 'absent-name');
  await hasText('No members match your filter');
  await button('Clear filters');
  await hasText('Test Member');
  page.on('dialog',dialog=>dialog.accept());
  failWrite=true;
  await button('Make Admin');
  await hasText('Role change could not be confirmed');
  assert.equal(member.role,'regular_member');
  failWrite=false;
  await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.offsetWidth && b.innerText.includes('Make Admin') && !b.disabled));
  await button('Make Admin');
  await hasText('Remove Admin');
  assert.equal(member.role,'church_admin');
  await page.setViewport({width:1366,height:800});
  await hasText('Manage Members');
  await checkWidth('desktop');
  await button('Manage Members');
  await hasText('Remove Admin');
  await checkWidth('desktop-members');
  await button('Remove Admin');
  await hasText('Make Admin');
  assert.equal(member.role,'regular_member');
  failRead=true;
  await button('Sync Members');
  await hasText('Could not refresh members');
  failRead=false;
  users.length=0;
  await button('Sync Members');
  await hasText('No registered members yet.');
  const admin = { ...member, id:'another-id', username:'another', role:'church_admin' };
  users.push(owner, member, admin);
  await page.evaluate(user=>localStorage.setItem('bjc_super_admin_session_v1', JSON.stringify(user)),admin);
  await page.reload({waitUntil:'domcontentloaded'});
  await button('Manage Members');
  await hasText('3 Registered');
  assert(!await page.evaluate(()=>document.body.innerText.includes('Make Admin')));
  admin.role='regular_member';
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(()=>!localStorage.getItem('bjc_super_admin_session_v1'));
  await page.setViewport(mobile);
  await page.evaluate(user => localStorage.setItem('bjc_auth_session_v1', JSON.stringify({
    userId:user.id, username:user.username, user:{...user,ministryIds:[]}, expiresAt:new Date(Date.now()+86400000)
  })),member);
  await page.goto(base,{waitUntil:'domcontentloaded'});
  const openApplication = async () => {
    await click('nav button[aria-label="More"]');
    await button('Apply for Admin');
    await page.waitForSelector('dialog[aria-label="Apply for Admin"][open]');
  };
  const checkCentered = async () => {
    const centered = await page.$eval('dialog > div', element => {
      const rect = element.getBoundingClientRect();
      return Math.abs(rect.top+rect.bottom-innerHeight)<2 && Math.abs(rect.left+rect.right-innerWidth)<2 &&
        rect.top>=0 && rect.bottom<=innerHeight;
    });
    assert(centered, 'Application should stay centered');
  };
  await openApplication();
  await checkCentered();
  await button('Cancel');
  await page.waitForSelector('dialog',{hidden:true});
  await openApplication();
  await page.type('#admin-reason','I manage the service calendar.');
  await page.setViewport({...mobile,height:300});
  await new Promise(resolve => setTimeout(resolve,150));
  await checkCentered();
  await page.setViewport(mobile);
  failWrite=true;
  await button('Submit Application');
  await hasText('Could not confirm submission');
  assert.equal(application,null);
  failWrite=false;
  await button('Submit Application');
  await hasText('Application pending review');
  assert.equal(application.user_id,member.id);
  await button('Done');
  await openApplication();
  await hasText('Application pending review');
  assert.equal(await page.$('#admin-reason'),null);
  await checkCentered();
  console.log('Centered application, retry and pending status passed');
  // A fresh visitor can apply from the portal without a session. All backend calls are mocked.
  application=null;
  const visitPortal = async user=>{
    await page.evaluate(u=>{
      localStorage.clear();
      if (u) localStorage.setItem('bjc_super_admin_session_v1',JSON.stringify(u));
    },user);
    await page.goto(base+'admin.html',{waitUntil:'domcontentloaded'});
  };
  const ownerPassword = randomUUID();
  owner.salt = randomUUID();
  owner.password_hash = createHash('sha256').update(owner.salt+ownerPassword+'bjc_salt_key_2026').digest('hex');
  const review = async () => {
    await visitPortal(null);
    await hasText('Enter Admin Dashboard');
    await page.type('[name=identifier]',owner.username);
    await page.type('[name=password]',ownerPassword);
    await button('Enter Admin Dashboard');
    await click('[aria-label="Open menu"]');
    await button('Website & Care');
    await hasText('Staff tools are unavailable');
    await checkWidth('website setup');
    await click('[aria-label="Open menu"]');
    await button('Admin Management');
    await button('Pending Requests');
    await hasText('Review the Sunday calendar');
    await checkWidth('review');
  };
  const noSession = async () => assert(await page.evaluate(()=>
    !localStorage.getItem('bjc_super_admin_session_v1') && !localStorage.getItem('bjc_auth_session_v1')));
  const password='ExampleTest123';
  await visitPortal(null);
  await hasText('Enter Admin Dashboard');
  await checkWidth('login');
  await button('Apply for Admin');
  await checkCentered();
  for (const [name,value] of Object.entries({
    fullName:'Applicant Test', username:'applicant', email:'applicant@example.test',
    password,confirmPassword:password,reason:'Review the Sunday calendar'
  })) await page.type('dialog [name='+name+']',value);
  failWrite=true;
  await button('Submit Application');
  await hasText('Your member account was created');
  await noSession();
  failWrite=false;
  await button('Submit Application');
  await hasText('Application pending review');
  assert.equal(users.filter(u=>u.username==='applicant').length,1);
  const applicant=users.find(u=>u.username==='applicant');
  assert.equal(applicant.role,'regular_member');
  assert.equal(application.user_id,applicant.id);
  assert(!JSON.stringify(application).includes(password));
  await noSession();
  await button('Back to sign in');
  await page.type('input[name=password]',password);
  await button('Enter Admin Dashboard');
  await hasText('pending Super Admin approval');
  await noSession();
  await review();
  await button('Reject');
  await button('Confirm Rejection');
  await hasText('Rejected Admin access request');
  assert.equal(JSON.parse(application.testimony_text).status,'rejected');
  assert.equal(applicant.role,'regular_member');
  await visitPortal(null);
  await button('Apply for Admin');
  await button('Existing member');
  await page.type('dialog [name=username]','applicant');
  await page.type('dialog [name=password]',password);
  await page.type('dialog [name=reason]','Review the Sunday calendar');
  await button('Submit Application');
  await hasText('Application pending review');
  await noSession();
  await review();
  await button('Approve Admin');
  await hasText('Approved Applicant Test');
  assert.equal(applicant.role,'church_admin');
  assert.equal(JSON.parse(application.testimony_text).status,'approved');
  await visitPortal(null);
  await hasText('Enter Admin Dashboard');
  await page.type('[name=identifier]','applicant');
  await page.type('[name=password]',password);
  await button('Enter Admin Dashboard');
  await hasText('Manage Members');
  await click('[aria-label="Open menu"]');
  await hasText('Church Members');
  assert(!await page.evaluate(()=>document.body.innerText.includes('Admin Management')));
  console.log('Portal registration, retry, rejection, reapplication, approval and sign-in passed');
  await page.setViewport({width:1280,height:800});
  await visitPortal(null);
  await hasText('Enter Admin Dashboard');
  await checkWidth('desktop-login');
  assert.deepEqual(errors,[]);
  console.log('Admin directory, failure handling, promotion and removal passed');
} finally {
  await browser.close();
  await server.close();
}
