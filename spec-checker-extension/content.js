(function(){
  function escapeHtml(s){ return s.replace(/[&<>]/g,c=>({ '&':'&amp;','<':'&lt;','>':'&gt;'})[c]); }

  let UNIT_CONFIG = {
    requireSpace: ['kg','g','m','cm','mm','km','GB','MB','TB','Hz','W','V','A','B'],
    noSpaceAllowed: ['%','°C','°F','5G','3G']
  };

  function loadConfig(cb){
    chrome.storage.sync.get(['units'], res=>{
      const units = res.units || null;
      if(!units) { cb(); return; }
      UNIT_CONFIG.requireSpace = [];
      UNIT_CONFIG.noSpaceAllowed = [];
      units.forEach(it=>{
        const u = it.u;
        if(it.gap) UNIT_CONFIG.requireSpace.push(u);
        else UNIT_CONFIG.noSpaceAllowed.push(u);
      });
      cb();
    });
  }

  const numberUnitRegex = /(?<![\w\d\-\.])([0-9]{1,3}(?:[\,\s][0-9]{3})*(?:[\.,][0-9]+)?|[0-9]+(?:[\.,][0-9]+)?)(\s?)(%|°[CFK]|[A-Za-zµμΩ]+)\b/g;

  function isViolation(num, space, unit){
    const lower = unit;
    if(UNIT_CONFIG.noSpaceAllowed.map(x=>x.toLowerCase()).includes(lower.toLowerCase())){
      return space.length>0;
    }
    if(UNIT_CONFIG.requireSpace.map(x=>x.toLowerCase()).includes(lower.toLowerCase())){
      return space.length===0;
    }
    if(/^[A-Za-zµμ]{2,}$/.test(unit)) return space.length===0;
    return false;
  }

  function suggestionFor(full, num, unit){
    const needsSpace = !UNIT_CONFIG.noSpaceAllowed.map(x=>x.toLowerCase()).includes(unit.toLowerCase());
    if(needsSpace){
      return num + ' ' + unit;
    } else {
      return num + unit;
    }
  }

  const css = document.createElement('style');
  css.textContent = `
    .spec-checker-violation{ background:rgba(255,230,230,0.95); border-bottom:2px solid #d9534f; cursor:help; box-shadow:0 1px 4px rgba(0,0,0,0.06); }
    .spec-checker-tooltip{ position:fixed; z-index:2147483647; background:#fff;border:1px solid #ccc;padding:8px;border-radius:6px;box-shadow:0 6px 18px rgba(0,0,0,0.12);font-size:13px;max-width:320px; }
    .spec-checker-imgbox{ outline:3px solid rgba(217,83,79,0.9); position:relative; }
  `;
  document.head && document.head.appendChild(css);

  function walk(node, callback){
    let child = node.firstChild;
    while(child){
      const next = child.nextSibling;
      if(child.nodeType===3){
        callback(child);
      } else if(child.nodeType===1 && !['SCRIPT','STYLE','TEXTAREA','INPUT'].includes(child.tagName)){
        walk(child,callback);
      }
      child = next;
    }
  }

  function run(highlightOnly){
    highlightOnly = !!highlightOnly;
    const violations = [];
    walk(document.body, textNode=>{
      const text = textNode.nodeValue;
      let match; let lastIndex = 0; const frag = document.createDocumentFragment();
      numberUnitRegex.lastIndex = 0;
      let replaced=false;
      while((match = numberUnitRegex.exec(text)) !== null){
        const [full, num, space, unit] = match;
        const start = match.index;
        const end = numberUnitRegex.lastIndex;
        if(start>lastIndex) frag.appendChild(document.createTextNode(text.slice(lastIndex,start)));
        if(isViolation(num, space, unit)){
          const span = document.createElement('span');
          span.textContent = full;
          span.className = 'spec-checker-violation';
          const suggestion = suggestionFor(full, num, unit);
          span.setAttribute('data-suggestion', suggestion);
          span.setAttribute('data-original', full);
          span.addEventListener('mouseenter', (e)=>{
            showTooltip(e.target, suggestion);
          });
          span.addEventListener('mouseleave', hideTooltip);
          violations.push({text: full, suggestion, context: text.slice(Math.max(0,start-40), Math.min(text.length,end+40))});
          frag.appendChild(span);
        } else {
          frag.appendChild(document.createTextNode(full));
        }
        lastIndex = end;
        replaced = true;
      }
      if(replaced){
        if(lastIndex < text.length) frag.appendChild(document.createTextNode(text.slice(lastIndex)));
        textNode.parentNode.replaceChild(frag, textNode);
      }
    });
    window.__specCheckerViolations = violations;
    return violations;
  }

  let tipEl = null;
  function showTooltip(target, suggestion){
    hideTooltip();
    tipEl = document.createElement('div');
    tipEl.className = 'spec-checker-tooltip';
    tipEl.innerHTML = `<div><strong>권장 표기</strong></div><div style="margin-top:6px"><code>${escapeHtml(suggestion)}</code></div>
      <div style="margin-top:8px"><button id="apply-fix">이 표기로 교정</button></div>`;
    document.body.appendChild(tipEl);
    const rect = target.getBoundingClientRect();
    const top = rect.bottom + 6;
    const left = Math.min(window.innerWidth - 340, rect.left);
    tipEl.style.top = top + 'px';
    tipEl.style.left = left + 'px';
    document.getElementById('apply-fix').addEventListener('click', ()=>{
      applyInlineFix(target, suggestion);
      hideTooltip();
    });
  }
  function hideTooltip(){
    if(tipEl){ tipEl.remove(); tipEl = null; }
  }

  function applyInlineFix(span, suggestion){
    const txt = document.createTextNode(suggestion);
    span.parentNode.replaceChild(txt, span);
  }

  function autofix(){
    const els = document.querySelectorAll('.spec-checker-violation');
    els.forEach(el=>{
      const suggestion = el.getAttribute('data-suggestion') || el.textContent;
      el.parentNode.replaceChild(document.createTextNode(suggestion), el);
    });
    window.__specCheckerViolations = [];
  }

  window.__specChecker = { run: ()=>run(true), autofix };

  async function ocrImages(){
    if(!window.Tesseract){
      console.log('Tesseract not found. Skipping OCR.');
      return [];
    }
    const results = [];
    const imgs = Array.from(document.images).filter(i=>i.naturalWidth>80 && i.naturalHeight>20);
    for(const img of imgs){
      try{
        const res = await window.Tesseract.recognize(img, 'eng');
        const text = res.data.text;
        if(!text || text.trim().length===0) continue;
        let match;
        numberUnitRegex.lastIndex = 0;
        while((match = numberUnitRegex.exec(text))!==null){
          const [full, num, space, unit] = match;
          if(isViolation(num, space, unit)){
            results.push({img, text:match[0], suggestion: suggestionFor(match[0], num, unit)});
            img.classList.add('spec-checker-imgbox');
            const badge = document.createElement('div');
            badge.textContent = `문제: ${match[0]} → ${suggestionFor(match[0], num, unit)}`;
            badge.style.position='absolute';
            badge.style.background='rgba(255,255,255,0.95)';
            badge.style.color='#a00';
            badge.style.padding='4px';
            badge.style.fontSize='12px';
            badge.style.border='1px solid #ddd';
            badge.style.borderRadius='4px';
            badge.style.zIndex = 2147483647;
            const wrapper = document.createElement('div');
            wrapper.style.position='relative';
            img.parentNode.insertBefore(wrapper, img);
            wrapper.appendChild(img);
            wrapper.appendChild(badge);
            badge.style.top = '6px';
            badge.style.left = '6px';
          }
        }
      }catch(e){
        console.log('OCR failed for image', img, e);
      }
    }
    return results;
  }

  loadConfig(()=>{ run(true); });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse)=>{
    if(msg && msg.type==='GET_VIOLATIONS'){
      const arr = window.__specCheckerViolations || [];
      sendResponse(arr.map(v=>({text:v.text, suggestion:v.suggestion, context:v.context})));
    } else if(msg && msg.type==='APPLY_FIXES'){
      const fixes = msg.fixes || [];
      // For each fix: find elements with data-original matching and replace first occurrence
      fixes.forEach(f=>{
        const elements = Array.from(document.querySelectorAll('.spec-checker-violation')).filter(el=>el.getAttribute('data-original')===f.original || el.textContent===f.original);
        if(elements.length>0){
          elements.forEach(el=>{
            el.parentNode.replaceChild(document.createTextNode(f.suggestion), el);
          });
        } else {
          // fallback: try to replace raw text nodes
          walk(document.body, textNode=>{
            if(textNode.nodeValue && textNode.nodeValue.includes(f.original)){
              textNode.nodeValue = textNode.nodeValue.replace(f.original, f.suggestion);
            }
          });
        }
      });
      // re-run to update state
      setTimeout(()=>{ loadConfig(()=>run(true)); }, 120);
      sendResponse({applied: fixes.length});
    }
  });

  let moTimer = null;
  const observer = new MutationObserver(()=>{ if(moTimer) clearTimeout(moTimer); moTimer = setTimeout(()=>{ loadConfig(()=>run(true)); }, 300); });
  observer.observe(document.body, {childList:true, subtree:true, characterData:true});

  (function loadTesseract(){
    const vendor = chrome.runtime.getURL('vendor/tesseract.min.js');
    fetch(vendor).then(r=>{ if(r.ok) { const s = document.createElement('script'); s.src = vendor; document.head.appendChild(s); } else {
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/tesseract.js@2.1.5/dist/tesseract.min.js';
      s.crossOrigin = 'anonymous';
      document.head.appendChild(s);
    }}).catch(()=>{ const s = document.createElement('script'); s.src = 'https://unpkg.com/tesseract.js@2.1.5/dist/tesseract.min.js'; s.crossOrigin='anonymous'; document.head.appendChild(s);});
  })();

})();
