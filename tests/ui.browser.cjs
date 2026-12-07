const http=require('http'),fs=require('fs'),assert=require('assert/strict');
const path=require('path'),os=require('os');
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'copilot-ui-'));
const harnessPath=path.join(temp,'harness.js');
(async()=>{
const {rollup}=await import('rollup');
const config=(await import('../rollup.config.js')).default;
const harnessEntry=path.join(temp,'entry.mjs');
fs.writeFileSync(harnessEntry,fs.readFileSync(path.join(__dirname,'ui-harness.mjs'),'utf8').replaceAll('../src/',root+'/src/'));
const bundle=await rollup({...config,input:harnessEntry,onwarn(w){if(w.code!=='CIRCULAR_DEPENDENCY')console.warn(w.message);}});
await bundle.write({...config.output,file:harnessPath});await bundle.close();
const {chromium:pw}=require('playwright-core');
const server=http.createServer((req,res)=>{let path=req.url.split('?')[0];if(path==='/harness.js'){res.setHeader('content-type','text/javascript');return res.end(fs.readFileSync(harnessPath));}if(path==='/'){res.setHeader('content-type','text/html');return res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/refinement.css"><link rel="stylesheet" href="/expansion.css"><body><div id="extensions_settings"></div><div id="extensionsMenu"></div></body>');}if(path.startsWith('/scripts/')){res.setHeader('content-type','text/javascript');return res.end('export const getWorldInfoPrompt=()=>({});');}try{res.setHeader('content-type',path.endsWith('.css')?'text/css':path.endsWith('.js')?'text/javascript':'text/html');res.end(fs.readFileSync(root+path));}catch{res.statusCode=404;res.end();}}).listen(0,'127.0.0.1');
const browser=await pw.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://127.0.0.1:'+server.address().port);
await page.evaluate(async()=>{
 window.mockSettings={};window.ctx={extensionSettings:mockSettings,chat:[],characters:[],chatMetadata:{},saveSettingsDebounced(){},eventSource:{on(){},removeListener(){}},event_types:{},getTokenCount:async s=>Math.ceil(s.length/4)};
 window.SillyTavern={getContext:()=>ctx};window.toastr={success(){},error(){},warning(){},info(){}};
 // Import the real modules without bootstrapping a fake SillyTavern host.
 Object.defineProperty(document,'readyState',{configurable:true,get:()=> 'loading'});
 for(const name of ['window','settings_overlay','lorebook_manager','character_manager','chat_picker','settings']){const html=await(await fetch('/'+name+'.html')).text();const wrap=document.createElement('div');wrap.innerHTML=html.replace(/\$\{I\.\w+\}/g,'');document.body.append(wrap);}
 window.app=await import('/harness.js');
 const s=app.getSettings();s.opacity=23;s.customTheme={bg:'rgba(255,0,0,.15)',accent:'#ff00ff'};s.ghostModeHotkeyEnabled=true;s.windowBg='old';s.customBackgrounds={old:{dataUrl:'data:image/png;base64,abcd'}};s.quickPromptsVisible=true;
 app.getSettings();app.applyCustomTheme(s.customTheme);app.applyWindowBackground();app.buildThemeEditor();app.buildThemeEditor(document.querySelector('#scp-sp-theme-section'));app.renderQuickPromptsBar();
 app.setupSettingsHandlers();app.setupSettingsPanelListeners();app.updateSettingsUI();app.syncSPFromSettings();app.setupExpansion();
 app.restoreWindowState(document.getElementById('scp-window'),document.getElementById('scp-dock-icon'));app.setGhostMode(true);
});
await (await import('./storage.browser.mjs')).runStorageScenarios(page);
await (await import('./chat-edits.browser.mjs')).runChatEditScenarios(page);
// Settings help must never enter the live toolbar or push its numeric depth offscreen.
assert.equal(await page.locator('#scp-window .scp-setting-detail').count(), 0);
assert.equal(await page.locator('#scp-depth-slider-detail').count(), 0);
assert.equal(await page.locator('#scp-sp-depth-slider-detail').count(), 1);
await page.evaluate(() => {
 const w=document.getElementById('scp-window');w.style.display='flex';w.style.left='8px';w.style.top='8px';w.style.width='374px';w.style.height='780px';
 app.setupDepthClickEdit();
});
await page.setViewportSize({width:390,height:900});
for (const visible of [true,false]) {
 await page.evaluate(visible=>{const toggle=document.getElementById('scp-show-descriptions');toggle.checked=visible;toggle.dispatchEvent(new Event('change',{bubbles:true}));},visible);
 const bounds=await page.locator('#scp-depth-val').evaluate(n=>{const r=n.getBoundingClientRect(),w=document.getElementById('scp-window').getBoundingClientRect();return {left:r.left,right:r.right,windowRight:w.right,width:r.width,text:n.textContent};});
 assert(bounds.width>0 && bounds.left>=8 && bounds.right<=bounds.windowRight, 'depth number must stay visible');
 assert.match(bounds.text,/^\d+$/);
}
await page.locator('#scp-depth-val').click();
assert.equal(await page.locator('#scp-window .scp-depth-input').count(),1);
await page.locator('#scp-window .scp-depth-input').press('Enter');
assert.equal(await page.locator('#scp-depth-val').count(),1);
await page.evaluate(()=>{const toggle=document.getElementById('scp-show-descriptions');toggle.checked=true;toggle.dispatchEvent(new Event('change',{bubbles:true}));});
console.log('Toolbar regression passed: no settings help, visible depth number, click-to-edit preserved.');

for(const mode of ['light','dark']){
 const palette=mode==='light'?['rgba(246,242,231,.2)','#403647','#866588']:['rgba(25,30,38,.2)','#e1e7ec','#86beb0'];
 await page.evaluate(p=>{const s=document.documentElement.style;s.setProperty('--SmartThemeBlurTintColor',p[0]);s.setProperty('--SmartThemeBodyColor',p[1]);s.setProperty('--SmartThemeEmColor',p[1]);s.setProperty('--SmartThemeQuoteColor',p[2]);s.setProperty('--SmartThemeBorderColor',p[2]);},palette);
 const result=await page.evaluate(()=>{const w=document.querySelector('#scp-window');w.style.display='flex';const css=getComputedStyle(w),g=app.getSettings();return {bg:css.backgroundColor,text:css.color,opacity:css.opacity,blur:css.backdropFilter,ghost:w.classList.contains('scp-ghost-mode'),enabled:g.ghostModeHotkeyEnabled,storedOpacity:g.opacity,themeButtons:document.querySelectorAll('#scp-theme-profile-select,#scp-ghost-btn,[id*="opacity-slider"]').length,themeText:document.querySelector('#scp-theme-section').textContent,canvasColor:app.canvasThemeResolver(w)('var(--scp-accent)')};});
 assert.equal(result.opacity,'1');assert.equal(result.blur,'none');assert.equal(result.ghost,false);assert.equal(result.enabled,false);assert.equal(result.storedOpacity,100);assert.equal(result.themeButtons,0);assert.match(result.themeText,/실리태번/);assert(!result.bg.includes('/'));assert(!result.bg.startsWith('rgba(')||/1\)$/.test(result.bg));console.log(mode,result);
 for(const width of [390,1100]){await page.setViewportSize({width,height:900});await page.evaluate(()=>{const w=document.querySelector('#scp-window');w.style.left='8px';w.style.top='8px';w.style.width=Math.min(innerWidth-16,480)+'px';w.style.height='780px';});await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:path.join(temp,mode+'-'+width+'.png')});}
}
await page.evaluate(()=>{document.querySelector('#scp-window').style.display='none';document.querySelector('#scp-settings-overlay').style.display='flex';document.querySelector('#scp-settings-overlay').classList.add('visible');});
await page.setViewportSize({width:390,height:900});await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:path.join(temp,'settings-390.png')});
console.log('settings surface',await page.locator('.scp-settings-panel').evaluate(e=>({bg:getComputedStyle(e).backgroundColor,opacity:getComputedStyle(e).opacity})));await page.evaluate(()=>{document.querySelector('#scp-settings-overlay').style.display='none';window.openCleanupForTest();});
await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
await page.screenshot({path:path.join(temp,'cleanup-390.png')});
await (await import('./extension-settings.browser.mjs')).inspectExtensionSettings(page,temp);
console.log('page errors:',errors);assert.deepEqual(errors,[]);
await browser.close();server.close();console.log('Screenshots:',temp);
})().catch(e=>{console.error(e);process.exit(1)});
