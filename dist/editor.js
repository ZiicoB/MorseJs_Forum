const editor = document.querySelector('#editor');
const title = document.querySelector('#title') || { value: '', addEventListener() {}, removeEventListener() {} };
let selection = null;
let history = [];
let historyIndex = -1;
let historyTimer;
const storageKey = 'tottem-editor-v1';
let presentationDraft=null;

function elementOf(node) { return node?.nodeType === 1 ? node : node?.parentElement; }
function currentRange() {
  const value = getSelection();
  return value.rangeCount && editor.contains(value.anchorNode) && editor.contains(value.focusNode)
    ? value.getRangeAt(0) : null;
}
function remember() { const range = currentRange(); if (range) selection = range.cloneRange(); }
function restore() {
  editor.focus();
  const range = selection && editor.contains(selection.startContainer) ? selection : document.createRange();
  if (range !== selection) { range.selectNodeContents(editor); range.collapse(false); }
  getSelection().removeAllRanges();
  getSelection().addRange(range);
}
function cleanHTML() {
  const clone = editor.cloneNode(true);
  clone.querySelectorAll('.selected,.drop-before').forEach(node => node.classList.remove('selected','drop-before'));
  clone.querySelectorAll('.table-focus,.table-range,.table-drop').forEach(node=>node.classList.remove('table-focus','table-range','table-drop'));
  clone.querySelectorAll('.media-card').forEach(node=>{node.style.removeProperty('--handle-height');node.classList.remove('active','mixed');node.removeAttribute('aria-pressed');});
  clone.querySelectorAll('.image-drop-before,.image-drop-after').forEach(node=>node.classList.remove('image-drop-before','image-drop-after'));
  clone.querySelectorAll('.resize-handle').forEach(node=>['aria-valuemin','aria-valuemax','aria-valuenow'].forEach(name=>node.removeAttribute(name)));
  clone.querySelectorAll('[data-code-action="copy"]').forEach(button => button.textContent = '▢ Copiar');
  return clone.innerHTML;
}
function bookmark() {
  const range = currentRange();
  if (!range) return null;
  function path(node) {
    const result = [];
    while (node !== editor) { result.unshift([...node.parentNode.childNodes].indexOf(node)); node = node.parentNode; }
    return result;
  }
  return {start:path(range.startContainer),end:path(range.endContainer),startOffset:range.startOffset,endOffset:range.endOffset};
}
function restoreBookmark(saved) {
  if (!saved) { selection = null; return; }
  try {
    const start = saved.start.reduce((node,index)=>node.childNodes[index],editor);
    const end = saved.end.reduce((node,index)=>node.childNodes[index],editor);
    const range = document.createRange();
    range.setStart(start,saved.startOffset); range.setEnd(end,saved.endOffset);
    selection = range; restore();
  } catch { selection = null; }
}
function documentText(root=editor) {
  const excluded='.toc-block,.media-row,.media-card,[data-media-after],.media-tools,.resize-handle,.fold-toggle,.fold-delete,.task-check,.code-bar,.media-error,[data-editor-ui],script,style';
  const blocks=new Set(['P','DIV','SECTION','BLOCKQUOTE','H1','H2','H3','H4','H5','H6','UL','OL','LI','PRE','TABLE']);
  function read(n){
    if(n.nodeType===Node.TEXT_NODE)return n.textContent.replace(/[\u200b\ufeff]/g,'').replace(/\u00a0/g,' ');
    if(n.nodeType!==Node.ELEMENT_NODE||n.matches(excluded))return '';
    if(n.tagName==='BR')return '\n';
    if(n.tagName==='PRE')return n.textContent.replace(/\r\n?/g,'\n');
    if(n.tagName==='TABLE')return [...n.rows].map(r=>[...r.cells].map(c=>read(c)).join('\t')).join('\n');
    if(n===root&&n.childNodes.length===1&&n.firstChild.nodeName==='BR')return '';
    let value='',previousBlock=false,had=false;
    for(const child of n.childNodes){
      if(child.nodeType===Node.ELEMENT_NODE&&child.matches(excluded))continue;
      if(child.nodeType===Node.TEXT_NODE&&!child.textContent.trim()&&/[\n\r]/.test(child.textContent))continue;
      const isBlock=child.nodeType===Node.ELEMENT_NODE&&blocks.has(child.tagName);
      if(had&&(previousBlock||isBlock)&&!value.endsWith('\n'))value+='\n';
      else if(had&&previousBlock&&isBlock)value+='\n';
      value+=read(child);had=true;previousBlock=isBlock;
    }
    if(value==='\n'&&['P','DIV','LI'].includes(n.tagName))return '';
    return value;
  }
  return read(root).replace(/\r\n?/g,'\n');
}
const characterSegments=typeof Intl.Segmenter==='function'?new Intl.Segmenter('pt-BR',{granularity:'grapheme'}):null;
function updateCounters(){
  const value=documentText(),words=value.trim().split(/\s+/).filter(Boolean).length;
  document.querySelector('#count').textContent=words+(words===1?' palavra':' palavras');
  const characters=characterSegments?[...characterSegments.segment(value)].length:[...value.normalize('NFC')].length;
  const counter=document.querySelector('#characters');if(counter)counter.textContent=characters+(characters===1?' caractere':' caracteres');
}
function save() {
  updateCounters();
  try {
    localStorage.setItem(storageKey,JSON.stringify({title:title.value,html:cleanHTML(),presentation:window.pagePresentation?.snapshot()||presentationDraft}));
    document.querySelector('#save').textContent = 'Rascunho salvo neste navegador';
  } catch { document.querySelector('#save').textContent = 'Armazenamento cheio · exporte para salvar'; }
}
function commit() {
  clearTimeout(historyTimer);
  window.nativeSpelling?.refresh(editor);
  window.imageLayout?.refresh();
  window.pagePresentation?.refresh();
  window.documentBlocks?.refresh();
  const snapshot = {html:cleanHTML(), title:title.value, caret:bookmark(),presentation:window.pagePresentation?.snapshot()};
  const previous = history[historyIndex];
  if (previous?.html !== snapshot.html || previous?.title !== snapshot.title || JSON.stringify(previous?.presentation)!==JSON.stringify(snapshot.presentation)) {
    history.splice(historyIndex + 1);
    history.push(snapshot);
    if (history.length > 100) history.shift();
    historyIndex = history.length - 1;
  }
  save(); syncToolbar();
}
function beforeChange() { commit(); history[historyIndex].caret = bookmark(); }
function travel(delta) {
  commit();
  const next = historyIndex + delta;
  if (!history[next]) return;
  historyIndex = next;
  editor.innerHTML = history[next].html; title.value = history[next].title;
  window.pagePresentation?.apply(history[next].presentation);
  window.documentBlocks?.refresh();
  restoreBookmark(history[next].caret); save(); syncToolbar();
}
function update() { remember(); commit(); }
function selectedElements() {
  const range = currentRange();
  if (!range) return [];
  if (range.collapsed) {
    const element = elementOf(range.startContainer);
    if (element.closest('.code-card,.media-card,.fold-head')) return [];
    return [element];
  }
  const walker = document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
  const found = [];
  while(walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.textContent.length || !range.intersectsNode(node)) continue;
    if (node === range.endContainer && range.endOffset === 0) continue;
    if (node === range.startContainer && range.startOffset === node.length) continue;
    if (node.parentElement.closest('.code-card,.media-card,.fold-head')) continue;
    found.push(node.parentElement);
  }
  return found;
}
function decorated(element, value) {
  while(element && element !== editor) {
    if (getComputedStyle(element).textDecorationLine.includes(value)) return true;
    element = element.parentElement;
  }
  return false;
}
function formatValue(element,name) {
  const style = getComputedStyle(element);
  if(name==='bold') return Number(style.fontWeight)>=600;
  if(name==='italic') return style.fontStyle==='italic';
  if(name==='underline') return decorated(element,'underline');
  if(name==='strikeThrough') return decorated(element,'line-through');
  if(name==='superscript'||name==='subscript') {
    const value=name==='superscript'?'super':'sub';
    while(element&&element!==editor){
      if(element.tagName===(value==='super'?'SUP':'SUB')||getComputedStyle(element).verticalAlign===value)return true;
      element=element.parentElement;
    }
    return false;
  }
  if(name==='insertUnorderedList') return Boolean(element.closest('ul'));
  if(name==='insertOrderedList') return Boolean(element.closest('ol'));
  return false;
}
function setState(button, values) {
  const all = values.length > 0 && values.every(Boolean);
  const mixed = values.some(Boolean) && !all;
  button.classList.toggle('active',all);
  button.classList.toggle('mixed',mixed);
  button.setAttribute('aria-pressed',mixed?'mixed':String(all));
}
function syncToolbar() {
  const elements = selectedElements();
  document.querySelectorAll('[data-cmd]').forEach(button => {
    if (['undo','redo'].includes(button.dataset.cmd)) return;
    setState(button,elements.map(element=>formatValue(element,button.dataset.cmd)));
  });
  document.querySelectorAll('[data-block]').forEach(button => setState(button,elements.map(element=>Boolean(element.closest(button.dataset.block)))));
  setState(document.querySelector('#heading'),elements.map(element=>Boolean(element.closest('h1,h2,h3,h4'))));
  const listTypes = elements.map(element => element.closest('ol,ul')?.tagName || '');
  const listType = listTypes.length && listTypes.every(value => value === listTypes[0]) ? listTypes[0] : '';
  const listButton = document.querySelector('#lists');
  setIcon(listButton, listType === 'OL' ? 'numbered' : 'bullets');
  setState(listButton, listTypes.map(Boolean));
  const media = editor.querySelector('.media-card.selected');
  const aligns = media ? [media.closest('.media-row')?.dataset.align || media.dataset.align || 'left'] : elements.map(element=>getComputedStyle(element).textAlign.replace('start','left').replace('end','right'));
  document.querySelectorAll('.toolbar [data-align]').forEach(button=>setState(button,aligns.map(value=>value===button.dataset.align)));
  const uniform = aligns.length && aligns.every(value=>value===aligns[0]) ? aligns[0] : null;
  setIcon(document.querySelector('#align'), uniform || 'left');
  document.querySelector('#align').classList.toggle('mixed',aligns.length>0&&!uniform);
  document.querySelectorAll('[data-color]').forEach(button=>setState(button,elements.map(element=>getComputedStyle(element).color===button.dataset.rgb)));
  syncTextColor(elements);
}
function explicitColor(element) {
  while(element && element !== editor) {
    if(element.dataset.defaultColor !== undefined && element.style.color === 'var(--editor-text)') return false;
    if(element.style.color || element.getAttribute('color')) return true;
    element = element.parentElement;
  }
  return false;
}
function syncTextColor(elements) {
  const button = document.querySelector('#color');
  const values = elements.map(element => getComputedStyle(element).color);
  const uniform = values.length && values.every(value => value === values[0]);
  const custom = elements.map(explicitColor);
  const mixed = values.length > 0 && (!uniform || custom.some(Boolean) && !custom.every(Boolean));
  button.classList.toggle('active', custom.some(Boolean) && !mixed);
  button.classList.toggle('mixed', mixed);
  button.setAttribute('aria-pressed', mixed ? 'mixed' : String(custom.some(Boolean)));
  button.style.setProperty('--text-color', uniform ? values[0] : 'currentColor');
  button.dataset.tooltip = mixed ? 'Cor do texto: cores diferentes' : 'Cor do texto';
}
function command(name,value=null) {
  closeMenus(); restore(); beforeChange();
  if(name==='undo'||name==='redo') { travel(name==='undo'?-1:1); return; }
  document.execCommand('styleWithCSS',false,true);
  document.execCommand(name,false,value);
  remember(); commit();
}
function toggleQuote() {
  closeMenus(); restore(); beforeChange();
  const range = currentRange();
  const elements = selectedElements();
  const quoted = elements.length && elements.every(element => element.closest('blockquote'));
  const startNode = range.startContainer, startOffset = range.startOffset;
  const endNode = range.endContainer, endOffset = range.endOffset;
  if (quoted) {
    const quotes = [...new Set(elements.map(element => element.closest('blockquote')))];
    for (const quote of quotes) {
      const selected = new Set(elements.map(element => {
        let child = element;
        while (child.parentElement && child.parentElement !== quote && child !== quote) child = child.parentElement;
        return child;
      }));
      const output = document.createDocumentFragment();
      let remaining = null;
      for (const child of [...quote.childNodes]) {
        const include = selected.has(quote) || selected.has(child) ||
          (child.nodeType === Node.TEXT_NODE && range.intersectsNode(child));
        if (include) {
          remaining = null;
          if (child.nodeType === Node.TEXT_NODE) {
            const paragraph = document.createElement('p'); paragraph.append(child); output.append(paragraph);
          } else output.append(child);
        } else {
          if (!remaining) { remaining = quote.cloneNode(false); remaining.removeAttribute('id'); output.append(remaining); }
          remaining.append(child);
        }
      }
      quote.replaceWith(output);
    }
  } else {
    const blocks = [...new Set(elements.map(element => element.closest('p,h1,h2,h3,h4,h5,h6,li') || element))];
    for (const block of blocks) {
      if (block.closest('blockquote')) continue;
      const quote = document.createElement('blockquote');
      if (block === editor || block.classList.contains('fold-body')) {
        document.execCommand('formatBlock',false,'blockquote');
      } else {
        if (!hasContent(block)) block.replaceChildren(document.createElement('br'));
        block.before(quote); quote.append(block);
      }
    }
  }
  const target = elements.map(el => el.closest('blockquote,p,li,h1,h2,h3,h4,h5,h6') || el).find(el => editor.contains(el));
  if (target && !hasContent(target)) {
    const restored = document.createRange();
    restored.selectNodeContents(target);
    restored.collapse(false);
    getSelection().removeAllRanges(); getSelection().addRange(restored);
  } else if(editor.contains(startNode) && editor.contains(endNode)) {
    const restored = document.createRange();
    restored.setStart(startNode,Math.min(startOffset,startNode.length ?? startNode.childNodes.length));
    restored.setEnd(endNode,Math.min(endOffset,endNode.length ?? endNode.childNodes.length));
    getSelection().removeAllRanges(); getSelection().addRange(restored);
  } else {
    const fallback = elements.find(el => editor.contains(el)) || editor.querySelector('blockquote:last-of-type') || editor.lastElementChild;
    if (fallback) {
      const restored = document.createRange();
      restored.selectNodeContents(fallback);
      restored.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(restored);
    }
  }
  remember(); commit();
}
function insertBlock(node) {
  if(node.matches('.media-card[data-type="image"]')&&window.imageLayout)return window.imageLayout.insert(node);
  restore(); beforeChange();
  document.execCommand('insertHTML',false,node.outerHTML+'<p><br></p>');
  remember(); commit();
}
window.editorAPI = {beforeChange,commit,insertBlock,remember,restore};
function closeMenus() {
  document.querySelectorAll('.dropdown').forEach(dropdown=>{
    dropdown.querySelector('.menu').hidden=true;
    dropdown.querySelector('[aria-expanded]').setAttribute('aria-expanded','false');
  });
}
document.querySelectorAll('.toolbar button').forEach(button=>{
  if(button.title) button.setAttribute('aria-label',button.title);
  button.addEventListener('mousedown',event=>event.preventDefault());
});
document.querySelectorAll('[data-cmd]').forEach(button=>button.onclick=()=>command(button.dataset.cmd));
document.querySelectorAll('[data-block]').forEach(button=>button.onclick=()=>{
  if(button.dataset.block === 'blockquote') toggleQuote();
  else command('formatBlock',button.classList.contains('active')?'p':button.dataset.block);
});
function alignSelection(value) {
  const card=editor.querySelector('.media-card.selected');
  if(!card)return command({left:'justifyLeft',center:'justifyCenter',right:'justifyRight'}[value]);
  if(card.closest('.media-row'))return window.imageLayout.align(card,value);
  closeMenus();beforeChange();card.dataset.align=value;
  card.style.marginLeft=value==='left'?'0':'auto';card.style.marginRight=value==='right'?'0':'auto';
  commit();
}
document.querySelectorAll('.toolbar [data-align]').forEach(button=>button.onclick=()=>alignSelection(button.dataset.align));
document.querySelectorAll('.dropdown').forEach(dropdown=>{
  const trigger=dropdown.querySelector('[aria-expanded]'),menu=dropdown.querySelector('.menu');
  trigger.onclick=()=>{remember();const open=menu.hidden;closeMenus();menu.hidden=!open;trigger.setAttribute('aria-expanded',String(open));syncToolbar();};
  dropdown.addEventListener('keydown',event=>{
    if(event.target.matches('input')) return;
    if(event.key==='Escape'){closeMenus();restore();}
    if(['ArrowDown','ArrowUp'].includes(event.key)){
      event.preventDefault(); menu.hidden=false;trigger.setAttribute('aria-expanded','true');
      const buttons=[...menu.querySelectorAll('button')].filter(button=>button.offsetParent);
      buttons[(buttons.indexOf(document.activeElement)+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
    }
  });
});
document.addEventListener('click',event=>{if(!event.target.closest('.dropdown'))closeMenus();if(!event.target.closest('.media-card'))editor.querySelectorAll('.media-card.selected').forEach(node=>node.classList.remove('selected'));});
document.addEventListener('selectionchange',()=>{remember();syncToolbar();});
editor.addEventListener('beforeinput',event=>{
  if(event.inputType==='historyUndo'||event.inputType==='historyRedo'){event.preventDefault();travel(event.inputType==='historyUndo'?-1:1);}
  if(event.inputType==='insertReplacementText')beforeChange();
});
title.addEventListener('beforeinput',event=>{if(event.inputType==='insertReplacementText')beforeChange();if(event.inputType==='historyUndo'||event.inputType==='historyRedo'){event.preventDefault();travel(event.inputType==='historyUndo'?-1:1);}});
title.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();travel(event.key.toLowerCase()==='y'||event.shiftKey?1:-1);}});
editor.addEventListener('input',()=>{remember();save();syncToolbar();clearTimeout(historyTimer);historyTimer=setTimeout(commit,450);});
title.addEventListener('input',()=>{save();clearTimeout(historyTimer);historyTimer=setTimeout(commit,450);});
editor.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();travel(event.key.toLowerCase()==='y'||event.shiftKey?1:-1);}
  const marks={b:'bold',i:'italic',u:'underline'};
  if((event.ctrlKey||event.metaKey)&&marks[event.key.toLowerCase()]){event.preventDefault();command(marks[event.key.toLowerCase()]);}
});
editor.addEventListener('paste',event=>{event.preventDefault();command('insertText',event.clipboardData.getData('text/plain'));});
document.querySelector('#theme').onclick=()=>{document.body.classList.toggle('light');syncToolbar();};

