const SUPABASE_URL="https://qaesksvhbqtaqqttwixl.supabase.co";
const SUPABASE_KEY="sb_publishable_p6vqacd3GV4PO80VNd8pDg_ym7L7NE_w";
const supabase=window.supabase?.createClient ? window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY) : null;
const $=s=>document.querySelector(s);
let user=null,active=null,channel=null,filter="all",chats=[],authMode="login",authBusy=false;
function notice(t){const e=$("#toast");e.textContent=t;e.style.display="block";clearTimeout(notice.timer);notice.timer=setTimeout(()=>e.style.display="none",2800)}
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function showAuth(mode="login") {authMode=mode;$("#authModal").classList.remove("hidden");$("#authTitle").textContent=mode==="login"?"Selamat datang":"Buat akun XensApp";$("#authSubtitle").textContent=mode==="login"?"Masuk untuk melanjutkan percakapan.":"Daftar untuk mulai terhubung.";$("#nameField").classList.toggle("hidden",mode==="login");$("#authName").required=mode==="register";$("#authPassword").autocomplete=mode==="login"?"current-password":"new-password";$("#authSubmit").textContent=mode==="login"?"Masuk":"Buat akun";$("#authSwitch").textContent=mode==="login"?"Belum punya akun? Daftar":"Sudah punya akun? Masuk";$("#authError").textContent=""}
function closeAuth(){$("#authModal").classList.add("hidden")}
async function handleAuth(e){
 e.preventDefault();
 if(!supabase){$("#authError").textContent="Layanan login belum termuat. Muat ulang halaman dan coba lagi.";return;}
 if(authBusy)return;
 authBusy=true;
 const button=$("#authSubmit"), mode=authMode;
 button.disabled=true;
 button.textContent="Memproses...";
 $("#authError").textContent="";
 const email=$("#authEmail").value.trim(),password=$("#authPassword").value;
 try{
  let result;
  if(mode==="login"){
   result=await supabase.auth.signInWithPassword({email,password});
  }else{
   const display_name=$("#authName").value.trim();
   result=await supabase.auth.signUp({email,password,options:{data:{display_name}}});
  }
  if(result.error)throw result.error;
  if(mode==="register"&&!result.data.session){
   $("#authError").textContent="Pendaftaran berhasil. Cek email untuk verifikasi, lalu masuk.";
   return;
  }
  closeAuth();
  await syncSession();
  notice(mode==="login"?"Berhasil masuk.":"Akun berhasil dibuat.");
 }catch(err){
  $("#authError").textContent=err?.message||"Gagal menghubungi server. Coba lagi.";
 }finally{
  authBusy=false;
  button.disabled=false;
  button.textContent=authMode==="login"?"Masuk":"Buat akun";
 }
}
async function syncSession(){if(!supabase){$("#profile").textContent="Masuk";return}const {data,error}=await supabase.auth.getSession();if(error){notice(error.message);return}user=data.session?.user||null;$("#profile").textContent=user?"Keluar":"Masuk";if(user){await loadChats();await loadStatuses()}else{chats=[];renderChats();if(channel){await supabase.removeChannel(channel);channel=null}if(active){active=null;$("#conversation").classList.add("hidden")}}}
async function loadChats(){if(!user)return;const {data,error}=await supabase.from("conversation_members").select("conversation_id,conversations(id,kind,title,updated_at,conversation_members(user_id,profiles(id,display_name,avatar_url)))").eq("user_id",user.id);if(error){notice("Gagal memuat chat: "+error.message);return}chats=(data||[]).filter(row=>row.conversations).map(row=>{const c=row.conversations;const other=(c.conversation_members||[]).find(m=>m.user_id!==user.id)?.profiles;return {...c,name:c.kind==="group"?(c.title||"Grup"):(other?.display_name||"Chat")}});renderChats();subscribe()}
function renderChats(){const q=$("#search").value.toLowerCase();$("#chatList").innerHTML=chats.filter(c=>(filter==="all"||(filter==="groups"&&c.kind==="group"))&&c.name.toLowerCase().includes(q)).map(c=>'<button class="chat" data-id="'+c.id+'"><i>'+esc(c.name[0]||"X")+'</i><span><b>'+esc(c.name)+'</b><small>Percakapan XensApp</small></span><time>›</time></button>').join("")||'<div class="empty">Belum ada chat.<small>Tekan + untuk mulai percakapan.</small></div>';document.querySelectorAll(".chat").forEach(b=>b.onclick=()=>openChat(b.dataset.id))}
async function subscribe(){if(channel)await supabase.removeChannel(channel);channel=supabase.channel("xensapp-live-"+user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages"},async p=>{if(active===p.new.conversation_id)await loadMessages();if(chats.some(c=>c.id===p.new.conversation_id))await loadChats()}).subscribe()}
async function openChat(id){if(!user){showAuth();return}active=id;const c=chats.find(x=>x.id===id);$("#contactName").textContent=c?.name||"Chat";$("#contactAvatar").textContent=(c?.name||"X")[0];document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));$("#conversation").classList.remove("hidden");await loadMessages()}
async function loadMessages(){if(!active)return;const {data,error}=await supabase.from("messages").select("id,body,sender_id,created_at,deleted_at").eq("conversation_id",active).order("created_at");if(error){notice("Gagal memuat pesan: "+error.message);return}$("#messages").innerHTML=(data||[]).map(m=>'<div class="bubble '+(m.sender_id===user.id?"mine":"")+'">'+esc(m.deleted_at?"Pesan dihapus":m.body)+'</div>').join("");$("#messages").scrollTop=$("#messages").scrollHeight}
$("#authForm").addEventListener("submit",handleAuth);$("#authSwitch").onclick=()=>showAuth(authMode==="login"?"register":"login");$("#closeAuth").onclick=closeAuth;$("#authModal").addEventListener("click",e=>{if(e.target.id==="authModal")closeAuth()});
$("#profile").onclick=async()=>{if(user){await supabase.auth.signOut();await syncSession();notice("Kamu sudah keluar.")}else showAuth("login")};
$("#newChat").onclick=async()=>{if(!user){showAuth();return}const email=prompt("Masukkan email akun XensApp yang ingin diajak chat:");if(!email)return;const {data:users,error}=await supabase.rpc("find_user_by_email",{email_query:email});const found=users?.[0];if(error||!found){notice(error?.message||"Akun tidak ditemukan.");return}const existing=chats.find(c=>c.kind==="direct"&&c.conversation_members?.some?.(m=>m.user_id===found.id));const {data:conv,error:e}=await supabase.from("conversations").insert({kind:"direct",created_by:user.id}).select().single();if(e){notice(e.message);return}const members=await supabase.from("conversation_members").insert([{conversation_id:conv.id,user_id:user.id,role:"admin"},{conversation_id:conv.id,user_id:found.id}]);if(members.error){notice(members.error.message);return}await loadChats();openChat(conv.id)};
$("#composer").onsubmit=async e=>{e.preventDefault();const body=$("#message").value.trim();if(!body||!user||!active)return;const {error}=await supabase.from("messages").insert({conversation_id:active,sender_id:user.id,body});if(error)notice(error.message);else{$("#message").value="";await loadMessages()}};
$("#back").onclick=()=>{$("#conversation").classList.add("hidden");$("#chats").classList.add("active");document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active",x.dataset.page==="chats"));active=null};
$("#search").oninput=renderChats;document.querySelectorAll(".filters button").forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll(".filters button").forEach(x=>x.classList.toggle("active",x===b));renderChats()});
document.querySelectorAll("nav button").forEach(b=>b.onclick=()=>{if(!$("#conversation").classList.contains("hidden"))$("#conversation").classList.add("hidden");active=null;document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===b.dataset.page));if(b.dataset.page==="status"&&user)loadStatuses()});
$("#addStatus").onclick=async()=>{if(!user){showAuth();return}const text=prompt("Tulis status kamu:");if(!text?.trim())return;const {error}=await supabase.from("statuses").insert({user_id:user.id,text_content:text.trim(),media_type:"text"});if(error)notice(error.message);else{notice("Status berhasil dibagikan.");await loadStatuses()}};
async function loadStatuses(){if(!user)return;const {data,error}=await supabase.from("statuses").select("id,text_content,created_at,profiles(display_name)").gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false});if(error){notice("Gagal memuat status: "+error.message);return}$("#statusList").innerHTML=(data||[]).map(s=>'<div class="status"><i>'+esc((s.profiles?.display_name||"X")[0])+'</i><span><b>'+esc(s.profiles?.display_name||"Pengguna")+'</b><small>'+esc(s.text_content||"Pembaruan status")+'</small></span></div>').join("")||'<small>Belum ada status terbaru.</small>'}
if(supabase){supabase.auth.onAuthStateChange((event)=>{if(event==="SIGNED_IN"||event==="SIGNED_OUT"||event==="TOKEN_REFRESHED")setTimeout(syncSession,0)});syncSession();}else{console.error("Supabase client gagal dimuat.");}
