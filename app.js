import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm';
const db = createClient('https://qplcpbtslacuqdxygssx.supabase.co','sb_publishable_I0wCSATf_qSjVgjslIZwPA_-yYSX6iu');
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const valid = id => /^[a-z0-9][a-z0-9-]{0,119}$/.test(id);
let batches=[], editing=null, loaded=false, busy=false, generation=0;
let manualCode=false;
function compareOldest(a,b){return (a.frozen_on||'').localeCompare(b.frozen_on||'') || a.id.localeCompare(b.id);}
function suggestedCode(name, items) {
 const base = slug(name);
 if (!base) return '';
 let id = base;
 let suffix = 2;
 while (items.some(batch => batch.id === id)) {
  id = base + '-' + suffix++;
 }
 return id;
}
function updateCode(){const f=$('#batch-form');if(!f.elements.id.readOnly&&!manualCode)f.elements.id.value=suggestedCode(f.elements.name.value,batches);}
function show(section){for(const id of ['login','inventory','detail','editor']) $('#'+id).hidden=id!==section;}
function message(text,error=false){$('#message').className='notice'+(error?' error':'');$('#message').textContent=text;}
function check(r){if(r.error) throw r.error;return r.data;}
function batchId(){return new URL(location.href).searchParams.get('id');}
function link(id){const u=new URL(location.href);u.hash='';u.search='';u.searchParams.set('id',id);return u.href;}
function navigate(id){history.pushState({},'',id?link(id):new URL('./',location.href));route();}
async function action(fn){if(busy)return;busy=true;document.querySelectorAll('button:not(:disabled)').forEach(b=>{b.dataset.busyLock='1';b.disabled=true;});try{await fn();}catch(e){message(e.message||'Could not connect. Please try again.',true);}finally{busy=false;document.querySelectorAll('button[data-busy-lock]').forEach(b=>{delete b.dataset.busyLock;b.disabled=false;});}}
function locationPath(b){return [b.freezer_name,b.compartment,b.container].filter(Boolean).join(' → ')||b.location||'';}
function locationChoices(items,level,freezer='',compartment=''){
 return [...new Set(items.filter(b=>(!freezer||b.freezer_name===freezer)&&(!compartment||b.compartment===compartment)).map(b=>b[level]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
}
function fillSelect(select,choices,placeholder,value=''){
 select.innerHTML='<option value="">'+esc(placeholder)+'</option>'+choices.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
 select.value=choices.includes(value)?value:'';
}
function filterLocations(){
 const f=$('#filter-freezer'),c=$('#filter-compartment'),b=$('#filter-container');
 const freezers=locationChoices(batches,'freezer_name');
 if(batches.some(x=>!x.freezer_name))freezers.push('__unassigned');
 fillSelect(f,freezers,'All freezers',f.value);
 const legacy=f.querySelector('option[value="__unassigned"]');if(legacy)legacy.textContent='Location needs assigning';
 fillSelect(c,locationChoices(batches,'compartment',f.value),'All drawers / shelves',c.value);
 fillSelect(b,locationChoices(batches,'container',f.value,c.value),'All bags / boxes',b.value);
 c.disabled=!f.value||f.value==='__unassigned';b.disabled=c.disabled||!c.value;
 if(c.disabled)c.value='';if(b.disabled)b.value='';
}
function formLocations(){
 const f=$('#batch-form').elements;
 const include=(choices,value)=>value&&!choices.includes(value)?[...choices,value]:choices;
 fillSelect(f.freezer_name,include(locationChoices(batches,'freezer_name'),f.freezer_name.value),'Choose a freezer',f.freezer_name.value);
 fillSelect(f.compartment,include(locationChoices(batches,'compartment',f.freezer_name.value),f.compartment.value),'No drawer / shelf',f.compartment.value);
 fillSelect(f.container,include(locationChoices(batches,'container',f.freezer_name.value,f.compartment.value),f.container.value),'No bag / box',f.container.value);
 f.compartment.disabled=!f.freezer_name.value;f.container.disabled=!f.freezer_name.value||!f.compartment.value;
 $('#new-compartment').disabled=!f.freezer_name.value;$('#new-container').disabled=f.container.disabled;
}
async function refresh(){batches=check(await db.from('batches').select('*').order('frozen_on'));loaded=true;filterLocations();}
const easyFilter = $('#easy-filter');
easyFilter.onclick = () => {
 easyFilter.setAttribute('aria-pressed', String(easyFilter.getAttribute('aria-pressed') !== 'true'));
 inventory();
};
function servingNote(b){
 return b.easy_meal && b.serving_note ? `<p>${esc(b.serving_note)}</p>` : '';
}
function inventory(){show('inventory');const search=$('#search').value.toLowerCase(),freezer=$('#filter-freezer').value,compartment=$('#filter-compartment').value,container=$('#filter-container').value;let list=batches.filter(b=>(easyFilter.getAttribute('aria-pressed')==='true' ? b.easy_meal && b.quantity>0 : $('#empty').checked||b.quantity>0)&&(!freezer||(freezer==='__unassigned'?!b.freezer_name:b.freezer_name===freezer))&&(!compartment||b.compartment===compartment)&&(!container||b.container===container)&&[b.name,b.id,b.notes,b.serving_note,b.portion,locationPath(b)].join(' ').toLowerCase().includes(search));const sort=$('#sort').value;list.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='recent'?b.updated_at.localeCompare(a.updated_at):compareOldest(a,b));$('#summary').textContent=`${list.length} batches shown · counts stay separate for each batch`;
 $('#items').innerHTML=list.length?list.map(b=>`<a class="card" href="${esc(link(b.id))}" aria-label="Open batch: ${esc(b.name)}"><h2>${esc(b.name)}</h2><div class="count">${b.quantity} ${esc(b.unit)}</div><p class="eyebrow">${esc(locationPath(b)||'LOCATION NOT SET')}</p>${servingNote(b)}<p>${esc(b.portion||'')}</p><p>${b.frozen_on?'Frozen '+esc(b.frozen_on):'Date unknown'}</p></a>`).join(''):'<div class="panel"><h2>No batches here yet</h2><p>Add food or change your filters.</p></div>';
}
function route(){if(!loaded)return;const id=batchId();if(!id){inventory();return;}if(!valid(id)){show('detail');$('#detail').innerHTML='<div class="panel"><h1>Invalid batch code</h1><p>Use lowercase letters, numbers and hyphens, up to 120 characters.</p><a class="button" href="./">Inventory</a></div>';return;}const b=batches.find(b=>b.id===id)||batches.find(b=>b.legacy_id===id);if(!b){editor(null,id);return;}if(b.id!==id)history.replaceState({},'',link(b.id));show('detail');$('#detail').innerHTML=`<div class="panel"><button class="back" id="back">Inventory</button><p class="eyebrow">${esc(locationPath(b)||'YOUR FREEZER')}</p><h1>${esc(b.name)}</h1><p>${esc(b.portion)}</p><div class="big-count">${b.quantity} <span style="font-size:1.4rem;letter-spacing:0">${esc(b.unit)} remaining</span></div><form id="adjust" style="margin:1rem 0">
<div class="actions" style="margin-bottom:.75rem"><button class="primary" id="take" style="flex:1" value="-1">Take out 1</button><button id="put" style="flex:1" value="1">Add 1</button></div>
<label for="amount">Quantity</label>
<div class="quantity-stepper" style="display:grid;grid-template-columns:44px 72px 44px;gap:8px;margin-top:6px">
<button type="button" id="less" aria-label="Decrease quantity" style="padding:0;min-height:44px;font-size:1.25rem">−</button>
<input id="amount" type="number" inputmode="numeric" min="1" max="1000000" step="1" value="1" required style="text-align:center;appearance:textfield">
<button type="button" id="more" aria-label="Increase quantity" style="padding:0;min-height:44px;font-size:1.25rem">+</button>
</div>
<style>.quantity-stepper input::-webkit-inner-spin-button{appearance:none}</style>
</form>${servingNote(b)}<div class="metadata"><p>Frozen<br><strong>${esc(b.frozen_on||'Unknown')}</strong></p><p>Location<br><strong>${esc(locationPath(b)||'Not set')}</strong></p></div><p style="white-space:pre-wrap">${esc(b.notes)}</p><button id="edit">Edit details</button><div class="linkbox"><label>QR link for this batch<input id="batch-link" readonly value="${esc(link(b.id))}"></label><button id="copy">Copy QR link</button><small>Paste this link into your label app’s QR tool. Print the same code on every unit in this batch.</small></div></div>`;
 $('#back').onclick=()=>navigate(null);
 const amount = $('#amount');
 const take = $('#take');
 const put = $('#put');
 const less = $('#less');
 const more = $('#more');
 function updateAdjustmentButtons() {
   const quantity = amount.valueAsNumber;
   const valid = amount.validity.valid;
   take.textContent = valid ? `Take out ${quantity}` : 'Take out';
   put.textContent = valid ? `Add ${quantity}` : 'Add';
   take.disabled = !valid || quantity > b.quantity;
   put.disabled = !valid;
   less.disabled = quantity <= Number(amount.min);
   more.disabled = quantity >= Number(amount.max);
 }
 less.onclick = () => {
   if (busy) return;
   amount.stepDown();
   updateAdjustmentButtons();
 };
 more.onclick = () => {
   if (busy) return;
   amount.stepUp();
   updateAdjustmentButtons();
 };
 amount.addEventListener('input', updateAdjustmentButtons);
 updateAdjustmentButtons();
 $('#adjust').onsubmit = async e => {
   e.preventDefault();
   const button = e.submitter;
   if (busy || !button || button.disabled || !amount.validity.valid) return;
   amount.readOnly = true;
   try {
     await adjust(b.id, amount.valueAsNumber * Number(button.value));
   } finally {
     amount.readOnly = false;
   }
 };
 $('#edit').onclick=()=>editor(b);$('#copy').onclick=()=>action(async()=>{try{await navigator.clipboard.writeText(link(b.id));message('Batch link copied.');}catch{ $('#batch-link').focus();$('#batch-link').select();message('Select and copy the link above.');}});
}
function editor(b,id=''){
 editing=b;show('editor');const f=$('#batch-form');f.reset();
 $('#inventory-added')?.remove();
 if(b){
  const addedDate=document.createElement('p');
  addedDate.id='inventory-added';
  addedDate.className='wide muted';
  const created=b.created_at && new Date(b.created_at);
  const date=created && Number.isFinite(created.getTime()) ? created.toLocaleDateString('sv-SE') : 'Not recorded';
  addedDate.textContent='Added to inventory: '+date;
  $('#unknown-date').closest('label').after(addedDate);
 }
 const nameFromId=id.replace(/^(?:\d{8}-|existing-)/,'').replace(/-/g,' ');
 const name=nameFromId.replace(/\b[a-z]/g,letter=>letter.toUpperCase());
 for(const [key,val] of Object.entries(b||{id,name,frozen_on:today(),quantity:1,unit:'bags',portion:'',location:'',notes:''})){if(f.elements.namedItem(key)){const field=f.elements.namedItem(key);if(field.tagName==='SELECT'&&val)field.add(new Option(val,val));if(field.type==='checkbox'){field.checked=Boolean(val);continue;}field.value=val??'';}}
 manualCode=false;$('#unknown-date').checked=!f.elements.frozen_on.value;f.elements.frozen_on.disabled=$('#unknown-date').checked;f.elements.id.readOnly=!!b||!!id;formLocations();$('#legacy-location').hidden=!(b&&!b.freezer_name&&b.location);$('#legacy-location').textContent=b&&!b.freezer_name&&b.location?'Previous location: '+b.location+'. Choose its freezer and drawer below.':'';f.elements.quantity.disabled=!!b;$('#quantity-label').hidden=!!b;$('#form-kicker').textContent=b?'BATCH DETAILS':id?'NEW CODE · ADD FOOD':'NEW BATCH';$('#form-title').textContent=b?'Edit food':id?'This batch isn’t saved yet':'Add food';
}
$('#batch-form').elements.name.addEventListener('input',updateCode);
$('#batch-form').elements.frozen_on.addEventListener('input',()=>{$('#unknown-date').checked=!$('#batch-form').elements.frozen_on.value;});
$('#batch-form').elements.id.addEventListener('input',()=>{manualCode=true;});
$('#unknown-date').addEventListener('change',()=>{const f=$('#batch-form');f.elements.frozen_on.disabled=$('#unknown-date').checked;f.elements.frozen_on.value=$('#unknown-date').checked?'':today();});
$('#batch-form').onsubmit=e=>{e.preventDefault();action(async()=>{const f=$('#batch-form');const values=Object.fromEntries(new FormData(f));const id=values.id;if(!valid(id))throw new Error('Use lowercase letters, numbers and hyphens for the batch code.');check(await db.rpc('save_batch_v3',{p_easy_meal:f.elements.easy_meal.checked,p_serving_note:values.serving_note,p_id:id,p_name:values.name,p_quantity:editing?editing.quantity:Number(values.quantity),p_unit:values.unit,p_portion:values.portion,p_freezer_name:values.freezer_name,p_compartment:values.compartment||'',p_container:values.container||'',p_frozen_on:values.frozen_on||null,p_notes:values.notes,p_create:!editing}));await refresh();navigate(id);message('Batch saved.');});};
async function adjust(id,delta){if(!Number.isSafeInteger(delta)||delta===0)return;await action(async()=>{const request=crypto.randomUUID();check(await db.rpc('adjust_stock',{p_id:id,p_delta:delta,p_request:request}));localStorage.setItem('freezer-last-change',request);message(delta<0?`Took out ${-delta}.`:`Added ${delta}.`);addUndo(request);await refresh();route();});}
function addUndo(id){const button=document.createElement('button');button.textContent='Undo';button.onclick=()=>action(async()=>{check(await db.rpc('undo_stock',{p_request:id}));localStorage.removeItem('freezer-last-change');await refresh();route();message('Quantity change undone.');});$('#message').append(button);}
$('#cancel').onclick=()=>{if(editing)navigate(editing.id);else navigate(null);};$('#add').onclick=()=>editor(null);$('#refresh').onclick=()=>action(async()=>{await refresh();route();message('Inventory refreshed.');});for(const id of ['search','sort','empty'])$('#'+id).addEventListener(id==='search'?'input':'change',inventory);
$('#export').onclick=()=>{const blob=new Blob([JSON.stringify({exported_at:new Date().toISOString(),batches},null,2)],{type:'application/json'});const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=`freezer-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
let codeEmail;
$('#login-form').onsubmit = event => {
  event.preventDefault();
  action(async () => {
    const email = $('#email').value.trim();
    const password = $('#login-password');
    if (password && (event.submitter?.value === 'password' || (!event.submitter && password.value))) {
      if (!password.value) throw new Error('Enter your password, or choose Send sign-in email.');
      check(await db.auth.signInWithPassword({ email, password: password.value }));
      password.value = '';
      message('Signed in.');
      return;
    }
    check(await db.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: location.origin + location.pathname }
    }));
    codeEmail = email;
    $('#code-email').textContent = email;
    $('#email-code').value = '';
    $('#code-form').hidden = false;
    message('Check your email for sign-in instructions.');
    $('#email-code').focus();
  });
};
$('#code-form').onsubmit = event => {
  event.preventDefault();
  action(async () => {
    check(await db.auth.verifyOtp({
      email: codeEmail,
      token: $('#email-code').value.trim(),
      type: 'email'
    }));
    $('#code-form').reset();
    $('#code-form').hidden = true;
    codeEmail = undefined;
    message('Signed in.');
  });
};
const passwordSettings = $('#password-settings');
if (passwordSettings) {
  $('#password-settings-form').onsubmit = event => {
    event.preventDefault();
    action(async () => {
      check(await db.auth.updateUser({ password: $('#new-password').value }));
      event.target.reset();
      passwordSettings.open = false;
      message('Password saved.');
    });
  };
}
$('#signout').onclick=()=>action(async()=>{check(await db.auth.signOut());message('Signed out.');});
async function sessionChanged(session){const token=++generation;loaded=false;batches=[];$('#items').replaceChildren();$('#detail').replaceChildren();$('#signout').hidden=!session;if(passwordSettings){passwordSettings.hidden=true;passwordSettings.open=false;$('#password-settings-form').reset();}if(!session){show('login');return;}show('detail');$('#detail').textContent='Loading your inventory…';try{const allowed=check(await db.rpc('freezer_access'));if(token!==generation)return;if(!allowed)throw new Error('This email is not on the household list yet. Add it to freezer_members in Supabase.');await refresh();if(token!==generation)return;if(passwordSettings)passwordSettings.hidden=false;route();const last=localStorage.getItem('freezer-last-change');if(last){message('Your last quantity change can be undone.');addUndo(last);}}catch(e){if(token!==generation)return;loaded=false;show('detail');$('#detail').textContent='Inventory could not be loaded.';message(e.message,true);}}
// Keep database requests outside the auth callback to avoid client-lock deadlocks.
db.auth.onAuthStateChange((event,session)=>{if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))setTimeout(()=>sessionChanged(session),0);});
window.onpopstate=route;
window.addEventListener('focus',()=>{if(loaded&&!busy&&!$('#editor').hidden)return;if(loaded&&!busy)action(async()=>{await refresh();route();});});

for(const level of ['freezer','compartment','container'])$('#filter-'+level).addEventListener('change',()=>{
 if(level==='freezer'){$('#filter-compartment').value='';$('#filter-container').value='';}
 if(level==='compartment')$('#filter-container').value='';filterLocations();inventory();
});
for(const [key,label] of [['freezer_name','freezer'],['compartment','compartment'],['container','container']]){
 const field=$('#batch-form').elements.namedItem(key);
 field.addEventListener('change',()=>{const f=$('#batch-form').elements;if(key==='freezer_name'){f.compartment.value='';f.container.value='';}if(key==='compartment')f.container.value='';formLocations();});
 $('#new-'+label).onclick=()=>{const input=prompt('Name this '+(key==='freezer_name'?'freezer':key==='compartment'?'drawer / shelf / basket':'bag / box')+':');if(!input||!input.trim())return;const name=input.trim();if(name.length>100){message('Keep location names to 100 characters or fewer.',true);return;}if(![...field.options].some(o=>o.value===name))field.add(new Option(name,name));field.value=name;field.dispatchEvent(new Event('change'));};
}
