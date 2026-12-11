const {test}=require('node:test');
const assert=require('node:assert/strict');
const {frameSelection,panelBounds}=require('../src/selection');

test('crop rounds inward at fractional scale and tracks negative display origin',()=>{
 const bounds={x:-1600,y:-100,width:1600,height:900};
 const frame=frameSelection({x:11,y:13,width:100,height:100},bounds,{width:2000,height:1125});
 assert.deepEqual(frame.pixels,{x:14,y:17,width:124,height:124});
 assert.deepEqual(frame.region,{x:-1589,y:-87,width:100,height:100});
 for(const bad of [{x:-1},{width:Infinity},{y:NaN},{height:901}]){
  assert.throws(()=>frameSelection({x:0,y:0,width:20,height:20,...bad},bounds,{width:1600,height:900}));
 }
});
test('panel avoids the crop when space permits and stays inside small work areas',()=>{
 const area={x:-1200,y:-200,width:1200,height:800};
 const r={x:-300,y:-100,width:250,height:300};
 const panel=panelBounds(r,area);
 assert.ok(panel.x+panel.width<=r.x);
 const small={x:40,y:20,width:300,height:200};
 assert.deepEqual(panelBounds(small,small),small);
});
