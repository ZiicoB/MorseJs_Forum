window.pagePresentation=(()=>{
  const defaults={mode:'default',font:'Arial',indent:1.25,quoteIndent:4,small:10,numbered:true};
  let config={...defaults};try{config={...defaults,...JSON.parse(localStorage.getItem(storageKey))?.presentation};}catch{}
  const printStyle=document.createElement('style');printStyle.id='paper-print-settings';document.head.append(printStyle);
  const {node}=documentBlocks;
  const group=node('div',{class:'dropdown presentation-menu'}),trigger=node('button',{id:'page-width',type:'button','aria-label':'Área de edição','data-tooltip':'Área de edição','aria-expanded':'false','aria-haspopup':'menu','aria-controls':'page-width-menu'});
  trigger.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="m8 9-3 3 3 3m8-6 3 3-3 3M5 12h14"/></svg>';
  const menu=node('div',{id:'page-width-menu',class:'menu',role:'menu',hidden:''});
  for(const [mode,label]of [['default','Padrão'],['abnt','ABNT'],['full','Área Total']]){const b=node('button',{type:'button',role:'menuitemradio','data-page-mode':mode},label);b.onmousedown=e=>e.preventDefault();b.onclick=()=>{beforeChange();apply({...config,mode});closeMenus();commit();};menu.append(b);}
  group.append(trigger,menu);document.querySelector('#align').closest('.dropdown').after(group);
  trigger.onmousedown=e=>e.preventDefault();trigger.onclick=()=>{remember();const open=menu.hidden;closeMenus();menu.hidden=!open;trigger.setAttribute('aria-expanded',String(open));};
  group.onkeydown=e=>{if(e.key==='Escape'){closeMenus();trigger.focus();}if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();menu.hidden=false;trigger.setAttribute('aria-expanded','true');const items=[...menu.querySelectorAll('button')];items[(items.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}};
  const panel=node('div',{class:'academic-controls','data-editor-ui':'',hidden:''});
  panel.innerHTML='<span>A4 · margens 3 / 2 cm · texto 12 pt</span><label>Tipo do trecho <select aria-label="Tipo acadêmico do trecho"><option value="">Texto comum</option><option value="long-quote">Citação longa</option><option value="caption">Legenda / fonte</option><option value="note">Nota</option><option value="reference">Referência</option><option value="unnumbered">Título sem numeração</option></select></label><button type="button" data-config>Configurar ABNT</button>';
  document.querySelector('.toolbar').after(panel);
  let academicTarget=null;
  function target(){const r=currentRange()||selection;return elementOf(r?.startContainer)?.closest('blockquote,p,h1,h2,h3,h4,li');}
  panel.onmousedown=e=>{if(!e.target.closest('select')){academicTarget=target();e.preventDefault();}};
  const type=panel.querySelector('select');type.onpointerdown=()=>{academicTarget=target();remember();};
  type.onchange=()=>{const block=academicTarget||target();if(!block||!editor.contains(block))return;beforeChange();if(type.value)block.dataset.academic=type.value;else block.removeAttribute('data-academic');commit();restore();};
  document.addEventListener('selectionchange',()=>{const block=target();if(block&&document.activeElement!==type)type.value=block.dataset.academic||'';});
  const dialog=node('dialog',{class:'block-dialog','aria-label':'Configurar apresentação ABNT'});
  dialog.innerHTML='<form><h2>Apresentação ABNT</h2><p>Configuração de apresentação acadêmica. Confira as exigências da sua instituição e classifique citações longas, legendas, notas e referências pelo seletor de trechos.</p><label>Fonte<select name="font" aria-label="Fonte acadêmica"><option>Arial</option><option>Times New Roman</option></select></label><label>Recuo da primeira linha (cm)<input name="indent" type="number" min="0" max="3" step="0.05" required></label><label>Recuo da citação longa (cm)<input name="quoteIndent" type="number" min="0" max="6" step="0.5" required></label><label>Tamanho reduzido (pt)<input name="small" type="number" min="8" max="11" required></label><label><input name="numbered" type="checkbox"> Numerar títulos H1–H4</label><p>A escolha da fonte, do recuo de parágrafo e do tamanho reduzido pode variar por instituição. A paginação e o posicionamento de notas devem ser revisados na impressão.</p><p>Referências: NBR 14724:2024 (corrigida em 2025), 6024:2012, 10520:2023 e 6023:2025.</p><div class="block-dialog-actions"><button type="button" data-cancel>Cancelar</button><button class="primary">Aplicar</button></div></form>';document.body.append(dialog);
  panel.querySelector('[data-config]').onclick=()=>{remember();for(const key of ['font','indent','quoteIndent','small'])dialog.querySelector('[name='+key+']').value=config[key];dialog.querySelector('[name=numbered]').checked=config.numbered;dialog.showModal();};
  dialog.querySelector('[data-cancel]').onclick=()=>{dialog.close();restore();};
  dialog.querySelector('form').onsubmit=e=>{e.preventDefault();beforeChange();const next={...config};for(const key of ['font','indent','quoteIndent','small'])next[key]=key==='font'?dialog.querySelector('[name='+key+']').value:Number(dialog.querySelector('[name='+key+']').value);next.numbered=dialog.querySelector('[name=numbered]').checked;apply(next);dialog.close();restore();commit();};
  function styles(body){body.dataset.pageMode=config.mode;body.style.setProperty('--academic-font',config.font==='Times New Roman'?'"Times New Roman",serif':'Arial,sans-serif');body.style.setProperty('--academic-indent',config.indent+'cm');body.style.setProperty('--academic-quote-indent',config.quoteIndent+'cm');body.style.setProperty('--academic-small',config.small+'pt');}
  function apply(value){config={...defaults,...value};if(!['default','abnt','full'].includes(config.mode))config.mode='default';styles(document.body);printStyle.textContent=config.mode==='abnt'?'@page{size:A4;margin:30mm 20mm 20mm 30mm}':'';panel.hidden=config.mode!=='abnt';menu.querySelectorAll('button').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.pageMode===config.mode)));refresh();fit();}
  function refresh(){
    let counters=[0,0,0,0];const headings=[...editor.querySelectorAll('h1,h2,h3,h4')].filter(h=>!h.closest('.toc-block'));const base=Math.min(...headings.map(h=>Number(h.tagName.slice(1))));headings.forEach(h=>{
      if(h.closest('.toc-block'))return;
      if(h.dataset.academic==='unnumbered'||!config.numbered){h.removeAttribute('data-section-number');return;}
      const level=Number(h.tagName.slice(1))-base;counters[level]++;counters.fill(0,level+1);for(let i=0;i<level;i++)if(!counters[i])counters[i]=1;h.dataset.sectionNumber=counters.slice(0,level+1).join('.');h.dataset.sectionLevel=level;
    });
  }
  function fit(){const paper=document.querySelector('main .paper');if(!paper)return;if(config.mode==='abnt'){const available=document.querySelector('main').clientWidth-16;paper.style.setProperty('--paper-zoom',Math.min(1,available/(210*96/25.4)));}else paper.style.removeProperty('--paper-zoom');}
  window.addEventListener('resize',fit);apply(config);
  const api={snapshot:()=>({...config}),apply,refresh,exportTo(page){styles(page.body);if(config.mode==='abnt'){const style=page.createElement('style');style.textContent='@page{size:A4;margin:30mm 20mm 20mm 30mm}';page.head.append(style);}}};
  return api;
})();
