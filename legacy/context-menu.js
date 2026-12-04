window.appContextMenu=(()=>{
  const {node,announce}=documentBlocks;
  const menu=node('div',{id:'app-context-menu',class:'block-menu app-context-menu',popover:'manual',role:'menu','aria-label':'Opções de edição','data-editor-ui':''});document.body.append(menu);
  let context=null,spellingProvider=null,nativeBridge=null,version=0;
  const tracked=c=>c.field===title||c.field===editor||editor.contains(c.field);
  function close(){version++;if(menu.matches(':popover-open'))menu.hidePopover();}
  function editable(target){const field=target.closest('input,textarea,[contenteditable]');return field&&(!field.hasAttribute('contenteditable')||field.contentEditable==='true')?field:null;}
  function capture(target){
    const field=editable(target),input=field?.matches('input,textarea');const s=getSelection();
    return{field,input,readOnly:!field||field.readOnly||field.disabled,range:s.rangeCount?s.getRangeAt(0).cloneRange():null,start:input?field.selectionStart:null,end:input?field.selectionEnd:null,text:input?field.value.slice(field.selectionStart,field.selectionEnd):s.toString(),target};
  }
  function restoreContext(c){
    if(c.field&&!c.field.isConnected)return false;c.field?.focus();
    if(c.input){try{c.field.setSelectionRange(c.start,c.end);}catch{return false;}}
    else if(c.range?.startContainer.isConnected){const s=getSelection();s.removeAllRanges();s.addRange(c.range);remember();}return true;
  }
  function position(x,y){const r=menu.getBoundingClientRect(),viewport=document.documentElement;menu.style.left=Math.max(8,Math.min(x,viewport.clientWidth-r.width-8))+'px';menu.style.top=Math.max(8,Math.min(y,viewport.clientHeight-r.height-8))+'px';}
  async function copy(c,cut){
    if(!c.text)return;try{await navigator.clipboard.writeText(c.text);if(cut&&restoreContext(c)){if(tracked(c))beforeChange();document.execCommand('delete');if(tracked(c)){remember();commit();}}}catch{announce('A cópia foi bloqueada pelo navegador. Use Ctrl+C ou Ctrl+X.');}
  }
  async function paste(c){try{const text=await navigator.clipboard.readText();if(!restoreContext(c))return;if(tracked(c))beforeChange();document.execCommand('insertText',false,text);if(tracked(c)){remember();commit();}}catch{announce('A colagem foi bloqueada pelo navegador. Use Ctrl+V.');}}
  function action(label,run,disabled=false,shortcut=''){const b=node('button',{type:'button',role:'menuitem'});b.append(node('span',{},label));if(shortcut)b.append(node('kbd',{'aria-hidden':'true'},shortcut));b.disabled=disabled;b.onmousedown=e=>e.preventDefault();b.onclick=()=>{close();run();};menu.append(b);return b;}
  function mediaLinkOf(target){
    const card=target.closest('.media-card');
    if(card){const el=card.querySelector('img,video,iframe');if(el?.src)return el.src;const anchor=card.querySelector('a[href]');if(anchor)return anchor.href;}
    const photo=target.closest('#image-viewer')?.querySelector('.viewer-stage img');
    if(photo?.src)return photo.src;
    return null;
  }
  async function copyLink(url){
    try{await navigator.clipboard.writeText(url);announce('Link copiado para a área de transferência.');}
    catch{announce('A cópia foi bloqueada pelo navegador.');}
  }
  async function open(target,x,y,native=null){
    close();closeMenus();const c=capture(target);context=c;const thisVersion=version;
    if(c.field&&tracked(c))commit();menu.replaceChildren();
    const dialog=target.closest('dialog[open]');(dialog||document.body).append(menu);
    const mediaUrl=mediaLinkOf(target);
    if(c.field){action('Desfazer',()=>{restoreContext(c);tracked(c)?travel(-1):document.execCommand('undo');},tracked(c)?historyIndex<=0:!document.queryCommandEnabled('undo'),'Ctrl+Z');action('Refazer',()=>{restoreContext(c);tracked(c)?travel(1):document.execCommand('redo');},tracked(c)?historyIndex>=history.length-1:!document.queryCommandEnabled('redo'),'Ctrl+Y');menu.append(node('hr'));}
    if(c.field||c.text){action('Recortar',()=>copy(c,true),c.readOnly||!c.text,'Ctrl+X');action('Copiar',()=>copy(c,false),!c.text,'Ctrl+C');}
    if(c.field){action('Colar',()=>paste(c),c.readOnly||!navigator.clipboard?.readText,'Ctrl+V');action('Selecionar tudo',()=>{if(!restoreContext(c))return;if(c.input)c.field.select();else{const r=document.createRange();r.selectNodeContents(c.field);const s=getSelection();s.removeAllRanges();s.addRange(r);remember();}},false,'Ctrl+A');}
    if(mediaUrl){if(menu.children.length)menu.append(node('hr'));action('Copiar link',()=>copyLink(mediaUrl));}
    if(!menu.children.length)return;
    menu.showPopover();position(x,y);menu.querySelector('button:not(:disabled)')?.focus();
    if(spellingProvider&&c.field){const items=await spellingProvider(c,native);if(thisVersion!==version||!menu.matches(':popover-open'))return;
      if(items?.length){const divider=node('hr');menu.prepend(divider);const fragment=document.createDocumentFragment();fragment.append(node('strong',{},'Ortografia'));
        for(const item of items){const b=node('button',{type:'button',role:'menuitem'},item.label);b.disabled=Boolean(item.disabled);if(b.disabled)b.classList.add('spelling-status');b.onmousedown=e=>e.preventDefault();b.onclick=()=>{close();if(restoreContext(c))item.run?.();};fragment.append(b);}menu.insertBefore(fragment,divider);position(x,y);if(menu.contains(document.activeElement))menu.querySelector('button:not(:disabled)')?.focus();}
    }
  }
  document.addEventListener('contextmenu',e=>{
    if(e.target.closest('#table-controls,.block-menu:not(#app-context-menu),#annotation-toolbar,.annotation-shape-menu')){e.preventDefault();close();return;}
    if(!nativeBridge||nativeBridge.nativeContext===true){close();return;}
    e.preventDefault();
    open(e.target,e.clientX,e.clientY);
  },true);
  document.addEventListener('keydown',e=>{
    if(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey){const target=document.activeElement;if((!nativeBridge||nativeBridge.nativeContext===true)&&!target.closest('#table-controls'))return;e.preventDefault();e.stopImmediatePropagation();if(target.closest('#table-controls')){target.click();return;}const r=getSelection().rangeCount?getSelection().getRangeAt(0).getBoundingClientRect():target.getBoundingClientRect();open(target,r.left,r.bottom);}
  },true);
  menu.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();const c=context;close();restoreContext(c);}
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const items=[...menu.querySelectorAll('button:not(:disabled)')];let i=items.indexOf(document.activeElement);i=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[i]?.focus();}
  });
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))close();},true);
  document.addEventListener('scroll',e=>{if(!menu.contains(e.target))close();},true);window.addEventListener('resize',close);
  return{open,close,setSpellingProvider(fn){spellingProvider=fn;},setNativeBridge(bridge){nativeBridge=bridge;}};
})();
