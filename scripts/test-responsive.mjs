// Test navigateur du build statique : aucune donnée de compte réelle.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = 'responsive-qa';
mkdirSync(output, { recursive: true });
const url = process.env.RESPONSIVE_URL || 'http://127.0.0.1:4173/';
const sizes = [[320,568],[360,800],[390,844],[412,915],[844,390],[768,1024],[1024,768],[1366,768],[1440,900]];
const browser = await chromium.launch({channel:'chrome',headless:true});
const report = [];
const assert = (ok, detail) => {if (!ok) throw new Error(detail);};
async function run([width,height]) {
  const size = width+'x'+height;
  const mobile = width <= 844;
  const context = await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
  await context.addInitScript(() => localStorage.setItem('sq_level','secouriste'));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [], stages = [], failures = [];
  page.on('pageerror', e => errors.push(e.message));
  const btn = name => page.getByRole('button',{name,exact:typeof name==='string'});
  const check = async (stage) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(100);
    const metrics = await page.evaluate(() => {
      const root = document.documentElement;
      const isVisible = el => !!el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
      const visibleNav = [...document.querySelectorAll('.sq-nav,.sq-mobilenav')].filter(isVisible);
      const smallTools = [...document.querySelectorAll('.sq-topbar__tools button')].filter(isVisible).map(el=>({label:el.getAttribute('aria-label'),width:Math.round(el.getBoundingClientRect().width),height:Math.round(el.getBoundingClientRect().height)})).filter(x=>x.width<44||x.height<44);
      const tinyNav = visibleNav.flatMap(el => [...el.querySelectorAll('button')]).filter(isVisible).map(el=>({label:el.getAttribute('aria-label')||el.textContent.trim(),width:Math.round(el.getBoundingClientRect().width),height:Math.round(el.getBoundingClientRect().height)})).filter(x=>x.width<44||x.height<44);
      const offenders = [...document.querySelectorAll('body *')].filter(el=>isVisible(el) && !el.closest('.victims,.sq-skip,.card-flip') && el.getBoundingClientRect().right>root.clientWidth+3).map(el=>({el:el.tagName,cls:typeof el.className==='string'?el.className:'',right:Math.round(el.getBoundingClientRect().right)})).slice(0,8);
      const brokenImages = [...document.images].filter(el=>isVisible(el)&&el.complete&&el.naturalWidth===0).map(el=>el.currentSrc||el.src);
      return {viewport:innerWidth,clientWidth:root.clientWidth,scrollWidth:root.scrollWidth,nav:visibleNav.map(el=>el.className),tinyNav,smallTools,offenders,brokenImages};
    });
    stages.push({stage,...metrics});
    if (metrics.clientWidth!==width || metrics.scrollWidth>width+2) failures.push(stage+': débordement '+JSON.stringify(metrics));
    if (metrics.nav.length!==1) failures.push(stage+': navigation visible '+JSON.stringify(metrics.nav));
    if (metrics.nav.some(n=>n.includes('mobilenav'))&&metrics.tinyNav.length) failures.push(stage+': cibles navigation <44 px '+JSON.stringify(metrics.tinyNav));
    if (metrics.nav.some(n=>n.includes('mobilenav'))&&metrics.smallTools.length) failures.push(stage+': outils tactiles <44 px '+JSON.stringify(metrics.smallTools));
    if (metrics.brokenImages.length) failures.push(stage+': images cassées '+JSON.stringify(metrics.brokenImages));
    if ([320,390,768,1440].includes(width)) await page.screenshot({path:output+'/'+size+'-'+stage+'.png',animations:'disabled'});
  };
  try {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:/Décider vite/}).waitFor();
    await check('01-accueil');
    await btn(/Ouvrir Quiz/).click();
    await page.getByRole('heading',{name:'SECUR-QUIZ',exact:true}).waitFor();
    await page.getByRole('radio',{name:/Découverte/}).check();
    await check('02-quiz');
    await btn('Lancer un scénario IAS 3').click();
    await btn('Engager').waitFor();
    await check('03-briefing');
    await btn('Engager').click();
    await page.locator('.choice').first().waitFor();
    await check('04-question');
    await page.locator('.choice').first().click();
    const validate = btn(/Valider la réponse/);
    if(await validate.isVisible()) await validate.click();
    await check('05-reponse');
    await btn('Simulation').click();
    await page.getByRole('heading',{name:'SECUR-SIM',exact:true}).waitFor();
    const difficulty = width===320||width===1440?'expert':width===390?'confirme':'decouverte';
    const progressive = difficulty!=='decouverte';
    await page.getByLabel('Difficulté du pré-triage').selectOption(difficulty);
    const scenarioId = [320,390,768,1440].includes(width) ? 'MCI-008' : 'MCI-001';
    await page.getByLabel('Scénario de pré-triage').selectOption(scenarioId);
    await check('06-simulation');
    await btn("Ouvrir l'exercice de démonstration").click();
    await btn('Commencer').waitFor();
    await check('07-briefing-simulation');
    await btn('Commencer').click();
    await page.locator('.pretriage-card').waitFor();
    await check('08-victime');
    await page.getByText('Rappel XABCDE (optionnel)',{exact:true}).click();
    assert(await page.getByText(/Plan indicatif de la scène/).count()===0,'le plan de situation doit être retiré');
    await btn('Observer la respiration').click();
    await page.locator('.category').first().click();
    await check('09-examen-categorie');
    assert(await btn('Valider mes choix').isDisabled(),'validation finale prématurée');
    const firstId = await page.locator('.victim[aria-pressed=true] .victim__id').textContent();
    await btn('3. Valider la catégorie').click();
    if(progressive) assert(await page.locator('.victim').filter({hasText:firstId.trim()}).count()===0,'le dossier transmis doit disparaître');
    let processed = 1;
    while(await btn('Valider mes choix').isDisabled() && processed < 15){
      const next = progressive ? page.locator('.victim').first() : page.locator('.victim').filter({hasText:'À classer'}).first();
      await next.waitFor({timeout:15000});
      await next.click();
      const id = await page.locator('.victim[aria-pressed=true] .victim__id').textContent();
      await page.locator('.category').first().click();
      await btn('3. Valider la catégorie').click();
      if(progressive) assert(await page.locator('.victim').filter({hasText:id.trim()}).count()===0,'le dossier transmis doit disparaître');
      processed++;
    }
    if(progressive) assert(processed>=(difficulty==='confirme'?6:9) && processed<=(difficulty==='confirme'?8:12),'effectif progressif incorrect');
    assert(await btn('Valider mes choix').isEnabled(),'validation finale indisponible après toutes les arrivées');
    await btn('Valider mes choix').click();
    await page.getByText(new RegExp('Débriefing · '+scenarioId)).waitFor();
    await check('10-debriefing');
    await btn('Révision').click();
    await btn(/Tous les thèmes, mélangés/).waitFor();
    await check('11-revision');
    await btn(/Tous les thèmes, mélangés/).click();
    await btn('Commencer').click();
    await btn(/Retourner la carte/).waitFor();
    await check('12-carte-recto');
    await btn(/Retourner la carte/).click();
    await btn(/Acquis/).waitFor();
    await page.waitForTimeout(600);
    await check('13-carte-verso');
    await btn(/Acquis/).click();
    await btn('Référentiels').click();
    await page.getByRole('heading',{name:'Référentiels',exact:true}).waitFor();
    await check('14-referentiels');
    await btn('Séance').click();
    await page.getByRole('heading',{name:'Même tirage, résultats comparés'}).waitFor();
    await check('15-seance');
    await page.getByRole('tab',{name:'Animer',exact:true}).click();
    await check('16-formateur');
    await btn('Connexion').click();
    await page.locator('.sq-account').waitFor();
    await check('17-compte');
  } catch(e) {
    failures.push(String(e.message));
    await page.screenshot({path:output+'/'+size+'-erreur.png',fullPage:false}).catch(()=>{});
  } finally {
    if(errors.length) failures.push(...errors.map(e=>'JavaScript: '+e));
    report.push({width,height,stages,failures});
    console.log(size+' : '+stages.length+'/17 écrans ; '+(failures.length?failures.join('\n'):'OK'));
    await context.close();
  }
}
try {
  for(let i=0;i<sizes.length;i+=3) await Promise.all(sizes.slice(i,i+3).map(run));
} finally { await browser.close(); }
writeFileSync(output+'/rapport.json',JSON.stringify(report,null,2));
if(report.some(x=>x.failures.length)) process.exitCode=1;
