(()=>{
  const {node,uid,insert}=documentBlocks;
  const dialog=node('dialog',{class:'block-dialog toc-dialog','aria-label':'Configurar sumário'});document.body.append(dialog);
  let settings,editing=null,savedRange=null;
  function headings(){return [...editor.querySelectorAll('h1,h2,h3,h4')].filter(h=>!h.closest('.toc-block,.code-card')&&h.textContent.trim());}
  function identify(){const seen=new Set();editor.querySelectorAll('[id]').forEach(n=>{if(seen.has(n.id))n.id=uid('section');seen.add(n.id);});headings().forEach(h=>{if(!h.id)h.id=uid('section');});}
  function entries(config){return headings().filter(h=>config.levels.includes(Number(h.tagName.slice(1)))&&!config.excluded.includes(h.id));}
  function content(config){
    const fragment=document.createDocumentFragment();fragment.append(node('strong',{class:'toc-title'},config.title||'Sumário'));
    const list=node('ul',{class:'toc-list'}),items=entries(config),base=Math.min(...items.map(h=>Number(h.tagName.slice(1))));
    let counters=[];
    items.forEach(h=>{const level=Number(h.tagName.slice(1)),depth=config.hierarchy?level-base:0;
      counters.length=depth+1;for(let i=0;i<depth;i++)if(!counters[i])counters[i]=1;counters[depth]=(counters[depth]||0)+1;
      const item=node('li');item.style.marginLeft=depth*18+'px';item.append(node('a',{href:'#'+h.id},(config.numbered?counters.join('.')+'. ':'')+h.textContent.trim()));list.append(item);
    });
    if(!items.length)list.append(node('li',{},'Adicione títulos ao documento para preencher este sumário.'));fragment.append(list);return fragment;
  }
  window.refreshTOCs=()=>{
    identify();editor.querySelectorAll('.toc-block').forEach(toc=>{
      let config;try{config=JSON.parse(toc.dataset.toc);}catch{return;}
      if(!Array.isArray(config.levels)||!Array.isArray(config.excluded))return;
      const container=node('div');container.append(content(config));
      const edit=node('button',{type:'button','data-editor-ui':'','data-toc-edit':'','aria-label':'Editar sumário'},'Editar sumário');container.append(edit);
      if(toc.innerHTML!==container.innerHTML)toc.innerHTML=container.innerHTML;
    });
  };
  function actions(backLabel,back,nextLabel,next){const bar=node('div',{class:'block-dialog-actions'});const cancel=node('button',{type:'button'},'Cancelar');cancel.onclick=()=>{dialog.close();selection=savedRange;restore();};bar.append(cancel);if(backLabel){const b=node('button',{type:'button'},backLabel);b.onclick=back;bar.append(b);}const button=node('button',{type:'button',class:'primary'},nextLabel);button.onclick=next;bar.append(button);dialog.append(bar);return button;}
  function introduction(){dialog.replaceChildren(node('h2',{},'Como funciona o sumário'),node('p',{},'O sumário reúne os títulos H1, H2, H3 e H4 do documento. Cada item é um link que leva à seção correspondente.'),node('p',{},'Os itens acompanham automaticamente as alterações de texto e a ordem dos títulos. Na próxima etapa você escolhe os níveis, os títulos incluídos e a apresentação. Novos títulos dos níveis escolhidos serão incluídos automaticamente.'));
    actions(null,null,'Próximo (Next)',configure);dialog.querySelector('.primary').focus();
  }
  function configure(){
    dialog.replaceChildren(node('h2',{},'Organizar sumário'));
    const titleLabel=node('label',{},'Título do sumário'),titleInput=node('input',{value:settings.title,maxlength:'120'});titleLabel.append(titleInput);dialog.append(titleLabel);
    const levels=node('fieldset');levels.append(node('legend',{},'Níveis incluídos'));
    for(let i=1;i<=4;i++){const label=node('label'),check=node('input',{type:'checkbox'});check.checked=settings.levels.includes(i);check.onchange=()=>{settings.levels=check.checked?[...settings.levels,i]:settings.levels.filter(n=>n!==i);update();};label.append(check,' H'+i);levels.append(label);}dialog.append(levels);
    for(const [key,labelText]of [['hierarchy','Mostrar hierarquia'],['numbered','Numerar itens']]){const label=node('label'),check=node('input',{type:'checkbox'});check.checked=settings[key];check.onchange=()=>{settings[key]=check.checked;update();};label.append(check,' '+labelText);dialog.append(label);}
    const choices=node('fieldset',{class:'toc-choices'});choices.append(node('legend',{},'Títulos do documento'));
    headings().forEach(h=>{const label=node('label'),check=node('input',{type:'checkbox','data-level':h.tagName.slice(1)});check.checked=!settings.excluded.includes(h.id);check.onchange=()=>{settings.excluded=check.checked?settings.excluded.filter(id=>id!==h.id):[...settings.excluded,h.id];update();};label.append(check,' '+h.tagName+' — '+h.textContent.trim());choices.append(label);});
    if(!headings().length)choices.append(node('p',{},'Crie pelo menos um título H1–H4 no editor antes de inserir o sumário.'));dialog.append(choices);
    dialog.append(node('h3',{},'Prévia'));const preview=node('div',{class:'toc-preview'});dialog.append(preview);
    const confirm=actions('Voltar',introduction,editing?'Aplicar':'Inserir sumário',()=>{
      if(!entries(settings).length)return;dialog.close();selection=savedRange;
      if(editing?.isConnected){beforeChange();editing.dataset.toc=JSON.stringify(settings);commit();restore();}
      else{const toc=node('nav',{class:'toc-block',contenteditable:'false','aria-label':'Sumário do documento',id:uid('toc'),'data-toc':JSON.stringify(settings)});insert(toc);}
    });
    function update(){settings.title=titleInput.value;choices.querySelectorAll('input').forEach(c=>c.disabled=!settings.levels.includes(Number(c.dataset.level)));preview.replaceChildren(content(settings));confirm.disabled=!entries(settings).length;}
    titleInput.oninput=update;update();titleInput.focus();
  }
  window.openTOCWizard=(toc=null)=>{
    remember();savedRange=selection?.cloneRange();editing=toc;identify();
    settings={title:'Sumário',levels:[1,2,3,4],excluded:[],hierarchy:true,numbered:false};
    if(toc){try{settings={...settings,...JSON.parse(toc.dataset.toc)};}catch{ }}
    introduction();dialog.showModal();
  };
  dialog.addEventListener('cancel',()=>{selection=savedRange;restore();});
  editor.addEventListener('click',e=>{
    const button=e.target.closest('[data-toc-edit]');if(button){e.preventDefault();window.openTOCWizard(button.closest('.toc-block'));return;}
    const link=e.target.closest('.toc-block a');if(!link)return;e.preventDefault();const target=document.getElementById(link.getAttribute('href').slice(1));if(!target)return;
    let parent=target.parentElement;while(parent&&parent!==editor){if(parent.classList.contains('fold-body')){parent.hidden=false;const toggle=parent.parentElement.querySelector('.fold-toggle');toggle.setAttribute('aria-expanded','true');toggle.textContent='⌄';}parent=parent.parentElement;}
    target.scrollIntoView({behavior:'smooth',block:'start'});
  });
  editor.addEventListener('input',()=>queueMicrotask(window.refreshTOCs));
  window.refreshTOCs();
})();
