import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const BASE=process.env.BASE??'http://127.0.0.1:3056', H={'Content-Type':'application/json','X-Requested-With':'REPWISE-App'}; const sfx=Date.now().toString().slice(-7), pw='Kestrel7Lift', pw2='Harbour42Row';
let fails=0; const ok=(c,m,x)=>{console.log((c?'PASS ':'FAIL ')+m+(c||x===undefined?'':' '+JSON.stringify(x).slice(0,200))); if(!c) fails++;};
const b=await chromium.launch();
for (const [name,vp] of [['phone',{width:390,height:844}],['desktop',{width:1280,height:860}]]) {
  const ctx=await b.newContext({viewport:vp,bypassCSP:true}); const pg=await ctx.newPage(); const errs=[];
  pg.on('pageerror',e=>errs.push(String(e))); pg.on('console',m=>{if(m.type()==='error'&&!/favicon|Failed to load resource|fonts/.test(m.text())) errs.push(m.text());});
  // 1. existing account created exactly like the previous client did
  const legacyEmail=`Legacy.${name}${sfx}@Example.com`;
  const lr=await ctx.request.post(BASE+'/api/auth/signup',{headers:H,data:{name:'Legacy User',email:legacyEmail,password:pw,confirmPassword:pw,startTrial:false,referredByVideoId:null}});
  ok(lr.status()===201,name+' legacy-style signup via API accepted',lr.status());
  await ctx.clearCookies();
  const login=async(email,password)=>{ await pg.goto(BASE+'/app'); await pg.waitForSelector('text=Train with intent.',{timeout:30000}); await pg.getByRole('button',{name:'I already have an account'}).click(); await pg.getByLabel('Email').fill(email); await pg.getByLabel('Password',{exact:true}).fill(password); await pg.getByRole('button',{name:'Sign in',exact:true}).click(); await pg.waitForTimeout(3500); };
  // 2. login with existing account through the new UI (different casing + stray spaces)
  await login(`  ${legacyEmail.toLowerCase()} `,pw);
  const me=await (await ctx.request.get(BASE+'/api/auth/me',{headers:H})).json();
  ok(me.user && me.user.email.toLowerCase()===legacyEmail.toLowerCase(), name+' existing account signs in through the new screen',me);
  // 3. new signup through UI -> onboarding
  await pg.context().clearCookies(); await pg.goto(BASE+'/app'); await pg.waitForSelector('text=Train with intent.',{timeout:30000});
  const newEmail=`new${name}${sfx}@t.com`;
  await pg.getByRole('button',{name:/Create free account/}).click(); await pg.getByLabel('Full name').fill('New Person'); await pg.getByLabel('Email').fill(newEmail); await pg.getByLabel('Password',{exact:true}).fill(pw);
  await pg.getByLabel('Confirm password').fill(pw+'x'); await pg.getByRole('button',{name:'Create account',exact:true}).click(); await pg.waitForTimeout(400);
  ok(await pg.getByText('Passwords do not match.').isVisible().catch(()=>false), name+' mismatched confirm password is caught');
  await pg.getByLabel('Confirm password').fill(pw); ok(await pg.getByText('Passwords match').isVisible().catch(()=>false), name+' matching passwords are confirmed');
  const sent=pg.waitForRequest('**/api/auth/signup'); await pg.getByRole('button',{name:'Create account',exact:true}).click();
  const body=(await sent).postDataJSON(); ok(['name','email','password','confirmPassword','startTrial'].every(k=>k in body) && body.confirmPassword===pw, name+' sign-up sends every original field',Object.keys(body)); await pg.waitForTimeout(4000);
  const me2=await (await ctx.request.get(BASE+'/api/auth/me',{headers:H})).json();
  ok(me2.user && me2.user.email===newEmail && me2.user.profile.onboardingCompleted===false, name+' new account created, onboarding not completed yet',me2.user&&me2.user.profile);
  ok(JSON.stringify(Object.keys(me.user).sort())===JSON.stringify(Object.keys(me2.user).sort()), name+' new account has the same shape as an existing one');
  ok(!JSON.stringify(me2).includes('passwordHash'), name+' no password hash exposed');
  ok(await pg.getByText(/personali[sz]e|goal|experience|step 1/i).first().isVisible().catch(()=>false), name+' onboarding is shown after sign-up');
  await pg.screenshot({path:`/tmp/repwise-ui-onboard-${name}.png`});
  // duplicate email
  await pg.context().clearCookies(); await pg.goto(BASE+'/app'); await pg.waitForSelector('text=Train with intent.');
  await pg.getByRole('button',{name:/Create free account/}).click(); await pg.getByLabel('Full name').fill('Dup'); await pg.getByLabel('Email').fill(newEmail); await pg.getByLabel('Password',{exact:true}).fill(pw); await pg.getByLabel('Confirm password').fill(pw);
  await pg.getByRole('button',{name:'Create account',exact:true}).click(); await pg.waitForTimeout(2000);
  ok(await pg.getByRole('alert').first().isVisible().catch(()=>false), name+' duplicate email shows the server error');
  // 4. recovery
  await pg.goto(BASE+'/app'); await pg.waitForSelector('text=Train with intent.'); await pg.getByRole('button',{name:'I already have an account'}).click();
  await pg.getByRole('button',{name:'Forgot password?'}).click(); await pg.getByLabel('Email').fill(newEmail); await pg.getByRole('button',{name:'Send reset code'}).click(); await pg.waitForTimeout(2000);
  const txt=await pg.locator('body').innerText(); const code=(txt.match(/verification code:\s*(\d{6})/)||[])[1];
  ok(!!code, name+' reset code issued (dev preview)');
  await pg.getByLabel('6-digit code').fill(code||'000000'); await pg.getByLabel('New password',{exact:true}).fill(pw2); await pg.getByLabel('Confirm new password').fill(pw2); await pg.getByRole('button',{name:'Update password'}).click(); await pg.waitForTimeout(2500);
  ok(await pg.getByRole('heading',{name:'Welcome back.'}).isVisible().catch(()=>false) && await pg.getByRole('status').first().isVisible().catch(()=>false), name+' password updated and returned to sign-in with a success message');
  const old=await ctx.request.post(BASE+'/api/auth/login',{headers:H,data:{email:newEmail,password:pw}}); ok(old.status()===401, name+' old password no longer works');
  await pg.getByLabel('Password',{exact:true}).fill(pw2); await pg.getByRole('button',{name:'Sign in',exact:true}).click(); await pg.waitForTimeout(3500);
  const me3=await (await ctx.request.get(BASE+'/api/auth/me',{headers:H})).json(); ok(me3.user&&me3.user.email===newEmail, name+' signs in with the new password');
  // wrong reset code
  await pg.context().clearCookies(); await pg.goto(BASE+'/app'); await pg.waitForSelector('text=Train with intent.'); await pg.getByRole('button',{name:'I already have an account'}).click();
  await pg.getByRole('button',{name:'Forgot password?'}).click(); await pg.getByLabel('Email').fill(newEmail); await pg.getByRole('button',{name:'Send reset code'}).click(); await pg.waitForTimeout(1500);
  await pg.getByLabel('6-digit code').fill('123456'); await pg.getByLabel('New password',{exact:true}).fill(pw2+'x'); await pg.getByLabel('Confirm new password').fill(pw2+'x'); await pg.getByRole('button',{name:'Update password'}).click(); await pg.waitForTimeout(1500);
  ok(await pg.getByRole('alert').first().isVisible().catch(()=>false), name+' wrong reset code is rejected with a message');
  ok(errs.length===0, name+' no console errors '+errs.join('|').slice(0,300));
  await ctx.close();
}
await b.close(); console.log(fails?'FAILURES '+fails:'ALL OK'); process.exit(fails?1:0);
