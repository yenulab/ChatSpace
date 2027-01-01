/* ChatSpace Support Centre — separate from normal chat conversations. */
(() => {
  const api = window.ChatSpaceSupport;
  if (!api?.db) return;
  const { db } = api;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let currentUser = null, currentProfile = null, selectedTicket = null, tickets = [], busy = false;

  const style = document.createElement('style');
  style.textContent = `
    #chatSupportBtn{border-color:color-mix(in srgb,var(--green) 35%,var(--line));background:var(--mint);color:var(--green);font-weight:800}
    .support-layout{display:grid;grid-template-columns:minmax(190px,.78fr) minmax(0,1.22fr);gap:14px;min-height:390px}
    .support-list{display:grid;align-content:start;gap:7px;max-height:56vh;overflow:auto}
    .support-ticket{width:100%;text-align:left;border:1px solid var(--line);border-radius:12px;padding:11px;background:var(--subtle);color:var(--text)}
    .support-ticket.active{border-color:var(--green);background:var(--mint)}
    .support-ticket strong,.support-ticket small{display:block;overflow-wrap:anywhere}
    .support-ticket strong{font-size:12px}.support-ticket small{font-size:10px;color:var(--muted);margin-top:5px}
    .support-thread{display:flex;flex-direction:column;min-width:0;border:1px solid var(--line);border-radius:15px;overflow:hidden;background:var(--subtle)}
    .support-thread-head{padding:12px 14px;border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:8px}
    .support-thread-head strong{font-size:12px}.support-thread-head small{display:block;color:var(--muted);font-size:10px;margin-top:3px}
    .support-messages{padding:13px;display:flex;flex-direction:column;gap:9px;overflow:auto;max-height:38vh;min-height:190px}
    .support-message{max-width:88%;padding:9px 11px;border-radius:12px;background:var(--shell);border:1px solid var(--line);font-size:12px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
    .support-message.mine{align-self:flex-end;background:var(--mint);border-color:color-mix(in srgb,var(--green) 22%,var(--line))}
    .support-message small{display:block;color:var(--muted);font-size:9px;margin-bottom:4px}
    .support-compose{display:grid;gap:8px;padding:12px;border-top:1px solid var(--line);background:var(--shell)}
    .support-compose textarea{width:100%;min-height:68px;resize:vertical;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--subtle);color:var(--text);font:inherit;font-size:12px}
    .support-compose-row{display:flex;justify-content:flex-end;gap:8px;align-items:center}
    .support-new{border:1px solid var(--line);border-radius:14px;padding:13px;background:var(--subtle);margin-bottom:12px}
    .support-new .field{margin:8px 0}.support-new select{width:100%;padding:11px;border:1px solid var(--line);border-radius:10px;background:var(--shell);color:var(--text)}
    .support-empty{margin:auto;text-align:center;padding:20px;color:var(--muted);font-size:12px;line-height:1.6}
    .support-status{font-size:10px;color:var(--muted)}
    @media(max-width:620px){.support-layout{grid-template-columns:1fr}.support-list{max-height:170px;grid-template-columns:repeat(2,minmax(0,1fr))}.support-thread{min-height:300px}.support-messages{max-height:32vh}}
  `;
  document.head.append(style);

  function modalRoot(){ return document.getElementById('modalRoot'); }
  function toast(message,error=false){ const el=document.getElementById('toast'); if(el){el.textContent=message;el.classList.toggle('error',error);el.classList.add('show');setTimeout(()=>el.classList.remove('show'),3200);} }
  function close(){ modalRoot().innerHTML=''; selectedTicket=null; }
  function ticketLabel(t){ return (t.subject||'Support request')+' · '+t.status.replace('_',' '); }

  async function refreshIdentity(){
    const {data:{user}} = await db.auth.getUser();
    currentUser=user||null;
    const button=document.getElementById('chatSupportBtn');
    if(!button)return;
    button.classList.toggle('hidden',!currentUser);
    if(!currentUser){currentProfile=null;return;}
    const {data}=await db.from('profiles').select('role,display_name,username').eq('id',currentUser.id).maybeSingle();
    currentProfile=data||null;
    button.textContent=currentProfile?.role==='owner'?'✉ Support inbox':'? Help & Support';
  }

  async function loadTickets(){
    const query=db.from('chat_support_tickets').select('id,user_id,subject,category,status,created_at').order('created_at',{ascending:false}).limit(100);
    const {data,error}=await query;
    if(error)throw error;
    tickets=data||[];
    return tickets;
  }

  function renderShell(){
    const owner=currentProfile?.role==='owner';
    modalRoot().innerHTML=`
      <div class="modal-backdrop" id="supportBackdrop">
        <section class="modal" style="width:min(900px,100%);max-height:90vh">
          <div class="modal-head"><div><div class="eyebrow">CHATSPACE HELP DESK</div><h2>${owner?'Support inbox':'Help & Support'}</h2></div><button class="icon-btn" id="supportClose" type="button" aria-label="Close">×</button></div>
          ${owner?'':'<div class="support-new"><strong style="font-size:12px">Create a support request</strong><form id="supportNewForm"><div class="field"><label for="supportSubject">SUBJECT</label><input id="supportSubject" maxlength="120" minlength="3" required placeholder="What do you need help with?"></div><div class="field"><label for="supportCategory">CATEGORY</label><select id="supportCategory"><option value="general">General question</option><option value="technical">Technical issue</option><option value="account">Account help</option><option value="security">Security concern</option><option value="privacy">Privacy request</option><option value="feedback">Feedback</option></select></div><div class="field"><label for="supportFirstMessage">MESSAGE</label><textarea id="supportFirstMessage" rows="2" maxlength="4000" required placeholder="Explain what happened…"></textarea></div><button class="btn primary" id="supportCreate" type="submit">Send request</button></form></div>'}
          <div class="support-layout">
            <div><div class="eyebrow" style="margin:0 0 8px">${owner?'ALL REQUESTS':'YOUR REQUESTS'}</div><div class="support-list" id="supportList"><div class="support-empty">Loading requests…</div></div><div class="support-status" id="supportListStatus"></div></div>
            <div class="support-thread" id="supportThread"><div class="support-empty">Select a request to read the conversation.</div></div>
          </div>
        </section>
      </div>`;
    document.getElementById('supportClose').onclick=close;
    document.getElementById('supportBackdrop').addEventListener('click',e=>{if(e.target.id==='supportBackdrop')close();});
    if(!owner)document.getElementById('supportNewForm').addEventListener('submit',createTicket);
    loadTickets().then(renderTicketList).catch(e=>{const el=document.getElementById('supportList');if(el)el.innerHTML='<div class="support-empty">Could not load requests: '+esc(e.message)+'</div>';});
  }

  function renderTicketList(){
    const list=document.getElementById('supportList'); if(!list)return;
    if(!tickets.length){list.innerHTML='<div class="support-empty">No support requests yet.</div>';return;}
    list.innerHTML=tickets.map(t=>`<button type="button" class="support-ticket ${selectedTicket===t.id?'active':''}" data-ticket="${esc(t.id)}"><strong>${esc(t.subject)}</strong><small>${esc(t.category)} · ${esc(t.status.replace('_',' '))}<br>${new Date(t.created_at).toLocaleDateString()}</small></button>`).join('');
    list.querySelectorAll('[data-ticket]').forEach(b=>b.addEventListener('click',()=>openTicket(b.dataset.ticket)));
  }

  async function createTicket(event){
    event.preventDefault(); if(busy)return; busy=true;
    const button=document.getElementById('supportCreate');button.disabled=true;
    try{
      const subject=document.getElementById('supportSubject').value.trim();
      const category=document.getElementById('supportCategory').value;
      const body=document.getElementById('supportFirstMessage').value.trim();
      const {data:ticket,error}=await db.from('chat_support_tickets').insert({user_id:currentUser.id,subject,category}).select('id,user_id,subject,category,status,created_at').single();
      if(error)throw error;
      const {error:messageError}=await db.from('chat_support_messages').insert({ticket_id:ticket.id,sender_id:currentUser.id,body});
      if(messageError)throw messageError;
      await loadTickets();selectedTicket=ticket.id;renderTicketList();await openTicket(ticket.id);
      document.getElementById('supportNewForm')?.reset();toast('Support request sent.');
    }catch(e){toast('Could not create request: '+e.message,true);}
    finally{busy=false;if(button)button.disabled=false;}
  }

  async function openTicket(id){
    selectedTicket=id;renderTicketList();
    const ticket=tickets.find(t=>t.id===id);if(!ticket)return;
    const thread=document.getElementById('supportThread');if(!thread)return;
    thread.innerHTML='<div class="support-empty">Loading conversation…</div>';
    const {data:messages,error}=await db.from('chat_support_messages').select('id,sender_id,body,created_at').eq('ticket_id',id).order('created_at',{ascending:true}).limit(300);
    if(error){thread.innerHTML='<div class="support-empty">Could not load messages: '+esc(error.message)+'</div>';return;}
    const ids=[...new Set((messages||[]).map(m=>m.sender_id))];
    const {data:profiles}=ids.length?await db.from('profiles').select('id,display_name,username,role').in('id',ids):{data:[]};
    const people=new Map((profiles||[]).map(p=>[p.id,p]));
    const owner=currentProfile?.role==='owner';
    const messageHTML=(messages||[]).map(m=>{const p=people.get(m.sender_id)||{};const mine=m.sender_id===currentUser.id;return '<article class="support-message '+(mine?'mine':'')+'"><small>'+esc(p.display_name||p.username||(p.role==='owner'?'ChatSpace support':'Member'))+' · '+new Date(m.created_at).toLocaleString()+'</small>'+esc(m.body)+'</article>';}).join('');
    thread.innerHTML=`
      <div class="support-thread-head"><div><strong>${esc(ticket.subject)}</strong><small>${esc(ticket.category)} · ${esc(ticket.status.replace('_',' '))}</small></div>${owner?'<select id="supportTicketStatus" aria-label="Ticket status" style="max-width:125px;padding:7px;border:1px solid var(--line);border-radius:9px;background:var(--shell);color:var(--text)"><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select>':''}</div>
      <div class="support-messages" id="supportMessages">${messageHTML||'<div class="support-empty">No messages yet.</div>'}</div>
      ${(owner||!['resolved','closed'].includes(ticket.status))?'<form class="support-compose" id="supportReplyForm"><textarea id="supportReplyText" maxlength="4000" required placeholder="Write a reply…"></textarea><div class="support-compose-row"><span class="support-status">Keep messages under 4,000 characters.</span><button class="btn primary" id="supportReplyBtn" type="submit">Send reply</button></div></form>':'<div class="support-compose"><span class="support-status">This request is closed. Open a new request if you still need help.</span></div>'}
    `;
    if(owner){const select=document.getElementById('supportTicketStatus');select.value=ticket.status;select.onchange=async()=>{const {error}=await db.from('chat_support_tickets').update({status:select.value}).eq('id',id);if(error){toast('Could not update status: '+error.message,true);select.value=ticket.status;return;}ticket.status=select.value;renderTicketList();toast('Ticket status updated.');};}
    document.getElementById('supportReplyForm')?.addEventListener('submit',sendReply);
    const box=document.getElementById('supportMessages');if(box)box.scrollTop=box.scrollHeight;
  }

  async function sendReply(event){
    event.preventDefault();if(busy||!selectedTicket)return;busy=true;
    const button=document.getElementById('supportReplyBtn'),input=document.getElementById('supportReplyText');
    const body=input.value.trim();if(!body){busy=false;return;}button.disabled=true;
    try{
      const {error}=await db.from('chat_support_messages').insert({ticket_id:selectedTicket,sender_id:currentUser.id,body});
      if(error)throw error;
      const id=selectedTicket;await openTicket(id);toast('Reply sent.');
    }catch(e){toast('Could not send reply: '+e.message,true);}
    finally{busy=false;const b=document.getElementById('supportReplyBtn');if(b)b.disabled=false;}
  }

  async function open(){
    if(!currentUser)await refreshIdentity();
    if(!currentUser){toast('Please sign in first.',true);return;}
    if(!currentProfile)await refreshIdentity();
    renderShell();
  }

  document.addEventListener('DOMContentLoaded',()=>{
    const topbar=document.querySelector('.topbar-right');
    if(!topbar||document.getElementById('chatSupportBtn'))return;
    const button=document.createElement('button');button.id='chatSupportBtn';button.className='btn hidden';button.type='button';button.textContent='? Help & Support';button.addEventListener('click',open);topbar.insertBefore(button,document.getElementById('themeBtn'));
    db.auth.onAuthStateChange(()=>{setTimeout(refreshIdentity,0);});
    refreshIdentity().catch(()=>{});
  });
  if(document.readyState!=='loading'){
    const topbar=document.querySelector('.topbar-right');
    if(topbar&&!document.getElementById('chatSupportBtn')){
      const button=document.createElement('button');button.id='chatSupportBtn';button.className='btn hidden';button.type='button';button.textContent='? Help & Support';button.addEventListener('click',open);topbar.insertBefore(button,document.getElementById('themeBtn'));
      db.auth.onAuthStateChange(()=>{setTimeout(refreshIdentity,0);});refreshIdentity().catch(()=>{});
    }
  }
})();