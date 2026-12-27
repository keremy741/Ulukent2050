import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('pending city event disables both decision surfaces and provides a way to the event',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const source=html.slice(html.indexOf('function v18LockPendingEvent('),html.indexOf('function v18Render(s)'));
 function host(){
  const buttons=[{disabled:false},{disabled:true}];
  return {buttons,querySelectorAll(selector){assert.equal(selector,'button[data-id]');return buttons;},prepend(el){this.notice=el;}};
 }
 const cards=host(),map=host();
 const eventPanel={scrollIntoView(opts){this.scrolled=opts;},focus(opts){this.focused=opts;}};
 const ctx={$:id=>({cards,map})[id],v37Text:tr=>tr,
  v18El:(type,text,cls)=>({type,text,cls,children:[],setAttribute(k,v){this[k]=v;},append(...nodes){this.children.push(...nodes);}}),
  v18Button:(text,click)=>({text,click}),eventPanel};
 vm.runInNewContext(source+'\nv18LockPendingEvent(eventPanel);',ctx);
 for(const h of [cards,map]){
  assert(h.buttons.every(b=>b.disabled&&b.title.includes('Önce şehir olayını')));
  assert.equal(h.notice.role,'status');
  assert.match(h.notice.children[0].text,/karar kartları açılır/);
  h.notice.children[1].click();
  assert.equal(eventPanel.scrolled.block,'center');
  assert.equal(eventPanel.focused.preventScroll,true);
 }
 assert.match(html,/\$\('cards'\)\.before\(e\);v18LockPendingEvent\(e\)/);
});
