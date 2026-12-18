'use strict';
(()=>{
  const auth=window.DoodlyAuth, button=document.getElementById('account');
  if(window.DOODLY_OFFLINE){
    button.textContent=auth.signed()?'Demo · Thoát':'Thử tài khoản';
    button.onclick=()=>{
      const key='doodly-auth-session-v1';
      if(auth.signed()){sessionStorage.removeItem(key);localStorage.removeItem(key);}
      else localStorage.setItem(key,JSON.stringify({access_token:'local-demo',refresh_token:'demo',expires_at:Math.floor(Date.now()/1000)+86400}));
      location.reload();
    };
    return;
  }
  const dialog=document.createElement('dialog');
  dialog.id='accountDialog';
  dialog.innerHTML='<h2>Tài khoản Doodly</h2><p>Dùng chung tài khoản với Vẽ và đoán. Khi đăng nhập, bạn có thể trở lại phòng online trên thiết bị khác.</p><form><label>Tên đăng nhập<input name="username" autocomplete="username" required maxlength="24"></label><label>Mật khẩu<input type="password" name="password" autocomplete="current-password" required></label><label><input type="checkbox" name="remember"> Ghi nhớ đăng nhập</label><button class="primary">Đăng nhập</button></form><button id="signout">Đăng xuất</button><p role="status"></p><button id="dismiss">Đóng</button>';
  document.body.append(dialog);
  const career=document.createElement('a');career.href='/ty-phu.html?career=1';career.textContent='Cờ tỷ phú · Lịch sử, xếp hạng và lời mời';
  if(auth.signed())dialog.insertBefore(career,dialog.querySelector('#signout'));
  const form=dialog.querySelector('form'),out=dialog.querySelector('#signout'),status=dialog.querySelector('[role=status]');
  form.remember.checked=auth.remember();
  if(auth.signed()) button.textContent='Tài khoản';
  button.onclick=()=>{
    form.hidden=auth.signed();
    out.hidden=!form.hidden;
    status.textContent='';
    dialog.showModal();
  };
  dialog.querySelector('#dismiss').onclick=()=>dialog.close();
  dialog.onclose=()=>form.password.value='';
  async function submit(event){
    event.preventDefault();
    const control=event.submitter||out;
    control.disabled=true;
    try {
      if(auth.signed()) await auth.logout();
      else {
        auth.setRemember(form.remember.checked);
        await auth.login(form.username.value,form.password.value);
      }
      location.reload();
    } catch(error){status.textContent=error.message;}
    finally{control.disabled=false;form.password.value='';}
  }
  form.onsubmit=out.onclick=submit;
  window.addEventListener('storage',event=>{
    if(event.key==='doodly-auth-session-v1' && (!event.newValue||!event.oldValue)) location.reload();
  });
})();
