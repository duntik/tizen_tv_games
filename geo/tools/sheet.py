import json,sys
from playwright.sync_api import sync_playwright
src=open('/home/claude/tvgames/geo/src/data-geo.js').read()
html="""<html><body style='margin:0;background:#0a1020;color:#cde;font:14px sans-serif'><script>%s</script>
<div id=g style='display:grid;grid-template-columns:repeat(13,140px);gap:6px;padding:6px'></div>
<svg id=m width=1900 style='display:block;margin:10px' ></svg>
<script>
var g=document.getElementById('g');Object.keys(GEO.shapes).forEach(function(k){var s=GEO.shapes[k];
g.insertAdjacentHTML('beforeend','<div style="text-align:center"><svg width=130 height=120 viewBox="0 0 '+s[0]+' '+s[1]+'"><path d="'+s[2]+'" fill="#6ab0ff"/></svg><br>'+k+' '+s[2].length+'</div>')});
var m=document.getElementById('m');m.setAttribute('viewBox','0 0 '+GEO.w+' '+GEO.h);
var h='';GEO.land.forEach(function(l){h+='<path d="'+l[1]+'" fill="'+(l[0]?'#35507a':'#6b4040')+'" stroke="#0a1020" stroke-width=".5"/>'});
Object.keys(GEO.windows).forEach(function(k){var w=GEO.windows[k];h+='<rect x='+w[0]+' y='+w[1]+' width='+(w[2]-w[0])+' height='+(w[3]-w[1])+' fill=none stroke=#fc6 />'});
m.innerHTML=h;
</script></body></html>"""%src
with sync_playwright() as p:
    b=p.chromium.launch();pg=b.new_page(viewport={'width':1920,'height':1080});pg.set_content(html)
    pg.screenshot(path='/tmp/sheetall.png',full_page=True)
    b.close()
