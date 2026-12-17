const SUPABASE_URL="https://qaesksvhbqtaqqttwixl.supabase.co";
const SUPABASE_KEY="sb_publishable_p6vqacd3GV4PO80VNd8pDg_ym7LNE_w";
const supabase=window.supabase?.createClient ? window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY) : null;
const $=s=>document.querySelector(s);
let user=null,active=null,channel=null,channelUserId=null,filter="all",chats=[],authMode="login",authBusy=false,authInitialized=false,activeAccessToken=null,authReadyResolve=null,directChatBusy=false,messageSending=false;
const authReady=new Promise(resolve=>{authReadyResolve=resolve});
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
  await syncSession(result.data.session,true);
  notice(mode==="login"?"Berhasil masuk.":"Akun berhasil dibuat.");
 }catch(err){
  $("#authError").textContent=err?.message||"Gagal menghubungi server. Coba lagi.";
 }finally{
  authBusy=false;
  button.disabled=false;
  button.textContent=authMode==="login"?"Masuk":"Buat akun";
 }
}
async function syncSession(session,supplied=false){
 if(!supabase){user=null;$("#profile").textContent="Masuk";authInitialized=true;authReadyResolve?.();return}
 let current=session;
 if(!supplied){
  const {data,error}=await supabase.auth.getSession();
  if(error){notice("Gagal memulihkan sesi: "+error.message);authInitialized=true;authReadyResolve?.();return}
  current=data.session;
 }
 const nextUser=current?.user||null;
 const previousId=user?.id||null;
 const nextId=nextUser?.id||null;
 const identityChanged=previousId!==nextId;
 const token=current?.access_token||null;
 const tokenChanged=activeAccessToken!==token;
 if(!identityChanged&&!tokenChanged){if(!authInitialized){authInitialized=true;authReadyResolve?.()}return}
 activeAccessToken=token;user=nextUser;$("#profile").textContent=user?"Keluar":"Masuk";
 if(!authInitialized){authInitialized=true;authReadyResolve?.()}
 if(!identityChanged)return;
 if(user){await loadChats();if(user?.id!==nextId)return;await loadStatuses()}
 else{
  chats=[];renderChats();
  if(channel){const oldChannel=channel;channel=null;channelUserId=null;await supabase.removeChannel(oldChannel)}
  active=null;$("#conversation").classList.add("hidden");$("#newChatModal").classList.add("hidden");
 }
}
async function loadChats(){
 if(!user||!supabase)return;
 const uid=user.id;
 const {data:mine,error}=await supabase.from("conversation_members").select("conversation_id,last_read_at").eq("user_id",uid);
 if(user?.id!==uid)return;
 if(error){notice("Gagal memuat chat: "+error.message);return}
 const ids=(mine||[]).map(x=>x.conversation_id);
 if(!ids.length){chats=[];renderChats();await subscribe();return}
 const [{data:convs,error:ce},{data:members,error:me}]=await Promise.all([
  supabase.from("conversations").select("id,kind,title,updated_at").in("id",ids).order("updated_at",{ascending:false}),
  supabase.from("conversation_members").select("conversation_id,user_id,last_read_at").in("conversation_id",ids)
 ]);
 if(user?.id!==uid)return;
 if(ce||me){notice("Gagal memuat daftar percakapan: "+(ce?.message||me?.message||"unknown error"));return}
 const userIds=[...new Set((members||[]).map(m=>m.user_id))];
 const {data:profiles,error:pe}=await supabase.from("profiles").select("id,display_name,avatar_url").in("id",userIds);
 if(user?.id!==uid)return;
 if(pe){notice("Gagal memuat profil kontak: "+pe.message);return}
 const {data:latest,error:le}=await supabase.rpc("get_latest_conversation_messages");
 if(user?.id!==uid)return;
 if(le){notice("Gagal memuat ringkasan pesan: "+le.message);return}
 const profileMap=new Map((profiles||[]).map(p=>[p.id,p]));
 const latestMap=new Map((latest||[]).map(m=>[m.conversation_id,m]));
 chats=(convs||[]).map(c=>{
  const cm=(members||[]).filter(m=>m.conversation_id===c.id);
  const own=cm.find(m=>m.user_id===uid);
  const other=cm.find(m=>m.user_id!==uid);
  const p=other?profileMap.get(other.user_id):null;
  const last=latestMap.get(c.id);
  return {...c,members:cm,otherUserId:other?.user_id||null,name:c.kind==="group"?(c.title||"Grup"):(p?.display_name||"Chat"),unread:!!(last&&last.sender_id!==uid&&(!own?.last_read_at||new Date(last.created_at)>new Date(own.last_read_at))),lastMessage:last||null};
 });
 renderChats();
 await subscribe();
}
function renderChats(){const q=$("#search").value.toLowerCase();$("#chatList").innerHTML=chats.filter(c=>(filter==="all"||(filter==="groups"&&c.kind==="group")||(filter==="unread"&&c.unread))&&c.name.toLowerCase().includes(q)).map(c=>'<button class="chat" data-id="'+c.id+'"><i>'+esc(c.name[0]||"X")+'</i><span><b>'+esc(c.name)+'</b><small>Percakapan XensApp</small></span><time>›</time></button>').join("")||'<div class="empty">Belum ada chat.<small>Tekan + untuk mulai percakapan.</small></div>';document.querySelectorAll(".chat").forEach(b=>b.onclick=()=>openChat(b.dataset.id))}
async function subscribe(){
 if(!user||!supabase)return;
 const uid=user.id;
 if(channel&&channelUserId===uid)return;
 if(channel){const oldChannel=channel;channel=null;channelUserId=null;await supabase.removeChannel(oldChannel)}
 channelUserId=uid;
 channel=supabase.channel("xensapp-live-"+uid)
  .on("postgres_changes",{event:"*",schema:"public",table:"messages"},async payload=>{
   if(user?.id!==uid)return;
   const conversationId=payload.new?.conversation_id||payload.old?.conversation_id;
   if(active===conversationId)await loadMessages();
   if(chats.some(c=>c.id===conversationId))await loadChats();
  })
  .on("postgres_changes",{event:"*",schema:"public",table:"statuses"},async()=>{
   if(user?.id===uid)await loadStatuses();
  })
  .subscribe(status=>{
   if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")notice("Koneksi realtime terputus. Coba muat ulang.");
  });
}
async function openChat(id){if(!user){showAuth();return}active=id;const c=chats.find(x=>x.id===id);$("#contactName").textContent=c?.name||"Chat";$("#contactAvatar").textContent=(c?.name||"X")[0];document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));$("#conversation").classList.remove("hidden");await supabase.from("conversation_members").update({last_read_at:new Date().toISOString()}).eq("conversation_id",id).eq("user_id",user.id);await loadMessages();await loadChats()}
async function loadMessages(){
 const conversationId=active,uid=user?.id;
 if(!conversationId||!uid||!supabase)return;
 const {data,error}=await supabase.from("messages").select("id,body,sender_id,created_at,deleted_at").eq("conversation_id",conversationId).order("created_at",{ascending:false}).limit(500);
 if(user?.id!==uid||active!==conversationId)return;
 if(error){notice("Gagal memuat pesan: "+error.message);return}
 const rows=(data||[]).reverse();
 $("#messages").innerHTML=rows.map(m=>'<div class="bubble '+(m.sender_id===uid?"mine":"")+'">'+esc(m.deleted_at?"Pesan dihapus":m.body||"")+'</div>').join("");
 $("#messages").scrollTop=$("#messages").scrollHeight;
}
$("#authForm").addEventListener("submit",handleAuth);window.XensShowAuth=showAuth;window.XensCloseAuth=closeAuth;window.XensToggleAuth=()=>showAuth(authMode==="login"?"register":"login");$("#authModal").addEventListener("click",e=>{if(e.target.id==="authModal")closeAuth()});
function closeNewChat(){contactSearchVersion++;$("#newChatModal").classList.add("hidden");$("#contactSearch").value="";$("#contactResults").innerHTML='<div class="contact-hint">Ketik minimal 2 karakter untuk mencari.</div>'}
async function openNewChat(){
 if(!supabase){notice("Layanan login belum termuat. Muat ulang halaman.");showAuth("login");return}
 if(!authInitialized)await authReady;
 if(!user){
  const {data,error}=await supabase.auth.getSession();
  if(error){notice("Gagal memeriksa sesi: "+error.message);showAuth("login");return}
  if(data.session)await syncSession(data.session,true);
 }
 if(!user){showAuth("login");return}
 $("#authModal").classList.add("hidden");
 $("#newChatModal").classList.remove("hidden");
 $("#contactSearch").focus();
}
let contactSearchTimer=null,contactSearchVersion=0;
async function searchContacts(query){
 const version=++contactSearchVersion,box=$("#contactResults");
 if(query.length<2){box.innerHTML='<div class="contact-hint">Ketik minimal 2 karakter untuk mencari.</div>';return}
 box.innerHTML='<div class="contact-hint">Mencari kontak...</div>';
 const {data,error}=await supabase.rpc("search_xensapp_users",{search_query:query});
 if(version!==contactSearchVersion)return;
 if(error){box.innerHTML='<div class="contact-hint">Pencarian gagal: '+esc(error.message)+'</div>';return}
 if(!data?.length){box.innerHTML='<div class="contact-hint">Orang tidak ditemukan.</div>';return}
 box.innerHTML=data.map(p=>'<button class="contact-result" type="button" data-user-id="'+esc(p.id)+'"><i>'+esc((p.display_name||p.username||"X").charAt(0).toUpperCase())+'</i><span><b>'+esc(p.display_name||"Pengguna XensApp")+'</b><small>'+esc(p.username?"@"+p.username:"Pengguna XensApp")+'</small></span><strong>Chat</strong></button>').join("");
 box.querySelectorAll(".contact-result").forEach(button=>button.addEventListener("click",()=>startDirectChat(data.find(p=>p.id===button.dataset.userId))));
}
async function startDirectChat(found){
 if(!found||!user||directChatBusy)return;
 directChatBusy=true;
 $("#contactResults").innerHTML='<div class="contact-hint">Membuka percakapan...</div>';
 try{
  const {data:conversationId,error}=await supabase.rpc("get_or_create_direct_conversation",{other_user_id:found.id});
  if(error||!conversationId)throw error||new Error("ID percakapan tidak diterima.");
  closeNewChat();
  await loadChats();
  if(user)await openChat(conversationId);
 }catch(error){
  notice("Gagal membuka chat: "+(error?.message||"Coba lagi."));
  $("#contactResults").innerHTML='<div class="contact-hint">Gagal membuat percakapan. Coba lagi.</div>';
 }finally{directChatBusy=false}
}
$("#newChatModal").addEventListener("click",e=>{if(e.target.id==="newChatModal")closeNewChat()});
$("#closeNewChat").addEventListener("click",closeNewChat);
$("#contactSearch").addEventListener("input",e=>{contactSearchVersion++;clearTimeout(contactSearchTimer);const value=e.target.value.trim();contactSearchTimer=setTimeout(()=>searchContacts(value),300)});
window.XensHeaderAction=async function(action){
 if(action==="profile"){
  if(!user){showAuth("login");return}
  const {error}=await supabase.auth.signOut();
  if(error){notice("Gagal keluar: "+error.message);return}
  await syncSession(null,true);
  notice("Kamu sudah keluar.");
  return;
 }
 if(action==="newChat"){await openNewChat();return}
 if(!user)showAuth("login");
};
$("#composer").onsubmit=async e=>{
 e.preventDefault();
 const body=$("#message").value.trim(),uid=user?.id,conversationId=active,sendButton=$("#composer button");
 if(!body||!uid||!conversationId||messageSending)return;
 messageSending=true;sendButton.disabled=true;
 try{
  const {error}=await supabase.from("messages").insert({conversation_id:conversationId,sender_id:uid,body});
  if(error)throw error;
  $("#message").value="";
  await loadMessages();
  await loadChats();
 }catch(error){notice("Pesan gagal dikirim: "+(error?.message||"Coba lagi."))}
 finally{messageSending=false;sendButton.disabled=false}
};
$("#back").onclick=()=>{$("#conversation").classList.add("hidden");$("#chats").classList.add("active");document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active",x.dataset.page==="chats"));active=null};
$("#search").oninput=renderChats;document.querySelectorAll(".filters button").forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll(".filters button").forEach(x=>x.classList.toggle("active",x===b));renderChats()});
document.querySelectorAll("nav button").forEach(b=>b.onclick=()=>{if(!$("#conversation").classList.contains("hidden"))$("#conversation").classList.add("hidden");active=null;document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===b.dataset.page));if(b.dataset.page==="status"&&user)loadStatuses()});
$("#addStatus").onclick=async()=>{if(!user){showAuth();return}const text=prompt("Tulis status kamu:");if(!text?.trim())return;const {error}=await supabase.from("statuses").insert({user_id:user.id,text_content:text.trim(),media_type:"text"});if(error)notice(error.message);else{notice("Status berhasil dibagikan.");await loadStatuses()}};
async function loadStatuses(){
 if(!user||!supabase)return;
 const uid=user.id;
 const {data,error}=await supabase.from("statuses").select("id,user_id,text_content,created_at").gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(100);
 if(user?.id!==uid)return;
 if(error){notice("Gagal memuat status: "+error.message);return}
 const ids=[...new Set((data||[]).map(s=>s.user_id))];
 const {data:profiles,error:pe}=ids.length?await supabase.from("profiles").select("id,display_name").in("id",ids):{data:[],error:null};
 if(user?.id!==uid)return;
 if(pe){notice("Gagal memuat nama status: "+pe.message);return}
 const map=new Map((profiles||[]).map(p=>[p.id,p]));
 $("#statusList").innerHTML=(data||[]).map(s=>{const name=map.get(s.user_id)?.display_name||"Pengguna";return '<div class="status"><i>'+esc(name[0]||"X")+'</i><span><b>'+esc(name)+'</b><small>'+esc(s.text_content||"Pembaruan status")+'</small></span></div>'}).join("")||'<small>Belum ada status terbaru.</small>';
}
if(supabase){
 supabase.auth.onAuthStateChange((event,session)=>{
  if(event==="INITIAL_SESSION"||event==="SIGNED_IN"||event==="SIGNED_OUT"||event==="TOKEN_REFRESHED"){
   setTimeout(()=>{void syncSession(session,true)},0);
  }
 });
 window.XensAppReady=true;
}else{
 window.XensAppReady=false;authInitialized=true;authReadyResolve?.();
 console.error("Supabase client gagal dimuat.");
 notice("Layanan login gagal dimuat. Periksa koneksi lalu muat ulang.");
}