function sanitize(html) {
  const doc = new DOMParser().parseFromString(html,'text/html');
  doc.querySelectorAll('script,style,object,embed,form,input,textarea,link,meta').forEach(node=>node.remove());
  doc.querySelectorAll('*').forEach(node=>{
    [...node.attributes].forEach(attribute=>{
      if(/^on/i.test(attribute.name)||['srcdoc'].includes(attribute.name))node.removeAttribute(attribute.name);
      if(['href','src'].includes(attribute.name)&&! /^(https?:|mailto:|#[\w-]+$|data:image\/(png|jpeg|webp|gif);base64,)/i.test(attribute.value))node.removeAttribute(attribute.name);
    });
    if(node.tagName==='IFRAME'&&!/^https:\/\/(www\.youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/)/.test(node.src))node.remove();
  });
  return doc.body.innerHTML;
}
try { const saved=JSON.parse(localStorage.getItem(storageKey));if(saved){title.value=saved.title||'';if(saved.html!==undefined)editor.innerHTML=sanitize(saved.html);presentationDraft=saved.presentation||null;} }catch{}
editor.querySelectorAll('.file-card a').forEach(anchor => {
  const name = fileNameFromURL(anchor.href);
  anchor.replaceChildren(fileIcon(name), document.createTextNode(name));
});
editor.querySelectorAll('img,video').forEach(media => {
  if (media.closest('.media-card,.code-card')) return;
  const card = mediaNode(media.src, media.tagName === 'IMG' ? 'image' : 'video', media.alt || '');
  if (media.style.width) card.style.width = media.style.width;
  media.replaceWith(card);
});
commit();
function hasContent(node) {
  return Boolean(node.textContent.replace(/\u200b/g, '').trim() || node.querySelector('img,hr,video'));
}
function quoteLineBreak(event) {
  const range=currentRange();
  if(!range)return false;
  const quote=elementOf(range.startContainer)?.closest('blockquote');
  if(!quote || !quote.contains(range.endContainer))return false;
  event.preventDefault();beforeChange();range.deleteContents();
  let line=elementOf(range.startContainer)?.closest('p,div,li,h1,h2,h3,h4,h5,h6');
  if(!line || !quote.contains(line)) {
    const paragraph=document.createElement('p');
    const container=range.startContainer,offset=range.startOffset;
    while(quote.firstChild)paragraph.append(quote.firstChild);
    quote.append(paragraph);line=paragraph;
    range.setStart(container===quote?paragraph:container,Math.min(offset,container===quote?paragraph.childNodes.length:container.length ?? container.childNodes.length));
    range.collapse(true);
  }
  const tailRange=document.createRange();tailRange.selectNodeContents(line);tailRange.setStart(range.startContainer,range.startOffset);
  const tail=tailRange.extractContents();
  const next=document.createElement(line.tagName==='LI'?'li':'p');next.append(tail);
  if(!hasContent(next))next.replaceChildren(document.createElement('br'));
  if(!hasContent(line))line.replaceChildren(document.createElement('br'));
  line.after(next);range.setStart(next,0);range.collapse(true);
  getSelection().removeAllRanges();getSelection().addRange(range);remember();commit();
  return true;
}
function quoteExit(event) {
  const range=currentRange();
  if(!range)return false;
  const quote=elementOf(range.startContainer)?.closest('blockquote');
  if(!quote || !quote.contains(range.endContainer))return false;
  event.preventDefault();beforeChange();range.deleteContents();
  let line=elementOf(range.startContainer)?.closest('p,div,li,h1,h2,h3,h4,h5,h6');
  if(!line || !quote.contains(line))line=quote.firstElementChild||quote;
  const tailRange=document.createRange();tailRange.selectNodeContents(line);tailRange.setStart(range.startContainer,range.startOffset);
  const tail=tailRange.extractContents();
  const followingLines=[];
  while(line.nextSibling){followingLines.push(line.nextSibling);line.nextSibling.remove();}
  const afterP=document.createElement('p');afterP.append(tail);
  if(!hasContent(afterP))afterP.replaceChildren(document.createElement('br'));
  if(!hasContent(line)&&!followingLines.length)line.remove();
  else if(!hasContent(line))line.replaceChildren(document.createElement('br'));
  quote.after(afterP);
  if(followingLines.length){
    const afterQuote=quote.cloneNode(false);afterQuote.removeAttribute('id');
    followingLines.forEach(node=>afterQuote.append(node));afterP.after(afterQuote);
  }
  if(!hasContent(quote))quote.remove();
  const nextRange=document.createRange();nextRange.setStart(afterP,0);nextRange.collapse(true);
  getSelection().removeAllRanges();getSelection().addRange(nextRange);remember();commit();
  return true;
}
let backspaceArmedLine=null;
function quoteBackspace(event) {
  const range=currentRange();
  if(!range||!range.collapsed){backspaceArmedLine=null;return false;}
  const quote=elementOf(range.startContainer)?.closest('blockquote');
  if(!quote){backspaceArmedLine=null;return false;}
  let line=elementOf(range.startContainer)?.closest('p,div,li,h1,h2,h3,h4,h5,h6');
  if(!line||!quote.contains(line))line=quote.firstElementChild||quote;
  const preceding=document.createRange();preceding.selectNodeContents(line);preceding.setEnd(range.startContainer,range.startOffset);
  if(!preceding.toString()&&!preceding.cloneContents().querySelector('img,video')){
    if(backspaceArmedLine===line){
      backspaceArmedLine=null;
    event.preventDefault();beforeChange();
    const linesBefore=[];while(quote.firstChild&&quote.firstChild!==line){linesBefore.push(quote.firstChild);quote.firstChild.remove();}
    const linesAfter=[];while(line.nextSibling){linesAfter.push(line.nextSibling);line.nextSibling.remove();}
    const p=document.createElement('p');while(line.firstChild)p.append(line.firstChild);
    if(!hasContent(p))p.replaceChildren(document.createElement('br'));
    quote.replaceWith(p);
    if(linesBefore.length){const prevQuote=quote.cloneNode(false);prevQuote.removeAttribute('id');linesBefore.forEach(node=>prevQuote.append(node));p.before(prevQuote);}
    if(linesAfter.length){const nextQuote=quote.cloneNode(false);nextQuote.removeAttribute('id');linesAfter.forEach(node=>nextQuote.append(node));p.after(nextQuote);}
    const newRange=document.createRange();newRange.setStart(p,0);newRange.collapse(true);
    getSelection().removeAllRanges();getSelection().addRange(newRange);remember();commit();
    return true;
    }else{
      backspaceArmedLine=line;
      event.preventDefault();
      return true;
    }
  }
  backspaceArmedLine=null;
  return false;
}
editor.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.key!=='Backspace')backspaceArmedLine=null;
  if(event.key==='Enter'){
    if(event.shiftKey){if(quoteExit(event))return;}
    else if(quoteLineBreak(event))return;
  }
  if(event.key==='Backspace')quoteBackspace(event);
});
editor.addEventListener('mousedown',()=>{backspaceArmedLine=null;});
editor.addEventListener('beforeinput',event=>{if(event.inputType==='insertParagraph')quoteLineBreak(event);});
const colors=[['Branco','#FFFFFF'],['Cinza','#9CA3AF'],['Verde','#4CAF78'],['Azul','#529CCA'],['Amarelo','#E5C84B'],['Laranja','#F29D49'],['Vermelho','#E06464'],['Roxo','#7A52FF']];
colors.forEach(([name,color])=>{
  const button=document.createElement('button');button.title=name;button.setAttribute('aria-label',name);button.style.background=color;button.dataset.color=color;
  button.dataset.rgb='rgb('+color.slice(1).match(/../g).map(value=>parseInt(value,16)).join(', ')+')';
  button.onmousedown=event=>event.preventDefault();button.onclick=()=>command('foreColor',color);document.querySelector('#swatches').append(button);
});
document.querySelector('#custom-panel').remove();
document.querySelector('#custom-color').onclick=()=>{
  remember();
  const rgb=getComputedStyle(selectedElements()[0]||editor).color.match(/\d+/g);
  const color='#'+rgb.slice(0,3).map(n=>Number(n).toString(16).padStart(2,'0')).join('');
  colorPicker.open(document.querySelector('#custom-color'),color,value=>command('foreColor',value));
};
document.querySelector('#default-color').onclick=()=>{
  closeMenus(); restore(); beforeChange();
  const range = currentRange();
  if(range.collapsed) {
    const span = document.createElement('span');
    span.dataset.defaultColor = ''; span.style.color = 'var(--editor-text)';
    span.textContent = '\u200b'; range.insertNode(span);
    range.setStart(span.firstChild,1);range.collapse(true);
    getSelection().removeAllRanges();getSelection().addRange(range);
  } else {
    document.execCommand('styleWithCSS',false,true);
    document.execCommand('foreColor',false,'rgb(1, 2, 3)');
    const recolored = currentRange();
    editor.querySelectorAll('[style],[color]').forEach(node=>{
      if(recolored?.intersectsNode(node) && (node.style.color === 'rgb(1, 2, 3)' || node.getAttribute('color') === '#010203')) {
        node.style.removeProperty('color');node.removeAttribute('color');node.removeAttribute('data-default-color');
      }
    });
  }
  remember();commit();
};
const insertDialog=document.querySelector('#insert-dialog');
const urlInput=document.querySelector('#url');
const textInput=document.querySelector('#display-text');

