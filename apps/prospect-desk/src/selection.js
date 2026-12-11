const clamp = (value, low, high) => Math.max(low, Math.min(value, high));

function frameSelection(rect, bounds, size) {
 const {x,y,width,height} = rect || {};
 if (![x,y,width,height].every(Number.isFinite) || x < 0 || y < 0 ||
     width < 2 || height < 2 || x + width > bounds.width || y + height > bounds.height)
  throw Error('Frame a region inside one display.');
 const left = Math.ceil(x * size.width / bounds.width);
 const top = Math.ceil(y * size.height / bounds.height);
 const right = Math.floor((x + width) * size.width / bounds.width);
 const bottom = Math.floor((y + height) * size.height / bounds.height);
 if (right-left < 2 || bottom-top < 2) throw Error('Select a larger area.');
 return {kind:'frame', created:new Date().toISOString(),
  region:{x:bounds.x+x,y:bounds.y+y,width,height},
  pixels:{x:left,y:top,width:right-left,height:bottom-top}};
}

function panelBounds(region, area) {
 const width=Math.min(440,area.width), height=Math.min(510,area.height);
 const candidates=[
  [region.x+region.width+8,region.y],[region.x-width-8,region.y],
  [region.x,region.y+region.height+8],[region.x,region.y-height-8]
 ];
 let best, least=Infinity;
 for(const [left,top] of candidates){
  const x=Math.round(clamp(left,area.x,area.x+area.width-width));
  const y=Math.round(clamp(top,area.y,area.y+area.height-height));
  const overlap=Math.max(0,Math.min(x+width,region.x+region.width)-Math.max(x,region.x))*
   Math.max(0,Math.min(y+height,region.y+region.height)-Math.max(y,region.y));
  if(overlap<least){best={x,y,width,height};least=overlap;}
 }
 return best;
}
module.exports={frameSelection,panelBounds};
