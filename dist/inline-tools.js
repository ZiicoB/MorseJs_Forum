(()=>{
  const {node}=documentBlocks;
  function checkbox(checked=false){const b=node('button',{type:'button',contenteditable:'false',role:'checkbox','aria-label':'Concluir tarefa','aria-checked':String(checked),class:'task-check'});b.textContent=checked?'✓':'';return b;}
  window.refreshTasks=()=>editor.querySelectorAll('.task-list>li').forEach(li=>{const checks=[...li.querySelectorAll('.task-check')];if(checks.length===1&&li.firstChild===checks[0])return;const checked=checks.some(b=>b.getAttribute('aria-checked')==='true');checks.forEach(b=>b.remove());li.prepend(checkbox(checked));});
  window.insertTaskList=()=>{
    command('insertUnorderedList');const list=elementOf(currentRange()?.startContainer)?.closest('ul');if(!list)return;
    beforeChange();list.classList.add('task-list');[...list.children].forEach(li=>{if(!li.querySelector('.task-check'))li.prepend(checkbox());});const li=elementOf(currentRange()?.startContainer)?.closest('li')||list.firstElementChild;const range=document.createRange();range.setStart(li,1);range.collapse(true);getSelection().removeAllRanges();getSelection().addRange(range);remember();commit();
  };
  editor.addEventListener('click',e=>{const b=e.target.closest('.task-check');if(!b)return;e.preventDefault();beforeChange();const checked=b.getAttribute('aria-checked')!=='true';b.setAttribute('aria-checked',String(checked));b.textContent=checked?'✓':'';commit();});
  editor.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.shiftKey||e.isComposing||document.querySelector('#slash-menu:popover-open'))return;
    const r=currentRange(),li=elementOf(r?.startContainer)?.closest('.task-list > li');if(!r||!li||e.target.closest('.task-check'))return;
    e.preventDefault();e.stopImmediatePropagation();beforeChange();r.deleteContents();const rest=document.createRange();rest.selectNodeContents(li);rest.setStart(r.startContainer,r.startOffset);
    const tail=rest.extractContents(),next=node('li');tail.querySelectorAll('.task-check').forEach(b=>b.remove());if(!li.querySelector('.task-check'))li.prepend(checkbox());next.append(checkbox(),tail);if(!next.textContent.trim()&&!next.querySelector('br'))next.append(node('br'));
    const content=li.cloneNode(true);content.querySelectorAll('.task-check').forEach(b=>b.remove());
    if(!content.textContent.trim()&&!next.textContent.trim()){
      const list=li.parentElement,after=node('p');after.append(node('br'));list.after(after);li.remove();if(!list.children.length)list.remove();documentBlocks.caret(after);
    }else{li.after(next);const range=document.createRange();range.setStart(next,1);range.collapse(true);getSelection().removeAllRanges();getSelection().addRange(range);remember();}commit();
  },true);
  window.refreshTasks();
})();
