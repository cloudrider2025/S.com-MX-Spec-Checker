(function(){
  if(window.__specChecker_loaded) return;
  window.__specChecker_loaded = true;

  /* ---------- helpers ---------- */
  function escapeHtml(s){
    return String(s).replace(/[&<>]/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;'})[c]);
  }
  function escapeForRegex(s){ return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }

  /* ---------- 초기 정적 규칙 (원하시면 여기만 수정) ---------- */
  const INITIAL_REQUIRE_SPACE = [
    'mm','cm','m','km',
    'g','kg',
    'W',
    'Hz','MHz','GHz',
    '°C','°F',
    'h','hr','hrs','min',
    '%',
    'nits',
    'dB',
    'MB','GB','TB',
    'MP',
    'mAh',
    'ATM'
  ];

  const INITIAL_NO_SPACE = [
    '°','′','″','"',      // 도 / 분 / 초 / 인치
    'x',                  // 2x, 100x
    'K','HD','FHD','QHD','UHD',
    'G',                  // 3G, 4G, 5G (대문자 G)
    '2D','3D','4D',
    'IP68','IP67'         // IP 등급 (문자+숫자)
  ];

  /* ---------- 규칙 맵 생성 + 중복(충돌) 처리 ---------- */
  function buildRuleMap(requireList, noSpaceList){
    const map = Object.create(null);
    const conflicts = [];

    // 먼저 requireSpace 추가
    requireList.forEach(u=>{
      if(!u) return;
      if(map[u]){
        // 이미 같은 키가 들어있다면 무시(중복)
      } else {
        map[u] = {unit: u, space: 'required'};
      }
    });

    // noSpaceList 추가. 같은 키 충돌 시 우선순위: no-space(붙여쓰기) 우선
    noSpaceList.forEach(u=>{
      if(!u) return;
      if(map[u] && map[u].space === 'required'){
        // 충돌: 같은 정확한 문자열이 두 군데에 있음 -> 붙여쓰기 우선으로 덮어씀
        map[u].space = 'forbidden';
        conflicts.push(u);
      } else {
        map[u] = {unit: u, space: 'forbidden'};
      }
    });

    return {map, conflicts};
  }

  let {map:UNIT_MAP, conflicts:INIT_CONFLICTS} = buildRuleMap(INITIAL_REQUIRE_SPACE, INITIAL_NO_SPACE);
  if(INIT_CONFLICTS && INIT_CONFLICTS.length>0){
    console.warn('SpecChecker: unit rule conflicts resolved (kept no-space / removed require-space):', INIT_CONFLICTS);
  }

  /* ---------- 단위 룰 검색 보조 ---------- */
  function findRuleForUnitText(unitText){
    // 1) 정확 일치 (case-sensitive)
    if(UNIT_MAP[unitText]) return {rule: UNIT_MAP[unitText], matchType: 'exact', key: unitText};

    // 2) 대/소문자만 다른 경우 (case-insensitive)
    const lower = unitText.toLowerCase();
    for(const k in UNIT_MAP){
      if(k.toLowerCase() === lower){
        return {rule: UNIT_MAP[k], matchType: 'caseMismatch', key: k};
      }
    }

    // 3) 특수 케이스: RULE 키가 문자+숫자 형태(IP68 등)인 경우,
    //    텍스트가 'IP 68'처럼 "문자 + 공백 + 숫자"로 되어있을 수 있으므로 검사
    //    (여기서는 keys 중 문자+숫자 조합인 것들과 비교)
    const m = unitText.match(/^([A-Za-z]+)\s*([0-9]+)$/);
    if(m){
      const letters = m[1], digits = m[2];
      for(const k in UNIT_MAP){
        const mk = k.match(/^([A-Za-z]+)([0-9]+)$/);
        if(mk){
          const kLetters = mk[1], kDigits = mk[2];
          if(kLetters.toLowerCase() === letters.toLowerCase() && kDigits === digits){
            // 동일한 키(다만 케이스 차이 있을 수 있음)
            if(k === (letters+digits)) return {rule: UNIT_MAP[k], matchType: 'exact', key: k};
            if(k.toLowerCase() === (letters+digits).toLowerCase()) return {rule: UNIT_MAP[k], matchType: 'caseMismatch', key: k};
          }
        }
      }
    }

    // 4) 못 찾음
    return {rule: null, matchType: 'none', key: null};
  }

  /* ---------- 판별 로직: spacing + case 검사, 이유와 권장 표기 생성 ---------- */
  function analyzeUnit(numPart, spacePart, unitText){
    // numPart: 숫자 문자열, spacePart: matched space char (' ' or ''), unitText: 단위 텍스트(원문, 케이스 보존)
    const info = findRuleForUnitText(unitText);
    if(!info.rule) return {violation:false};

    const rule = info.rule;
    const canonical = rule.unit;          // 권장 표기(케이스 포함)
    const reasons = [];
    const suggestions = [];

    // spacing 검사
    if(rule.space === 'required' && (!spacePart || spacePart.length===0)){
      reasons.push(`‘${canonical}’ 숫자와 단위는 띄어쓰기를 기본으로 함.`);
    }
    if(rule.space === 'forbidden' && (spacePart && spacePart.length>0)){
      reasons.push(`‘${canonical}’ 띄어쓰기 예외 항목 임(도/분/초, 인치 등 미터법 아닌 단위, 영문 축약어)`);
    }

    // case 검사 (caseMismatch인 경우)
    if(info.matchType === 'caseMismatch'){
      reasons.push(`단위 표기는 권장 대소문자 '${canonical}' 입니다.`);
    }

    // 제안 생성: 숫자 + (띄어쓰기 필요하면 ' ' 아니면 '') + 권장단위(=canonical)
    // 단, 원문 unitText가 'IP 68' 처럼 나눠져있을 때 canonical은 'IP68'이므로 올바르게 합침
    const needsSpace = (rule.space === 'required');
    const suggestion = numPart + (needsSpace ? ' ' : '') + canonical;
    suggestions.push(suggestion);

    return {violation: reasons.length>0, reasons, suggestion};
  }

  /* ---------- 정규표현식: 숫자 + 단위 (단위에 숫자/문자/심볼 섞임 허용) ---------- */
  const numberUnitRegex = /(?<![\w\-.])([0-9]{1,3}(?:[,\s][0-9]{3})*(?:[.,][0-9]+)?|[0-9]+(?:[.,][0-9]+)?)(\s?)(°[CF]|°|′|″|%|[A-Za-zµμΩ][A-Za-z0-9µμΩ"]*)\b/g;

  /* ---------- CSS ---------- */
  const css = document.createElement('style');
  css.textContent = `
    .spec-checker-violation{ background:rgba(255,240,240,0.95); border-bottom:2px solid #d9534f; cursor:help; box-shadow:0 1px 3px rgba(0,0,0,0.06); }
    .spec-checker-tooltip{ position:fixed; z-index:2147483647; background:#fff;border:1px solid #ccc;padding:10px;border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,0.12);font-size:13px;max-width:360px; }
    .spec-checker-tooltip code{ display:block; padding:6px 8px; background:#f6f6f6; border-radius:6px; margin-top:8px; }
    .spec-checker-imgbox{ outline:3px solid rgba(217,83,79,0.9); position:relative; }
    .spec-checker-reason{ margin:6px 0; }
    .spec-checker-btn{ margin-top:8px; padding:6px 10px; border-radius:6px; border:1px solid #ddd; background:#fff; cursor:pointer; }
  `;
  document.head && document.head.appendChild(css);

  /* ---------- 툴팁 UI ---------- */
  let tipEl = null;
  function showTooltip(targetEl, reasons, suggestion){
    hideTooltip();
    tipEl = document.createElement('div');
    tipEl.className = 'spec-checker-tooltip';
    let html = `<div><strong>문제 원인</strong></div>`;
    reasons.forEach(r=>{ html += `<div class="spec-checker-reason">- ${escapeHtml(r)}</div>`; });
    html += `<div><strong>권장 표기</strong></div><code>${escapeHtml(suggestion)}</code>`;
    html += `<div style="text-align:right"><button class="spec-checker-btn" id="spec-checker-apply">이 표기로 교정</button></div>`;
    tipEl.innerHTML = html;
    document.body.appendChild(tipEl);

    const rect = targetEl.getBoundingClientRect();
    const top = rect.bottom + 8;
    const left = Math.min(window.innerWidth - 380, rect.left);
    tipEl.style.top = top + 'px';
    tipEl.style.left = left + 'px';

    document.getElementById('spec-checker-apply').addEventListener('click', ()=>{
      applyInlineFix(targetEl, suggestion);
      hideTooltip();
    });
  }
  function hideTooltip(){
    if(tipEl){ tipEl.remove(); tipEl = null; }
  }

  function applyInlineFix(el, suggestion){
    // el은 highlight된 엘리먼트(스팬) 또는 mark 등
    const txt = document.createTextNode(suggestion);
    el.parentNode.replaceChild(txt, el);
  }

  /* ---------- 텍스트 노드 순회 및 검사 ---------- */
  function walk(node, callback){
    let child = node.firstChild;
    while(child){
      const next = child.nextSibling;
      if(child.nodeType === 3){
        callback(child);
      } else if(child.nodeType === 1 && !['SCRIPT','STYLE','TEXTAREA','INPUT'].includes(child.tagName)){
        walk(child, callback);
      }
      child = next;
    }
  }

  function run(highlightOnly){
    highlightOnly = !!highlightOnly;
    const violations = [];

    // 1) 숫자+단위 패턴 검사 (주된 케이스)
    walk(document.body, textNode=>{
      const text = textNode.nodeValue;
      if(!text) return;
      numberUnitRegex.lastIndex = 0;
      let match, lastIndex = 0;
      let frag = null;
      let replaced = false;

      while((match = numberUnitRegex.exec(text)) !== null){
        const [full, num, space, unit] = match;
        const start = match.index;
        const end = numberUnitRegex.lastIndex;

        if(!frag) frag = document.createDocumentFragment();
        if(start > lastIndex) frag.appendChild(document.createTextNode(text.slice(lastIndex, start)));

        const analysis = analyzeUnit(num, space, unit);
        if(analysis.violation){
          const span = document.createElement('span');
          span.className = 'spec-checker-violation';
          span.textContent = full;
          span.setAttribute('data-original', full);
          span.setAttribute('data-suggestion', analysis.suggestion);
          span.addEventListener('mouseenter', (e)=> showTooltip(e.currentTarget, analysis.reasons, analysis.suggestion));
          span.addEventListener('mouseleave', hideTooltip);

          frag.appendChild(span);
          violations.push({text: full, suggestion: analysis.suggestion, reasons: analysis.reasons});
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

    // 2) 문자+공백+숫자 형태로 된 특수 케이스 (예: "IP 68" -> 권장 "IP68")
    //    RULE 키 중 문자+숫자(composite)로 정의된 것들만 검사
    const compositeKeys = [];
    for(const k in UNIT_MAP){
      if(/^[A-Za-z]+[0-9]+$/.test(k)) compositeKeys.push(k);
    }
    if(compositeKeys.length > 0){
      // build regexes for each composite key: letters + space(s) + digits
      compositeKeys.forEach(k=>{
        const m = k.match(/^([A-Za-z]+)([0-9]+)$/);
        if(!m) return;
        const letters = m[1], digits = m[2];
        const re = new RegExp('\\b(' + escapeForRegex(letters) + ')(\\s+)(' + escapeForRegex(digits) + ')\\b', 'gi');

        walk(document.body, textNode=>{
          const text = textNode.nodeValue;
          if(!text) return;
          let match, lastIndex = 0;
          let frag = null;
          let replaced = false;
          re.lastIndex = 0;
          while((match = re.exec(text)) !== null){
            const [full, partLetters, spaceStr, partDigits] = match;
            const start = match.index;
            const end = re.lastIndex;
            if(!frag) frag = document.createDocumentFragment();
            if(start > lastIndex) frag.appendChild(document.createTextNode(text.slice(lastIndex, start)));

            // find rule using combined form
            const combined = partLetters + partDigits; // e.g., 'IP68'
            const info = findRuleForUnitText(combined);
            if(info && info.rule){
              const rule = info.rule;
              const canonical = rule.unit;
              const reasons = [];
              // space exists here -> if forbidden -> violation
              if(rule.space === 'forbidden'){
                reasons.push(`‘${canonical}’ 숫자와 단위는 띄어쓰기를 기본으로 함.`);
              }
              // case mismatch check
              if(info.matchType === 'caseMismatch'){
                reasons.push(`단위 표기는 권장 대소문자 '${canonical}' 입니다.`);
              }
              if(reasons.length > 0){
                // create span showing the original (e.g., 'IP 68')
                const span = document.createElement('span');
                span.className = 'spec-checker-violation';
                span.textContent = full;
                span.setAttribute('data-original', full);
                const suggested = canonical; // e.g., 'IP68'
                span.setAttribute('data-suggestion', suggested);
                span.addEventListener('mouseenter', (e)=> showTooltip(e.currentTarget, reasons, suggested));
                span.addEventListener('mouseleave', hideTooltip);
                frag.appendChild(span);
                violations.push({text: full, suggestion: suggested, reasons});
              } else {
                frag.appendChild(document.createTextNode(full));
              }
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
      });
    }

    window.__specCheckerViolations = violations;
    return violations;
  }

  /* ---------- 자동 수정 (autofix) ---------- */
  function autofix(){
    const els = document.querySelectorAll('.spec-checker-violation');
    els.forEach(el=>{
      const suggestion = el.getAttribute('data-suggestion') || el.textContent;
      el.parentNode.replaceChild(document.createTextNode(suggestion), el);
    });
    window.__specCheckerViolations = [];
  }

  /* ---------- 외부 접근 지점 ---------- */
  window.__specChecker = { run: ()=>run(true), autofix };

  /* ---------- DOM 변화 감시 (동적 페이지 대응) ---------- */
  let moTimer = null;
  const observer = new MutationObserver(()=>{
    if(moTimer) clearTimeout(moTimer);
    moTimer = setTimeout(()=>{ run(true); }, 300);
  });
  observer.observe(document.body, {childList:true, subtree:true, characterData:true});

  // 최초 실행
  run(true);

})();
