const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 for(const width of [1280,375]){
  const p=await browser.newPage({viewport:{width,height:850}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>d.accept());
  const click=s=>p.click(s),has=async s=>assert.ok((await p.innerText('#content')).includes(s),s);
  p.setDefaultTimeout(2500);
  await p.clock.install();
  await p.goto(pathToFileURL(__dirname+'/goals.html').href);
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await p.screenshot({path:'preview'+width+'.png'});
  await click('.goal');await click('[data-action=approve]');
  await click('[data-action=pause]');
  await p.clock.fastForward(10000);
  await has('Paused');
  await click('[data-action=resume]');
  await p.fill('#note','Keep the keyboard order');await click('#instructions button');
  await has('Keep the keyboard order');
  await click('#content > details:last-child summary');await click('[data-action=fail]');
  await click('[data-action=retry]');await p.clock.fastForward(10000);
  await has('Outcome');await click('[data-action=follow]');
  await p.fill('#prompt','Fix the menu <img>');await click('#submit');await has('<img>');
  await p.clock.fastForward(10000);await has('Approval needed');await click('[data-action=cancel]');await has('Cancelled');await click('#close');
  await p.selectOption('#mode',{index:1});await click('[data-chat=Reviewer]');
  await p.fill('#content input','Check settings');await click('#content form button');await click('[data-convert=Reviewer]');
  await click('#submit');await has('Reviewer');await click('#close');
  await p.selectOption('#mode',{index:2});await p.fill('#date','2038-10-12T12:00');await p.fill('#prompt','Review the login flow');
  await click('#submit');await has('Scheduled');await click('[data-action=start]');await has('Inspecting');await click('#close');
  await p.selectOption('#mode',{index:1});await click('[data-pick=Engineer]');
  await p.selectOption('#mode',{index:2});
  assert.equal(await p.inputValue('#scheduledBot'),'Engineer');
  const date=await p.evaluate(()=>{
    const target=new Date(Date.now()+90000);
    return new Date(target-target.getTimezoneOffset()*60000).toISOString().slice(0,16);
  });
  await p.fill('#date',date);await p.fill('#prompt','Update settings');
  await click('#submit');await has('Scheduled');
  await p.clock.fastForward(95000);await has('Approval needed');await has('Engineer');
  await p.clock.fastForward(15000);await has('Approval needed');
  await click('[data-action=approve]');await p.clock.fastForward(10000);await has('Outcome');await click('#close');
  await click('#options');await p.selectOption('#policy','Every stage');
  await p.fill('#prompt','Review latest changes');await click('#submit');
  for(const stage of ['Review','Verify']){
    await has('Approval needed · '+stage);
    await click('[data-action=approve]');await p.clock.fastForward(10000);
  }
  await has('Outcome');await click('#close');
  await click('[data-tab="3"]');await click('#reset');
  assert.equal(await p.locator('.goal').count(),4);assert.deepEqual(errors,[]);console.log(width,'passed');
 }
 }finally{await browser.close()}
})();
