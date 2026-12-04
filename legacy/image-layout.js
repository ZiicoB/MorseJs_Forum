window.imageLayout=(()=>{
  const GAP=16;
  function rowFor(card){const row=document.createElement('div');row.className='media-row';row.contentEditable='false';row.dataset.align=card.dataset.align||'left';card.before(row);row.append(card);return row;}
  function refresh(){
    editor.querySelectorAll('.media-card .media-card').forEach(nested=>{
      const parent=nested.parentElement?.closest('.media-card');
      if(parent&&parent!==nested){const r=parent.closest('.media-row');if(r)r.after(nested);else parent.after(nested);}
    });
    editor.querySelectorAll('.media-card[data-type="image"]').forEach(card=>{
      if(!card.closest('.media-row')){
        const width=card.offsetWidth;rowFor(card);
        if(card.style.width.endsWith('%'))card.style.width=width+'px';
      }
      card.style.removeProperty('margin-left');card.style.removeProperty('margin-right');
      card.querySelector('.move-media')?.setAttribute('draggable','false');
    });
    editor.querySelectorAll('.media-row').forEach(row=>{if(!row.querySelector('.media-card'))row.remove();});
  }
  function align(card,value){beforeChange();const row=card.closest('.media-row');row.dataset.align=value;row.querySelectorAll('.media-card').forEach(c=>c.dataset.align=value);closeMenus();commit();}
  function move(card,direction){
    const previous=direction==='up',row=card.closest('.media-row'),sibling=previous?card.previousElementSibling:card.nextElementSibling;
    beforeChange();if(sibling){previous?sibling.before(card):sibling.after(card);}
    else{const neighbor=previous?row.previousElementSibling:row.nextElementSibling;if(neighbor){const next=document.createElement('div');next.className='media-row';next.contentEditable='false';next.dataset.align=row.dataset.align||'left';card.style.width=card.offsetWidth+'px';next.append(card);previous?neighbor.before(next):neighbor.after(next);}}
    commit();
  }
  function insert(card){
    restore();beforeChange();const range=currentRange(),selected=editor.querySelector('.media-card.selected[data-type="image"]');
    const line=elementOf(range?.startContainer)?.closest('p'),auto=line?.hasAttribute('data-media-after')&&!hasContent(line);
    const prior=auto?line.previousElementSibling:null;
    const row=selected?.closest('.media-row')||(prior?.matches('.media-row')?prior:null);
    if(row){
      const last=selected||row.querySelector('.media-card:last-child'),width=last?.offsetWidth||row.clientWidth;
      card.style.width=width+'px';row.append(card);let after=row.nextElementSibling;
      if(!after?.hasAttribute('data-media-after')){after=document.createElement('p');after.dataset.mediaAfter='';after.innerHTML='<br>';row.after(after);}documentBlocks.caret(after);
    }else{
      const wrapper=document.createElement('div');wrapper.className='media-row';wrapper.contentEditable='false';wrapper.dataset.align='left';wrapper.append(card);
      documentBlocks.insert(wrapper);const after=wrapper.nextElementSibling;if(after?.matches('p')&&!hasContent(after))after.dataset.mediaAfter='';
    }
    editor.querySelectorAll('.media-card.selected').forEach(c=>c.classList.remove('selected'));card.classList.add('selected');commit();return card;
  }
  let drag=null;
  const marker=document.createElement('div');marker.id='media-drop-indicator';marker.setAttribute('data-editor-ui','');marker.setAttribute('aria-hidden','true');marker.hidden=true;document.body.append(marker);
  function clear(){marker.hidden=true;editor.querySelectorAll('.image-drop-before,.image-drop-after').forEach(n=>n.classList.remove('image-drop-before','image-drop-after'));}
  function paint(){
    if(!drag?.target?.isConnected)return clear();const target=drag.target,b=target.getBoundingClientRect();
    let x=drag.after?b.right+GAP/2:b.left-GAP/2,y=b.top,h=b.height,w=3;
    if(target.matches('.media-card[data-type="image"]')){
      const row=target.closest('.media-row'),r=row.getBoundingClientRect(),scale=r.width/row.offsetWidth||1;
      const preview=document.createElement('div');preview.className='media-row';preview.dataset.align=row.dataset.align||'left';preview.setAttribute('aria-hidden','true');
      Object.assign(preview.style,{position:'fixed',left:'-20000px',top:'0',width:row.offsetWidth+'px',margin:'0',visibility:'hidden',pointerEvents:'none'});
      const copy=source=>{const c=document.createElement('figure');c.className='media-card';c.style.width=source.offsetWidth+'px';c.style.height=source.offsetHeight+'px';return c;};
      const inserted=copy(drag.card);for(const card of row.children){if(card===drag.card)continue;const c=copy(card);if(card===target&&!drag.after)preview.append(inserted);preview.append(c);if(card===target&&drag.after)preview.append(inserted);}
      document.body.append(preview);const p=preview.getBoundingClientRect(),i=inserted.getBoundingClientRect();const py=r.top+(i.top-p.top)*scale;
      if(py>b.top+b.height/2){x=r.left+(i.left-p.left)*scale-GAP/2;y=py;h=i.height*scale;}
      preview.remove();marker.dataset.direction='vertical';
    }else{x=b.left;y=drag.after?b.bottom:b.top;w=b.width;h=3;marker.dataset.direction='horizontal';}
    marker.hidden=false;Object.assign(marker.style,{left:Math.max(2,Math.min(x,innerWidth-w-2))+'px',top:y+'px',width:w+'px',height:Math.max(3,h)+'px'});
  }
  editor.addEventListener('pointerdown',e=>{
    const grip=e.target.closest('.move-media'),card=grip?.closest('.media-card[data-type="image"]');if(!card||e.button!==0)return;
    e.preventDefault();e.stopImmediatePropagation();drag={card,grip,pointerId:e.pointerId,x:e.clientX,y:e.clientY,started:false,target:null,after:false};document.body.classList.add('media-drag-held');grip.setPointerCapture(e.pointerId);
  },true);
  editor.addEventListener('pointermove',e=>{
    if(!drag)return;if(!drag.started&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
    if(!drag.started){beforeChange();drag.started=true;}clear();
    const hit=document.elementsFromPoint(e.clientX,e.clientY).find(n=>editor.contains(n)&&!drag.card.contains(n));
    const card=hit?.closest('.media-card[data-type="image"]');
    if(card&&card!==drag.card){drag.target=card;drag.after=e.clientX>card.getBoundingClientRect().left+card.getBoundingClientRect().width/2;}
    else{let target=hit;while(target&&target.parentElement!==editor&&!target.parentElement?.classList.contains('fold-body'))target=target.parentElement;drag.target=target&&!target.contains(drag.card)?target:null;drag.after=target?e.clientY>target.getBoundingClientRect().top+target.getBoundingClientRect().height/2:false;}
    paint();
    if(e.clientY<70)window.scrollBy(0,-12);else if(e.clientY>innerHeight-40)window.scrollBy(0,12);
  });
  function end(e){if(!drag)return;const d=drag;drag=null;document.body.classList.remove('media-drag-held');if(d.grip.hasPointerCapture(d.pointerId))d.grip.releasePointerCapture(d.pointerId);clear();if(!d.started)return;
    if(e.type==='pointerup'&&d.target){
      d.card.style.width=d.card.offsetWidth+'px';
      if(d.target.matches('.media-card[data-type="image"]')){const targetRow=d.target.closest('.media-row');if(targetRow){d.after?d.target.after(d.card):d.target.before(d.card);}else{const row=rowFor(d.target);d.after?row.append(d.card):row.prepend(d.card);}}
      else{const row=document.createElement('div');row.className='media-row';row.contentEditable='false';row.dataset.align=d.card.dataset.align||'left';row.append(d.card);d.after?d.target.after(row):d.target.before(row);}
    }
    refresh();commit();
  }
  document.addEventListener('pointerup',end,true);document.addEventListener('pointercancel',end,true);editor.addEventListener('lostpointercapture',end,true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag){e.preventDefault();e.stopImmediatePropagation();end({type:'pointercancel'});}},true);
  window.addEventListener('blur',()=>end({type:'pointercancel'}));
  document.addEventListener('scroll',()=>{if(drag?.started)paint();},true);window.addEventListener('resize',()=>{if(drag?.started)paint();});
  editor.addEventListener('beforeinput',e=>{if(e.inputType==='insertParagraph'){const line=elementOf(currentRange()?.startContainer)?.closest('[data-media-after]');line?.removeAttribute('data-media-after');}});
  editor.addEventListener('input',()=>{editor.querySelectorAll('[data-media-after]').forEach(p=>{if(hasContent(p))p.removeAttribute('data-media-after');});});
  refresh();return{refresh,insert,align,move};
})();
