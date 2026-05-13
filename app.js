
/* OfisDesk Web Tam Sürüm - Supabase ortak veri yapısı
   Modüller: Login, Hukuk Bürosu, Muhasebe, Personel, İcra, Tahsilat, Admin, PDF/Excel Backend Köprüsü
*/

const state = {
  sb: null,
  session: null,
  profile: null,
  office: null,
  page: "dashboard",
  cache: {}
};

const cfg = window.OFISDESK_CONFIG || {};
const $ = (sel) => document.querySelector(sel);
const app = () => document.getElementById("app");

function money(v){ return new Intl.NumberFormat("tr-TR",{style:"currency",currency:"TRY"}).format(Number(v||0)); }
function dateTR(v){ if(!v) return ""; try{return new Date(v).toLocaleDateString("tr-TR")}catch{return v} }
function esc(s){ return String(s ?? "").replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
function uid(){ return Math.random().toString(16).slice(2) + Date.now().toString(16); }

function getConfig(){
  return {
    url: localStorage.getItem("OFISDESK_SUPABASE_URL") || cfg.SUPABASE_URL || "",
    key: localStorage.getItem("OFISDESK_SUPABASE_ANON_KEY") || cfg.SUPABASE_ANON_KEY || ""
  };
}
function saveConfig(url,key){
  localStorage.setItem("OFISDESK_SUPABASE_URL", url.trim());
  localStorage.setItem("OFISDESK_SUPABASE_ANON_KEY", key.trim());
}
function initClient(){
  const c = getConfig();
  if(!c.url || !c.key) return false;
  state.sb = window.supabase.createClient(c.url, c.key);
  return true;
}
function showError(msg){
  const el = $("#msg");
  if(el) el.innerHTML = `<div class="error">${esc(msg)}</div>`;
}
function showOk(msg){
  const el = $("#msg");
  if(el) el.innerHTML = `<div class="success">${esc(msg)}</div>`;
}

function renderConfig(){
  const c = getConfig();
  app().innerHTML = `
    <div class="auth-page">
      <div class="auth-card">
        <div class="brand"><div class="logo">OD</div><div><h1>OfisDesk Kurulum</h1><p>Supabase bağlantı bilgilerini gir.</p></div></div>
        <div id="msg"></div>
        <div class="field"><label>Supabase Project URL</label><input id="cfgUrl" value="${esc(c.url)}" placeholder="https://...supabase.co"></div>
        <div class="field"><label>Supabase Publishable / Anon Key</label><input id="cfgKey" value="${esc(c.key)}" placeholder="eyJ..."></div>
        <button class="btn" onclick="handleSaveConfig()">Kaydet ve Devam Et</button>
      </div>
    </div>`;
}
window.handleSaveConfig = function(){
  const url = $("#cfgUrl").value, key = $("#cfgKey").value;
  if(!url || !key) return showError("URL ve key zorunlu.");
  saveConfig(url,key);
  initClient();
  boot();
}

function renderAuth(){
  app().innerHTML = `
    <div class="auth-page">
      <div class="auth-card">
        <div class="brand"><div class="logo">OD</div><div><h1>OfisDesk</h1><p>Web giriş paneli</p></div></div>
        <div id="msg"></div>
        <div class="field"><label>E-posta veya kullanıcı adı</label><input id="loginId" autocomplete="username"></div>
        <div class="field"><label>Şifre</label><input id="password" type="password" autocomplete="current-password"></div>
        <button class="btn" onclick="login()">Giriş Yap</button>
        <button class="btn secondary" style="margin-left:8px" onclick="renderConfig()">Bağlantı Ayarları</button>
      </div>
    </div>`;
}
async function findEmailByUsername(loginId){
  if(loginId.includes("@")) return loginId;
  const {data,error} = await state.sb.from("profiles").select("email").eq("username", loginId).limit(1);
  if(error) throw error;
  if(!data || !data.length || !data[0].email) throw new Error("Kullanıcı adı bulunamadı veya e-posta alanı boş.");
  return data[0].email;
}
window.login = async function(){
  try{
    const loginId = $("#loginId").value.trim();
    const password = $("#password").value;
    const email = await findEmailByUsername(loginId);
    const {data,error} = await state.sb.auth.signInWithPassword({email,password});
    if(error) throw error;
    state.session = data.session;
    await loadProfile();
    renderShell();
  }catch(e){ showError(e.message || e); }
}
window.logout = async function(){
  await state.sb.auth.signOut();
  state.session = null; state.profile = null; state.office = null;
  renderAuth();
}

async function loadProfile(){
  const {data:{session}} = await state.sb.auth.getSession();
  state.session = session;
  if(!session) return null;
  const uid = session.user.id;
  const {data,error} = await state.sb.from("profiles")
    .select("id,email,username,full_name,role,is_active,office_id,law_office_id,license_expires_at,mp_access")
    .eq("id",uid).maybeSingle();
  if(error) throw error;
  if(!data) throw new Error("Profil bulunamadı.");
  if(data.is_active === false) throw new Error("Bu kullanıcı pasif görünüyor.");
  state.profile = data;
  const officeId = data.office_id || data.law_office_id;
  if(officeId){
    let q = await state.sb.from("law_offices").select("*").eq("id",officeId).maybeSingle();
    if(!q.error && q.data) state.office = q.data;
    else {
      q = await state.sb.from("offices").select("*").eq("id",officeId).maybeSingle();
      if(!q.error) state.office = q.data;
    }
  }
  return data;
}
function officeId(){ return state.profile?.office_id || state.profile?.law_office_id || state.office?.id || null; }
function isAdmin(){ return ["admin","kurucu","super_admin"].includes(String(state.profile?.role||"").toLowerCase()); }

function renderShell(){
  const p = state.profile || {};
  const o = state.office || {};
  app().innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand"><div class="logo">OD</div><div><h2>OfisDesk</h2><small>Web Tam Sürüm</small></div></div>
        <div class="office-box">
          <strong>${esc(o.name || "Büro bağlı değil")}</strong><br>
          <small>${esc(p.full_name || p.username || p.email || "")}</small><br>
          <span class="badge">${esc(p.role || "user")}</span>
        </div>
        <nav class="nav">
          ${navBtn("dashboard","Genel Bakış")}
          ${navBtn("accounting","Muhasebe")}
          ${navBtn("personnel","Personel")}
          ${navBtn("enforcement","İcra Dosyaları")}
          ${navBtn("collections","Tahsilat Kayıtları")}
          ${navBtn("pdf","PDF / Excel")}
          ${isAdmin()?navBtn("admin","Admin Panel"):""}
        </nav>
        <button class="btn secondary" onclick="logout()">Çıkış</button>
      </aside>
      <main class="main">
        <div class="topbar"><div><h1 id="pageTitle"></h1><p id="pageSub"></p></div><div id="topActions"></div></div>
        <div id="msg"></div>
        <section id="content"></section>
      </main>
    </div>`;
  go(state.page || "dashboard");
}
function navBtn(id,label){ return `<button id="nav-${id}" onclick="go('${id}')">${label}</button>`; }
window.go = async function(page){
  state.page = page;
  document.querySelectorAll(".nav button").forEach(b=>b.classList.remove("active"));
  const n = $("#nav-"+page); if(n) n.classList.add("active");
  const map = {
    dashboard: renderDashboard,
    accounting: renderAccounting,
    personnel: renderPersonnel,
    enforcement: renderEnforcement,
    collections: renderCollections,
    pdf: renderPdf,
    admin: renderAdmin
  };
  await (map[page] || renderDashboard)();
}

function setTitle(t,s="",actions=""){ $("#pageTitle").textContent=t; $("#pageSub").textContent=s; $("#topActions").innerHTML=actions; }
async function renderDashboard(){
  setTitle("Genel Bakış","Masaüstü ve web ortak Supabase verileri");
  const oid = officeId();
  const [acc, per, enf, col] = await Promise.all([
    safeSelect("accounting_records","id,amount,entry_kind", oid),
    safeSelect("office_personnel_data","id,data_key,payload", oid),
    safeSelect("enforcement_files","id", oid),
    safeSelect("collection_records","id,amount", oid)
  ]);
  const totalIn = (acc||[]).filter(x=>String(x.entry_kind||"").toLowerCase().includes("istenen")).reduce((a,b)=>a+Number(b.amount||0),0);
  const totalOut = (acc||[]).filter(x=>!String(x.entry_kind||"").toLowerCase().includes("istenen")).reduce((a,b)=>a+Number(b.amount||0),0);
  const personnelPayload = (per||[]).find(x=>x.data_key==="records")?.payload || [];
  $("#content").innerHTML = `
    <div class="grid">
      <div class="stat"><span>Muhasebe Gelir</span><strong>${money(totalIn)}</strong></div>
      <div class="stat"><span>Muhasebe Gider/UYAP</span><strong>${money(totalOut)}</strong></div>
      <div class="stat"><span>Personel</span><strong>${Array.isArray(personnelPayload)?personnelPayload.length:0}</strong></div>
      <div class="stat"><span>Tahsilat Kayıtları</span><strong>${(col||[]).length}</strong></div>
    </div>
    <div class="card"><h2>Durum</h2><p>Web arayüzü mevcut Supabase tablolarına bağlıdır. PDF/Excel işlemleri backend servisine bağlanınca bu ekrandan kullanılacaktır.</p></div>`;
}

async function safeSelect(table, select, oid){
  try{
    let q = state.sb.from(table).select(select);
    if(oid){
      if(table==="office_personnel_data") q = q.eq("office_id", oid);
      else q = q.or(`office_id.eq.${oid},law_office_id.eq.${oid}`);
    }
    const {data,error}=await q;
    if(error) return [];
    return data||[];
  }catch{return [];}
}

async function renderAccounting(){
  setTitle("Muhasebe","Kurum, ücret ve UYAP kayıtları", `<button class="btn" onclick="showAccountingForm()">Yeni Kayıt</button>`);
  await loadAccounting();
}
async function loadAccounting(){
  const oid=officeId();
  let q=state.sb.from("accounting_records").select("*").order("record_date",{ascending:false});
  if(oid) q=q.or(`office_id.eq.${oid},law_office_id.eq.${oid}`);
  const {data,error}=await q;
  if(error) return $("#content").innerHTML=`<div class="error">${esc(error.message)}</div>`;
  state.cache.accounting=data||[];
  $("#content").innerHTML = `
    <div id="formHost"></div>
    <div class="table-wrap"><table><thead><tr><th>Tarih</th><th>Tür</th><th>Kurum</th><th>Tutar</th><th>Açıklama</th><th></th></tr></thead>
    <tbody>${(data||[]).map(r=>`
      <tr><td>${dateTR(r.record_date||r.created_at)}</td><td>${esc(r.entry_kind||r.record_type||"")}</td><td>${esc(r.institution_name||"")}</td><td>${money(r.amount)}</td><td>${esc(r.description||"")}</td>
      <td class="actions"><button class="btn danger" onclick="deleteRow('accounting_records','${r.id}','accounting')">Sil</button></td></tr>`).join("")}</tbody></table></div>`;
}
window.showAccountingForm = async function(){
  const inst = await safeSelect("accounting_institutions","id,name",officeId());
  $("#formHost").innerHTML=`
    <div class="card"><h3>Yeni Muhasebe Kaydı</h3>
      <div class="form-grid">
        <div class="field"><label>Tarih</label><input id="a_date" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
        <div class="field"><label>Tür</label><select id="a_kind"><option>Kurumdan istenen ücret</option><option>Harcanan ücret</option><option>Uyap'a Yatan Ücret</option><option>GENEL UYAP</option></select></div>
        <div class="field"><label>Kurum</label><input id="a_inst" list="instList"><datalist id="instList">${inst.map(i=>`<option value="${esc(i.name)}">`).join("")}</datalist></div>
        <div class="field"><label>Tutar</label><input id="a_amount" type="number" step="0.01"></div>
        <div class="field"><label>Açıklama</label><input id="a_desc"></div>
      </div>
      <button class="btn" onclick="saveAccounting()">Kaydet</button> <button class="btn secondary" onclick="$('#formHost').innerHTML=''">Vazgeç</button>
    </div>`;
}
async function ensureInstitution(name){
  name=(name||"GENEL").trim().toUpperCase();
  const oid=officeId();
  let {data}=await state.sb.from("accounting_institutions").select("*").eq("name",name).eq("office_id",oid).limit(1);
  if(data&&data[0]) return data[0];
  let ins={name,office_id:oid,is_active:true,created_by:state.profile.id};
  let r=await state.sb.from("accounting_institutions").insert(ins).select().single();
  if(r.error) return {id:null,name};
  return r.data;
}
window.saveAccounting = async function(){
  try{
    const inst=await ensureInstitution($("#a_inst").value);
    const payload={office_id:officeId(), record_date:$("#a_date").value, entry_kind:$("#a_kind").value, record_type:$("#a_kind").value, institution_id:inst.id, institution_name:inst.name, amount:Number($("#a_amount").value||0), description:$("#a_desc").value, created_by:state.profile.id};
    const {error}=await state.sb.from("accounting_records").insert(payload);
    if(error) throw error;
    showOk("Kayıt eklendi."); await renderAccounting();
  }catch(e){showError(e.message||e)}
}

async function renderPersonnel(){
  setTitle("Personel","office_personnel_data kayıtları", `<button class="btn" onclick="showPersonnelForm()">Yeni Personel</button>`);
  const rec = await getPersonnelData("records");
  $("#content").innerHTML = `
    <div id="formHost"></div>
    <div class="table-wrap"><table><thead><tr><th>Ad Soyad</th><th>Telefon</th><th>Görev</th><th>Maaş</th><th>Not</th><th></th></tr></thead>
    <tbody>${rec.map((r,i)=>`<tr><td>${esc(r.name||r.full_name||r.ad_soyad||"")}</td><td>${esc(r.phone||"")}</td><td>${esc(r.position||r.role||"")}</td><td>${money(r.salary||0)}</td><td>${esc(r.note||"")}</td><td><button class="btn danger" onclick="deletePersonnel(${i})">Sil</button></td></tr>`).join("")}</tbody></table></div>`;
}
async function getPersonnelData(key){
  const {data,error}=await state.sb.from("office_personnel_data").select("*").eq("office_id",officeId()).eq("data_key",key).maybeSingle();
  if(error || !data) return [];
  return Array.isArray(data.payload)?data.payload:[];
}
async function setPersonnelData(key,payload){
  const row={office_id:officeId(),data_key:key,payload,updated_by:state.profile.id,updated_at:new Date().toISOString()};
  const {error}=await state.sb.from("office_personnel_data").upsert(row,{onConflict:"office_id,data_key"});
  if(error) throw error;
}
window.showPersonnelForm=function(){
  $("#formHost").innerHTML=`
    <div class="card"><h3>Yeni Personel</h3><div class="form-grid">
      <div class="field"><label>Ad Soyad</label><input id="p_name"></div>
      <div class="field"><label>Telefon</label><input id="p_phone"></div>
      <div class="field"><label>Görev</label><input id="p_pos"></div>
      <div class="field"><label>Maaş</label><input id="p_salary" type="number"></div>
      <div class="field"><label>Not</label><input id="p_note"></div>
    </div><button class="btn" onclick="savePersonnel()">Kaydet</button></div>`;
}
window.savePersonnel=async function(){
  try{
    const arr=await getPersonnelData("records");
    arr.push({id:"per_"+uid(),name:$("#p_name").value,phone:$("#p_phone").value,position:$("#p_pos").value,salary:Number($("#p_salary").value||0),note:$("#p_note").value,created_at:new Date().toISOString()});
    await setPersonnelData("records",arr); await renderPersonnel();
  }catch(e){showError(e.message||e)}
}
window.deletePersonnel=async function(i){
  if(!confirm("Personel silinsin mi?")) return;
  const arr=await getPersonnelData("records"); arr.splice(i,1); await setPersonnelData("records",arr); await renderPersonnel();
}

async function renderEnforcement(){
  setTitle("İcra Dosyaları","Dosya takip kayıtları", `<button class="btn" onclick="showEnforcementForm()">Yeni Dosya</button>`);
  let q=state.sb.from("enforcement_files").select("*").order("created_at",{ascending:false});
  if(officeId()) q=q.or(`office_id.eq.${officeId()},law_office_id.eq.${officeId()}`);
  const {data,error}=await q;
  if(error) return $("#content").innerHTML=`<div class="error">${esc(error.message)}</div>`;
  $("#content").innerHTML=`
    <div id="formHost"></div>
    <div class="table-wrap"><table><thead><tr><th>İcra Dairesi</th><th>Yıl</th><th>No</th><th>Borçlu</th><th>Alacaklı</th><th>Durum</th><th></th></tr></thead>
    <tbody>${(data||[]).map(r=>`<tr><td>${esc(r.enforcement_office||"")}</td><td>${esc(r.file_year||"")}</td><td>${esc(r.file_number||"")}</td><td>${esc(r.debtor_name||"")}</td><td>${esc(r.creditor_name||"")}</td><td>${esc(r.status||"")}</td><td><button class="btn danger" onclick="deleteRow('enforcement_files','${r.id}','enforcement')">Sil</button></td></tr>`).join("")}</tbody></table></div>`;
}
window.showEnforcementForm=function(){
  $("#formHost").innerHTML=`<div class="card"><h3>Yeni İcra Dosyası</h3><div class="form-grid">
    <div class="field"><label>İcra Dairesi</label><input id="e_office"></div><div class="field"><label>Yıl</label><input id="e_year"></div><div class="field"><label>No</label><input id="e_no"></div>
    <div class="field"><label>Borçlu</label><input id="e_debtor"></div><div class="field"><label>Alacaklı</label><input id="e_creditor"></div><div class="field"><label>Durum</label><input id="e_status"></div>
  </div><button class="btn" onclick="saveEnforcement()">Kaydet</button></div>`;
}
window.saveEnforcement=async function(){
  try{
    const payload={office_id:officeId(),enforcement_office:$("#e_office").value,file_year:$("#e_year").value,file_number:$("#e_no").value,debtor_name:$("#e_debtor").value,creditor_name:$("#e_creditor").value,status:$("#e_status").value,created_by:state.profile.id};
    const {error}=await state.sb.from("enforcement_files").insert(payload); if(error) throw error; await renderEnforcement();
  }catch(e){showError(e.message||e)}
}

async function renderCollections(){
  setTitle("Tahsilat Kayıtları","Tahsilat ve harç kayıtları", `<button class="btn" onclick="showCollectionForm()">Yeni Tahsilat</button>`);
  let q=state.sb.from("collection_records").select("*").order("created_at",{ascending:false});
  if(officeId()) q=q.or(`office_id.eq.${officeId()},law_office_id.eq.${officeId()}`);
  const {data,error}=await q;
  if(error) return $("#content").innerHTML=`<div class="error">${esc(error.message)}</div>`;
  $("#content").innerHTML=`
    <div id="formHost"></div>
    <div class="table-wrap"><table><thead><tr><th>Tarih</th><th>İcra Dairesi</th><th>Dosya</th><th>Borçlu</th><th>Alacaklı</th><th>Tahsil Harcı</th><th>Cezaevi Harcı</th><th>Tutar</th><th></th></tr></thead>
    <tbody>${(data||[]).map(r=>`<tr><td>${dateTR(r.collection_date||r.created_at)}</td><td>${esc(r.enforcement_office||"")}</td><td>${esc((r.file_year||"")+"/"+(r.file_number||""))}</td><td>${esc(r.debtor_name||"")}</td><td>${esc(r.creditor_name||"")}</td><td>${money(r.collection_fee)}</td><td>${money(r.prison_fee)}</td><td>${money(r.amount)}</td><td><button class="btn danger" onclick="deleteRow('collection_records','${r.id}','collections')">Sil</button></td></tr>`).join("")}</tbody></table></div>`;
}
window.showCollectionForm=function(){
  $("#formHost").innerHTML=`<div class="card"><h3>Yeni Tahsilat</h3><div class="form-grid">
    <div class="field"><label>TAH. Tarihi</label><input id="c_date" type="date" value="${new Date().toISOString().slice(0,10)}"></div><div class="field"><label>İcra Dairesi</label><input id="c_office"></div>
    <div class="field"><label>Yıl</label><input id="c_year"></div><div class="field"><label>No</label><input id="c_no"></div><div class="field"><label>Borçlu</label><input id="c_debtor"></div><div class="field"><label>Alacaklı</label><input id="c_creditor"></div>
    <div class="field"><label>Tahsil Harcı</label><input id="c_fee" type="number" step="0.01"></div><div class="field"><label>Cezaevi Harcı</label><input id="c_prison" type="number" step="0.01"></div><div class="field"><label>Tutar</label><input id="c_amount" type="number" step="0.01"></div>
  </div><button class="btn" onclick="saveCollection()">Kaydet</button></div>`;
}
window.saveCollection=async function(){
  try{
    const payload={office_id:officeId(),collection_date:$("#c_date").value,enforcement_office:$("#c_office").value,file_year:$("#c_year").value,file_number:$("#c_no").value,debtor_name:$("#c_debtor").value,creditor_name:$("#c_creditor").value,collection_fee:Number($("#c_fee").value||0),prison_fee:Number($("#c_prison").value||0),amount:Number($("#c_amount").value||0),created_by:state.profile.id};
    const {error}=await state.sb.from("collection_records").insert(payload); if(error) throw error; await renderCollections();
  }catch(e){showError(e.message||e)}
}

function renderPdf(){
  setTitle("PDF / Excel","Backend API bağlantısı gerekir");
  $("#content").innerHTML=`
    <div class="card">
      <h2>PDF/Excel Motoru</h2>
      <p>Tarayıcı, masaüstündeki pdfplumber/openpyxl motorunu doğrudan çalıştıramaz. Bu bölüm backend servisine bağlanır.</p>
      <div class="field"><label>Backend API URL</label><input id="apiUrl" value="${esc(localStorage.getItem("OFISDESK_BACKEND_URL")||"")}"></div>
      <button class="btn" onclick="localStorage.setItem('OFISDESK_BACKEND_URL',$('#apiUrl').value);showOk('Backend adresi kaydedildi.')">Kaydet</button>
      <hr>
      <div class="field"><label>PDF/Excel Dosyası</label><input id="fileUpload" type="file" multiple></div>
      <button class="btn" onclick="uploadJob('tahsilat_pdf_excel')">Tahsilat PDF/Excel İşle</button>
      <button class="btn secondary" onclick="uploadJob('pdf_merge')">PDF Birleştir</button>
    </div>`;
}
window.uploadJob=async function(type){
  showError("Bu işlem için backend servisini Railway/Render üzerinde yayına almak gerekir. Paket içinde backend-pdf-excel klasörü hazırlandı.");
}

async function renderAdmin(){
  if(!isAdmin()) return $("#content").innerHTML=`<div class="error">Yetkiniz yok.</div>`;
  setTitle("Admin Panel","Kullanıcılar ve hukuk büroları");
  const [users, offices] = await Promise.all([
    state.sb.from("profiles").select("*").order("created_at",{ascending:false}),
    state.sb.from("law_offices").select("*").order("created_at",{ascending:false})
  ]);
  $("#content").innerHTML=`
    <div class="card"><h2>Hukuk Büroları</h2><div class="table-wrap"><table><thead><tr><th>Ad</th><th>Aktif</th><th>ID</th></tr></thead><tbody>${(offices.data||[]).map(o=>`<tr><td>${esc(o.name)}</td><td>${o.is_active}</td><td>${esc(o.id)}</td></tr>`).join("")}</tbody></table></div></div>
    <div class="card"><h2>Kullanıcılar</h2><div class="table-wrap"><table><thead><tr><th>Kullanıcı</th><th>Ad</th><th>Rol</th><th>Aktif</th><th>Office ID</th></tr></thead><tbody>${(users.data||[]).map(u=>`<tr><td>${esc(u.username||u.email)}</td><td>${esc(u.full_name||"")}</td><td>${esc(u.role||"")}</td><td>${u.is_active}</td><td>${esc(u.office_id||u.law_office_id||"")}</td></tr>`).join("")}</tbody></table></div></div>`;
}

window.deleteRow=async function(table,id,page){
  if(!confirm("Kayıt silinsin mi?")) return;
  const {error}=await state.sb.from(table).delete().eq("id",id);
  if(error) return showError(error.message);
  await go(page);
}

async function boot(){
  if(!initClient()) return renderConfig();
  try{
    const {data:{session}}=await state.sb.auth.getSession();
    if(!session) return renderAuth();
    await loadProfile();
    renderShell();
  }catch(e){
    renderAuth();
    setTimeout(()=>showError(e.message||e), 50);
  }
}
boot();
