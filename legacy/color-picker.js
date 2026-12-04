window.colorPicker=(()=>{
  const panel=document.createElement('div');panel.className='color-picker';panel.id='floating-color-picker';panel.popover='manual';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Escolher cor');
  panel.innerHTML='<div class="picker-sv" role="slider" tabindex="0" aria-label="Saturação e brilho" aria-valuemin="0" aria-valuemax="100"><i></i></div><input class="picker-hue" type="range" min="0" max="360" step="1" aria-label="Matiz"><div class="picker-hex-row"><span>#</span><input class="picker-hex" aria-label="Cor hexadecimal" maxlength="7" spellcheck="false"><button type="button" class="picker-eye" aria-label="Capturar cor da tela" data-tooltip="Capturar cor da tela"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m14 3 7 7m-6-6L4 15v5h5L20 9M3 21l2-2m6-11 5 5"/></svg></button></div><p class="picker-error" role="alert"></p><button type="button" class="picker-apply">Aplicar</button>';
  const sv=panel.querySelector('.picker-sv'),hue=panel.querySelector('.picker-hue'),hex=panel.querySelector('.picker-hex'),apply=panel.querySelector('.picker-apply'),error=panel.querySelector('.picker-error'),eye=panel.querySelector('.picker-eye');
  let anchor=null,callback,h=0,s=1,v=1,value='#FF0000';
  const clamp=value=>Math.max(0,Math.min(1,value));
  function paint(updateHex=true){
    const sector=h/60,c=v*s,x=c*(1-Math.abs(sector%2-1)),m=v-c;
    const rgb=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(sector)%6];
    value='#'+rgb.map(n=>Math.round((n+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase();
    if(updateHex)hex.value=value.slice(1);
    hue.value=h;sv.style.setProperty('--picker-hue',`hsl(${h} 100% 50%)`);sv.querySelector('i').style.left=s*100+'%';sv.querySelector('i').style.top=(1-v)*100+'%';sv.setAttribute('aria-valuetext',`${Math.round(s*100)}% saturação, ${Math.round(v*100)}% brilho, ${value}`);
  }
  function parse(input){
    const match=input.trim().match(/^#?([\da-f]{6})$/i);if(!match)return false;
    const rgb=match[1].match(/../g).map(n=>parseInt(n,16)/255),max=Math.max(...rgb),min=Math.min(...rgb),d=max-min;
    h=d===0?0:60*(max===rgb[0]?((rgb[1]-rgb[2])/d+6)%6:max===rgb[1]?(rgb[2]-rgb[0])/d+2:(rgb[0]-rgb[1])/d+4);s=max?d/max:0;v=max;paint();return true;
  }
  function validate(){const valid=parse(hex.value);error.textContent=valid?'':'Use seis dígitos, como 5865F2.';apply.disabled=!valid;return valid;}
  function position(){if(!anchor)return;const rect=anchor.getBoundingClientRect(),box=panel.getBoundingClientRect(),gap=7;const top=rect.bottom+gap+box.height<=innerHeight-8?rect.bottom+gap:Math.max(8,rect.top-box.height-gap);panel.style.left=Math.max(8,Math.min(rect.left,innerWidth-box.width-8))+'px';panel.style.top=top+'px';}
  function close(focus=true){if(!anchor)return;const source=anchor;anchor=null;panel.hidePopover();source.setAttribute('aria-expanded','false');if(focus&&source.isConnected)source.focus();}
  function open(source,color,onApply){
    close(false);anchor=source;callback=onApply;(source.closest('dialog')||document.body).append(panel);
    parse(color)||parse('#7A52FF');error.textContent='';apply.disabled=false;
    source.setAttribute('aria-expanded','true');source.setAttribute('aria-controls',panel.id);panel.showPopover();position();sv.focus();
  }
  function point(event){const rect=sv.getBoundingClientRect();s=clamp((event.clientX-rect.left)/rect.width);v=1-clamp((event.clientY-rect.top)/rect.height);paint();error.textContent='';apply.disabled=false;}
  sv.onpointerdown=event=>{event.preventDefault();sv.focus();sv.setPointerCapture(event.pointerId);point(event);};sv.onpointermove=event=>{if(sv.hasPointerCapture(event.pointerId))point(event);};
  sv.onkeydown=event=>{if(!event.key.startsWith('Arrow'))return;event.preventDefault();s=clamp(s+(event.key==='ArrowRight'?.01:event.key==='ArrowLeft'?-.01:0));v=clamp(v+(event.key==='ArrowUp'?.01:event.key==='ArrowDown'?-.01:0));paint();error.textContent='';apply.disabled=false;};
  hue.oninput=()=>{h=Number(hue.value);paint();error.textContent='';apply.disabled=false;};hex.oninput=validate;
  apply.onclick=()=>{if(!validate())return;const action=callback,color=value;close();action(color);};
  if(!window.EyeDropper){eye.disabled=true;eye.dataset.tooltip='Conta-gotas indisponível neste navegador';eye.setAttribute('aria-label',eye.dataset.tooltip);}else eye.onclick=async()=>{try{const result=await new EyeDropper().open();if(anchor){parse(result.sRGBHex);error.textContent='';apply.disabled=false;}}catch{ }};
  document.addEventListener('pointerdown',event=>{if(anchor&&!panel.contains(event.target)&&!anchor.contains(event.target))close(false);},true);
  document.addEventListener('keydown',event=>{if(!anchor)return;if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close();}else if(event.key==='Tab'){const stops=[sv,hue,hex,eye,apply].filter(node=>!node.disabled),index=stops.indexOf(document.activeElement);if(event.shiftKey&&index<=0){event.preventDefault();stops.at(-1).focus();}else if(!event.shiftKey&&index===stops.length-1){event.preventDefault();stops[0].focus();}}},true);
  window.addEventListener('resize',position);document.addEventListener('scroll',position,true);
  return{open,close,get isOpen(){return Boolean(anchor);}};
})();
