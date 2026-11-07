(()=>{
  const bridge=window.morseSpelling;
  let connected=false;
  appContextMenu.setSpellingProvider((context,native)=>{
    const field=context.field;
    if(!field||!field.spellcheck||field.closest('.code-card')||context.readOnly)return [];
    if(!connected||!native)return[{label:'Sugestões ortográficas indisponíveis neste ambiente',disabled:true}];
    const word=typeof native.word==='string'?native.word:'',suggestions=Array.isArray(native.suggestions)?native.suggestions.filter(s=>typeof s==='string'&&s.length<=200).slice(0,12):[];
    if(!word)return[{label:'Nenhuma palavra incorreta identificada',disabled:true}];
    const result=suggestions.map(suggestion=>({label:suggestion,async run(){
      beforeChange();try{const replaced=await bridge.replace(native.token,suggestion);if(!replaced)documentBlocks.announce('A sugestão expirou. Abra novamente o menu da palavra.');requestAnimationFrame(()=>{remember();commit();});}catch{documentBlocks.announce('Não foi possível aplicar a sugestão ortográfica.');}
    }}));
    if(!result.length)result.push({label:'Nenhuma sugestão disponível',disabled:true});
    if(native.canAdd&&typeof bridge.add==='function')result.push({label:'Adicionar ao dicionário',async run(){try{documentBlocks.announce(await bridge.add(native.token)?'Palavra adicionada ao dicionário.':'Não foi possível adicionar a palavra.');}catch{documentBlocks.announce('Não foi possível adicionar a palavra.');}}});
    return result;
  });
  if(bridge?.nativeContext===true&&typeof bridge.onContext==='function'&&typeof bridge.replace==='function'&&typeof bridge.ready==='function'){
    try{bridge.onContext(data=>{
      if(!data||!Number.isFinite(data.x)||!Number.isFinite(data.y)||typeof data.token!=='string')return;
      const target=document.elementFromPoint(data.x,data.y)||document.activeElement;
      if(target.closest('#table-controls,.block-menu,#annotation-toolbar,.annotation-shape-menu'))return;
      appContextMenu.open(target,data.x,data.y,data);
    });Promise.resolve(bridge.ready()).then(ready=>{if(ready){connected=true;appContextMenu.setNativeBridge(bridge);}}).catch(()=>{connected=false;});}catch{connected=false;}
  }
})();
