const resultEl = document.getElementById('result');
const rescan = document.getElementById('rescan');
const openOptions = document.getElementById('open-options');
const exportCsvBtn = document.getElementById('export-csv');
const selectAllBtn = document.getElementById('select-all');
const applySelectedBtn = document.getElementById('apply-selected');

let currentList = [];

function renderList(list){
  resultEl.innerHTML = '';
  if(list.length === 0){
    resultEl.innerHTML = '<div style="color:green">문제 없음</div>';
    return;
  }
  const table = document.createElement('table');
  table.style.width='100%';
  table.style.borderCollapse='collapse';
  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th style="width:28px"></th><th>잘못된 표기</th><th>권장 표기</th><th>컨텍스트</th></tr>';
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  list.forEach((v, i)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `<td style="padding:6px;border-bottom:1px solid #eee"><input type="checkbox" data-idx="${i}"></td>
                    <td style="padding:6px;border-bottom:1px solid #eee">${v.text}</td>
                    <td style="padding:6px;border-bottom:1px solid #eee">${v.suggestion}</td>
                    <td style="padding:6px;border-bottom:1px solid #eee">${v.context}</td>`;
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  resultEl.appendChild(table);
  // store current
  currentList = list;
}

function fetchViolations() {
  resultEl.textContent = '불러오는 중...';
  chrome.tabs.query({active:true,currentWindow:true}, tabs => {
    chrome.tabs.sendMessage(tabs[0].id, {type:'GET_VIOLATIONS'}, resp => {
      const list = resp || [];
      renderList(list.slice(0,500)); // cap
    });
  });
}

rescan.addEventListener('click',()=>{
  chrome.tabs.query({active:true,currentWindow:true}, tabs=>{
    chrome.scripting.executeScript({target:{tabId:tabs[0].id}, func: () => {
      if (window.__specChecker && window.__specChecker.run) window.__specChecker.run(true);
    }}).then(()=>fetchViolations());
  });
});

openOptions.addEventListener('click',(e)=>{
  e.preventDefault();
  if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
});

selectAllBtn.addEventListener('click', ()=>{
  const boxes = resultEl.querySelectorAll('input[type=checkbox]');
  boxes.forEach(b=> b.checked = true);
});

applySelectedBtn.addEventListener('click', ()=>{
  // collect selected suggestions
  const boxes = resultEl.querySelectorAll('input[type=checkbox]');
  const toApply = [];
  boxes.forEach(box=>{
    if(box.checked){
      const idx = +box.dataset.idx;
      const item = currentList[idx];
      if(item) toApply.push({original: item.text, suggestion: item.suggestion});
    }
  });
  if(toApply.length === 0) return alert('적용할 항목을 선택하세요.');
  // send to content script to apply
  chrome.tabs.query({active:true,currentWindow:true}, tabs=>{
    chrome.tabs.sendMessage(tabs[0].id, {type:'APPLY_FIXES', fixes: toApply}, resp=>{
      setTimeout(fetchViolations, 250);
    });
  });
});

exportCsvBtn.addEventListener('click', ()=>{
  if(!currentList || currentList.length===0) return alert('내보낼 항목이 없습니다.');
  const rows = [['잘못된 표기','권장 표기','컨텍스트']];
  currentList.forEach(r=> rows.push([r.text, r.suggestion, r.context]));
  const csv = rows.map(r=> r.map(c=> '"' + (''+c).replace(/"/g,'""') + '"').join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'spec_checker_report.csv';
  a.click();
  URL.revokeObjectURL(url);
});

fetchViolations();
