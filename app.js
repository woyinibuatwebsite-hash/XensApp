const SUPABASE_URL="https://qaesksvhbqtaqqttwixl.supabase.co";
const SUPABASE_KEY="sb_publishable_p6vqacd3GV4PO80VNd8pDg_ym7LNE_w";
const supabase=window.supabase?.createClient ? window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY) : null;
const $=s=>document.querySelector(s);
let user=null,active=null,channel=null,channelUserId=null,filter="all",chats=[],authMode="login",authBusy=false,authInitialized=false,authReadyResolve=null,directChatBusy=false,messageSending=false,sessionVersion=0;
const authReady=new Promise(resolve=>{authReadyResolve=resolve});
function notice(t){const e=$("#toast");e.textContent=t;e.style.display="block";clearTimeout(notice.timer);notice.timer=setTimeout(()=>e.style.display="none",2800)}
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function showAuth(mode="login") {authMode=mode;$("#authModal").classList.remove("hidden");$("#authTitle").textContent=mode==="login"?"Selamat datang":"Buat akun XensApp";$("#authSubtitle").textContent=mode==="login"?"Masuk untuk melanjutkan percakapan.":"Daftar untuk mulai terhubung.";$("#nameField").classList.toggle("hidden",mode==="login");$("#authName").required=mode==="register";$("#authPassword").autocomplete=mode==="login"?"current-password":"new-password";$("#authSubmit").textContent=mode==="login"?"Masuk":"Buat akun";$("#authSwitch").textContent=mode==="login"?"Belum punya akun? Daftar":"Sudah punya akun? Masuk";$("#authError").textContent=""}
function closeAuth(){$("#authModal").classList.add("hidden");$("#authPassword").value=""}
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
  await syncSession();
  if(result.data?.user?.id&&user?.id!==result.data.user.id)throw new Error("Login berhasil, tetapi sesi belum terbaca. Coba lagi.");
  closeAuth();
  notice(mode==="login"?"Berhasil masuk.":"Akun berhasil dibuat.");
 }catch(err){
  $("#authError").textContent=err?.message||"Gagal menghubungi server. Coba lagi.";
 }finally{
  authBusy=false;
  button.disabled=false;
  button.textContent=authMode==="login"?"Masuk":"Buat akun";
 }
}
async function syncSession(){
 const version=++sessionVersion;
 if(!supabase){user=null;$("#profile").textContent="Masuk";authInitialized=true;authReadyResolve?.();return}
 try{
  const {data,error}=await supabase.auth.getSession();if(version!==sessionVersion)return;if(error)throw error;
  const current=data?.session||null,nextUser=current?.user||null,nextId=nextUser?.id||null,previousId=user?.id||null;
  const identityChanged=previousId!==nextId;user=nextUser;$("#profile").textContent=user?"Keluar":"Masuk";
  if(!authInitialized){authInitialized=true;authReadyResolve?.()}if(!identityChanged)return;
  active=null;$("#conversation").classList.add("hidden");$("#messages").innerHTML="";
  if(channel){const oldChannel=channel;channel=null;channelUserId=null;try{await supabase.removeChannel(oldChannel)}catch{}}if(version!==sessionVersion)return;
  if(user){await loadChats();if(version!==sessionVersion||user?.id!==nextId)return;await loadStatuses()}else{chats=[];renderChats();$("#newChatModal").classList.add("hidden")}
 }catch(error){if(version===sessionVersion){notice("Gagal memulihkan sesi: "+(error?.message||"Periksa koneksi."));if(!authInitialized){authInitialized=true;authReadyResolve?.()}}}
}
async function loadChats(){
 if(!user||!supabase)return;const uid=user.id;
 try{
  const {data:mine,error}=await supabase.from("conversation_members").select("conversation_id,last_read_at").eq("user_id",uid);if(user?.id!==uid)return;if(error)throw error;
  const ids=(mine||[]).map(x=>x.conversation_id);if(!ids.length){chats=[];renderChats();await subscribe();return}
  const [{data:convs,error:ce},{data:members,error:me}]=await Promise.all([supabase.from("conversations").select("id,kind,title,updated_at").in("id",ids).order("updated_at",{ascending:false}),supabase.from("conversation_members").select("conversation_id,user_id,last_read_at").in("conversation_id",ids)]);
  if(user?.id!==uid)return;if(ce||me)throw ce||me;const userIds=[...new Set((members||[]).map(m=>m.user_id))];
  const {data:profiles,error:pe}=userIds.length?await supabase.from("profiles").select("id,display_name,avatar_url").in("id",userIds):{data:[],error:null};if(user?.id!==uid)return;if(pe)throw pe;
  const {data:latest,error:le}=await supabase.rpc("get_latest_conversation_messages");if(user?.id!==uid)return;if(le)throw le;
  const profileMap=new Map((profiles||[]).map(p=>[p.id,p])),latestMap=new Map((latest||[]).map(m=>[m.conversation_id,m]));
  chats=(convs||[]).map(conversation=>{const cm=(members||[]).filter(m=>m.conversation_id===conversation.id),own=cm.find(m=>m.user_id===uid),other=cm.find(m=>m.user_id!==uid),profile=other?profileMap.get(other.user_id):null,last=latestMap.get(conversation.id),name=conversation.kind==="group"?(conversation.title||"Grup"):(profile?.display_name||"Chat");return {...conversation,members:cm,otherUserId:other?.user_id||null,name,unread:!!(last&&last.sender_id!==uid&&(!own?.last_read_at||new Date(last.created_at)>new Date(own.last_read_at))),lastMessage:last||null}});
  renderChats();await subscribe();
 }catch(error){if(user?.id===uid)notice("Gagal memuat chat: "+(error?.message||"Periksa koneksi."))}
}
function renderChats(){const q=$("#search").value.toLowerCase();$("#chatList").innerHTML=chats.filter(c=>(filter==="all"||(filter==="groups"&&c.kind==="group")||(filter==="unread"&&c.unread))&&c.name.toLowerCase().includes(q)).map(c=>'<button class="chat" data-id="'+c.id+'"><i>'+esc(c.name[0]||"X")+'</i><span><b>'+esc(c.name)+'</b><small>Percakapan XensApp</small></span><time>›</time></button>').join("")||'<div class="empty">Belum ada chat.<small>Tekan + untuk mulai percakapan.</small></div>';document.querySelectorAll(".chat").forEach(b=>b.onclick=()=>openChat(b.dataset.id))}
async function subscribe(){
 if(!user||!supabase)return;
 const uid=user.id;
 if(channel&&channelUserId===uid)return;
 try{
  if(channel){const oldChannel=channel;channel=null;channelUserId=null;await supabase.removeChannel(oldChannel)}
  if(user?.id!==uid)return;
  const nextChannel=supabase.channel("xensapp-live-"+uid);
  channel=nextChannel;channelUserId=uid;
  nextChannel
   .on("postgres_changes",{event:"*",schema:"public",table:"messages"},async payload=>{
    if(user?.id!==uid)return;
    const conversationId=payload.new?.conversation_id||payload.old?.conversation_id;
    if(active===conversationId)await loadMessages();
    if(chats.some(item=>item.id===conversationId))await loadChats();
   })
   .on("postgres_changes",{event:"*",schema:"public",table:"statuses"},async()=>{if(user?.id===uid)await loadStatuses()})
   .subscribe(status=>{
    if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status)&&channel===nextChannel){
     channel=null;channelUserId=null;
     void supabase.removeChannel(nextChannel).catch(()=>{});
     notice("Koneksi realtime terputus. Muat ulang daftar chat untuk menyambungkan lagi.");
    }
   });
 }catch(error){channel=null;channelUserId=null;notice("Gagal menghubungkan realtime: "+(error?.message||"Periksa koneksi."))}
}
async function openChat(id){
 if(!user){showAuth("login");return}const uid=user.id,conversation=chats.find(item=>item.id===id);if(!conversation){notice("Percakapan tidak ditemukan. Muat ulang daftar chat.");return}
 active=id;$("#contactName").textContent=conversation.name;$("#contactAvatar").textContent=(conversation.name||"X")[0];document.querySelectorAll(".page").forEach(page=>page.classList.remove("active"));$("#conversation").classList.remove("hidden");
 try{const {error}=await supabase.from("conversation_members").update({last_read_at:new Date().toISOString()}).eq("conversation_id",id).eq("user_id",uid);if(user?.id!==uid||active!==id)return;if(error)notice("Chat terbuka, tetapi status baca gagal diperbarui: "+error.message);await loadMessages();if(user?.id===uid&&active===id)await loadChats()}catch(error){if(user?.id===uid&&active===id)notice("Gagal membuka percakapan: "+(error?.message||"Periksa koneksi."))}
}
async function loadMessages(){
 const conversationId=active,uid=user?.id;if(!conversationId||!uid||!supabase)return;
 try{const {data,error}=await supabase.from("messages").select("id,body,sender_id,created_at,deleted_at").eq("conversation_id",conversationId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(500);if(user?.id!==uid||active!==conversationId)return;if(error)throw error;const rows=(data||[]).reverse();$("#messages").innerHTML=rows.map(message=>'<div class="bubble '+(message.sender_id===uid?"mine":"")+'">'+esc(message.deleted_at?"Pesan dihapus":message.body||"")+'</div>').join("");$("#messages").scrollTop=$("#messages").scrollHeight}
 catch(error){if(user?.id===uid&&active===conversationId)notice("Gagal memuat pesan: "+(error?.message||"Periksa koneksi."))}
}
$("#authForm").addEventListener("submit",handleAuth);$("#closeAuth").addEventListener("click",e=>{e.preventDefault();e.stopPropagation();closeAuth()});window.XensAuthReady=true;window.XensShowAuth=showAuth;window.XensCloseAuth=closeAuth;window.XensToggleAuth=()=>showAuth(authMode==="login"?"register":"login");$("#authModal").addEventListener("click",e=>{if(e.target.id==="authModal")closeAuth()});
function closeNewChat(){contactSearchVersion++;clearTimeout(contactSearchTimer);contactSearchTimer=null;$("#newChatModal").classList.add("hidden");$("#contactSearch").value="";$("#contactResults").innerHTML='<div class="contact-hint">Ketik minimal 2 karakter untuk mencari.</div>'}
async function openNewChat(){
 try{
  if(!supabase){notice("Layanan login belum termuat. Muat ulang halaman.");showAuth("login");return}
  if(!authInitialized)await authReady;
  if(!user){
   const {data,error}=await supabase.auth.getSession();
   if(error)throw error;
   if(data.session)await syncSession();
  }
  if(!user){showAuth("login");return}
  $("#authModal").classList.add("hidden");$("#newChatModal").classList.remove("hidden");$("#contactSearch").focus();
 }catch(error){notice("Gagal membuka pencarian kontak: "+(error?.message||"Periksa koneksi."));showAuth("login")}
}
let contactSearchTimer=null,contactSearchVersion=0;
async function searchContacts(query){
 const version=++contactSearchVersion,box=$("#contactResults"),term=String(query||"").trim().slice(0,80);
 if(!user||!supabase){box.innerHTML='<div class="contact-hint">Masuk untuk mencari kontak.</div>';return}if(term.length<2){box.innerHTML='<div class="contact-hint">Ketik minimal 2 karakter untuk mencari.</div>';return}box.innerHTML='<div class="contact-hint">Mencari kontak...</div>';
 try{const {data,error}=await supabase.rpc("search_xensapp_users",{search_query:term});if(version!==contactSearchVersion||!user)return;if(error)throw error;if(!data?.length){box.innerHTML='<div class="contact-hint">Orang tidak ditemukan.</div>';return}
  box.innerHTML=data.map(profile=>'<button class="contact-result" type="button" data-user-id="'+esc(profile.id)+'"><i>'+esc((profile.display_name||profile.username||"X").charAt(0).toUpperCase())+'</i><span><b>'+esc(profile.display_name||"Pengguna XensApp")+'</b><small>'+esc(profile.username?"@"+profile.username:"Pengguna XensApp")+'</small></span><strong>Chat</strong></button>').join("");box.querySelectorAll(".contact-result").forEach(button=>button.addEventListener("click",()=>startDirectChat(data.find(profile=>profile.id===button.dataset.userId))))
 }catch(error){if(version===contactSearchVersion)box.innerHTML='<div class="contact-hint">Pencarian gagal: '+esc(error?.message||"Periksa koneksi.")+'</div>'}
}
async function startDirectChat(found){
 if(!found||!user||directChatBusy)return;
 const uid=user.id;
 directChatBusy=true;
 $("#contactResults").innerHTML='<div class="contact-hint">Membuka percakapan...</div>';
 try{
  const {data:conversationId,error}=await supabase.rpc("get_or_create_direct_conversation",{other_user_id:found.id});
  if(error||!conversationId)throw error||new Error("ID percakapan tidak diterima.");
  if(user?.id!==uid)return;
  closeNewChat();
  await loadChats();
  if(user?.id===uid)await openChat(conversationId);
 }catch(error){
  if(user?.id===uid){notice("Gagal membuka chat: "+(error?.message||"Coba lagi."));$("#contactResults").innerHTML='<div class="contact-hint">Gagal membuat percakapan. Coba lagi.</div>'}
 }finally{directChatBusy=false}
}
$("#newChatModal").addEventListener("click",e=>{if(e.target.id==="newChatModal")closeNewChat()});
$("#closeNewChat").addEventListener("click",closeNewChat);
$("#contactSearch").addEventListener("input",e=>{contactSearchVersion++;clearTimeout(contactSearchTimer);const value=e.target.value.trim();contactSearchTimer=setTimeout(()=>{void searchContacts(value)},300)});
window.XensHeaderAction=async function(action){
 if(action==="profile"){
  if(!user){showAuth("login");return}
  try{
   const {error}=await supabase.auth.signOut();
   if(error)throw error;
   await syncSession();
   notice("Kamu sudah keluar.");
  }catch(error){notice("Gagal keluar: "+(error?.message||"Periksa koneksi."))}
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
$("#addStatus").onclick=async()=>{
 if(!user){showAuth("login");return}
 const text=prompt("Tulis status kamu:");
 if(text===null)return;
 const content=text.trim();
 if(!content){notice("Status tidak boleh kosong.");return}
 if(content.length>700){notice("Status maksimal 700 karakter.");return}
 const uid=user.id;
 try{
  const {error}=await supabase.from("statuses").insert({user_id:uid,text_content:content,media_type:"text"});
  if(error)throw error;
  if(user?.id!==uid)return;
  notice("Status berhasil dibagikan.");
  await loadStatuses();
 }catch(error){notice("Status gagal dibagikan: "+(error?.message||"Periksa koneksi."))}
};
async function loadStatuses(){
 if(!user||!supabase)return;const uid=user.id;
 try{const {data,error}=await supabase.from("statuses").select("id,user_id,text_content,created_at").gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(100);if(user?.id!==uid)return;if(error)throw error;
  const ids=[...new Set((data||[]).map(status=>status.user_id))],{data:profiles,error:pe}=ids.length?await supabase.from("profiles").select("id,display_name").in("id",ids):{data:[],error:null};if(user?.id!==uid)return;if(pe)throw pe;const map=new Map((profiles||[]).map(profile=>[profile.id,profile]));
  $("#statusList").innerHTML=(data||[]).map(status=>{const name=map.get(status.user_id)?.display_name||"Pengguna";return '<div class="status"><i>'+esc(name[0]||"X")+'</i><span><b>'+esc(name)+'</b><small>'+esc(status.text_content||"Pembaruan status")+'</small></span></div>'}).join("")||'<small>Belum ada status terbaru.</small>'
 }catch(error){if(user?.id===uid)notice("Gagal memuat status: "+(error?.message||"Periksa koneksi."))}
}
if(supabase){
 supabase.auth.onAuthStateChange(event=>{if(["INITIAL_SESSION","SIGNED_IN","SIGNED_OUT","TOKEN_REFRESHED","USER_UPDATED"].includes(event))setTimeout(()=>{void syncSession()},0)});
 void syncSession();
 window.XensAppReady=true;
}else{window.XensAppReady=false;authInitialized=true;authReadyResolve?.();console.error("Supabase client gagal dimuat.");notice("Layanan login gagal dimuat. Periksa koneksi lalu muat ulang.")}