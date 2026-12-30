// The site moved twice: Render (dresden-student-jobs.onrender.com) -> Vercel (dresden-jobs.vercel.app)
// -> internstack.vercel.app. The old addresses still serve the site but can't redirect through our
// tooling, so the page forwards itself before first paint.
//
// Everything the site keeps (bookmarks, applications, saved searches, hidden jobs, theme, …) lives in
// localStorage under "dsj:" keys, which belong to one address. The old address passes them along in
// the URL hash (never sent to a server); the new one imports them only when the visitor really came
// from an old address (document.referrer), so a crafted link can't plant data. It never overwrites
// a key the new address already has, imports once per old address (or deleted and signed-out jobs would
// come back), keeps only bookmarks whose links are all https, accepts only
// "dark"/"light" as the theme, and ignores more than MAX characters.
// Remove after 2027-03-31, and only then delete the Render site and the old Vercel domain: while this
// import is live, whoever owned either old name could plant data here (docs/security.md, attack #6).

export const NEW_ORIGIN = "https://internstack.vercel.app";
export const OLD_ORIGINS = ["https://dresden-student-jobs.onrender.com", "https://dresden-jobs.vercel.app"];
export const MAX = 200_000; // characters of carried data, before URL encoding

export const moveScript = `(function(){
var O=${JSON.stringify(OLD_ORIGINS)},P="#dsj-move=",B="dsj:bookmarks:v1",T="dsj:theme",MAX=${MAX};
if(O.indexOf(location.origin)>=0){
  var d={};
  try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf("dsj:")===0)d[k]=localStorage.getItem(k)}}catch(e){}
  var s=JSON.stringify(d);
  location.replace(${JSON.stringify(NEW_ORIGIN)}+location.pathname+location.search+(s.length>2&&s.length<=MAX?P+encodeURIComponent(s):""));
  return;
}
if(location.hash.indexOf(P)!==0)return;
var h=location.hash.slice(P.length);
history.replaceState(null,"",location.pathname+location.search);
var from=O.filter(function(o){return document.referrer.indexOf(o+"/")===0})[0];
if(!from)return;
try{
  var done=localStorage.getItem("internstack-moved")||"";
  if(done.indexOf(from)>=0)return;
  var m=JSON.parse(decodeURIComponent(h));
  if(JSON.stringify(m).length>MAX)return;
  if(m.b)m[B]=m.b;if(m.t)m[T]=m.t; // the Render site's older format
  for(var k in m){
    var v=m[k];
    if(k.indexOf("dsj:")!==0||typeof v!=="string")continue;
    if(k===B){
      var cur=JSON.parse(localStorage.getItem(B)||"{}"),inc=JSON.parse(v);
      for(var id in inc){
        var j=inc[id];
        if(!cur[id]&&j&&j.links&&j.links.length&&j.links.every(function(l){return/^https:\\/\\//.test(l.url)}))cur[id]=j;
      }
      localStorage.setItem(B,JSON.stringify(cur));
    }else if(localStorage.getItem(k)===null&&(k!==T||v==="dark"||v==="light"))localStorage.setItem(k,v);
  }
  localStorage.setItem("internstack-moved",done+from+" ");
}catch(e){}
})()`;
