(()=>{
  const {node,insert,announce}=documentBlocks;
  const popup=node('div',{id:'slash-menu',class:'block-menu',popover:'manual',role:'menu','aria-label':'Comandos do editor'});
  document.body.append(popup);
  const filter=node('div',{id:'slash-filter','aria-hidden':'true',hidden:''});document.body.append(filter);
  let trigger=null,selected=0,shown=[];
  const click=id=>()=>document.querySelector(id).click();
  const commands=[];
  function add(group,label,symbol,run,block=false,keywords=''){commands.push({group,label,symbol,run,block,keywords});}
  for(let i=1;i<=3;i++)add('Style','Heading '+i,'H'+i,()=>command('formatBlock','h'+i),false,'titulo '+i);
  add('Style','Bullet List',icon('bullets'),()=>command('insertUnorderedList'),false,'lista marcadores');
  add('Style','Numbered List',icon('numbered'),()=>command('insertOrderedList'),false,'lista numerada');
  add('Style','To-do list','☑',()=>window.insertTaskList(),false,'tarefas');
  add('Style','Blockquote',icon('quote'),toggleQuote,false,'citacao');
  add('Style','Code Block',icon('code'),click('#code-block'),true,'codigo');
  add('Insert','Table',document.querySelector('#table-button').innerHTML,()=>documentBlocks.openTable(),true,'tabela');
  add('Insert','Separator','―',()=>insert(node('hr')),true,'separador');
  add('Insert','Table of contents','☷',()=>window.openTOCWizard(),true,'sumario indice');
  const upload=node('input',{type:'file',accept:'image/png,image/jpeg,image/webp,image/gif',hidden:''});document.body.append(upload);
  let uploadRange=null;
  add('Upload','Image',icon('image'),()=>{uploadRange=selection?.cloneRange();upload.value='';upload.click();},true,'imagem upload');
  upload.onchange=async()=>{
    const file=upload.files[0];if(!file)return;
    if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type)){announce('Escolha uma imagem PNG, JPEG, WebP ou GIF.');return;}
    if(file.size>2*1024*1024){announce('Escolha uma imagem de até 2 MB para salvar no rascunho local.');return;}
    try{const url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});selection=uploadRange;insert(mediaNode(url,'image',file.name));}catch{announce('Não foi possível ler a imagem.');}
  };
  const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function close(){if(popup.matches(':popover-open'))popup.hidePopover();filter.hidden=true;trigger=null;}
  function execute(item){
    if(!trigger?.startContainer.isConnected)return close();
    const range=currentRange();if(!range)return close();
    const removal=trigger.cloneRange();removal.setEnd(range.startContainer,range.startOffset);
    beforeChange();removal.deleteContents();removal.collapse(true);getSelection().removeAllRanges();getSelection().addRange(removal);remember();close();commit();item.run();
  }
  function render(query){
    const inCell=elementOf(currentRange()?.startContainer)?.closest('td,th');
    shown=commands.filter(c=>normalize(c.label+' '+c.keywords).includes(normalize(query)));
    selected=Math.min(selected,Math.max(0,shown.length-1));popup.replaceChildren();
    for(const group of ['Style','Insert','Upload']){
      const items=shown.filter(c=>c.group===group);if(!items.length)continue;popup.append(node('strong',{},group));
      items.forEach(item=>{const index=shown.indexOf(item),button=node('button',{type:'button',role:'menuitem','data-index':index});const badge=node('span',{class:'slash-icon','aria-hidden':'true'});if(item.symbol.startsWith('<'))badge.innerHTML=item.symbol;else badge.textContent=item.symbol;button.append(badge,node('span',{},item.label));button.disabled=Boolean(item.block&&inCell);if(button.disabled)button.title='Insira este bloco fora da tabela';button.classList.toggle('slash-current',index===selected);button.onmousedown=e=>e.preventDefault();button.onclick=()=>execute(item);popup.append(button);});
    }
    if(!shown.length)popup.append(node('p',{},'Nenhum comando encontrado.'));
    if(!popup.matches(':popover-open'))popup.showPopover();
    filter.replaceChildren(document.createTextNode('/'+query));if(!query)filter.append(node('span',{},'Filter...'));filter.hidden=false;position();
  }
  function position(){if(!trigger)return;const rect=trigger.getBoundingClientRect(),box=popup.getBoundingClientRect();filter.style.left=Math.max(8,rect.left-4)+'px';filter.style.top=Math.max(8,Math.min(rect.top-3,innerHeight-30))+'px';popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-box.width-8))+'px';popup.style.top=(rect.bottom+box.height+14<innerHeight?rect.bottom+12:Math.max(8,rect.top-box.height-12))+'px';}
  editor.addEventListener('input',e=>{
    if(e.isComposing)return;const r=currentRange();if(!r?.collapsed||elementOf(r.startContainer)?.closest('pre,code,.fold-title'))return close();
    if(!trigger&&e.data==='/'){
      if(r.startContainer.nodeType!==Node.TEXT_NODE)return;
      trigger=r.cloneRange();trigger.setStart(r.startContainer,Math.max(0,r.startOffset-1));trigger.collapse(true);selected=0;
    }
    if(!trigger)return;
    if(!trigger.startContainer.isConnected||r.startContainer!==trigger.startContainer||r.startOffset<=trigger.startOffset)return close();
    const text=r.startContainer.textContent.slice(trigger.startOffset,r.startOffset);if(!text.startsWith('/')||text.includes('\n')||text.length>70)return close();render(text.slice(1));
  });
  editor.addEventListener('keydown',e=>{
    if(!trigger||e.isComposing)return;
    if(e.key===' '){const r=currentRange();if(r&&r.startContainer===trigger.startContainer&&r.startOffset===trigger.startOffset+1){e.preventDefault();e.stopImmediatePropagation();close();return;}}
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return;}
    if(['ArrowDown','ArrowUp','Enter'].includes(e.key)){
      e.preventDefault();e.stopImmediatePropagation();
      if(e.key==='Enter'){const button=popup.querySelector(`[data-index="${selected}"]`);if(button&&!button.disabled)execute(shown[selected]);return;}
      const enabled=[...popup.querySelectorAll('button:not(:disabled)')];if(!enabled.length)return;const old=enabled.findIndex(b=>Number(b.dataset.index)===selected),next=(old+(e.key==='ArrowDown'?1:-1)+enabled.length)%enabled.length;selected=Number(enabled[next].dataset.index);popup.querySelectorAll('button').forEach(b=>b.classList.toggle('slash-current',Number(b.dataset.index)===selected));enabled[next].scrollIntoView({block:'nearest'});
    }else if(['ArrowLeft','ArrowRight','Home','End','Tab'].includes(e.key))close();
  },true);
  document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target))close();},true);
  window.addEventListener('resize',close);
  document.addEventListener('scroll',e=>{if(!popup.contains(e.target))position();},true);
})();
