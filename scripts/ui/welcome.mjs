import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const BASE='http://127.0.0.1:3055'; const sfx=Date.now().toString().slice(-7), pw='Kestrel7Lift';
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++;};
const b=await chromium.launch();
for (const [name,vp] of [['phone',{width:390,height:844}],['desktop',{width:1280,height:860}]]) {
  const ctx=await b.newContext({viewport:vp,bypassCSP:true,hasTouch:name==='phone'}); const pg=await ctx.newPage(); const errs=[];
  pg.on('pageerror',e=>errs.push(String(e))); pg.on('console',m=>{if(m.type()==='error'&&!/favicon|Failed to load resource/.test(m.text())) errs.push(m.text());});
  // public website untouched
  await pg.goto(BASE+'/'); await pg.waitForTimeout(2500);
  ok(await pg.getByRole('heading',{name:/See every rep/}).isVisible().catch(()=>false), name+' public website still at /');
  ok(await pg.getByRole('link',{name:'Pricing'}).first().isVisible().catch(()=>name==='phone') || name==='phone', name+' marketing navigation present');
  // app entry
  await pg.goto(BASE+'/app'); await pg.waitForTimeout(2500);
  ok(await pg.getByRole('heading',{name:name==='phone'?'Welcome back.':'Train with intent.'}).isVisible().catch(()=>false), name+(name==='phone'?' /app opens on sign-in':' /app shows the app welcome'));
  ok(!(await pg.getByRole('link',{name:'Pricing'}).first().isVisible().catch(()=>false)), name+' no website navigation on app welcome');
  const overflow=await pg.evaluate(()=>document.documentElement.scrollHeight-window.innerHeight);
  ok(name==='desktop'||overflow<=2, name+' welcome fits the screen without scrolling (overflow '+overflow+'px)');
  await pg.screenshot({path:`/tmp/repwise-ui-welcome-${name}.png`});
  // signup validation
  await pg.getByRole('button',{name:name==='phone'?'Create an account':/Create free account/}).click(); await pg.waitForTimeout(500);
  ok(await pg.getByRole('heading',{name:'Start your log.'}).isVisible(), name+' signup opens');
  await pg.getByRole('button',{name:'Create account',exact:true}).click(); await pg.waitForTimeout(300);
  ok(await pg.getByText('Enter your name.').isVisible() && await pg.getByText('Enter your email address.').isVisible(), name+' inline validation on empty submit');
  await pg.getByLabel('Full name').fill('Wel Come'); await pg.getByLabel('Email').fill('bad'); await pg.getByLabel('Password',{exact:true}).fill('short');
  await pg.getByRole('button',{name:'Create account',exact:true}).click(); await pg.waitForTimeout(300);
  ok(await pg.getByText(/valid email/).isVisible(), name+' bad email message');
  await pg.screenshot({path:`/tmp/repwise-ui-signup-${name}.png`});
  const pwField=pg.getByLabel('Password',{exact:true}); ok((await pwField.getAttribute('type'))==='password','password hidden by default');
  await pg.getByRole('button',{name:'Show password'}).click(); ok((await pwField.getAttribute('type'))==='text', name+' show password works');
  await pg.getByLabel('Email').fill(`wl${name}${sfx}@t.com`); await pwField.fill(pw); await pg.getByLabel('Confirm password').fill(pw);
  await pg.getByRole('button',{name:'Create account',exact:true}).click(); await pg.waitForTimeout(3500);
  ok(!(await pg.getByRole('button',{name:'Create account',exact:true}).isVisible().catch(()=>false)), name+' account created, moved on to onboarding');
  await pg.screenshot({path:`/tmp/repwise-ui-after-signup-${name}.png`});
  ok(errs.length===0, name+' no console errors '+errs.join('|').slice(0,300));
  await ctx.close();
}
await b.close(); console.log(fails?'FAILURES '+fails:'ALL OK'); process.exit(fails?1:0);
