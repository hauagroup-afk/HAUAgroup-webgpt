import { json, isSameOrigin, getAdminContext, authResponse, supabaseRequest } from "../_utils.js";
export async function onRequestPost({request,env}){
 if(!isSameOrigin(request))return json({error:"Request origin rejected."},403);
 try{
 const ctx=await getAdminContext(request,env);if(ctx.error)return authResponse({error:ctx.error},ctx,ctx.error==="unauthorized"?401:403);
 const form=await request.formData();const file=form.get("file");const kind=form.get("kind");
 if(!(file instanceof File)||!["image","video"].includes(kind))return authResponse({error:"Select a valid media file."},ctx,400);
 const max=kind==="video"?100*1024*1024:12*1024*1024;
 const allowed=kind==="video"?["video/mp4","video/webm","video/quicktime"]:["image/jpeg","image/png","image/webp","image/gif"];
 if(file.size<=0||file.size>max||!allowed.includes(file.type))return authResponse({error:kind==="video"?"Video must be MP4, WebM or MOV and under 100 MB.":"Images must be JPG, PNG, WEBP or GIF and under 12 MB.",},ctx,400);
 const ext=({ "image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"})[file.type];
 const path=ctx.profile.id+"/"+crypto.randomUUID()+"."+ext;
 const upload=await supabaseRequest(ctx,"/storage/v1/object/product-media/"+path,{method:"POST",headers:{"content-type":file.type,"x-upsert":"false"},body:file});
 if(!upload.ok){const details=await upload.text().catch(()=>"" );return authResponse({error:"Storage upload failed.",details:details.slice(0,300)},ctx,502);}
 return authResponse({url:ctx.url+"/storage/v1/object/public/product-media/"+path},ctx,201);
 }catch{return json({error:"Media upload service unavailable."},503)}
}