import { json, isSameOrigin, getAdminContext, authResponse, supabaseRequest, validText } from "../_utils.js";
const UUID=/^[0-9a-f-]{36}$/i;
async function readBody(request){
  const length=Number(request.headers.get("Content-Length")||0);
  if(length>32000) return {error:"Request too large.",status:413};
  let body;try{body=await request.json()}catch{return {error:"Invalid request.",status:400}}
  if(!body||typeof body!=="object"||Array.isArray(body)||JSON.stringify(body).length>32000) return {error:"Invalid request.",status:400};
  return {body};
}
export async function onRequestGet({request,env}) {
  try {
    const ctx=await getAdminContext(request,env);
    if(ctx.error) return authResponse({error:ctx.error},ctx,ctx.error==="unauthorized"?401:403);
    const params=new URLSearchParams({select:"id,company_id,category_id,slug,name,summary,status,featured,sort_order,unit_price,currency,updated_at",order:"updated_at.desc",limit:"100"});
    if(ctx.profile.role==="company_admin") params.set("company_id",`eq.${ctx.profile.company_id}`);
    const r=await supabaseRequest(ctx,`/rest/v1/products?${params}`);
    if(!r.ok) return authResponse({error:"Unable to load products."},ctx,502);
    return authResponse({products:await r.json(),profile:ctx.profile},ctx);
  } catch { return json({error:"Admin service unavailable."},503); }
}
export async function onRequestPost({request,env}) {
  if(!isSameOrigin(request)) return json({error:"Request origin rejected."},403);
  const parsed=await readBody(request);if(parsed.error)return json({error:parsed.error},parsed.status);
  const body=parsed.body;
  if(!validText(body.slug,100)||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug.trim().toLowerCase())||!body.name||typeof body.name!=="object"||Array.isArray(body.name)||!(validText(body.name.en,160)||validText(body.name.bn,160))) return json({error:"A product name in English or Bengali and a valid slug are required."},400);
  if(body.category_id!=null&&body.category_id!==""&&!UUID.test(body.category_id))return json({error:"Invalid category."},400);
  try {
    const ctx=await getAdminContext(request,env);
    if(ctx.error) return authResponse({error:ctx.error},ctx,ctx.error==="unauthorized"?401:403);
    const companyId=ctx.profile.role==="group_admin"?body.company_id:ctx.profile.company_id;
    if(!companyId||!UUID.test(companyId)) return authResponse({error:"Select a valid company."},ctx,400);
    const price=body.unit_price==null||body.unit_price===""?null:Number(body.unit_price);
    if(price!==null&&(!Number.isFinite(price)||price<0||price>10000000)) return authResponse({error:"Enter a valid product price in BDT."},ctx,400);
    const urls=Array.isArray(body.image_urls)?body.image_urls.slice(0,5):(body.image_url?[body.image_url]:[]);
    if(urls.some(u=>typeof u!=="string"||u.length>1000||!/^https:\/\/[^\s]+$/i.test(u))) return authResponse({error:"Images must be valid HTTPS URLs."},ctx,400);
    const video=body.video_url||null;
    if(video!==null&&(typeof video!=="string"||video.length>1000||!/^https:\/\/[^\s]+$/i.test(video))) return authResponse({error:"Video must be a valid HTTPS URL."},ctx,400);
    const payload={company_id:companyId,category_id:body.category_id||null,slug:body.slug.trim().toLowerCase(),name:body.name,summary:body.summary||{},description:body.description||{},specifications:video?{video_url:video}:{},image_paths:urls,unit_price:price,currency:"BDT",status:body.status==="published"?"published":"draft",featured:false,sort_order:0};
    const r=await supabaseRequest(ctx,"/rest/v1/products",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(payload)});
    if(!r.ok) return authResponse({error:"Unable to create product. Check slug uniqueness and permissions."},ctx,400);
    return authResponse({product:(await r.json())[0]},ctx,201);
  } catch { return json({error:"Admin service unavailable."},503); }
}
export async function onRequestPatch({request,env}) {
  if(!isSameOrigin(request)) return json({error:"Request origin rejected."},403);
  const parsed=await readBody(request);if(parsed.error)return json({error:parsed.error},parsed.status);
  const body=parsed.body;
  if(typeof body.id!=="string"||!UUID.test(body.id)||!["draft","published","archived"].includes(body.status)) return json({error:"Invalid product update."},400);
  try {
    const ctx=await getAdminContext(request,env);
    if(ctx.error) return authResponse({error:ctx.error},ctx,ctx.error==="unauthorized"?401:403);
    const r=await supabaseRequest(ctx,`/rest/v1/products?id=eq.${encodeURIComponent(body.id)}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status:body.status})});
    if(!r.ok) return authResponse({error:"Unable to update product. Check your access."},ctx,400);
    const rows=await r.json();
    if(!rows.length) return authResponse({error:"Product not found or outside your access scope."},ctx,404);
    return authResponse({product:rows[0]},ctx);
  } catch { return json({error:"Admin service unavailable."},503); }
}
