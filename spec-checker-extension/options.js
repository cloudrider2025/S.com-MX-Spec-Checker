const DEFAULTS = [
  {u:'%', gap:false},
  {u:'°C', gap:false},
  {u:'°F', gap:false},
  {u:'kg', gap:true},
  {u:'g', gap:true},
  {u:'m', gap:true},
  {u:'cm', gap:true},
  {u:'mm', gap:true},
  {u:'GB', gap:true},
  {u:'MB', gap:true},
  {u:'TB', gap:true},
  {u:'Hz', gap:true}
];

const tbody = document.querySelector('#unit-table tbody');
const newUnit = document.getElementById('new-unit');
const newRequire = document.getElementById('new-require');
const addBtn = document.getElementById('add-btn');

function render(list){
  tbody.innerHTML='';
  list.forEach((it, idx)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${it.u}</td>
                    <td style="text-align:center"><input type="checkbox" data-idx="${idx}" ${it.gap? 'checked':''}></td>
                    <td><button data-del="${idx}">삭제</button></td>`;
    tbody.appendChild(tr);
  });
}

function load(){
  chrome.storage.sync.get(['units'], res=>{
    const units = res.units || DEFAULTS;
    render(units);
    attachEvents();
  });
}

function attachEvents(){
  tbody.querySelectorAll('input[type=checkbox]').forEach(cb=>{
    cb.addEventListener('change',()=>{
      const idx = cb.dataset.idx;
      chrome.storage.sync.get(['units'], res=>{
        const units = res.units || DEFAULTS;
        units[idx].gap = cb.checked;
        chrome.storage.sync.set({units});
      });
    });
  });
  tbody.querySelectorAll('button[data-del]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const idx = +btn.dataset.del;
      chrome.storage.sync.get(['units'], res=>{
        const units = res.units || DEFAULTS;
        units.splice(idx,1);
        chrome.storage.sync.set({units}, load);
      });
    });
  });
}

addBtn.addEventListener('click', ()=>{
  const u = newUnit.value.trim();
  if(!u) return;
  chrome.storage.sync.get(['units'], res=>{
    const units = res.units || DEFAULTS;
    units.push({u, gap: !!newRequire.checked});
    chrome.storage.sync.set({units}, ()=>{ newUnit.value=''; newRequire.checked=false; load();});
  });
});

document.getElementById('save').addEventListener('click', ()=>{
  alert('설정이 자동 저장됩니다.');
});

document.getElementById('restore').addEventListener('click', ()=>{
  chrome.storage.sync.set({units: DEFAULTS}, load);
});

load();
