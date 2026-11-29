(function(){
"use strict";
const form=document.getElementById("resetForm"),status=document.getElementById("resetStatus"),button=document.getElementById("resetSubmit");
let accessToken=null,valid=false;
function message(text){status.textContent=text;}
try{
 const fragment=new URLSearchParams(window.location.hash.slice(1));
 accessToken=fragment.get("access_token");
 const type=fragment.get("type");
 valid=!!accessToken&&type==="recovery";
 history.replaceState(null,"",window.location.pathname+window.location.search);
}catch{}
if(!valid){message("This recovery link is missing, expired, or already used. Return to Admin and request a new password reset email.");form.querySelectorAll("input,button").forEach(x=>x.disabled=true);}
form.addEventListener("submit",async function(event){
 event.preventDefault();
 if(!valid||!accessToken)return;
 const password=document.getElementById("newPassword").value,confirm=document.getElementById("confirmPassword").value;
 if(password.length<12||password.length>256){message("Use a password between 12 and 256 characters.");return;}
 if(password!==confirm){message("The passwords do not match.");return;}
 button.disabled=true;message("Updating your password securely…");
 try{
  const response=await fetch("/api/auth/reset-password",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json"},body:JSON.stringify({access_token:accessToken,password})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Password update failed.");
  accessToken=null;valid=false;form.reset();form.querySelectorAll("input").forEach(x=>x.disabled=true);
  message("Your password has been updated. You can now return to Admin and sign in with your new password.");
  const link=document.createElement("a");link.href="/admin/";link.textContent="Go to Admin sign in";link.style.display="inline-block";link.style.marginTop="12px";status.appendChild(document.createElement("br"));status.appendChild(link);
 }catch(error){message(error.message==="Recovery session is invalid or expired."?error.message:"Could not update the password. The recovery link may have expired; request a new one from Admin.");}
 finally{button.disabled=!valid;}
});
})();