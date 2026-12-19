(()=>{
  const SAFE=new Set(['GET','HEAD','OPTIONS']);
  const readCookie=(name)=>document.cookie.split('; ').find(v=>v.startsWith(name+'='))?.slice(name.length+1)||'';
  const nativeFetch=window.fetch.bind(window);
  window.fetch=(input,init={})=>{
    const req=input instanceof Request?input:null;
    const base=location.href==='about:srcdoc'?document.baseURI:location.href;
    const url=new URL(req?req.url:String(input),base);
    const method=String(init.method||(req&&req.method)||'GET').toUpperCase();
    if(url.origin===new URL(base).origin&&!SAFE.has(method)&&url.pathname.replace(/\/$/,'').toLowerCase()!=='/api/sepay/webhook'){
      const token=readCookie('qtb.csrf');
      if(token){
        const headers=new Headers(req?req.headers:undefined);
        new Headers(init.headers||{}).forEach((v,k)=>headers.set(k,v));
        headers.set('X-QTB-CSRF',decodeURIComponent(token));
        init={...init,headers};
      }
    }
    return nativeFetch(input,init);
  };
})();
