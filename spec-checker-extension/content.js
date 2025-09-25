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

    requireList.forEach(u=>{
      if(!u) return;
      if(!map[u]) map[u] = {unit: u, space: 'required'};
    });

    noSpaceList.forEach(u=>{
      if(!u) return;
      if(map[u] && map[u].space === 'required'){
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
    console.warn('SpecChecker: unit rule conflicts resolved (kept no-space):', INIT_CONFLICTS);
  }

  /* ---------- 단위 룰 검색 보조 ---------- */
  function findRuleForUnitText(unitText){
    if(UNIT_MAP[unitText]) return {rule: UNIT_MAP[unitText], matchType: 'exact', key: unitText};

    const lower = unitText.toLowerCase();
    for(const k in UNIT_MAP){
      if(k.toLowerCase() === lower){
        return {rule: UNIT_MAP[k], matchType: 'caseMismatch', key: k};
      }
    }

    const m = unitText.match(/^([A-Za-z]+)\s*([0-9]+)$/);
    if(m){
      const letters = m[1], digits = m[2];
      for(const k in UNIT_MAP){
        const mk = k.match(/^([A-Za-z]+)([0-9]+)$/);
        if(mk){
          const kLetters = mk[1], kDigits = mk[2];
          if(kLetters.toLowerCase() === letters.toLowerCase() && kDigits === digits){
            if(k === (letters+digits)) return {rule: UNIT_MAP[k], matchType: 'exact', key: k};
            if(k.toLowerCase() === (letters+digits).toLowerCase()) return {rule: UNIT_MAP[k], matchType: 'caseMismatch', key: k};
          }
        }
      }
    }
    return {rule: null, matchType: 'none', key: null};
  }

  /* ---------- 판별 로직: spacing + case 검사, 이유와 권장 표기 생성 ---------- */
  function analyzeUnit(numPart, spacePart, unitText){
    const info = findRuleForUnitText(unitText);
    if(!info.rule) return {violation:false};

    const rule = info.rule;
    const canonical = rule.unit;
    const reasons = [];

    if(rule.space === 'required' && (!spacePart || spacePart.length===0)){
      reasons.push(`‘${canonical}’ 단위는 숫자와 띄어써야 합니다.`);
    }
    if(rule.space === 'forbidden' && (spacePart && spacePart.length>0)){
      reasons.push(`‘${canonical}’ 단위는 숫자와 붙여써야 합니다.`);
    }
    if(info.matchType === 'caseMismatch'){
      reasons.push(`단위 표기는 권장 대소문자 '${canonical}' 입니다.`);
    }

    const needsSpace = (rule.space === 'required');
    const suggestion = numPart + (needsSpace ? ' ' : '') + canonical;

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

  /
