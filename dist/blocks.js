window.documentBlocks=(()=>{
  const uid=prefix=>prefix+'-'+crypto.randomUUID();
  const node=(tag,attrs={},text)=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([key,value])=>n.setAttribute(key,value));if(text!==undefined)n.textContent=text;return n;};
  const announce=text=>document.querySelector('#notice').textContent=text;
  function caret(target,end=false){const range=document.createRange();range.selectNodeContents(target);range.collapse(!end);getSelection().removeAllRanges();getSelection().addRange(range);target.focus();remember();}
  function insert(nodeToInsert){
    if(nodeToInsert.matches('.media-card[data-type="image"]')&&window.imageLayout)return window.imageLayout.insert(nodeToInsert);
    restore();beforeChange();const range=currentRange();range.deleteContents();
    let block=elementOf(range.startContainer)?.closest('p,h1,h2,h3,h4,li');
    if(block&&editor.contains(block)){
      const tailRange=document.createRange();tailRange.selectNodeContents(block);tailRange.setStart(range.startContainer,range.startOffset);
      const tail=tailRange.extractContents(),after=node('p');after.append(tail);if(!after.textContent&&!after.querySelector('img,table'))after.innerHTML='<br>';
      if(block.tagName==='LI'){
        const list=block.parentElement,remaining=list.cloneNode(false);while(block.nextSibling)remaining.append(block.nextSibling);
        list.after(nodeToInsert,after);if(remaining.children.length)after.after(remaining);if(!hasContent(block))block.remove();if(!list.children.length)list.remove();
      }else{block.after(nodeToInsert,after);if(!hasContent(block))block.remove();}caret(after);
    }else{range.insertNode(nodeToInsert);const after=node('p');after.innerHTML='<br>';nodeToInsert.after(after);caret(after);}
    commit();return nodeToInsert;
  }
  const tableButton=node('button',{id:'table-button',type:'button','aria-label':'Tabela','data-tooltip':'Tabela'});tableButton.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>';
  document.querySelector('#collapse').before(tableButton);tableButton.onmousedown=e=>e.preventDefault();
  const chooser=node('dialog',{class:'block-dialog','aria-label':'Inserir tabela'});
  chooser.innerHTML='<form><h2>Inserir tabela</h2><label>Linhas<input name="rows" type="number" min="1" max="50" value="3" required></label><label>Colunas<input name="cols" type="number" min="1" max="20" value="3" required></label><p>Escolha as dimensões iniciais. Você poderá adicionar linhas e colunas depois.</p><div class="block-dialog-actions"><button type="button" data-cancel>Cancelar</button><button class="primary">Inserir tabela</button></div></form>';document.body.append(chooser);
  function openTable(){remember();closeMenus();if(elementOf(selection?.startContainer)?.closest('td,th')){announce('Insira tabelas fora de outra tabela.');return;}chooser.showModal();chooser.querySelector('input').focus();}
  tableButton.onclick=openTable;chooser.querySelector('[data-cancel]').onclick=()=>{chooser.close();restore();};chooser.addEventListener('cancel',()=>restore());
  function cell(header=false){const c=node(header?'th':'td',{contenteditable:'true',...(header?{scope:'row'}:{})});c.innerHTML='<p><br></p>';return c;}
  chooser.querySelector('form').onsubmit=e=>{e.preventDefault();const r=Math.max(1,Math.min(50,Number(chooser.querySelector('[name=rows]').value))),c=Math.max(1,Math.min(20,Number(chooser.querySelector('[name=cols]').value)));const wrapper=node('div',{class:'table-block',contenteditable:'false',id:uid('table')}),scroll=node('div',{class:'table-scroll'}),table=node('table',{'aria-label':'Tabela do documento'}),body=node('tbody');for(let y=0;y<r;y++){const row=node('tr');for(let x=0;x<c;x++)row.append(cell());body.append(row);}table.append(body);scroll.append(table);wrapper.append(scroll);chooser.close();insert(wrapper);caret(table.rows[0].cells[0]);activate(table.rows[0].cells[0]);};
  let active=null,rowIndex=0,colIndex=0,context=null,drag=null,suppressClick=false,resize=null,leaveTimer;
  const controls=node('div',{id:'table-controls','data-editor-ui':'',hidden:''});
  const names={table:'Mover tabela / opções',row:'Mover linha / opções',col:'Mover coluna / opções',addCol:'Adicionar coluna',addRow:'Adicionar linha'};
  for(const [kind,label]of Object.entries(names)){const button=node('button',{type:'button','data-table-handle':kind,'aria-label':label,'data-tooltip':label},kind.startsWith('add')?'+':kind==='col'?'⋯':kind==='row'?'⋮':'⠿');controls.append(button);}
  document.body.append(controls);
  const menu=node('div',{class:'block-menu',popover:'manual',role:'menu','aria-label':'Opções de tabela'});document.body.append(menu);
  const sub=node('div',{class:'block-menu block-submenu',popover:'manual',role:'menu'});document.body.append(sub);
  const rows=()=>active?[...active.querySelector('table').rows]:[];
  const scopeCells=()=>!context?[]:context.scope==='table'?rows().flatMap(r=>[...r.cells]):context.scope==='row'?[...rows()[context.row].cells]:rows().map(r=>r.cells[context.col]);
  function closeTableMenus(){if(sub.matches(':popover-open'))sub.hidePopover();if(menu.matches(':popover-open'))menu.hidePopover();}
  function locate(popup,rect){const box=popup.getBoundingClientRect();popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-box.width-8))+'px';popup.style.top=(rect.bottom+box.height+6<innerHeight?rect.bottom+6:Math.max(8,rect.top-box.height-6))+'px';}
  function clearPaint(){editor.querySelectorAll('.table-focus,.table-range,.table-drop').forEach(n=>n.classList.remove('table-focus','table-range','table-drop'));}
  function activate(c){active=c.closest('.table-block');rowIndex=c.parentElement.rowIndex;colIndex=c.cellIndex;clearPaint();c.classList.add('table-focus');layout();}
  function layout(){
    if(!active?.isConnected){controls.hidden=true;active=null;return;}
    const rr=rows();rowIndex=Math.min(rowIndex,rr.length-1);colIndex=Math.min(colIndex,rr[0].cells.length-1);
    const table=active.querySelector('table'),box=table.getBoundingClientRect(),clip=active.querySelector('.table-scroll').getBoundingClientRect(),row=rr[rowIndex].getBoundingClientRect(),col=rr[rowIndex].cells[colIndex].getBoundingClientRect();
    controls.hidden=box.bottom<50||box.top>innerHeight;if(controls.hidden)return;
    const set=(kind,x,y,w,h)=>{const button=controls.querySelector(`[data-table-handle="${kind}"]`);Object.assign(button.style,{left:Math.max(2,x)+'px',top:y+'px',width:Math.max(12,w)+'px',height:Math.max(12,h)+'px'});};
    set('table',box.left-48,box.top,14,28);
    const rowHeight=Math.min(36,Math.max(14,row.height));
    set('row',box.left-20,row.top+(row.height-rowHeight)/2,14,rowHeight);
    const colLeft=Math.max(clip.left,col.left),colRight=Math.min(col.right,clip.right);
    const colWidth=Math.min(60,Math.max(14,colRight-colLeft));
    set('col',colLeft+(colRight-colLeft-colWidth)/2,box.top-20,colWidth,14);
    const addColHeight=Math.min(134,Math.max(14,box.height));
    set('addCol',box.right+5,box.top+(box.height-addColHeight)/2,14,addColHeight);
    const addRowWidth=Math.min(134,Math.max(14,box.width));
    set('addRow',box.left+(box.width-addRowWidth)/2,box.bottom+5,addRowWidth,14);
    controls.querySelector('[data-table-handle=addRow]').hidden=rowIndex!==rr.length-1;
    controls.querySelector('[data-table-handle=addCol]').hidden=colIndex!==rr[0].cells.length-1;
    controls.querySelector('[data-table-handle=col]').hidden=col.right<=clip.left||col.left>=clip.right;
  }
  function tx(action){beforeChange();action();clearPaint();if(active?.isConnected){const rr=rows();const c=rr[Math.min(rowIndex,rr.length-1)]?.cells[Math.min(colIndex,rr[0].cells.length-1)];if(c){caret(c);activate(c);}}else{controls.hidden=true;caret(editor,true);}commit();closeTableMenus();layout();}
  function addRow(at){const rr=rows(),r=node('tr');[...rr[0].cells].forEach(c=>{const next=cell(c.tagName==='TH');next.style.width=c.style.width;r.append(next);});rr[at]?rr[at].before(r):active.querySelector('tbody').append(r);rowIndex=at;}
  function addCol(at){rows().forEach(r=>{const c=cell();if(active.querySelector('table').style.width.endsWith('px'))c.style.width='80px';r.cells[at]?r.cells[at].before(c):r.append(c);});colIndex=at;}
  function reorderRow(from,to){const rr=rows(),moving=rr[from];if(from<to)rr[to].after(moving);else rr[to].before(moving);rowIndex=to;}
  function reorderCol(from,to){rows().forEach(r=>{const moving=r.cells[from];if(from<to)r.cells[to].after(moving);else r.cells[to].before(moving);});colIndex=to;}
  function cloneFresh(source){const clone=source.cloneNode(true);clone.querySelectorAll('[id]').forEach(n=>n.id=uid('block'));if(clone.id)clone.id=uid('table');return clone;}
  const collator=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
  function compare(a,b,direction){a=a.textContent.trim();b=b.textContent.trim();return !a&&!b?0:!a?1:!b?-1:direction*collator.compare(a,b);}
  async function copyTable(){try{const table=active.querySelector('table').cloneNode(true);table.querySelectorAll('[contenteditable]').forEach(n=>n.removeAttribute('contenteditable'));const plain=rows().map(r=>[...r.cells].map(c=>c.innerText).join('\t')).join('\n');if(window.ClipboardItem)await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([table.outerHTML],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]);else await navigator.clipboard.writeText(plain);announce('Tabela copiada.');}catch{announce('O navegador bloqueou a cópia. Permita o acesso à área de transferência.');}closeTableMenus();}
  function action(name){const scope=context.scope,r=context.row,c=context.col;
    if(name==='copy')return copyTable();
    if(name==='anchor'){navigator.clipboard.writeText(location.href.split('#')[0]+'#'+active.id).then(()=>announce('Link da tabela copiado.'),()=>announce('Não foi possível copiar o link.'));return closeTableMenus();}
    tx(()=>{
      if(name==='fit'){active.style.width='100%';const t=active.querySelector('table');t.style.width='100%';t.querySelectorAll('td,th').forEach(c=>c.style.removeProperty('width'));t.style.tableLayout='fixed';}
      if(name==='duplicate'){if(scope==='table'){const duplicate=cloneFresh(active);active.after(duplicate);active=duplicate;}else if(scope==='row'){const original=rows()[r];original.after(cloneFresh(original));rowIndex=r+1;}else{rows().forEach(row=>row.cells[c].after(cloneFresh(row.cells[c])));colIndex=c+1;}}
      if(name==='clear')scopeCells().forEach(cell=>cell.innerHTML='<p><br></p>');
      if(name==='delete'){if(scope==='table'){active.remove();active=null;}else if(scope==='row'){if(rows().length===1)rows()[0].querySelectorAll('td,th').forEach(cell=>cell.innerHTML='<p><br></p>');else rows()[r].remove();}else{if(rows()[0].cells.length===1)rows().forEach(row=>row.cells[0].innerHTML='<p><br></p>');else rows().forEach(row=>row.cells[c].remove());}}
      if(name==='before')scope==='row'?addRow(r):addCol(c);
      if(name==='after')scope==='row'?addRow(r+1):addCol(c+1);
      if(name==='previous')scope==='row'?reorderRow(r,r-1):reorderCol(c,c-1);
      if(name==='next')scope==='row'?reorderRow(r,r+1):reorderCol(c,c+1);
      if(name==='header'){const turnOn=scopeCells().some(cell=>cell.tagName!=='TH');scopeCells().forEach(old=>{const replacement=node(turnOn?'th':'td');[...old.attributes].forEach(a=>replacement.setAttribute(a.name,a.value));if(turnOn)replacement.setAttribute('scope','row');else replacement.removeAttribute('scope');replacement.innerHTML=old.innerHTML;old.replaceWith(replacement);});}
      if(name==='asc'||name==='desc'){const direction=name==='asc'?1:-1;if(scope==='col'){rows().sort((a,b)=>compare(a.cells[c],b.cells[c],direction)).forEach(row=>active.querySelector('tbody').append(row));}else{const order=[...rows()[r].cells].map((cell,index)=>({cell,index})).sort((a,b)=>compare(a.cell,b.cell,direction)).map(x=>x.index);rows().forEach(row=>{const cells=[...row.cells];order.forEach(i=>row.append(cells[i]));});}}
    });
  }
  function applyColor(value){tx(()=>scopeCells().forEach(c=>{c.style.removeProperty('color');c.querySelectorAll('[style],[color]').forEach(n=>{n.style.removeProperty('color');n.removeAttribute('color');});if(value)c.style.color=value;}));}
  function submenu(kind,anchor){
    sub.replaceChildren();sub.setAttribute('aria-label',kind==='color'?'Cor da tabela':'Alinhamento da tabela');
    if(kind==='color'){
      const swatches=node('div',{class:'table-swatches'});colors.forEach(([label,color])=>{const button=node('button',{type:'button','aria-label':label,role:'menuitem'});button.style.background=color;button.onclick=()=>applyColor(color);swatches.append(button);});sub.append(swatches);
      const custom=node('button',{type:'button',role:'menuitem'},'Cor personalizada');custom.onclick=()=>colorPicker.open(custom,'#7A52FF',applyColor);sub.append(custom);
      const reset=node('button',{type:'button',role:'menuitem'},'Cor padrão');reset.onclick=()=>applyColor(null);sub.append(reset);
    }else{
      for(const [property,options]of [['textAlign',[['left','Alinhar à esquerda'],['center','Centralizar'],['right','Alinhar à direita']]],['verticalAlign',[['top','Alinhar ao topo'],['middle','Alinhar ao meio'],['bottom','Alinhar à base']]]]){
        if(property==='verticalAlign')sub.append(node('hr'));
        const values=scopeCells().map(c=>getComputedStyle(c)[property].replace('start','left'));
        for(const [value,label]of options){const button=node('button',{type:'button',role:'menuitemradio','aria-checked':String(values.every(v=>v===value))},label);button.onclick=()=>tx(()=>scopeCells().forEach(c=>{c.style[property]=value;if(property==='textAlign')c.querySelectorAll('[style]').forEach(n=>n.style.removeProperty('text-align'));}));sub.append(button);}
      }
    }
    if(!sub.matches(':popover-open'))sub.showPopover();const rect=anchor.getBoundingClientRect();locate(sub,{left:Math.min(rect.right+6,innerWidth-230),top:rect.top,bottom:rect.top});sub.querySelector('button')?.focus();
  }
  function openMenu(scope,anchor){
    if(!active)return;closeTableMenus();context={scope,row:rowIndex,col:colIndex};clearPaint();scopeCells().forEach(c=>c.classList.add('table-range'));
    const labels={table:'Tabela',row:'Linha',col:'Coluna'};menu.replaceChildren(node('strong',{},labels[scope]));
    const add=(label,key,disabled=false)=>{const button=node('button',{type:'button',role:'menuitem'}),mark=node('span',{'aria-hidden':'true',class:'table-menu-icon'});const glyphs={header:'▥',previous:scope==='row'?'↑':'←',next:scope==='row'?'↓':'→',before:'⊕',after:'⊕',asc:'↓',desc:'↑',fit:'↔',duplicate:'▣',copy:'▢',clear:'⊠',delete:'×'};if(key==='color'||key==='align'||key==='anchor')mark.innerHTML=icon(key==='color'?'color':key==='align'?'center':'link');else mark.textContent=glyphs[key]||'•';button.append(mark,node('span',{},label));button.disabled=disabled;button.onclick=()=>key==='color'||key==='align'?submenu(key,button):action(key);menu.append(button);};
    if(scope==='col'){add('Coluna de cabeçalho','header');menu.append(node('hr'));}
    if(scope!=='table'){
      const position=scope==='row'?rowIndex:colIndex,count=scope==='row'?rows().length:rows()[0].cells.length;
      add(scope==='row'?'Mover linha para cima':'Mover coluna para a esquerda','previous',position===0);add(scope==='row'?'Mover linha para baixo':'Mover coluna para a direita','next',position===count-1);menu.append(node('hr'));
      add(scope==='row'?'Inserir linha acima':'Inserir coluna à esquerda','before');add(scope==='row'?'Inserir linha abaixo':'Inserir coluna à direita','after');menu.append(node('hr'));add('Ordenar '+labels[scope].toLowerCase()+' A–Z','asc');add('Ordenar '+labels[scope].toLowerCase()+' Z–A','desc');menu.append(node('hr'));
    }
    add('Cor ›','color');add('Alinhamento ›','align');if(scope==='table')add('Ajustar à largura','fit');else add('Limpar conteúdo da '+labels[scope].toLowerCase(),'clear');menu.append(node('hr'));add('Duplicar '+labels[scope].toLowerCase(),'duplicate');if(scope==='table'){add('Copiar tabela','copy');add('Copiar link da tabela','anchor');}add('Excluir '+labels[scope].toLowerCase(),'delete');menu.showPopover();locate(menu,anchor.getBoundingClientRect());menu.querySelector('button:not(:disabled)')?.focus();
  }
  controls.addEventListener('click',e=>{const button=e.target.closest('button');if(!button)return;if(suppressClick){suppressClick=false;return;}const kind=button.dataset.tableHandle;if(kind==='addRow')tx(()=>addRow(rows().length));else if(kind==='addCol')tx(()=>addCol(rows()[0].cells.length));else openMenu(kind,button);});
  controls.addEventListener('contextmenu',e=>{const button=e.target.closest('button');if(!button)return;e.preventDefault();if(!button.dataset.tableHandle.startsWith('add'))openMenu(button.dataset.tableHandle,button);});
  controls.addEventListener('pointerdown',e=>{
    const button=e.target.closest('button'),kind=button?.dataset.tableHandle;if(!button||kind.startsWith('add')||e.button!==0)return;e.preventDefault();button.setPointerCapture(e.pointerId);drag={button,kind,x:e.clientX,y:e.clientY,started:false,from:kind==='row'?rowIndex:colIndex,target:null};
  });
  controls.addEventListener('pointermove',e=>{
    if(!drag)return;if(!drag.started&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
    if(!drag.started){closeTableMenus();beforeChange();drag.started=true;}clearPaint();
    const below=document.elementsFromPoint(e.clientX,e.clientY).find(n=>editor.contains(n));
    if(drag.kind==='table'){let target=below;while(target&&target.parentElement!==active.parentElement)target=target.parentElement;drag.target=target&&target!==active&&!active.contains(target)?target:null;drag.after=drag.target?e.clientY>drag.target.getBoundingClientRect().top+drag.target.getBoundingClientRect().height/2:false;drag.target?.classList.add('table-drop');}
    else{const table=active.querySelector('table'),rr=rows();const targets=drag.kind==='row'?rr:[...rr[0].cells];const coordinate=drag.kind==='row'?e.clientY:e.clientX;let index=targets.findIndex(n=>{const r=n.getBoundingClientRect();return coordinate>=(drag.kind==='row'?r.top:r.left)&&coordinate<=(drag.kind==='row'?r.bottom:r.right);});if(index<0)index=coordinate<(drag.kind==='row'?table.getBoundingClientRect().top:table.getBoundingClientRect().left)?0:targets.length-1;drag.target=index;if(drag.kind==='row')rr[index].classList.add('table-drop');else rr.forEach(row=>row.cells[index].classList.add('table-drop'));}
    if(e.clientY<70)window.scrollBy(0,-12);else if(e.clientY>innerHeight-45)window.scrollBy(0,12);
  });
  function endDrag(e){if(!drag)return;const d=drag;drag=null;if(d.started){suppressClick=true;if(e.type!=='pointercancel'){if(d.kind==='table'&&d.target){if(d.after)d.target.after(active);else d.target.before(active);}else if(d.kind==='row')reorderRow(d.from,d.target);else if(d.kind==='col')reorderCol(d.from,d.target);}clearPaint();commit();layout();}}
  controls.addEventListener('pointerup',endDrag);controls.addEventListener('pointercancel',endDrag);
  function borderAt(e){
    const c=e.target.closest('td,th');if(!c?.closest('.table-block'))return null;
    const b=c.getBoundingClientRect();
    if(Math.abs(e.clientX-b.right)<6)return{cell:c,kind:'col',index:c.cellIndex};
    if(Math.abs(e.clientX-b.left)<6&&c.cellIndex>0)return{cell:c.parentElement.cells[c.cellIndex-1],kind:'col',index:c.cellIndex-1};
    if(Math.abs(e.clientY-b.bottom)<6)return{cell:c,kind:'row',index:c.parentElement.rowIndex};
    if(Math.abs(e.clientY-b.top)<6&&c.parentElement.rowIndex>0){const row=c.closest('table').rows[c.parentElement.rowIndex-1];return{cell:row.cells[c.cellIndex],kind:'row',index:row.rowIndex};}return null;
  }
  document.addEventListener('pointermove',e=>{
    if(resize){const delta=(resize.kind==='col'?e.clientX-resize.x:e.clientY-resize.y)/resize.scale;
      if(resize.kind==='col'){const widths=resize.widths.slice(),i=resize.index;const change=Math.max(80-widths[i],Math.min(delta,i+1<widths.length?widths[i+1]-80:Infinity));widths[i]+=change;if(i+1<widths.length)widths[i+1]-=change;rows().forEach(r=>[...r.cells].forEach((c,j)=>c.style.width=widths[j]+'px'));active.querySelector('table').style.width=widths.reduce((a,b)=>a+b,0)+'px';}
      else resize.cell.parentElement.style.height=Math.max(36,resize.height+delta)+'px';layout();return;}
    if(drag||menu.matches(':popover-open'))return;
    clearTimeout(leaveTimer);const c=e.target.closest('td,th');
    if(c?.closest('.table-block')){active=c.closest('.table-block');rowIndex=c.parentElement.rowIndex;colIndex=c.cellIndex;layout();}
    else if(!controls.contains(e.target)&&!e.target.closest('.table-block'))leaveTimer=setTimeout(()=>{if(!drag&&!resize&&!menu.matches(':popover-open')){active=null;controls.hidden=true;}},220);
    const edge=borderAt(e);editor.style.cursor=edge?(edge.kind==='col'?'col-resize':'row-resize'):'';
  });
  editor.addEventListener('pointerdown',e=>{
    const edge=borderAt(e);if(!edge||e.button!==0)return;e.preventDefault();e.stopImmediatePropagation();beforeChange();activate(edge.cell);
    resize={...edge,x:e.clientX,y:e.clientY,widths:[...rows()[0].cells].map(c=>c.offsetWidth),height:edge.cell.parentElement.offsetHeight,scale:edge.cell.getBoundingClientRect().width/edge.cell.offsetWidth||1};editor.setPointerCapture(e.pointerId);document.body.classList.add('table-resizing');
  },true);
  function finishResize(e){if(!resize)return;resize=null;document.body.classList.remove('table-resizing');editor.style.cursor='';if(editor.hasPointerCapture(e.pointerId))editor.releasePointerCapture(e.pointerId);commit();layout();}
  editor.addEventListener('pointerup',finishResize);editor.addEventListener('pointercancel',finishResize);
  editor.addEventListener('focusin',e=>{const c=e.target.closest('td,th');if(c?.closest('.table-block'))activate(c);});
  editor.addEventListener('click',e=>{const c=e.target.closest('td,th');if(c?.closest('.table-block'))activate(c);else{active=null;controls.hidden=true;clearPaint();}});
  editor.addEventListener('keydown',e=>{const c=elementOf(getSelection().anchorNode)?.closest('td,th');if(!c?.closest('.table-block')||e.key!=='Tab')return;e.preventDefault();activate(c);const all=rows().flatMap(r=>[...r.cells]),index=all.indexOf(c)+(e.shiftKey?-1:1);if(index===all.length){tx(()=>addRow(rows().length));caret(rows().at(-1).cells[0]);}else if(index>=0){caret(all[index]);activate(all[index]);}else{const previous=active.previousElementSibling;if(previous){caret(previous,true);active=null;controls.hidden=true;}}},true);
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!sub.contains(e.target)&&!controls.contains(e.target)&&!e.target.closest('.color-picker'))closeTableMenus();},true);
  [menu,sub].forEach(popup=>popup.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeTableMenus();layout();}if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const buttons=[...popup.querySelectorAll('button:not(:disabled)')],index=buttons.indexOf(document.activeElement);buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}}));
  document.addEventListener('scroll',layout,true);window.addEventListener('resize',layout);new ResizeObserver(layout).observe(editor);
  return{uid,node,caret,insert,openTable,announce,refresh(){editor.querySelectorAll('.table-block table').forEach(t=>t.style.minWidth=Math.max(220,(t.rows[0]?.cells.length||1)*80)+'px');if(active&&!active.isConnected){active=null;controls.hidden=true;}window.refreshTOCs?.();window.refreshTasks?.();}};
})();
