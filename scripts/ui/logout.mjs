import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const BASE=process.env.BASE??'http://127.0.0.1:3055', H={'Content-Type':'application/json','X-Requested-With':'REPWISE-App'}; const sfx=Date.now().toString().slice(-7), pw='Kestrel7Lift';
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++;};
const b=await chromium.launch();
for (const [name,vp] of [['phone',{width:390,height:844}],['desktop',{width:1280,height:860}]]) {
  const ctx=await b.newContext({viewport:vp,bypassCSP:true}); const pg=await ctx.newPage(); const errs=[];
  pg.on('pageerror',e=>errs.push(String(e))); pg.on('console',m=>{if(m.type()==='error'&&!/favicon|Failed to load resource/.test(m.text())) errs.push(m.text());});
  const email=`lo${name}${sfx}@t.com`;
  await ctx.request.post(BASE+'/api/auth/signup',{headers:H,data:{name:'Log Out',email,password:pw,confirmPassword:pw}});
  await ctx.request.put(BASE+'/api/profile',{headers:H,data:{experience:'Beginner',goal:'Fat loss',location:'Gym',daysPerWeek:3,sessionDurationMin:45,onboardingCompleted:true}});
  await pg.goto(BASE+'/app'); await pg.waitForTimeout(3000);
  for(let i=0;i<6;i++){ if(!(await pg.getByRole('dialog').first().isVisible().catch(()=>false))) break; await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);}
  ok(!(await pg.getByRole('heading',{name:'Train with intent.'}).isVisible().catch(()=>false)), name+' signed-in user at /app goes straight into the app');
  if(name==='phone'){ await pg.getByRole('button',{name:'More'}).first().click(); await pg.waitForTimeout(600); await pg.getByRole('button',{name:/Profile & settings/}).first().click(); } else { await pg.getByRole('button',{name:/^Profile/}).first().click(); } await pg.waitForTimeout(1500);
  await pg.getByRole('button',{name:'Settings & privacy'}).first().click().catch(()=>{}); await pg.waitForTimeout(800); let out=pg.getByRole('button',{name:'Sign Out',exact:true}); 
  if(!(await out.isVisible().catch(()=>false))){ await pg.getByRole('tab',{name:/Account|Settings|Security/i}).first().click().catch(()=>{}); await pg.waitForTimeout(800);} 
  if(!(await out.isVisible().catch(()=>false))){ await pg.screenshot({path:'/tmp/repwise-ui-lo-debug.png'}); console.log((await pg.locator('button').allInnerTexts()).join('|').slice(0,500)); }
  await pg.route('**/api/auth/logout',async r=>{await new Promise(x=>setTimeout(x,3000)); await r.continue();});
  const frames=[]; await pg.exposeFunction('__seen',(s)=>frames.push(s));
  await pg.evaluate(()=>{ new MutationObserver(()=>{ if(document.querySelector('main#main, nav[aria-label]') && !document.body.innerText.includes('Train with intent')) {} }).observe(document.body,{childList:true,subtree:true}); });
  await out.click();
  await pg.waitForTimeout(700);
  ok(await pg.getByRole('heading',{name:'Train with intent.'}).isVisible().catch(()=>false), name+' welcome shown immediately after Sign Out (server call still in flight)');
  ok(!(await pg.getByText('Sign Out').first().isVisible().catch(()=>false)), name+' dashboard gone immediately (no flash)');
  ok(new URL(pg.url()).pathname==='/app', name+' url is /app');
  await pg.waitForTimeout(3500);
  const me=await (await ctx.request.get(BASE+'/api/auth/me',{headers:H})).json(); ok(!me.user, name+' server session ended');
  const prot=await ctx.request.get(BASE+'/api/plans',{headers:H}); ok(prot.status()===401, name+' protected API refused after logout ('+prot.status()+')');
  await pg.reload(); await pg.waitForTimeout(2000); ok(await pg.getByRole('heading',{name:'Train with intent.'}).isVisible(), name+' reload stays on welcome');
  // wrong password
  await pg.getByRole('button',{name:'I already have an account'}).click(); await pg.waitForTimeout(400);
  await pg.getByLabel('Email').fill(email); await pg.getByLabel('Password',{exact:true}).fill('WrongPass999'); await pg.getByRole('button',{name:'Sign in',exact:true}).click(); await pg.waitForTimeout(1500);
  ok(await pg.getByRole('alert').first().isVisible().catch(()=>false), name+' wrong password shows an error');
  await pg.screenshot({path:`/tmp/repwise-ui-login-error-${name}.png`});
  // forgot password
  await pg.getByRole('button',{name:'Forgot password?'}).click(); await pg.waitForTimeout(400);
  await pg.getByLabel('Email').fill(email); await pg.getByRole('button',{name:'Send reset code'}).click(); await pg.waitForTimeout(1500);
  ok(await pg.getByLabel('6-digit code').isVisible().catch(()=>false) || await pg.getByRole('alert').filter({hasText:/not available yet|sent/i}).first().isVisible().catch(()=>false), name+' forgot password: code step, or a clear error when mail is not configured (test server has no mail)');
  ok(await pg.evaluate(()=>window.scrollX===0 && document.documentElement.scrollWidth<=window.innerWidth), name+' no sideways shift after typing');
  await pg.getByRole('button',{name:'Back to sign in'}).click(); await pg.waitForTimeout(400);
  // good login
  await pg.getByLabel('Password',{exact:true}).fill(pw); await pg.getByRole('button',{name:'Sign in',exact:true}).click(); await pg.waitForTimeout(3000);
  ok(!(await pg.getByRole('button',{name:'Sign in',exact:true}).isVisible().catch(()=>false)) , name+' correct password signs in');
  // sign out with a slow server, then sign straight back in: the late sign-out must not end the new session
  if(name==='desktop'){ await pg.goto(BASE+'/app'); await pg.waitForTimeout(3000); await pg.getByRole('button',{name:/^Profile/}).first().click(); await pg.waitForTimeout(1200); await pg.getByRole('button',{name:'Settings & privacy'}).first().click(); await pg.waitForTimeout(800); await pg.getByRole('button',{name:'Sign Out',exact:true}).click();
    await pg.getByRole('button',{name:'I already have an account'}).click(); await pg.getByLabel('Email').fill(email); await pg.getByLabel('Password',{exact:true}).fill(pw); await pg.getByRole('button',{name:'Sign in',exact:true}).click(); await pg.waitForTimeout(7000);
    const again=await (await ctx.request.get(BASE+'/api/auth/me',{headers:H})).json(); ok(!!again.user, name+' signing straight back in survives a slow sign-out'); }
  ok(errs.length===0, name+' no console errors '+errs.join('|').slice(0,300));
  await ctx.close();
}
await b.close(); console.log(fails?'FAILURES '+fails:'ALL OK'); process.exit(fails?1:0);
