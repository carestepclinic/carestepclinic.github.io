const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function fixture(){const scripts=[],timers=new Map();let id=0;const c={document:{createElement:()=>({remove(){this.removed=true;}}),head:{appendChild:s=>scripts.push(s)}},setTimeout:f=>{timers.set(++id,f);return id;},clearTimeout:i=>timers.delete(i)};c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'../clinic-output-libraries.js'),'utf8'),c);return {c,scripts,timers};}
test('no optional CDN request at startup; concurrent exports share one load',async()=>{const f=fixture();assert.equal(f.scripts.length,0);const a=f.c.CarestepOutputLibraries.ensure('pdf'),b=f.c.CarestepOutputLibraries.ensure('pdf');assert.equal(a,b);assert.equal(f.scripts.length,1);f.c.html2pdf=()=>{};f.scripts[0].onload();await a;assert.equal(await f.c.CarestepOutputLibraries.ensure('pdf'),f.c.html2pdf);assert.equal(f.timers.size,0);});
test('failure leaves base app intact and supports an explicit retry',async()=>{const f=fixture(),a=f.c.CarestepOutputLibraries.ensure('qr');f.scripts[0].onerror();await assert.rejects(a,/입력은 유지/);assert.equal(f.scripts[0].removed,true);const b=f.c.CarestepOutputLibraries.ensure('qr');assert.equal(f.scripts.length,2);f.c.QRCode=()=>{};f.scripts[1].onload();await b;});
test('timeout and script without expected export reject, then permit retry',async()=>{for(const timeout of [true,false]){const f=fixture(),a=f.c.CarestepOutputLibraries.ensure('pdf');if(timeout)[...f.timers.values()][0]();else f.scripts[0].onload();await assert.rejects(a,/다시 시도/);assert.equal(f.timers.size,0);}});
test('CLINIC loads local optional loader instead of parser-blocking CDN scripts',()=>{const s=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');assert.doesNotMatch(s,/<script[^>]+src="https:[^"]+(?:html2pdf|qrcode)/);assert.match(s,/clinic-output-libraries\.js/);});

test('same-origin ZIP is deferred, shares a load and permits retries',async()=>{
 const f=fixture();
 assert.equal(f.scripts.length,0);
 const first=f.c.CarestepOutputLibraries.ensure('zip');
 assert.equal(first,f.c.CarestepOutputLibraries.ensure('zip'));
 assert.match(f.scripts[0].src,/^jszip-3\.10\.1\.min\.js\?/);
 f.scripts[0].onerror();
 await assert.rejects(first,/입력은 유지/);
 const Zip=require('../jszip-3.10.1.min.js');
 const after=f.c.CarestepOutputLibraries.ensure('zip');
 f.c.JSZip=Zip;f.scripts[1].onload();
 const archive=new (await after)();
 archive.file('합성 안내.txt','보관할 문장');
 const bytes=await archive.generateAsync({type:'uint8array'});
 assert.equal(await (await Zip.loadAsync(bytes)).file('합성 안내.txt').async('text'),'보관할 문장');
});
