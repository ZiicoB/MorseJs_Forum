(()=>{
  function configure(root){
    const fields=[];if(root.matches?.('[contenteditable],input,textarea'))fields.push(root);
    fields.push(...root.querySelectorAll('[contenteditable],input,textarea'));
    fields.forEach(field=>{
      const technical=field.matches('textarea,#url,#hex,#picker-hex,[type=url],[type=number],[type=range],[type=color]')||Boolean(field.closest('.code-card,.color-picker,#floating-color-picker'));
      const editable=field.getAttribute('contenteditable')==='true'||field.matches('input:not([type]),input[type=text],input[type=search],textarea');
      if(!technical&&!editable)return;
      if(field.getAttribute('spellcheck')!=='false')field.setAttribute('spellcheck','false');
      if(!technical&&field.getAttribute('lang')!=='pt-BR')field.setAttribute('lang','pt-BR');
    });
  }
  configure(document);
  window.nativeSpelling={refresh:configure};
  new MutationObserver(records=>{for(const record of records){if(record.type==='attributes')configure(record.target);else record.addedNodes.forEach(n=>{if(n.nodeType===1)configure(n);});}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['contenteditable']});
})();
