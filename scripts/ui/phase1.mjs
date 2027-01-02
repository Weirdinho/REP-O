import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const BASE=process.env.BASE??'http://127.0.0.1:3055', H={'Content-Type':'application/json','X-Requested-With':'REPWISE-App'}, pw='Kestrel7Lift', OUT='/tmp/repwise-ui-p1-';
let fails=0; const ok=(c,m,x)=>{console.log((c?'PASS ':'FAIL ')+m+(c||x===undefined?'':' '+JSON.stringify(x).slice(0,300))); if(!c) fails++;};
const ago=(d,h=0)=>new Date(Date.now()-d*86400000-h*3600000).toISOString(), ymd=(d)=>ago(d).slice(0,10);
const b=await chromium.launch();
for (const [name,vp] of [['phone',{width:390,height:844}],['desktop',{width:1280,height:900}]]) {
  const ctx=await b.newContext({viewport:vp,colorScheme:'dark',bypassCSP:true,serviceWorkers:'block'}); const pg=await ctx.newPage(); const errs=[];
  pg.on('pageerror',e=>errs.push(String(e))); pg.on('console',m=>{if(m.type()==='error'&&!/favicon|Failed to load resource|fonts/.test(m.text())) errs.push(m.text());}); pg.on('dialog',d=>d.accept());
  const api=async(m,p,d)=>(await ctx.request[m](BASE+'/api'+p,{headers:H,data:d})).json();
  await api('post','/auth/signup',{name:'Ada Obi',email:`p1${name}${Date.now()}@t.com`,password:pw,confirmPassword:pw});
  await api('put','/profile',{experience:'Intermediate',goal:'Muscle building',location:'Gym',daysPerWeek:3,sessionDurationMin:45,onboardingCompleted:true});
  for (const p of (await api('get','/plans')).plans) await ctx.request.delete(BASE+'/api/plans/'+p.id,{headers:H});
  const ex=(await api('get','/exercises')).exercises; const pick=(id)=>ex.find(e=>e.id===id)??ex[0]; const sq=pick('barbell-back-squat'), bp=ex.find(e=>/bench press/i.test(e.name))??ex[1];
  const wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'], day=new Date().getDay();
  const plan=(await api('post','/plans',{title:'Lower and push',scheduledDays:[wd[day],wd[(day+2)%7]],exercises:[{exerciseId:sq.id,sets:3,reps:'8',restSec:60,suggestedWeightKg:60},{exerciseId:bp.id,sets:2,reps:'8',restSec:90,suggestedWeightKg:40}]})).plan;
  const log=(d,r,kg,note)=>api('post','/workouts',{clientId:`p1${name}-${d}-${Date.now()}`,planId:plan.id,title:plan.title,durationSec:2700,completedAt:ago(d,2),exercises:[{exerciseId:sq.id,exerciseName:sq.name,muscleGroup:sq.muscleGroup,...(note?{note}:{}),sets:[1,2,3].map(()=>({weightKg:kg,reps:r,completed:true,type:'normal',rpe:7}))},{exerciseId:bp.id,exerciseName:bp.name,muscleGroup:bp.muscleGroup,sets:[1,2].map(()=>({weightKg:40,reps:8,completed:true,type:'normal'}))}]});
  await log(9,8,55); await log(6,8,60); await log(3,8,60,'Heels on small plates');
  await api('put','/nutrition/goals',{sex:'female',age:28,heightCm:168,weightKg:66,activity:'moderate',objective:'maintain'});
  await pg.goto(BASE+'/app'); await pg.getByRole('heading',{name:'Ada Obi'}).waitFor({timeout:20000}); await pg.waitForTimeout(1500);
  const esc=async()=>{for(let i=0;i<8;i++){ if(!(await pg.getByRole('dialog').first().isVisible().catch(()=>false))) break; await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);}}; await esc();
  for (const l of ['This week','Coach insight','Nutrition today','Water today','Coming up']) ok(await pg.getByRole('region',{name:l}).isVisible().catch(()=>false), `${name} home shows "${l}"`);
  ok(await pg.getByRole('region',{name:'Recent records'}).count()===0,`${name} home leaves out what Progress shows in full`);
  await pg.screenshot({path:`${OUT}home-${name}.png`,fullPage:true});
  await pg.getByRole('button',{name:'500 ml'}).click(); await pg.waitForTimeout(700); ok((await api('get','/nutrition/water?date='+(await api('get','/today')).date)).ml===500,`${name} water quick add is saved`);
  // customise
  await pg.getByRole('button',{name:'Customise Home'}).click(); await pg.getByRole('button',{name:'Move Water up'}).click(); await pg.getByRole('checkbox',{name:/Level and rewards/}).uncheck(); await pg.getByRole('checkbox',{name:/Recent records/}).check(); await pg.screenshot({path:`${OUT}customise-${name}.png`}); await pg.getByRole('button',{name:'Save',exact:true}).click(); await pg.waitForTimeout(900);
  const lay=(await api('get','/today')).layout; ok(lay.hidden.includes('level')&&lay.order.indexOf('water')<lay.order.indexOf('nutrition'),`${name} layout saved to the account`,lay);
  await pg.reload(); await pg.getByRole('region',{name:'Water today'}).waitFor({timeout:20000}); await esc(); ok(await pg.getByRole('checkbox').count()===0&&await pg.getByRole('region',{name:'Recent records'}).isVisible(),`${name} home reloads with own layout, and a card can be turned back on`);
  // workout
  await pg.getByRole('button',{name:/Start (Workout|lighter workout)|Do it anyway/}).first().click(); await pg.getByRole('heading',{name:sq.name}).waitFor({timeout:8000}); await pg.waitForTimeout(900);
  ok(await pg.getByText('Heels on small plates').isVisible(),`${name} last time's note is shown`);
  ok(await pg.getByRole('group',{name:'Quick adjust set 1'}).isVisible(),`${name} current set has quick adjust`); await pg.screenshot({path:`${OUT}start-${name}.png`});
  await pg.getByRole('button',{name:'2.5 kg more'}).click(); await pg.getByRole('button',{name:'1 rep more'}).click();
  await pg.waitForTimeout(150); const qa=[await pg.getByLabel('Set 1 weight in kg').inputValue(),await pg.getByLabel('Set 1 repetitions').inputValue()]; ok(await pg.getByLabel('Set 1 weight in kg').inputValue()==='62.5'&&await pg.getByLabel('Set 1 repetitions').inputValue()==='9',`${name} quick adjust changes weight and reps`,qa);
  await pg.getByRole('button',{name:/^Set 1 Normal/}).click(); await pg.screenshot({path:`${OUT}type-${name}.png`}); await pg.getByRole('radio',{name:/Back-off/}).click(); ok(await pg.getByRole('button',{name:/^Set 1 Back-off/}).isVisible(),`${name} set type picker`);
  await pg.getByRole('button',{name:/^Set 1 Back-off/}).click(); await pg.getByRole('radio',{name:/^Normal/}).click();
  await pg.getByRole('button',{name:/between sets/}).click(); await pg.getByRole('radio',{name:'00:30'}).click(); await pg.waitForTimeout(700); ok((await api('get','/exercises/prefs')).rest[sq.id]===30,`${name} rest remembered on the server`);
  await pg.getByRole('button',{name:'Note',exact:true}).click().catch(()=>{}); await pg.getByLabel(`Note for ${sq.name}`).fill('Felt strong');
  await pg.getByRole('button',{name:'Mark set 1 complete'}).click(); const T=pg.getByRole('timer'); await T.waitFor(); const sec=async()=>{const [m,s]=(await T.innerText()).split(':').map(Number);return m*60+s;};
  await pg.waitForTimeout(400); await pg.screenshot({path:`${OUT}rest-${name}.png`}); ok(await sec()<=30&&await sec()>=27,`${name} rest starts by itself with the chosen length`,await sec());
  await pg.getByRole('button',{name:'Pause rest'}).click(); const a=await sec(); await pg.waitForTimeout(2300); ok(await sec()===a,`${name} rest pauses on its own`); await pg.getByRole('button',{name:'Resume rest'}).click(); await pg.waitForTimeout(2200); ok(await sec()<a,`${name} rest resumes`);
  // crash recovery mid-rest
  await pg.reload(); await pg.waitForTimeout(2500); await esc(); await pg.getByRole('button',{name:/Resume/}).first().click(); await pg.getByRole('heading',{name:sq.name}).waitFor({timeout:8000}); await pg.waitForTimeout(500);
  ok(await pg.getByRole('button',{name:'Mark set 1 incomplete'}).isVisible()&&await pg.getByLabel('Set 1 weight in kg').inputValue()==='62.5'&&await pg.getByLabel(`Note for ${sq.name}`).inputValue()==='Felt strong',`${name} reload keeps sets, weights and note`);
  await pg.getByRole('button',{name:'15s less rest'}).click().catch(()=>{}); await pg.waitForTimeout(300);
  if(await pg.getByRole('button',{name:'Skip'}).isVisible().catch(()=>false)){ for(let i=0;i<20&&!(await pg.getByText('Rest is over').isVisible().catch(()=>false));i++) await pg.waitForTimeout(1000); ok(await pg.getByText('Rest is over').isVisible().catch(()=>false),`${name} says when rest is over`); await pg.screenshot({path:`${OUT}restover-${name}.png`}); }
  for (const i of [2,3]) { await pg.getByRole('button',{name:`Mark set ${i} complete`}).click(); await pg.waitForTimeout(150); }
  if (name==='phone') await ctx.setOffline(true);
  await pg.getByRole('button',{name:'Finish'}).click(); await pg.getByRole('button',{name:'Finish now'}).click(); await pg.getByText('Against last time').waitFor({timeout:15000}); await pg.waitForTimeout(700);
  ok(await pg.getByText(/up from 60 kg × 8/).isVisible(),`${name} finish screen compares with last time${name==='phone'?' while offline':''}`);
  ok(await pg.getByText('Muscles trained').isVisible()&&await pg.getByText(/training days this week|Weekly target reached/).isVisible(),`${name} muscles and consistency`);
  await pg.screenshot({path:`${OUT}summary-${name}.png`,fullPage:true});
  if (name==='phone') { ok(await pg.getByText(/Saved on this device/).first().isVisible(),'phone offline workout is kept on the device'); await ctx.setOffline(false); await pg.evaluate(()=>window.dispatchEvent(new Event('online'))); for(let i=0;i<40&&(await api('get','/workouts')).sessions.length<4;i++) await pg.waitForTimeout(1000); }
  const w=(await api('get','/workouts')).sessions; ok(w.length===4&&w[0].exercises[0].note==='Felt strong',`${name} workout reached the server once, with the note`,{n:w.length,note:w[0].exercises[0].note});
  await pg.getByRole('button',{name:'Done',exact:true}).click(); await pg.waitForTimeout(1500); ok(await pg.getByText('Done for today').isVisible().catch(()=>false),`${name} Today switches to done`);
  const c=pg.getByRole('button',{name:/Ask the coach/}); if(await c.count()){ await c.click(); await pg.waitForTimeout(1500); ok((await pg.getByLabel('Message REPWISE AI Coach').inputValue()).length>10,`${name} coach opens with the question filled in, not sent`,await pg.getByLabel('Message REPWISE AI Coach').inputValue()); await pg.screenshot({path:`${OUT}coach-${name}.png`}); }
  ok(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name} no sideways scroll`); ok(errs.length===0,`${name} no console errors`,errs);
  await ctx.close();
}
await b.close(); console.log(fails?'FAILURES '+fails:'ALL OK'); process.exit(fails?1:0);