let insertMode='link',editingLink=null;
function openInsert(mode){
  remember();closeMenus();insertMode=mode;
  editingLink=mode==='link'?elementOf(selection?.startContainer)?.closest('a'):null;
  document.querySelector('#insert-heading').textContent=mode==='link'?'Link Reduzido':'Adicionar Mídia';
  document.querySelector('#display-label').hidden=mode==='media';
  textInput.hidden=mode==='media';
  document.querySelector('#display-label').textContent='Texto';
  urlInput.value=editingLink?.href||'';textInput.value=editingLink?.textContent|| (mode==='link'?selection?.toString()||'':'');textInput.required=mode==='link';
  document.querySelector('#insert-error').textContent='';insertDialog.showModal();urlInput.focus();
}
document.querySelector('#link').onclick=()=>openInsert('link');
document.querySelector('#media').onclick=()=>openInsert('media');
function closeInsert(){insertDialog.close();restore();}
insertDialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=closeInsert);
insertDialog.addEventListener('cancel',event=>{event.preventDefault();closeInsert();});
function fileNameFromURL(url) {
  const parsed = new URL(url);
  for (const key of ['filename','file_name','name','download']) {
    const value = parsed.searchParams.get(key);
    if (value && /\.[a-z0-9]{1,10}$/i.test(value)) return value.split(/[\\/]/).pop();
  }
  try { return decodeURIComponent(parsed.pathname.split('/').pop()) || 'Arquivo'; }
  catch { return parsed.pathname.split('/').pop() || 'Arquivo'; }
}
function detectMediaType(url,name,mime='') {
  const host = new URL(url).hostname;
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)$/i.test(name)) return 'image';
  if (mime.startsWith('video/') || /\.(mp4|webm|ogv|mov|m4v)$/i.test(name) || ['youtube.com','www.youtube.com','youtu.be','vimeo.com','www.vimeo.com'].includes(host)) return 'video';
  return 'file';
}
async function identifyMedia(url) {
  let name = fileNameFromURL(url), mime = '';
  try {
    const response = await fetch(url, {method:'HEAD',signal:AbortSignal.timeout(4000),credentials:'omit'});
    if (response.ok) {
      mime = response.headers.get('content-type') || '';
      const disposition = response.headers.get('content-disposition') || '';
      const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      const plain = disposition.match(/filename="([^"]+)"|filename=([^;]+)/i);
      if (encoded) name = decodeURIComponent(encoded[1]);
      else if (plain) name = (plain[1] || plain[2]).trim();
      name = name.split(/[\\/]/).pop();
    }
  } catch {   }
  return {name,type:detectMediaType(url,name,mime)};
}
function fileIcon(name) {
  const extension = name.split('.').pop().toLowerCase();
  const groups = {pdf:['PDF','#E06464'],txt:['TXT','#9CA3AF'],zip:['ZIP','#E5C84B'],rar:['RAR','#AD78E8'],'7z':['7Z','#E5C84B'],doc:['DOC','#529CCA'],docx:['DOC','#529CCA'],xls:['XLS','#4CAF78'],xlsx:['XLS','#4CAF78']};
  const [label,color] = groups[extension] || [extension.length <= 5 ? extension.toUpperCase() : 'FILE','#9CA3AF'];
  const icon = document.createElement('span'); icon.className='file-icon'; icon.style.color=color; icon.textContent=label; icon.setAttribute('aria-hidden','true'); return icon;
}
function mediaNode(url,type,label){
  const card=document.createElement('figure');card.className='media-card';card.contentEditable='false';card.dataset.type=type;
  const tools=document.createElement('div');tools.className='media-tools';
  tools.innerHTML='<button type="button" class="move-media" draggable="true" title="Arrastar mídia">⠿</button><button type="button" data-move="up" title="Mover para cima">↑</button><button type="button" data-move="down" title="Mover para baixo">↓</button><button type="button" data-delete-media title="Remover mídia">×</button>';
  card.append(tools);
  let media;
  if(type==='image'){media=document.createElement('img');media.alt=label||'Imagem';media.loading='lazy';}
  else if(type==='video'){
    const parsed=new URL(url);let source=null;
    if(['youtube.com','www.youtube.com','youtu.be'].includes(parsed.hostname)){
      const id=parsed.hostname==='youtu.be'?parsed.pathname.slice(1):parsed.searchParams.get('v')||parsed.pathname.split('/').pop();
      if(!/^[\w-]{11}$/.test(id||''))throw Error('Informe um link válido de vídeo do YouTube.');source='https://www.youtube-nocookie.com/embed/'+id;
    }else if(['vimeo.com','www.vimeo.com'].includes(parsed.hostname)){
      const id=parsed.pathname.split('/').pop();if(!/^\d+$/.test(id))throw Error('Informe um link válido do Vimeo.');source='https://player.vimeo.com/video/'+id;
    }
    if(source){media=document.createElement('iframe');url=source;media.title=label||'Vídeo incorporado';media.loading='lazy';media.allowFullscreen=true;}
    else{media=document.createElement('video');media.controls=true;media.preload='metadata';}
  }else{card.classList.add('file-card');media=document.createElement('a');const name=label||fileNameFromURL(url);media.append(fileIcon(name),document.createTextNode(name));media.href=url;media.target='_blank';media.rel='noopener noreferrer';}
  if(type!=='file'){
    media.src=url;
    for(const side of ['left','right']){const handle=document.createElement('span');handle.className='resize-handle '+side;handle.setAttribute('role','slider');handle.tabIndex=0;handle.setAttribute('aria-label','Redimensionar mídia');handle.setAttribute('aria-valuemin','120');handle.setAttribute('aria-valuemax','1000');card.append(handle);}
  }
  card.append(media);
  const error=document.createElement('div');error.className='media-error';error.textContent='Não foi possível carregar esta mídia. Verifique o link e a permissão de acesso.';card.append(error);
  return card;
}
document.querySelector('#insert-form').onsubmit=async event=>{
  event.preventDefault();
  if(event.target.querySelector('[type=submit]').disabled)return;
  try{
    const url=new URL(urlInput.value.trim());
    if(!(insertMode==='link'?['http:','https:','mailto:']:['http:','https:']).includes(url.protocol))throw Error('Use um endereço http ou https válido.');
    let card;
    if(insertMode==='media') {
      const submit=event.target.querySelector('[type=submit]');
      submit.disabled=true;submit.textContent='Identificando…';
      const info=await identifyMedia(url.href);
      submit.disabled=false;submit.textContent='Inserir';
      if(!insertDialog.open)return;
      card=mediaNode(url.href,info.type,info.name);
    }
    insertDialog.close();restore();beforeChange();
    if(insertMode==='media')insertBlock(card);
    else{
      const anchor=document.createElement('a');anchor.href=url.href;anchor.textContent=textInput.value.trim();anchor.target='_blank';anchor.rel='noopener noreferrer';
      if(editingLink&&editor.contains(editingLink))editingLink.replaceWith(anchor);
      else document.execCommand('insertHTML',false,anchor.outerHTML);
    }
    remember();commit();
  }catch(error){document.querySelector('#insert-error').textContent=error.message;if(!insertDialog.open)insertDialog.showModal();}
};
editor.addEventListener('load',event=>{event.target.closest('.media-card')?.classList.remove('failed');},true);
function minMediaWidth(card, max) {
  let min = 120;
  if (card.dataset?.type === 'video') {
    const video = card.querySelector('video,iframe');
    const ratio = (video && video.offsetWidth && video.offsetHeight) ? (video.offsetWidth / video.offsetHeight) : (16 / 9);
    min = Math.ceil(130 * ratio);
  }
  return Math.min(min, max);
}
function syncMediaHandles(card) {
  const max = card.parentElement?.clientWidth || card.clientWidth;
  const min = minMediaWidth(card, max);
  const width = Math.min(max, card.offsetWidth);
  const mediaHeight = card.offsetHeight || (card.querySelector('img,video,iframe,a')?.offsetHeight) || 0;
  const height = mediaHeight ? Math.max(28, Math.round(mediaHeight * 0.7)) : 78;
  const value = height.toFixed(2) + 'px';
  if (card.style.getPropertyValue('--handle-height') !== value) card.style.setProperty('--handle-height', value);
  card.querySelectorAll('.resize-handle').forEach(handle => {
    handle.setAttribute('aria-valuemin', min);
    handle.setAttribute('aria-valuemax', max);
    handle.setAttribute('aria-valuenow', Math.round(width));
  });
}
const mediaSizes = new ResizeObserver(entries => entries.forEach(entry => syncMediaHandles(entry.target)));
const sizedMedia = new WeakSet();
function observeMediaSizes() {
  editor.querySelectorAll('.media-card').forEach(card => {
    if (!sizedMedia.has(card)) {
      sizedMedia.add(card);
      mediaSizes.observe(card);
    }
    syncMediaHandles(card);
  });
}
new MutationObserver(observeMediaSizes).observe(editor, { childList: true, subtree: true });
observeMediaSizes();
editor.addEventListener('error', event => { event.target.closest('.media-card')?.classList.add('failed'); }, true);
editor.addEventListener('click', event => {
  const card = event.target.closest('.media-card');
  editor.querySelectorAll('.media-card.selected').forEach(node => node.classList.remove('selected'));
  card?.classList.add('selected');
  if (event.target.closest('[data-delete-media]')) { beforeChange(); card.remove(); commit(); }
  const move = event.target.closest('[data-move]');
  if (move && card.dataset.type === 'image' && window.imageLayout) { window.imageLayout.move(card, move.dataset.move); return; }
  if (move) {
    beforeChange();
    card.style.removeProperty('height');
    card.style.removeProperty('min-height');
    card.querySelectorAll('video,iframe').forEach(el=>{el.style.removeProperty('height');el.style.removeProperty('min-height');});
    const targetNode=card.closest('.media-row')||card;
    const neighbor = move.dataset.move === 'up' ? targetNode.previousElementSibling : targetNode.nextElementSibling;
    if (neighbor) { if (move.dataset.move === 'up') neighbor.before(targetNode); else neighbor.after(targetNode); }
    commit();
  }
  syncToolbar();
});
editor.addEventListener('pointerdown', event => {
  const handle = event.target.closest('.resize-handle');
  if (!handle) return;
  event.preventDefault();
  beforeChange();
  const card = handle.closest('.media-card');
  const width = card.offsetWidth;
  const start = event.clientX;
  const max = card.parentElement.clientWidth;
  const scale = card.getBoundingClientRect().width / card.offsetWidth || 1;
  const min = minMediaWidth(card, max);
  handle.setPointerCapture(event.pointerId);
  const move = e => {
    const next = Math.max(min, Math.min(max, width + (e.clientX - start) / scale * (handle.classList.contains('left') ? -1 : 1)));
    card.style.width = (next / max * 100) + '%';
    handle.setAttribute('aria-valuenow', Math.round(next));
  };
  const end = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    commit();
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
});
editor.addEventListener('keydown', event => {
  const handle = event.target.closest('.resize-handle');
  if (handle && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    beforeChange();
    const card = handle.closest('.media-card');
    const max = card.parentElement.clientWidth;
    const min = minMediaWidth(card, max);
    const desired = event.key === 'Home' ? min : event.key === 'End' ? max : card.offsetWidth + (event.key === 'ArrowRight' ? 10 : -10);
    card.style.width = Math.max(min, Math.min(max, desired)) / max * 100 + '%';
    syncMediaHandles(card);
    commit();
  }
});
let dragged=null,dropTarget=null;
editor.addEventListener('dragstart',event=>{if(!event.target.closest('.move-media')){event.preventDefault();return;}dragged=event.target.closest('.media-card');event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain','media');beforeChange();});
editor.addEventListener('dragover',event=>{
  if(!dragged)return;event.preventDefault();editor.querySelectorAll('.drop-before').forEach(node=>node.classList.remove('drop-before'));
  let target=elementOf(event.target);while(target&&target.parentElement!==editor&&!target.parentElement?.classList.contains('fold-body'))target=target.parentElement;
  dropTarget=target&&target!==dragged&&!dragged.contains(target)?target:null;dropTarget?.classList.add('drop-before');
});
editor.addEventListener('drop',event=>{
  event.preventDefault();if(!dragged)return;
  let target=dropTarget;
  if(target?.closest('.media-card'))target=target.closest('.media-row')||target.closest('.media-card');
  const toMove=dragged.closest('.media-row')||dragged;
  if(target&&target!==toMove&&!toMove.contains(target))target.before(toMove);
  else if(!target)editor.append(toMove);
  editor.querySelectorAll('.drop-before').forEach(node=>node.classList.remove('drop-before'));
  dragged=null;dropTarget=null;
  window.imageLayout?.refresh();
  commit();
});
editor.addEventListener('dragend',()=>{editor.querySelectorAll('.drop-before').forEach(node=>node.classList.remove('drop-before'));dragged=null;dropTarget=null;});

document.querySelector('#collapse').onclick=()=>{
  const fold=document.createElement('section');fold.className='fold';fold.contentEditable='false';
  fold.innerHTML='<div class="fold-head"><button type="button" class="fold-toggle" aria-label="Recolher bloco" aria-expanded="true">⌄</button><div class="fold-title" contenteditable="true" role="textbox" aria-label="Título do bloco"></div><button type="button" class="fold-delete" aria-label="Remover bloco retrátil">×</button></div><div class="fold-body" contenteditable="true" role="textbox" aria-label="Texto do bloco" aria-multiline="true"><p><br></p></div>';
  insertBlock(fold);
};
editor.addEventListener('click',event=>{
  const toggle=event.target.closest('.fold-toggle'),remove=event.target.closest('.fold-delete');
  if(toggle){beforeChange();const body=toggle.closest('.fold').querySelector('.fold-body');body.hidden=!body.hidden;toggle.setAttribute('aria-expanded',String(!body.hidden));toggle.setAttribute('aria-label',body.hidden?'Expandir bloco':'Recolher bloco');toggle.textContent=body.hidden?'›':'⌄';commit();}
  if(remove){beforeChange();remove.closest('.fold').remove();commit();}
});
editor.addEventListener('keydown',event=>{if(event.target.closest('.fold-title')&&event.key==='Enter'){event.preventDefault();event.target.closest('.fold').querySelector('.fold-body').focus();}});

document.querySelector('#export').onclick=async()=>{
  const page=document.implementation.createHTMLDocument(title.value||'Publicação');page.documentElement.lang='pt-BR';
  if(document.body.classList.contains('light'))page.body.classList.add('light');
  const style=page.createElement('style');
  style.textContent=document.querySelector('style').textContent+'\n'+await fetch('./editor.css').then(response=>response.text())+'\nbody{padding:24px}#editor{max-width:900px;margin:auto}.media-tools,.resize-handle,.fold-delete,[data-code-action="edit"]{display:none!important}';page.head.append(style);
  style.textContent+='\n'+await fetch('./blocks.css').then(response=>response.text());
  style.textContent+='\n'+await fetch('./presentation.css').then(response=>response.text());
  window.pagePresentation?.exportTo(page);
  const paper=page.createElement('div');paper.className='paper';page.body.append(paper);
  const heading=page.createElement('h1');heading.className='publication-title';heading.textContent=title.value;paper.append(heading);
  const content=page.createElement('article');content.id='editor';content.innerHTML=cleanHTML();
  content.querySelectorAll('[data-editor-ui]').forEach(node=>node.remove());
  content.querySelectorAll('[contenteditable]').forEach(node=>node.removeAttribute('contenteditable'));paper.append(content);
  const taskScript=page.createElement('script');taskScript.textContent="document.addEventListener('click',e=>{const b=e.target.closest('.task-check');if(b){const checked=b.getAttribute('aria-checked')!=='true';b.setAttribute('aria-checked',String(checked));b.textContent=checked?'✓':'';}});";page.body.append(taskScript);
  const script=page.createElement('script');script.textContent=`document.addEventListener('click',async e=>{const b=e.target.closest('.fold-toggle');if(b){const body=b.closest('.fold').querySelector('.fold-body');body.hidden=!body.hidden;b.setAttribute('aria-expanded',String(!body.hidden));b.textContent=body.hidden?'›':'⌄';}const copy=e.target.closest('[data-code-action="copy"]');if(copy){try{await navigator.clipboard.writeText(copy.closest('.code-card').querySelector('code').textContent);copy.textContent='Copiado!';}catch{copy.textContent='Selecione o código para copiar';}}});`;page.body.append(script);
  const url=URL.createObjectURL(new Blob(['<!doctype html>'+page.documentElement.outerHTML],{type:'text/html;charset=utf-8'}));const anchor=document.createElement('a');anchor.href=url;anchor.download='publicacao.html';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);document.querySelector('#notice').textContent='Arquivo exportado';
};
